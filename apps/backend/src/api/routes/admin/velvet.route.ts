import { FastifyPluginAsync } from 'fastify'
import { z } from 'zod'
import { sendError } from '../../helpers'
import { CreditsService } from '@/services/credits.service'
import { ImageService } from '@/services/image.service'
import { computeAge, finderProfileInclude, mapFinderProfile } from '@/services/finder.mapper'
import {
  BulkImportItemSchema,
  BulkImportOptionsSchema,
  bulkProvisionProfiles,
} from '@/services/model-provisioning.service'
import { deleteProfilesAndUsers } from '@/services/profile-delete.service'
import { TelegramStarsService } from '@/services/telegram-stars.service'
import { AdBannerService, MIN_BANNER_INTERVAL } from '@/services/ad-banner.service'
import {
  SendBroadcastSchema,
  UpdateBroadcastConfigSchema,
  ensureDatingWheelSender,
  getBroadcastConfig,
  parseMailButtons,
  sendOfficialBroadcast,
  sendWelcomeMailToProfile,
  updateBroadcastConfig,
} from '@/services/system-broadcast.service'

const IdParamsSchema = z.object({ id: z.string().min(1) })
const KeyParamsSchema = z.object({ key: z.string().min(1) })

const VerifyBodySchema = z.object({ isVerified: z.boolean() })
const AdjustCreditsBodySchema = z.object({
  amount: z.coerce.number().int().refine((n) => n !== 0, 'Amount must be non-zero'),
  reason: z.string().trim().min(1).max(200).default('Admin adjustment'),
})

const PackageBodySchema = z.object({
  slug: z.string().trim().min(1).max(50).optional(),
  name: z.string().trim().min(1).max(80),
  credits: z.coerce.number().int().min(1),
  priceCents: z.coerce.number().int().min(1),
  starsPrice: z.coerce.number().int().min(1).max(100000).default(50),
  originalPriceCents: z.coerce.number().int().nullable().optional(),
  discountPercent: z.coerce.number().int().min(0).max(99).nullable().optional(),
  badge: z.string().trim().nullable().optional(),
  isActive: z.boolean().default(true),
  sortOrder: z.coerce.number().int().default(0),
})

const TariffUpdateBodySchema = z.object({
  label: z.string().trim().min(1).max(120).optional(),
  credits: z.coerce.number().int().min(0),
  unit: z.string().trim().min(1).max(20).optional(),
  note: z.string().trim().nullable().optional(),
})

const BulkIdsBodySchema = z.object({
  ids: z.array(z.string().min(1)).min(1).max(500),
})

const BulkVerifyBodySchema = z.object({
  ids: z.array(z.string().min(1)).min(1).max(500),
  isVerified: z.boolean(),
})

const ProfileSettingsBodySchema = z.object({
  profileKind: z.enum(['client', 'model']).optional(),
  isVerified: z.boolean().optional(),
  accountSource: z.enum(['direct', 'agency']).optional(),
  agencyName: z.string().trim().max(80).optional(),
  agencyOwnerId: z.string().trim().nullable().optional(),
  isFreeAccount: z.boolean().optional(),
  revenueSharePct: z.coerce.number().int().min(0).max(100).optional(),
  isAgency: z.boolean().optional(),
  agencyTitle: z.string().trim().max(80).optional(),
})

const QuickCreateBodySchema = z.object({
  email: z.string().trim().email().max(160),
  publicName: z.string().trim().min(1).max(80),
  profileKind: z.enum(['client', 'model']).default('client'),
  age: z.coerce.number().int().min(18).max(99).optional(),
  gender: z.enum(['male', 'female', 'unspecified', 'other']).optional(),
  country: z.string().trim().max(80).optional(),
  cityName: z.string().trim().max(80).optional(),
  isVerified: z.boolean().default(false),
  isAgency: z.boolean().default(false),
  agencyTitle: z.string().trim().max(80).optional(),
  accountSource: z.enum(['direct', 'agency']).default('direct'),
  agencyOwnerId: z.string().trim().nullable().optional(),
  agencyName: z.string().trim().max(80).optional(),
  revenueSharePct: z.coerce.number().int().min(0).max(100).default(50),
  isFreeAccount: z.boolean().default(false),
})

const CreateAgencyBodySchema = z.object({
  userId: z.string().trim().optional(),
  email: z.string().trim().email().optional(),
  publicName: z.string().trim().min(1).max(80).optional(),
  agencyTitle: z.string().trim().min(1).max(80),
})

const UpdateAgencyBodySchema = z.object({
  isAgency: z.boolean().optional(),
  agencyTitle: z.string().trim().max(80).optional(),
})

const BulkAssignAgencyBodySchema = z.object({
  ids: z.array(z.string().min(1)).min(1).max(500),
  accountSource: z.enum(['direct', 'agency']),
  agencyOwnerId: z.string().trim().nullable().optional(),
  agencyName: z.string().trim().max(80).optional(),
})

const BulkImportBodySchema = z.object({
  profiles: z.array(BulkImportItemSchema).min(1).max(500),
  options: BulkImportOptionsSchema.default({
    defaultGender: 'female',
    defaultCountry: '',
    defaultCredits: 20,
    defaultKind: 'model',
    defaultVerified: true,
    defaultOnline: true,
    defaultSource: 'direct',
    defaultAgencyName: '',
    defaultFreeAccount: false,
    defaultRevenueSharePct: 50,
    generateAvatarIfEmpty: true,
    updateExisting: true,
  }),
})

const BannerCreateBodySchema = z.object({
  title: z.string().trim().max(80).optional().default(''),
  subtitle: z.string().trim().max(120).optional().default(''),
  badgeText: z.string().trim().max(32).optional().default('Ad'),
  ctaText: z.string().trim().max(40).optional().default('Open'),
  showBadge: z.boolean().default(true),
  showTitle: z.boolean().default(true),
  showCta: z.boolean().default(true),
  targetUrl: z.string().trim().min(1).max(500),
  imageBase64: z.string().optional(),
  imageUrl: z.string().trim().max(1000).optional(),
  isActive: z.boolean().default(true),
})

const BannerUpdateBodySchema = BannerCreateBodySchema.partial()

const BannerReorderBodySchema = z.object({
  ids: z.array(z.string().min(1)).min(1).max(200),
})

const BannerSettingsBodySchema = z.object({
  intervalProfiles: z.coerce.number().int().min(MIN_BANNER_INTERVAL).max(100),
})

function sendBannerMutationError(reply: any, err: any, fallback: string) {
  const code = err?.message
  if (code === 'INVALID_TARGET_URL') {
    return sendError(reply, 400, 'Укажите корректную ссылку (https://..., http://... или /путь)')
  }
  if (code === 'INVALID_IMAGE_URL') {
    return sendError(reply, 400, 'Некорректная ссылка на изображение')
  }
  if (code === 'IMAGE_REQUIRED' || code === 'Invalid image file payload') {
    return sendError(reply, 400, 'Загрузите изображение баннера или укажите URL картинки')
  }
  return sendError(reply, 500, fallback)
}

/**
 * Admin endpoints for VelvetDates verification, agency roles, credits, tariffs, packages, orders, mails, and ad banners.
 * Inherited hook in admin.route.ts enforces admin authentication.
 */
const adminVelvetRoutes: FastifyPluginAsync = async (fastify) => {
  const prisma = fastify.prisma
  const creditsSvc = CreditsService.getInstance()
  const imageSvc = ImageService.getInstance()
  const bannerSvc = new AdBannerService(prisma)

  /** Shared shape for the members list and for a single freshly created member. */
  const adminMemberInclude = {
    user: {
      select: {
        email: true,
        roles: true,
        isBlocked: true,
        isRegistrationConfirmed: true,
        isAgency: true,
        agencyTitle: true,
      },
    },
    profileImages: {
      include: { image: { select: { storagePath: true } } },
      take: 1,
    },
    activitySummary: { select: { lastSeenAt: true } },
    _count: { select: { profileImages: true } },
  }

  function mapAdminMemberRow(p: any) {
    const firstImage = p.profileImages[0]?.image
    const urls = firstImage ? imageSvc.getImageUrls(firstImage) : []
    const thumbUrl = urls.find((u) => u.size === 'thumb')?.url ?? urls[0]?.url ?? ''
    return {
      id: p.id,
      userId: p.userId,
      email: p.user.email,
      roles: p.user.roles,
      isBlocked: p.user.isBlocked,
      isAgency: p.user.isAgency,
      agencyTitle: p.user.agencyTitle,
      profileKind: p.profileKind ?? 'client',
      agencyOwnerId: p.agencyOwnerId,
      publicName: p.publicName,
      age: computeAge(p.birthday),
      gender: p.gender,
      country: p.country,
      cityName: p.cityName,
      occupation: p.work,
      bodyType: p.bodyType,
      isActive: p.isActive,
      isVerified: p.isVerified,
      accountSource: p.accountSource,
      agencyName: p.agencyName,
      isFreeAccount: p.isFreeAccount,
      revenueSharePct: p.revenueSharePct,
      earnedCredits: p.earnedCredits,
      credits: p.credits,
      photoCount: p._count?.profileImages ?? p.profileImages.length,
      primaryPhotoUrl: thumbUrl,
      videoCount: p.videoCount,
      lastSeenAt: p.activitySummary?.lastSeenAt ?? null,
      createdAt: p.createdAt,
    }
  }

  /** GET /api/admin/velvet/profiles — optionally filtered by kind=client|model */
  fastify.get('/profiles', async (req, reply) => {
    const kind = ((req.query as { kind?: string }).kind ?? '').toLowerCase()
    const where: Record<string, unknown> = {
      user: { email: { not: 'system@opencupid.local' } },
    }
    if (kind === 'client' || kind === 'model') {
      where.profileKind = kind
    }
    const rows = await prisma.profile.findMany({
      where,
      include: adminMemberInclude,
      orderBy: { createdAt: 'desc' },
    })

    return reply.send({ success: true, profiles: rows.map(mapAdminMemberRow) })
  })

  /** GET /api/admin/velvet/users — Users & Clients only (profileKind = 'client') */
  fastify.get('/users', async (_req, reply) => {
    const rows = await prisma.profile.findMany({
      where: {
        profileKind: 'client',
        user: { email: { not: 'system@opencupid.local' } },
      },
      include: adminMemberInclude,
      orderBy: { createdAt: 'desc' },
    })
    return reply.send({ success: true, users: rows.map(mapAdminMemberRow) })
  })

  /** GET /api/admin/velvet/models — Models showcase accounts only (profileKind = 'model') */
  fastify.get('/models', async (_req, reply) => {
    const [rows, agencies] = await Promise.all([
      prisma.profile.findMany({
        where: { profileKind: 'model' },
        include: adminMemberInclude,
        orderBy: { createdAt: 'desc' },
      }),
      prisma.user.findMany({
        where: { isAgency: true },
        select: {
          id: true,
          email: true,
          agencyTitle: true,
          profile: { select: { publicName: true } },
        },
        orderBy: { agencyTitle: 'asc' },
      }),
    ])
    return reply.send({
      success: true,
      models: rows.map(mapAdminMemberRow),
      agencies: agencies.map((a) => ({
        userId: a.id,
        email: a.email,
        agencyTitle: a.agencyTitle || `${a.profile?.publicName || 'Partner'} Agency`,
        ownerName: a.profile?.publicName || a.email,
      })),
    })
  })

  /** GET /api/admin/velvet/agencies — Agency partners, their rosters & KPIs */
  fastify.get('/agencies', async (_req, reply) => {
    const [agencyUsers, candidateUsers, allModels] = await Promise.all([
      prisma.user.findMany({
        where: { isAgency: true },
        include: {
          profile: { include: adminMemberInclude },
        },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.profile.findMany({
        where: {
          profileKind: 'client',
          user: { isAgency: false, email: { not: 'system@opencupid.local' } },
        },
        include: { user: { select: { id: true, email: true } } },
        orderBy: { publicName: 'asc' },
      }),
      prisma.profile.findMany({
        where: { profileKind: 'model', accountSource: 'agency' },
        include: adminMemberInclude,
        orderBy: { createdAt: 'desc' },
      }),
    ])

    const onlineThreshold = Date.now() - 15 * 60 * 1000
    const agencies = agencyUsers.map((u) => {
      const title = u.agencyTitle.trim() || `${u.profile?.publicName || 'Partner'} Agency`
      const owned = allModels.filter(
        (m) => m.agencyOwnerId === u.id || (title && m.agencyName === title)
      )
      return {
        userId: u.id,
        profileId: u.profile?.id ?? null,
        email: u.email,
        ownerName: u.profile?.publicName || u.email,
        agencyTitle: title,
        modelsCount: owned.length,
        verifiedCount: owned.filter((m) => m.isVerified).length,
        onlineCount: owned.filter(
          (m) => m.activitySummary?.lastSeenAt && m.activitySummary.lastSeenAt.getTime() >= onlineThreshold
        ).length,
        freeCount: owned.filter((m) => m.isFreeAccount).length,
        totalEarnedCredits: owned.reduce((sum, m) => sum + m.earnedCredits, 0),
        models: owned.map(mapAdminMemberRow),
      }
    })

    return reply.send({
      success: true,
      agencies,
      candidates: candidateUsers.map((p) => ({
        userId: p.user.id,
        profileId: p.id,
        publicName: p.publicName,
        email: p.user.email,
      })),
    })
  })

  /** POST /api/admin/velvet/agencies — create or promote a user into an Agency partner */
  fastify.post('/agencies', async (req, reply) => {
    const parsed = CreateAgencyBodySchema.safeParse(req.body)
    if (!parsed.success) return sendError(reply, 400, 'Invalid agency payload')
    const d = parsed.data

    if (d.userId) {
      const updated = await prisma.user.update({
        where: { id: d.userId },
        data: { isAgency: true, agencyTitle: d.agencyTitle },
        select: { id: true, isAgency: true, agencyTitle: true },
      })
      return reply.send({ success: true, agency: updated })
    }

    if (!d.email || !d.publicName) {
      return sendError(reply, 400, 'Provide userId or email and owner name')
    }

    const email = d.email.toLowerCase()
    const existing = await prisma.user.findUnique({ where: { email }, select: { id: true } })
    if (existing) {
      const updated = await prisma.user.update({
        where: { id: existing.id },
        data: { isAgency: true, agencyTitle: d.agencyTitle },
        select: { id: true, isAgency: true, agencyTitle: true },
      })
      return reply.send({ success: true, agency: updated })
    }

    const summary = await bulkProvisionProfiles(
      prisma,
      [
        {
          email,
          publicName: d.publicName,
          profileKind: 'client',
          isVerified: false,
          isFreeAccount: false,
          credits: 0,
          traits: [],
          hobbies: [],
        },
      ],
      {
        defaultGender: 'unspecified',
        defaultCountry: '',
        defaultCredits: 0,
        defaultKind: 'client',
        defaultVerified: false,
        defaultOnline: true,
        defaultSource: 'direct',
        defaultAgencyName: '',
        defaultFreeAccount: false,
        defaultRevenueSharePct: 50,
        generateAvatarIfEmpty: true,
        updateExisting: false,
      }
    )

    const profileId = summary.importedIds[0]
    if (!profileId) return sendError(reply, 400, 'Failed to create agency account')

    const createdProfile = await prisma.profile.findUnique({
      where: { id: profileId },
      select: { userId: true },
    })
    if (!createdProfile) return sendError(reply, 404, 'Agency profile not found')

    const agency = await prisma.user.update({
      where: { id: createdProfile.userId },
      data: { isAgency: true, agencyTitle: d.agencyTitle },
      select: { id: true, isAgency: true, agencyTitle: true },
    })
    return reply.code(201).send({ success: true, agency })
  })

  /** PATCH /api/admin/velvet/agencies/:id — update agency status or title by userId */
  fastify.patch('/agencies/:id', async (req, reply) => {
    const params = IdParamsSchema.safeParse(req.params)
    const parsed = UpdateAgencyBodySchema.safeParse(req.body)
    if (!params.success || !parsed.success) return sendError(reply, 400, 'Invalid agency update')

    const updated = await prisma.user.update({
      where: { id: params.data.id },
      data: {
        ...(parsed.data.isAgency !== undefined && { isAgency: parsed.data.isAgency }),
        ...(parsed.data.agencyTitle !== undefined && { agencyTitle: parsed.data.agencyTitle }),
      },
      select: { id: true, isAgency: true, agencyTitle: true },
    })
    return reply.send({ success: true, agency: updated })
  })

  /** PATCH /api/admin/velvet/profiles/bulk-assign-agency */
  fastify.patch('/profiles/bulk-assign-agency', async (req, reply) => {
    const body = BulkAssignAgencyBodySchema.safeParse(req.body)
    if (!body.success) return sendError(reply, 400, 'Invalid agency assignment payload')

    let agencyName = body.data.accountSource === 'agency' ? (body.data.agencyName ?? '') : ''
    let agencyOwnerId: string | null = null
    if (body.data.accountSource === 'agency' && body.data.agencyOwnerId) {
      const owner = await prisma.user.findUnique({
        where: { id: body.data.agencyOwnerId },
        select: { id: true, agencyTitle: true, profile: { select: { publicName: true } } },
      })
      if (owner) {
        agencyOwnerId = owner.id
        agencyName = owner.agencyTitle || `${owner.profile?.publicName || 'Partner'} Agency`
      }
    }

    const res = await prisma.profile.updateMany({
      where: { id: { in: body.data.ids } },
      data: {
        profileKind: 'model',
        accountSource: body.data.accountSource,
        agencyOwnerId,
        agencyName,
      },
    })
    return reply.send({ success: true, count: res.count })
  })

  /** POST /api/admin/velvet/profiles/quick-create — create one member from the members page */
  fastify.post('/profiles/quick-create', async (req, reply) => {
    const body = QuickCreateBodySchema.safeParse(req.body)
    if (!body.success) return sendError(reply, 400, 'Invalid quick-create payload')
    const d = body.data

    const email = d.email.toLowerCase()
    if (await prisma.user.findUnique({ where: { email }, select: { id: true } })) {
      return sendError(reply, 409, 'A user with this email already exists')
    }

    const summary = await bulkProvisionProfiles(
      prisma,
      [
        {
          email,
          publicName: d.publicName,
          profileKind: d.profileKind,
          age: d.age,
          gender: d.gender,
          country: d.country,
          cityName: d.cityName,
          isVerified: d.isVerified,
          isFreeAccount: d.isFreeAccount,
          accountSource: d.accountSource,
          agencyName: d.agencyName,
          agencyOwnerId: d.agencyOwnerId,
          revenueSharePct: d.revenueSharePct,
          traits: [],
          hobbies: [],
        },
      ],
      {
        defaultGender: d.profileKind === 'model' ? 'female' : 'unspecified',
        defaultCountry: '',
        defaultCredits: d.profileKind === 'model' ? 0 : 20,
        defaultKind: d.profileKind,
        defaultVerified: d.isVerified,
        defaultOnline: true,
        defaultSource: d.accountSource,
        defaultAgencyName: d.agencyName ?? '',
        defaultAgencyOwnerId: d.agencyOwnerId ?? null,
        defaultFreeAccount: d.isFreeAccount,
        defaultRevenueSharePct: d.revenueSharePct,
        generateAvatarIfEmpty: true,
        updateExisting: false,
      }
    )

    const profileId = summary.importedIds[0]
    if (!profileId) {
      return sendError(reply, 400, summary.errors[0]?.message ?? 'Failed to create profile')
    }

    if (d.isAgency) {
      const created = await prisma.profile.findUnique({
        where: { id: profileId },
        select: { userId: true },
      })
      if (created) {
        await prisma.user.update({
          where: { id: created.userId },
          data: {
            isAgency: true,
            agencyTitle: d.agencyTitle?.trim() || `${d.publicName} Agency`,
          },
        })
      }
    }

    const row = await prisma.profile.findUnique({
      where: { id: profileId },
      include: adminMemberInclude,
    })
    if (!row) return sendError(reply, 404, 'Profile not found after creation')

    return reply.send({ success: true, profile: mapAdminMemberRow(row) })
  })

  /** PATCH /api/admin/velvet/profiles/:id/verify */
  fastify.patch('/profiles/:id/verify', async (req, reply) => {
    const params = IdParamsSchema.safeParse(req.params)
    const body = VerifyBodySchema.safeParse(req.body)
    if (!params.success || !body.success) return sendError(reply, 400, 'Invalid payload')

    const updated = await prisma.profile.update({
      where: { id: params.data.id },
      data: { isVerified: body.data.isVerified },
      select: { id: true, isVerified: true },
    })
    return reply.send({ success: true, profile: updated })
  })

  /** PATCH /api/admin/velvet/profiles/:id/settings — toggle agency role, source, free/paid mode, and share % */
  fastify.patch('/profiles/:id/settings', async (req, reply) => {
    const params = IdParamsSchema.safeParse(req.params)
    const body = ProfileSettingsBodySchema.safeParse(req.body)
    if (!params.success || !body.success) return sendError(reply, 400, 'Invalid settings payload')

    const d = body.data
    const existing = await prisma.profile.findUnique({
      where: { id: params.data.id },
      select: {
        id: true,
        userId: true,
        publicName: true,
        user: { select: { agencyTitle: true, isAgency: true } },
      },
    })
    if (!existing) return sendError(reply, 404, 'Profile not found')

    if (d.isAgency !== undefined || d.agencyTitle !== undefined) {
      const resolvedTitle =
        d.agencyTitle !== undefined
          ? d.agencyTitle.trim()
          : existing.user.agencyTitle || `${existing.publicName} Agency`
      await prisma.user.update({
        where: { id: existing.userId },
        data: {
          ...(d.isAgency !== undefined && { isAgency: d.isAgency }),
          ...(d.isAgency === true || d.agencyTitle !== undefined ? { agencyTitle: resolvedTitle } : {}),
        },
      })
    }

    let resolvedAgencyName = d.agencyName
    if (d.agencyOwnerId !== undefined) {
      if (d.agencyOwnerId) {
        const owner = await prisma.user.findUnique({
          where: { id: d.agencyOwnerId },
          select: { agencyTitle: true, profile: { select: { publicName: true } } },
        })
        if (owner) {
          resolvedAgencyName = owner.agencyTitle || `${owner.profile?.publicName || 'Partner'} Agency`
        }
      } else {
        resolvedAgencyName = ''
      }
    }

    const updated = await prisma.profile.update({
      where: { id: params.data.id },
      data: {
        ...(d.profileKind !== undefined && { profileKind: d.profileKind }),
        ...(d.isVerified !== undefined && { isVerified: d.isVerified }),
        ...(d.accountSource !== undefined && { accountSource: d.accountSource }),
        ...(d.agencyOwnerId !== undefined && { agencyOwnerId: d.agencyOwnerId || null }),
        ...(resolvedAgencyName !== undefined && {
          agencyName: d.accountSource === 'direct' ? '' : resolvedAgencyName,
        }),
        ...(d.isFreeAccount !== undefined && { isFreeAccount: d.isFreeAccount }),
        ...(d.revenueSharePct !== undefined && { revenueSharePct: d.revenueSharePct }),
      },
      select: {
        id: true,
        profileKind: true,
        isVerified: true,
        accountSource: true,
        agencyName: true,
        agencyOwnerId: true,
        isFreeAccount: true,
        revenueSharePct: true,
        earnedCredits: true,
        user: { select: { isAgency: true, agencyTitle: true } },
      },
    })
    return reply.send({
      success: true,
      profile: {
        id: updated.id,
        profileKind: updated.profileKind,
        isVerified: updated.isVerified,
        accountSource: updated.accountSource,
        agencyName: updated.agencyName,
        agencyOwnerId: updated.agencyOwnerId,
        isFreeAccount: updated.isFreeAccount,
        revenueSharePct: updated.revenueSharePct,
        earnedCredits: updated.earnedCredits,
        isAgency: updated.user.isAgency,
        agencyTitle: updated.user.agencyTitle,
      },
    })
  })

  /** POST /api/admin/velvet/profiles/:id/credits */
  fastify.post('/profiles/:id/credits', async (req, reply) => {
    const params = IdParamsSchema.safeParse(req.params)
    const body = AdjustCreditsBodySchema.safeParse(req.body)
    if (!params.success || !body.success) return sendError(reply, 400, 'Invalid payload')

    const { amount, reason } = body.data
    const type = amount > 0 ? 'admin_grant' : 'admin_deduct'
    const balance = await creditsSvc.adjustCredits(params.data.id, amount, type, reason)
    return reply.send({ success: true, profileId: params.data.id, credits: balance })
  })

  /** PATCH /api/admin/velvet/profiles/bulk-verify */
  fastify.patch('/profiles/bulk-verify', async (req, reply) => {
    const body = BulkVerifyBodySchema.safeParse(req.body)
    if (!body.success) return sendError(reply, 400, 'Invalid payload')

    const res = await prisma.profile.updateMany({
      where: { id: { in: body.data.ids } },
      data: { isVerified: body.data.isVerified },
    })
    return reply.send({ success: true, count: res.count })
  })

  /** POST /api/admin/velvet/profiles/bulk-delete */
  fastify.post('/profiles/bulk-delete', async (req, reply) => {
    const body = BulkIdsBodySchema.safeParse(req.body)
    if (!body.success) return sendError(reply, 400, 'Invalid payload')

    const targets = await prisma.profile.findMany({
      where: {
        OR: [{ id: { in: body.data.ids } }, { userId: { in: body.data.ids } }],
        user: { email: { not: 'me@example.org' } },
      },
      select: { id: true, userId: true },
    })
    const deleted = await deleteProfilesAndUsers(prisma, targets)
    const skippedProtected = Math.max(0, body.data.ids.length - targets.length)

    return reply.send({ success: true, deleted, skippedProtected })
  })

  /** POST /api/admin/velvet/profiles/bulk-import — bulk import profiles from CSV/JSON + photos */
  fastify.post(
    '/profiles/bulk-import',
    { bodyLimit: 25 * 1024 * 1024 },
    async (req, reply) => {
      const parsed = BulkImportBodySchema.safeParse(req.body)
      if (!parsed.success) {
        return sendError(reply, 400, 'Invalid bulk import payload')
      }

      const summary = await bulkProvisionProfiles(prisma, parsed.data.profiles, parsed.data.options)
      return reply.send({ success: true, summary })
    }
  )

  /** GET /api/admin/velvet/credits/overview */
  fastify.get('/credits/overview', async (_req, reply) => {
    await creditsSvc.ensureDefaultCatalog()

    const [packages, tariffs, orders, transactions, paidAgg, creditsAgg, telegramStars] = await Promise.all([
      prisma.creditPackage.findMany({ orderBy: { sortOrder: 'asc' } }),
      prisma.creditTariff.findMany({ orderBy: { sortOrder: 'asc' } }),
      prisma.creditOrder.findMany({
        include: { profile: { select: { id: true, publicName: true, user: { select: { email: true } } } } },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
      prisma.creditTransaction.findMany({
        include: { profile: { select: { id: true, publicName: true } } },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
      prisma.creditOrder.aggregate({
        where: { status: 'paid' },
        _sum: { amountCents: true, credits: true, starsAmount: true },
        _count: true,
      }),
      prisma.profile.aggregate({ _sum: { credits: true } }),
      TelegramStarsService.getInstance().getStatus(true),
    ])

    return reply.send({
      success: true,
      telegramStars,
      kpis: {
        totalRevenueCents: paidAgg._sum.amountCents ?? 0,
        totalStarsRevenue: paidAgg._sum.starsAmount ?? 0,
        totalCreditsSold: paidAgg._sum.credits ?? 0,
        totalOrders: paidAgg._count,
        circulatingCredits: creditsAgg._sum.credits ?? 0,
      },
      packages,
      tariffs,
      orders,
      transactions,
    })
  })

  /** POST /api/admin/velvet/packages */
  fastify.post('/packages', async (req, reply) => {
    const parsed = PackageBodySchema.safeParse(req.body)
    if (!parsed.success) return sendError(reply, 400, 'Invalid package payload')

    const d = parsed.data
    const slug = d.slug || d.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')
    const pkg = await prisma.creditPackage.create({
      data: {
        slug,
        name: d.name,
        credits: d.credits,
        priceCents: d.priceCents,
        starsPrice: d.starsPrice,
        originalPriceCents: d.originalPriceCents ?? null,
        discountPercent: d.discountPercent ?? null,
        badge: d.badge ?? null,
        isActive: d.isActive,
        sortOrder: d.sortOrder,
      },
    })
    return reply.code(201).send({ success: true, package: pkg })
  })

  /** PUT /api/admin/velvet/packages/:id */
  fastify.put('/packages/:id', async (req, reply) => {
    const params = IdParamsSchema.safeParse(req.params)
    const parsed = PackageBodySchema.safeParse(req.body)
    if (!params.success || !parsed.success) return sendError(reply, 400, 'Invalid package payload')

    const d = parsed.data
    const pkg = await prisma.creditPackage.update({
      where: { id: params.data.id },
      data: {
        name: d.name,
        credits: d.credits,
        priceCents: d.priceCents,
        starsPrice: d.starsPrice,
        originalPriceCents: d.originalPriceCents ?? null,
        discountPercent: d.discountPercent ?? null,
        badge: d.badge ?? null,
        isActive: d.isActive,
        sortOrder: d.sortOrder,
      },
    })
    return reply.send({ success: true, package: pkg })
  })

  /** PUT /api/admin/velvet/tariffs/:key */
  fastify.put('/tariffs/:key', async (req, reply) => {
    const params = KeyParamsSchema.safeParse(req.params)
    const parsed = TariffUpdateBodySchema.safeParse(req.body)
    if (!params.success || !parsed.success) return sendError(reply, 400, 'Invalid tariff payload')

    const d = parsed.data
    const tariff = await prisma.creditTariff.update({
      where: { key: params.data.key },
      data: {
        ...(d.label !== undefined && { label: d.label }),
        credits: d.credits,
        ...(d.unit !== undefined && { unit: d.unit }),
        ...(d.note !== undefined && { note: d.note }),
      },
    })
    return reply.send({ success: true, tariff })
  })

  /** GET /api/admin/velvet/mails — moderate/inspect user mails + DatingWheel broadcast config */
  fastify.get('/mails', async (_req, reply) => {
    const sender = await ensureDatingWheelSender(prisma)
    const [mails, config, profiles] = await Promise.all([
      prisma.mailMessage.findMany({
        include: {
          sender: { include: finderProfileInclude },
          recipient: { include: finderProfileInclude },
        },
        orderBy: { createdAt: 'desc' },
        take: 120,
      }),
      getBroadcastConfig(prisma),
      prisma.profile.findMany({
        where: { isActive: true, isOnboarded: true, id: { not: sender.id } },
        select: {
          id: true,
          publicName: true,
          profileKind: true,
          country: true,
          user: { select: { email: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: 300,
      }),
    ])

    return reply.send({
      success: true,
      officialSender: mapFinderProfile(sender),
      config,
      counts: {
        all: profiles.length,
        clients: profiles.filter((p) => p.profileKind !== 'model').length,
        models: profiles.filter((p) => p.profileKind === 'model').length,
      },
      recipients: profiles.map((p) => ({
        id: p.id,
        publicName: p.publicName || p.user.email || p.id,
        profileKind: p.profileKind,
        email: p.user.email,
        country: p.country,
      })),
      mails: mails.map((m) => ({
        id: m.id,
        subject: m.subject,
        body: m.body,
        isOfficial: m.isOfficial,
        campaignKey: m.campaignKey,
        buttons: parseMailButtons(m.buttonsJson),
        isUnlocked: m.isUnlocked,
        isRead: m.isRead,
        createdAt: m.createdAt,
        sender: mapFinderProfile(m.sender),
        recipient: mapFinderProfile(m.recipient),
      })),
    })
  })

  /** PUT /api/admin/velvet/broadcast-config — update DatingWheel auto-welcome settings */
  fastify.put('/broadcast-config', async (req, reply) => {
    const parsed = UpdateBroadcastConfigSchema.safeParse(req.body)
    if (!parsed.success) {
      return sendError(reply, 400, parsed.error.issues[0]?.message ?? 'Invalid broadcast config')
    }
    const config = await updateBroadcastConfig(prisma, parsed.data)
    await ensureDatingWheelSender(prisma)
    return reply.send({ success: true, config })
  })

  /** POST /api/admin/velvet/broadcasts/send — send official DatingWheel broadcast via Mail and/or Chat */
  fastify.post('/broadcasts/send', async (req, reply) => {
    const parsed = SendBroadcastSchema.safeParse(req.body)
    if (!parsed.success) {
      return sendError(reply, 400, parsed.error.issues[0]?.message ?? 'Invalid broadcast payload')
    }
    try {
      const summary = await sendOfficialBroadcast(prisma, parsed.data, fastify)
      return reply.send({ success: true, ...summary })
    } catch (err: any) {
      return sendError(reply, 400, err?.message || 'Failed to send broadcast')
    }
  })

  /** POST /api/admin/velvet/broadcasts/welcome-test — send welcome mail to current admin profile */
  fastify.post('/broadcasts/welcome-test', async (req, reply) => {
    await sendWelcomeMailToProfile(prisma, req.session.profileId, { fastify, forceResend: true })
    return reply.send({ success: true })
  })

  /** POST /api/admin/velvet/broadcasts/welcome-backfill — deliver welcome mail once to clients who missed it */
  fastify.post('/broadcasts/welcome-backfill', async (_req, reply) => {
    const clients = await prisma.profile.findMany({
      where: {
        isActive: true,
        isOnboarded: true,
        profileKind: 'client',
      },
      select: { id: true },
    })
    let sent = 0
    for (const c of clients) {
      const ok = await sendWelcomeMailToProfile(prisma, c.id, { fastify })
      if (ok) sent++
    }
    return reply.send({ success: true, sent, totalClients: clients.length })
  })

  /** GET /api/admin/velvet/earnings — statistics & payouts for verified agency/direct profiles */
  fastify.get('/earnings', async (req, reply) => {
    const sourceFilter = ((req.query as { source?: string }).source ?? 'all').toLowerCase()

    const verifiedRows = await prisma.profile.findMany({
      where: {
        profileKind: 'model',
        isVerified: true,
        ...(sourceFilter === 'agency' || sourceFilter === 'direct'
          ? { accountSource: sourceFilter }
          : {}),
      },
      include: {
        user: { select: { email: true } },
        profileImages: {
          include: { image: { select: { storagePath: true } } },
          take: 1,
        },
        earningsReceived: {
          select: {
            actionType: true,
            spentCredits: true,
            earnedCredits: true,
            createdAt: true,
          },
        },
      },
      orderBy: [{ earnedCredits: 'desc' }, { updatedAt: 'desc' }],
    })

    const recentLogs = await prisma.profileEarning.findMany({
      include: {
        profile: { select: { id: true, publicName: true, accountSource: true, agencyName: true } },
        payer: { select: { id: true, publicName: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 40,
    })

    let totalEarnedCredits = 0
    let totalSpentCredits = 0
    let agencyEarnedCredits = 0
    let directEarnedCredits = 0
    let agencyCount = 0
    let directCount = 0
    let freeAccountsCount = 0
    let totalActions = 0

    const profiles = verifiedRows.map((p) => {
      const firstImage = p.profileImages[0]?.image
      const urls = firstImage ? imageSvc.getImageUrls(firstImage) : []
      const thumbUrl = urls.find((u) => u.size === 'thumb')?.url ?? urls[0]?.url ?? ''

      let spentSum = 0
      let chatsCount = 0
      let mailsCount = 0
      let camCount = 0
      for (const e of p.earningsReceived) {
        spentSum += e.spentCredits
        if (e.actionType.startsWith('chat')) chatsCount++
        else if (e.actionType.startsWith('mail')) mailsCount++
        else if (e.actionType === 'camshare') camCount++
      }

      const actionsCount = p.earningsReceived.length
      totalEarnedCredits += p.earnedCredits
      totalSpentCredits += spentSum
      totalActions += actionsCount
      if (p.accountSource === 'agency') {
        agencyCount++
        agencyEarnedCredits += p.earnedCredits
      } else {
        directCount++
        directEarnedCredits += p.earnedCredits
      }
      if (p.isFreeAccount) freeAccountsCount++

      return {
        id: p.id,
        publicName: p.publicName,
        email: p.user.email,
        primaryPhotoUrl: thumbUrl,
        accountSource: p.accountSource,
        agencyName: p.agencyName,
        isFreeAccount: p.isFreeAccount,
        revenueSharePct: p.revenueSharePct,
        earnedCredits: p.earnedCredits,
        spentCredits: spentSum,
        actionsCount,
        chatsCount,
        mailsCount,
        camCount,
      }
    })

    return reply.send({
      success: true,
      kpis: {
        totalVerified: verifiedRows.length,
        totalEarnedCredits,
        totalSpentCredits,
        agencyEarnedCredits,
        directEarnedCredits,
        agencyCount,
        directCount,
        freeAccountsCount,
        totalActions,
      },
      profiles,
      recentLogs,
    })
  })

  /** GET /api/admin/velvet/banners — list ad banners, ordering, and frequency settings */
  fastify.get('/banners', async (_req, reply) => {
    const data = await bannerSvc.listAdminBanners()
    return reply.send({ success: true, ...data })
  })

  /** PUT /api/admin/velvet/banners/settings — update frequency (min 9 profiles per banner) */
  fastify.put('/banners/settings', async (req, reply) => {
    const body = BannerSettingsBodySchema.safeParse(req.body)
    if (!body.success) {
      return sendError(
        reply,
        400,
        `Частота должна быть не меньше ${MIN_BANNER_INTERVAL} анкет на 1 баннер`
      )
    }
    const intervalProfiles = await bannerSvc.updateIntervalProfiles(body.data.intervalProfiles)
    return reply.send({ success: true, settings: { intervalProfiles } })
  })

  /** PATCH /api/admin/velvet/banners/reorder — persist exact banner display order */
  fastify.patch('/banners/reorder', async (req, reply) => {
    const body = BannerReorderBodySchema.safeParse(req.body)
    if (!body.success) return sendError(reply, 400, 'Invalid banner order payload')
    const banners = await bannerSvc.reorderBanners(body.data.ids)
    return reply.send({ success: true, banners })
  })

  /** POST /api/admin/velvet/banners — create and upload an ad banner */
  fastify.post(
    '/banners',
    { bodyLimit: 15 * 1024 * 1024 },
    async (req, reply) => {
      const body = BannerCreateBodySchema.safeParse(req.body)
      if (!body.success) {
        return sendError(reply, 400, body.error.issues[0]?.message || 'Неверные данные баннера')
      }
      try {
        const banner = await bannerSvc.createBanner(body.data)
        return reply.code(201).send({ success: true, banner })
      } catch (err: any) {
        fastify.log.warn({ err }, 'Banner creation failed')
        return sendBannerMutationError(reply, err, 'Не удалось загрузить баннер')
      }
    }
  )

  /** PUT /api/admin/velvet/banners/:id — edit ad banner or replace image */
  fastify.put(
    '/banners/:id',
    { bodyLimit: 15 * 1024 * 1024 },
    async (req, reply) => {
      const params = IdParamsSchema.safeParse(req.params)
      const body = BannerUpdateBodySchema.safeParse(req.body)
      if (!params.success || !body.success) {
        return sendError(reply, 400, 'Неверные данные баннера')
      }
      try {
        const banner = await bannerSvc.updateBanner(params.data.id, body.data)
        if (!banner) return sendError(reply, 404, 'Баннер не найден')
        return reply.send({ success: true, banner })
      } catch (err: any) {
        fastify.log.warn({ err }, 'Banner update failed')
        return sendBannerMutationError(reply, err, 'Не удалось обновить баннер')
      }
    }
  )

  /** DELETE /api/admin/velvet/banners/:id — delete an ad banner and its image */
  fastify.delete('/banners/:id', async (req, reply) => {
    const params = IdParamsSchema.safeParse(req.params)
    if (!params.success) return sendError(reply, 400, 'Invalid id')
    const deleted = await bannerSvc.deleteBanner(params.data.id)
    if (!deleted) return sendError(reply, 404, 'Баннер не найден')
    return reply.send({ success: true })
  })
}

export default adminVelvetRoutes
