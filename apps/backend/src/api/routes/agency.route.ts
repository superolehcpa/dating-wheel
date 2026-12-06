import { FastifyPluginAsync, FastifyRequest } from 'fastify'
import { z } from 'zod'
import { sendError } from '../helpers'
import { computeAge } from '@/services/finder.mapper'
import { ImageService } from '@/services/image.service'
import {
  BulkImportItemSchema,
  BulkImportOptionsSchema,
  bulkProvisionProfiles,
  decodeBase64Image,
  saveProfilePortrait,
} from '@/services/model-provisioning.service'
import { deleteProfilesAndUsers } from '@/services/profile-delete.service'

const ModelIdParamsSchema = z.object({ id: z.string().min(1) })

const CreateModelBodySchema = BulkImportItemSchema

const BulkModelsBodySchema = z.object({
  profiles: z.array(BulkImportItemSchema).min(1).max(200),
  options: BulkImportOptionsSchema.partial().optional(),
})

const UpdateModelBodySchema = z.object({
  publicName: z.string().trim().min(1).max(80).optional(),
  cityName: z.string().trim().max(80).optional(),
  country: z.string().trim().max(80).optional(),
  work: z.string().trim().max(120).optional(),
  bio: z.string().trim().max(2000).optional(),
  isFreeAccount: z.boolean().optional(),
  revenueSharePct: z.coerce.number().int().min(0).max(100).optional(),
  isActive: z.boolean().optional(),
  photoBase64: z.string().optional(),
})

interface AgencyActor {
  userId: string
  agencyTitle: string
}

/**
 * Agency Cabinet endpoints (/api/agency/*).
 * Accessible only when main admin has enabled `User.isAgency = true`.
 */
const agencyRoutes: FastifyPluginAsync = async (fastify) => {
  const prisma = fastify.prisma
  const imageSvc = ImageService.getInstance()
  const actors = new WeakMap<FastifyRequest, AgencyActor>()

  fastify.addHook('onRequest', async (req, reply) => {
    await fastify.authenticate(req, reply)
    if (reply.sent) return

    const user = await prisma.user.findUnique({
      where: { id: req.session.userId },
      select: { id: true, isBlocked: true, isAgency: true, agencyTitle: true },
    })

    if (!user || user.isBlocked || !user.isAgency) {
      return reply.code(403).send({
        success: false,
        code: 'AGENCY_REQUIRED',
        message: 'Agency cabinet is only available after the main administrator grants Agency status.',
      })
    }

    actors.set(req, {
      userId: user.id,
      agencyTitle: user.agencyTitle.trim() || 'Partner Agency',
    })
  })

  function agencyWhereClause(actor: AgencyActor) {
    return {
      OR: [
        { agencyOwnerId: actor.userId },
        ...(actor.agencyTitle
          ? [{ accountSource: 'agency', agencyName: actor.agencyTitle }]
          : []),
      ],
    }
  }

  function isOwnedByAgency(
    model: { agencyOwnerId: string | null; accountSource: string; agencyName: string },
    actor: AgencyActor
  ) {
    if (model.agencyOwnerId === actor.userId) return true
    if (actor.agencyTitle && model.accountSource === 'agency' && model.agencyName === actor.agencyTitle) {
      return true
    }
    return false
  }

  /** GET /api/agency/dashboard — KPIs, managed models list, and agency earnings logs */
  fastify.get('/dashboard', async (req, reply) => {
    const actor = actors.get(req)!
    const rows = await prisma.profile.findMany({
      where: agencyWhereClause(actor),
      include: {
        user: { select: { email: true } },
        profileImages: {
          include: { image: { select: { storagePath: true } } },
          take: 1,
        },
        activitySummary: { select: { lastSeenAt: true } },
        localized: {
          where: { field: 'introDating', locale: 'en' },
          select: { value: true },
          take: 1,
        },
        earningsReceived: {
          select: {
            actionType: true,
            spentCredits: true,
            earnedCredits: true,
          },
        },
      },
      orderBy: [{ createdAt: 'desc' }],
    })

    const modelIds = rows.map((r) => r.id)
    const recentLogs =
      modelIds.length > 0
        ? await prisma.profileEarning.findMany({
            where: { profileId: { in: modelIds } },
            include: {
              profile: { select: { id: true, publicName: true } },
              payer: { select: { id: true, publicName: true } },
            },
            orderBy: { createdAt: 'desc' },
            take: 30,
          })
        : []

    let onlineCount = 0
    let freeCount = 0
    let totalEarnedCredits = 0
    let totalSpentCredits = 0
    let totalActions = 0
    let chatsCount = 0
    let camCount = 0
    let mailsCount = 0

    const onlineThreshold = Date.now() - 15 * 60 * 1000
    const models = rows.map((p) => {
      const firstImg = p.profileImages[0]?.image
      const urls = firstImg ? imageSvc.getImageUrls(firstImg) : []
      const thumbUrl = urls.find((u) => u.size === 'thumb')?.url ?? urls[0]?.url ?? ''
      const isOnline = Boolean(
        p.activitySummary?.lastSeenAt && p.activitySummary.lastSeenAt.getTime() >= onlineThreshold
      )

      if (isOnline) onlineCount++
      if (p.isFreeAccount) freeCount++
      totalEarnedCredits += p.earnedCredits

      let spentSum = 0
      let modelActions = 0
      for (const e of p.earningsReceived) {
        spentSum += e.spentCredits
        modelActions++
        if (e.actionType.startsWith('chat')) chatsCount++
        else if (e.actionType === 'camshare') camCount++
        else if (e.actionType.startsWith('mail')) mailsCount++
      }
      totalSpentCredits += spentSum
      totalActions += modelActions

      return {
        id: p.id,
        publicName: p.publicName,
        email: p.user.email,
        age: computeAge(p.birthday),
        gender: p.gender,
        country: p.country,
        cityName: p.cityName,
        occupation: p.work,
        bio: p.localized[0]?.value ?? '',
        primaryPhotoUrl: thumbUrl,
        photoCount: p.profileImages.length,
        isVerified: p.isVerified,
        isFreeAccount: p.isFreeAccount,
        revenueSharePct: p.revenueSharePct,
        earnedCredits: p.earnedCredits,
        spentCredits: spentSum,
        actionsCount: modelActions,
        isOnline,
        isActive: p.isActive,
        createdAt: p.createdAt,
      }
    })

    return reply.send({
      success: true,
      agency: {
        ownerId: actor.userId,
        title: actor.agencyTitle,
      },
      kpis: {
        modelsCount: models.length,
        verifiedCount: models.filter((m) => m.isVerified).length,
        onlineCount,
        freeCount,
        totalEarnedCredits,
        totalSpentCredits,
        totalActions,
        chatsCount,
        camCount,
        mailsCount,
      },
      models,
      recentLogs,
    })
  })

  /** POST /api/agency/models — add a single model belonging to this agency */
  fastify.post('/models', { bodyLimit: 12 * 1024 * 1024 }, async (req, reply) => {
    const actor = actors.get(req)!
    const parsed = CreateModelBodySchema.safeParse(req.body)
    if (!parsed.success) return sendError(reply, 400, 'Invalid model payload')

    const opts = BulkImportOptionsSchema.parse({
      defaultGender: parsed.data.gender ?? 'female',
      defaultCountry: parsed.data.country ?? '',
      defaultCredits: 0,
      defaultVerified: true,
      defaultOnline: true,
      defaultSource: 'agency',
      defaultAgencyName: actor.agencyTitle,
      defaultFreeAccount: parsed.data.isFreeAccount ?? false,
      defaultRevenueSharePct: parsed.data.revenueSharePct ?? 50,
      generateAvatarIfEmpty: true,
      updateExisting: true,
    })

    const summary = await bulkProvisionProfiles(prisma, [parsed.data], opts, {
      agencyOwnerId: actor.userId,
      agencyTitle: actor.agencyTitle,
    })

    if (summary.failed > 0 && summary.importedIds.length === 0) {
      return sendError(reply, 400, summary.errors[0]?.message || 'Failed to add model')
    }

    return reply.code(201).send({
      success: true,
      profileId: summary.importedIds[0] ?? null,
      summary,
    })
  })

  /** POST /api/agency/models/bulk — bulk import models into this agency */
  fastify.post('/models/bulk', { bodyLimit: 25 * 1024 * 1024 }, async (req, reply) => {
    const actor = actors.get(req)!
    const parsed = BulkModelsBodySchema.safeParse(req.body)
    if (!parsed.success) return sendError(reply, 400, 'Invalid bulk agency models payload')

    const opts = BulkImportOptionsSchema.parse({
      ...(parsed.data.options ?? {}),
      defaultCredits: 0,
      defaultVerified: true,
      defaultSource: 'agency',
      defaultAgencyName: actor.agencyTitle,
    })

    const summary = await bulkProvisionProfiles(prisma, parsed.data.profiles, opts, {
      agencyOwnerId: actor.userId,
      agencyTitle: actor.agencyTitle,
    })

    return reply.send({ success: true, summary })
  })

  /** PATCH /api/agency/models/:id — update agency model settings or portrait */
  fastify.patch('/models/:id', { bodyLimit: 10 * 1024 * 1024 }, async (req, reply) => {
    const actor = actors.get(req)!
    const params = ModelIdParamsSchema.safeParse(req.params)
    const parsed = UpdateModelBodySchema.safeParse(req.body)
    if (!params.success || !parsed.success) return sendError(reply, 400, 'Invalid payload')

    const existing = await prisma.profile.findUnique({
      where: { id: params.data.id },
      select: {
        id: true,
        publicName: true,
        agencyOwnerId: true,
        accountSource: true,
        agencyName: true,
      },
    })
    if (!existing || !isOwnedByAgency(existing, actor)) {
      return sendError(reply, 404, 'Model not found in your agency')
    }

    const d = parsed.data
    const updated = await prisma.profile.update({
      where: { id: existing.id },
      data: {
        ...(d.publicName !== undefined && { publicName: d.publicName }),
        ...(d.cityName !== undefined && { cityName: d.cityName }),
        ...(d.country !== undefined && { country: d.country }),
        ...(d.work !== undefined && { work: d.work }),
        ...(d.isFreeAccount !== undefined && { isFreeAccount: d.isFreeAccount }),
        ...(d.revenueSharePct !== undefined && { revenueSharePct: d.revenueSharePct }),
        ...(d.isActive !== undefined && { isActive: d.isActive }),
        agencyOwnerId: actor.userId,
      },
      select: {
        id: true,
        publicName: true,
        cityName: true,
        country: true,
        isFreeAccount: true,
        revenueSharePct: true,
        isActive: true,
      },
    })

    if (d.bio !== undefined) {
      await prisma.localizedProfileField.upsert({
        where: { profileId_field_locale: { profileId: existing.id, field: 'introDating', locale: 'en' } },
        create: { profileId: existing.id, field: 'introDating', locale: 'en', value: d.bio },
        update: { value: d.bio },
      })
    }

    if (d.photoBase64) {
      const buf = decodeBase64Image(d.photoBase64)
      if (buf) await saveProfilePortrait(prisma, existing.id, buf, updated.publicName)
    }

    return reply.send({ success: true, model: updated })
  })

  /** DELETE /api/agency/models/:id — remove model owned by this agency */
  fastify.delete('/models/:id', async (req, reply) => {
    const actor = actors.get(req)!
    const params = ModelIdParamsSchema.safeParse(req.params)
    if (!params.success) return sendError(reply, 400, 'Invalid id')

    const target = await prisma.profile.findUnique({
      where: { id: params.data.id },
      select: {
        id: true,
        userId: true,
        agencyOwnerId: true,
        accountSource: true,
        agencyName: true,
        user: { select: { email: true } },
      },
    })

    if (!target || !isOwnedByAgency(target, actor) || target.user.email === 'me@example.org') {
      return sendError(reply, 404, 'Model not found in your agency')
    }
    if (target.userId === actor.userId) {
      return sendError(reply, 400, 'Cannot delete the agency owner account')
    }

    await deleteProfilesAndUsers(prisma, [{ id: target.id, userId: target.userId }])

    return reply.send({ success: true })
  })
}

export default agencyRoutes
