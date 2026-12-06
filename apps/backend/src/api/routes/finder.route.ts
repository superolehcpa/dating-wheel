import { FastifyPluginAsync } from 'fastify'
import { z } from 'zod'
import { Prisma } from '@prisma/client'
import { sendError } from '../helpers'
import { appConfig } from '@/lib/appconfig'
import { finderProfileInclude, mapFinderProfile } from '@/services/finder.mapper'
import { CreditsService, InsufficientCreditsError } from '@/services/credits.service'
import { MessageService } from '@/services/messaging.service'
import { AdBannerService } from '@/services/ad-banner.service'

const FinderQuerySchema = z.object({
  tab: z.enum(['all', 'favorites']).default('all'),
  interestedIn: z.enum(['men', 'women', 'everyone']).default('everyone'),
  ageMin: z.coerce.number().int().min(18).max(100).default(18),
  ageMax: z.coerce.number().int().min(18).max(100).default(100),
  country: z.string().trim().optional(),
  onlineOnly: z
    .union([z.boolean(), z.string()])
    .optional()
    .transform((v) => v === true || v === 'true'),
  withPhotoOnly: z
    .union([z.boolean(), z.string()])
    .optional()
    .transform((v) => v === undefined || v === true || v === 'true'),
  limit: z.coerce.number().int().min(1).max(100).default(48),
  offset: z.coerce.number().int().min(0).default(0),
})

const ProfileIdParamsSchema = z.object({
  profileId: z.string().min(1),
})

const ConversationIdParamsSchema = z.object({
  conversationId: z.string().min(1),
})

const UpdateMeExtendedSchema = z.object({
  publicName: z.string().trim().min(1).max(80).optional(),
  birthday: z.string().optional(),
  gender: z.string().optional(),
  country: z.string().trim().max(80).optional(),
  cityName: z.string().trim().max(120).optional(),
  bodyType: z.string().trim().max(80).optional(),
  relationship: z.string().optional(),
  work: z.string().trim().max(120).optional(),
  englishLevel: z.string().trim().max(80).optional(),
  languages: z.array(z.string().trim()).optional(),
  traits: z.array(z.string().trim()).optional(),
  hobbies: z.array(z.string().trim()).optional(),
  lookingFor: z.string().trim().max(120).optional(),
  prefAgeMin: z.coerce.number().int().min(18).max(100).optional(),
  prefAgeMax: z.coerce.number().int().min(18).max(100).optional(),
  personalityType: z.string().trim().max(80).optional(),
  bio: z.string().trim().max(2000).optional(),
})

const MEN_GENDERS = ['male', 'cis_man', 'trans_man', 'transmasculine']
const WOMEN_GENDERS = ['female', 'cis_woman', 'trans_woman', 'transfeminine']

/**
 * Finder, public profile view, favorites, extended self-editing, and chat-requests endpoints.
 */
const finderRoutes: FastifyPluginAsync = async (fastify) => {
  const prisma = fastify.prisma
  const bannerSvc = new AdBannerService(prisma)

  /** GET /api/finder — paginated profile cards matching All / Favorites & Filters */
  fastify.get('/', { onRequest: [fastify.authenticate] }, async (req, reply) => {
    const parsed = FinderQuerySchema.safeParse(req.query)
    if (!parsed.success) return sendError(reply, 400, 'Invalid filter parameters')

    const { tab, interestedIn, ageMin, ageMax, country, onlineOnly, withPhotoOnly, limit, offset } = parsed.data
    const myId = req.session.profileId

    const [hiddenRows, blockedRows, favRows, likedRows] = await Promise.all([
      prisma.hiddenProfile.findMany({ where: { fromId: myId }, select: { toId: true } }),
      prisma.profile.findUnique({
        where: { id: myId },
        select: {
          blockedProfiles: { select: { id: true } },
          blockedByProfiles: { select: { id: true } },
        },
      }),
      prisma.favoriteProfile.findMany({ where: { fromId: myId }, select: { toId: true } }),
      prisma.likedProfile.findMany({ where: { fromId: myId }, select: { toId: true } }),
    ])

    const excludedIds = new Set<string>([myId])
    if (appConfig.ADMIN_PROFILE_ID) excludedIds.add(appConfig.ADMIN_PROFILE_ID)
    hiddenRows.forEach((r) => excludedIds.add(r.toId))
    blockedRows?.blockedProfiles.forEach((r) => excludedIds.add(r.id))
    blockedRows?.blockedByProfiles.forEach((r) => excludedIds.add(r.id))

    const favSet = new Set(favRows.map((r) => r.toId))
    const likedSet = new Set(likedRows.map((r) => r.toId))

    const where: Prisma.ProfileWhereInput = {
      isActive: true,
      id: { notIn: Array.from(excludedIds) },
    }

    if (tab === 'favorites') {
      where.id = { in: Array.from(favSet), notIn: Array.from(excludedIds) }
    } else {
      where.profileKind = 'model'
    }

    if (interestedIn === 'men') {
      where.gender = { in: MEN_GENDERS as any }
    } else if (interestedIn === 'women') {
      where.gender = { in: WOMEN_GENDERS as any }
    }

    if (country && country.trim() !== '') {
      where.country = { equals: country.trim(), mode: 'insensitive' }
    }

    if (onlineOnly) {
      where.activitySummary = {
        lastSeenAt: { gte: new Date(Date.now() - 15 * 60 * 1000) },
      }
    }

    if (withPhotoOnly && tab !== 'favorites') {
      where.profileImages = { some: {} }
    }

    const now = new Date()
    const maxDob = new Date(Date.UTC(now.getUTCFullYear() - ageMin, now.getUTCMonth(), now.getUTCDate()))
    const minDob = new Date(Date.UTC(now.getUTCFullYear() - ageMax - 1, now.getUTCMonth(), now.getUTCDate()))
    if (ageMin > 18 || ageMax < 100) {
      where.birthday = { gte: minDob, lte: maxDob }
    }

    const [rows, total] = await Promise.all([
      prisma.profile.findMany({
        where,
        include: finderProfileInclude,
        orderBy: [{ isVerified: 'desc' }, { updatedAt: 'desc' }],
        take: limit,
        skip: offset,
      }),
      prisma.profile.count({ where }),
    ])

    const profiles = rows.map((p) =>
      mapFinderProfile(p, {
        isFavorited: favSet.has(p.id),
        isLiked: likedSet.has(p.id),
      })
    )

    return reply.send({ success: true, profiles, total })
  })

  /** GET /api/finder/countries — distinct countries for filter dropdown */
  fastify.get('/countries', { onRequest: [fastify.authenticate] }, async (_req, reply) => {
    const rows = await prisma.profile.findMany({
      where: { isActive: true, country: { not: '' } },
      distinct: ['country'],
      select: { country: true },
      orderBy: { country: 'asc' },
    })
    return reply.send({ success: true, countries: rows.map((r) => r.country) })
  })

  /** GET /api/finder/me — owner's complete VelvetDates profile */
  fastify.get('/me', { onRequest: [fastify.authenticate] }, async (req, reply) => {
    const me = await prisma.profile.findUnique({
      where: { id: req.session.profileId },
      include: {
        ...finderProfileInclude,
        user: {
          select: {
            email: true,
            isRegistrationConfirmed: true,
            roles: true,
            isAgency: true,
            agencyTitle: true,
          },
        },
      },
    })
    if (!me) return sendError(reply, 404, 'Profile not found')
    return reply.send({
      success: true,
      profile: {
        ...mapFinderProfile(me),
        profileKind: me.profileKind,
        canPurchaseCredits:
          me.profileKind === 'client' && !me.isVerified && !me.isFreeAccount && !me.user.isAgency,
        isAgency: me.user.isAgency,
        agencyTitle: me.user.agencyTitle,
        agencyOwnerId: me.agencyOwnerId,
        credits: me.credits,
        email: me.user.email,
        isEmailConfirmed: me.user.isRegistrationConfirmed,
        roles: me.user.roles,
        birthday: me.birthday ? me.birthday.toISOString().slice(0, 10) : null,
      },
    })
  })

  /** GET /api/finder/my-stats — personal model statistics & earnings breakdown (no admin required) */
  fastify.get('/my-stats', { onRequest: [fastify.authenticate] }, async (req, reply) => {
    const myId = req.session.profileId
    const [me, logs, likesCount, favoritesCount, dialogsCount] = await Promise.all([
      prisma.profile.findUnique({
        where: { id: myId },
        include: finderProfileInclude,
      }),
      prisma.profileEarning.findMany({
        where: { profileId: myId },
        include: {
          payer: {
            include: finderProfileInclude,
          },
        },
        orderBy: { createdAt: 'desc' },
        take: 60,
      }),
      prisma.likedProfile.count({ where: { toId: myId } }),
      prisma.favoriteProfile.count({ where: { toId: myId } }),
      prisma.conversation.count({
        where: {
          OR: [{ profileAId: myId }, { profileBId: myId }],
          status: 'ACCEPTED',
        },
      }),
    ])
    if (!me) return sendError(reply, 404, 'Profile not found')

    let totalSpentCredits = 0
    let totalActions = 0
    const breakdown = {
      chats: { count: 0, earnedCredits: 0, spentCredits: 0 },
      camshare: { count: 0, earnedCredits: 0, spentCredits: 0 },
      mails: { count: 0, earnedCredits: 0, spentCredits: 0 },
      other: { count: 0, earnedCredits: 0, spentCredits: 0 },
    }

    const dayBuckets = new Map<string, { date: string; label: string; earnedCredits: number; actionsCount: number }>()
    const dayFmt = new Intl.DateTimeFormat('en-US', { weekday: 'short' })
    for (let i = 6; i >= 0; i--) {
      const d = new Date(Date.now() - i * 86_400_000)
      const iso = d.toISOString().slice(0, 10)
      dayBuckets.set(iso, { date: iso, label: dayFmt.format(d), earnedCredits: 0, actionsCount: 0 })
    }

    for (const l of logs) {
      totalSpentCredits += l.spentCredits
      totalActions++

      if (l.actionType.startsWith('chat')) {
        breakdown.chats.count++
        breakdown.chats.earnedCredits += l.earnedCredits
        breakdown.chats.spentCredits += l.spentCredits
      } else if (l.actionType === 'camshare') {
        breakdown.camshare.count++
        breakdown.camshare.earnedCredits += l.earnedCredits
        breakdown.camshare.spentCredits += l.spentCredits
      } else if (l.actionType.startsWith('mail')) {
        breakdown.mails.count++
        breakdown.mails.earnedCredits += l.earnedCredits
        breakdown.mails.spentCredits += l.spentCredits
      } else {
        breakdown.other.count++
        breakdown.other.earnedCredits += l.earnedCredits
        breakdown.other.spentCredits += l.spentCredits
      }

      const dayKey = l.createdAt.toISOString().slice(0, 10)
      const bucket = dayBuckets.get(dayKey)
      if (bucket) {
        bucket.earnedCredits += l.earnedCredits
        bucket.actionsCount++
      }
    }

    const mapped = mapFinderProfile(me)
    return reply.send({
      success: true,
      profile: {
        id: mapped.id,
        publicName: mapped.publicName,
        cityName: mapped.cityName,
        country: mapped.country,
        primaryPhotoUrl: mapped.primaryPhotoUrl,
        isVerified: me.isVerified,
        isFreeAccount: me.isFreeAccount,
        accountSource: me.accountSource,
        agencyName: me.agencyName,
        revenueSharePct: me.revenueSharePct,
        earnedCredits: me.earnedCredits,
      },
      summary: {
        earnedCredits: me.earnedCredits,
        estimatedUsd: Number(((me.earnedCredits * 0.2)).toFixed(2)),
        totalSpentCredits,
        totalActions,
        revenueSharePct: me.revenueSharePct,
        likesReceived: likesCount,
        favoritesReceived: favoritesCount,
        activeChats: dialogsCount,
      },
      breakdown,
      dailySeries: Array.from(dayBuckets.values()),
      recentLogs: logs.slice(0, 25).map((l) => ({
        id: l.id,
        actionType: l.actionType,
        spentCredits: l.spentCredits,
        sharePct: l.sharePct,
        earnedCredits: l.earnedCredits,
        description: l.description,
        createdAt: l.createdAt,
        payer: {
          id: l.payer.id,
          publicName: l.payer.publicName,
          primaryPhotoUrl: mapFinderProfile(l.payer).primaryPhotoUrl,
        },
      })),
    })
  })

  /** PATCH /api/finder/me — update extended profile fields */
  fastify.patch('/me', { onRequest: [fastify.authenticate] }, async (req, reply) => {
    const parsed = UpdateMeExtendedSchema.safeParse(req.body)
    if (!parsed.success) return sendError(reply, 400, 'Invalid profile payload')

    const d = parsed.data
    const myId = req.session.profileId

    await prisma.$transaction(async (tx) => {
      const updateData: Prisma.ProfileUpdateInput = {}
      if (d.publicName !== undefined) updateData.publicName = d.publicName
      if (d.birthday !== undefined && d.birthday) updateData.birthday = new Date(d.birthday)
      if (d.gender !== undefined) updateData.gender = d.gender as any
      if (d.country !== undefined) updateData.country = d.country
      if (d.cityName !== undefined) updateData.cityName = d.cityName
      if (d.bodyType !== undefined) updateData.bodyType = d.bodyType
      if (d.relationship !== undefined) updateData.relationship = d.relationship as any
      if (d.work !== undefined) updateData.work = d.work
      if (d.englishLevel !== undefined) updateData.englishLevel = d.englishLevel
      if (d.languages !== undefined) updateData.languages = d.languages
      if (d.traits !== undefined) updateData.traits = d.traits
      if (d.hobbies !== undefined) updateData.hobbies = d.hobbies
      if (d.lookingFor !== undefined) updateData.lookingFor = d.lookingFor
      if (d.prefAgeMin !== undefined) updateData.prefAgeMin = d.prefAgeMin
      if (d.prefAgeMax !== undefined) updateData.prefAgeMax = d.prefAgeMax
      if (d.personalityType !== undefined) updateData.personalityType = d.personalityType
      updateData.isActive = true
      updateData.isOnboarded = true
      updateData.isSocialActive = true
      updateData.isDatingActive = true

      await tx.profile.update({ where: { id: myId }, data: updateData })

      if (d.bio !== undefined) {
        await tx.localizedProfileField.upsert({
          where: { profileId_field_locale: { profileId: myId, field: 'introDating', locale: 'en' } },
          create: { profileId: myId, field: 'introDating', locale: 'en', value: d.bio },
          update: { value: d.bio },
        })
      }
    })

    const updated = await prisma.profile.findUniqueOrThrow({
      where: { id: myId },
      include: {
        ...finderProfileInclude,
        user: { select: { email: true, isRegistrationConfirmed: true, roles: true } },
      },
    })

    return reply.send({
      success: true,
      profile: {
        ...mapFinderProfile(updated),
        credits: updated.credits,
        email: updated.user.email,
        isEmailConfirmed: updated.user.isRegistrationConfirmed,
        roles: updated.user.roles,
        birthday: updated.birthday ? updated.birthday.toISOString().slice(0, 10) : null,
      },
    })
  })

  /** POST /api/finder/me/verify — disabled for non-admins; verification is admin-only */
  fastify.post('/me/verify', { onRequest: [fastify.authenticate] }, async (_req, reply) => {
    return sendError(reply, 403, 'Profile verification is managed exclusively by administrators.')
  })

  /** GET /api/finder/user/:profileId — public profile view */
  fastify.get('/user/:profileId', { onRequest: [fastify.authenticate] }, async (req, reply) => {
    const params = ProfileIdParamsSchema.safeParse(req.params)
    if (!params.success) return sendError(reply, 400, 'Invalid profileId')

    const myId = req.session.profileId
    const targetId = params.data.profileId

    const [profile, fav, like, hidden, me] = await Promise.all([
      prisma.profile.findUnique({ where: { id: targetId }, include: finderProfileInclude }),
      prisma.favoriteProfile.findUnique({ where: { fromId_toId: { fromId: myId, toId: targetId } } }),
      prisma.likedProfile.findUnique({ where: { fromId_toId: { fromId: myId, toId: targetId } } }),
      prisma.hiddenProfile.findUnique({ where: { fromId_toId: { fromId: myId, toId: targetId } } }),
      prisma.profile.findUnique({
        where: { id: myId },
        select: { blockedProfiles: { where: { id: targetId }, select: { id: true } } },
      }),
    ])

    if (!profile) return sendError(reply, 404, 'Profile not found')

    return reply.send({
      success: true,
      profile: mapFinderProfile(profile, {
        isFavorited: Boolean(fav),
        isLiked: Boolean(like),
        isHidden: Boolean(hidden),
        isBlocked: (me?.blockedProfiles.length ?? 0) > 0,
      }),
    })
  })

  /** POST /api/finder/favorite/:profileId */
  fastify.post('/favorite/:profileId', { onRequest: [fastify.authenticate] }, async (req, reply) => {
    const params = ProfileIdParamsSchema.safeParse(req.params)
    if (!params.success) return sendError(reply, 400, 'Invalid profileId')
    const myId = req.session.profileId
    const toId = params.data.profileId
    if (myId === toId) return sendError(reply, 400, 'Cannot favorite yourself')

    await prisma.favoriteProfile.upsert({
      where: { fromId_toId: { fromId: myId, toId } },
      create: { fromId: myId, toId },
      update: {},
    })
    return reply.send({ success: true, isFavorited: true })
  })

  /** DELETE /api/finder/favorite/:profileId */
  fastify.delete('/favorite/:profileId', { onRequest: [fastify.authenticate] }, async (req, reply) => {
    const params = ProfileIdParamsSchema.safeParse(req.params)
    if (!params.success) return sendError(reply, 400, 'Invalid profileId')
    await prisma.favoriteProfile.deleteMany({
      where: { fromId: req.session.profileId, toId: params.data.profileId },
    })
    return reply.send({ success: true, isFavorited: false })
  })

  /** GET /api/finder/blocked-and-hidden — list blocked and hidden users */
  fastify.get('/blocked-and-hidden', { onRequest: [fastify.authenticate] }, async (req, reply) => {
    const myId = req.session.profileId
    const [hidden, blocked] = await Promise.all([
      prisma.hiddenProfile.findMany({
        where: { fromId: myId },
        include: { to: { include: finderProfileInclude } },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.profile.findUnique({
        where: { id: myId },
        select: { blockedProfiles: { include: finderProfileInclude } },
      }),
    ])

    return reply.send({
      success: true,
      hidden: hidden.map((h) => mapFinderProfile(h.to, { isHidden: true })),
      blocked: (blocked?.blockedProfiles ?? []).map((b) => mapFinderProfile(b, { isBlocked: true })),
    })
  })

  /** POST/DELETE /api/finder/hide/:profileId & /block/:profileId */
  fastify.post('/hide/:profileId', { onRequest: [fastify.authenticate] }, async (req, reply) => {
    const params = ProfileIdParamsSchema.safeParse(req.params)
    if (!params.success) return sendError(reply, 400, 'Invalid profileId')
    await prisma.hiddenProfile.upsert({
      where: { fromId_toId: { fromId: req.session.profileId, toId: params.data.profileId } },
      create: { fromId: req.session.profileId, toId: params.data.profileId },
      update: {},
    })
    return reply.send({ success: true })
  })

  fastify.delete('/hide/:profileId', { onRequest: [fastify.authenticate] }, async (req, reply) => {
    const params = ProfileIdParamsSchema.safeParse(req.params)
    if (!params.success) return sendError(reply, 400, 'Invalid profileId')
    await prisma.hiddenProfile.deleteMany({
      where: { fromId: req.session.profileId, toId: params.data.profileId },
    })
    return reply.send({ success: true })
  })

  /** GET /api/finder/chat-requests — incoming INITIATED conversations waiting for reply */
  fastify.get('/chat-requests', { onRequest: [fastify.authenticate] }, async (req, reply) => {
    const myId = req.session.profileId
    const convos = await prisma.conversation.findMany({
      where: {
        status: { in: ['INITIATED', 'PENDING'] },
        initiatorProfileId: { not: myId },
        OR: [{ profileAId: myId }, { profileBId: myId }],
      },
      include: {
        profileA: { include: finderProfileInclude },
        profileB: { include: finderProfileInclude },
        messages: { orderBy: { createdAt: 'desc' }, take: 1 },
      },
      orderBy: { updatedAt: 'desc' },
      take: 20,
    })

    const requests = convos
      .map((c) => {
        const partner = c.profileAId === myId ? c.profileB : c.profileA
        if (!partner) return null
        if (appConfig.ADMIN_PROFILE_ID && partner.id === appConfig.ADMIN_PROFILE_ID) return null
        return {
          conversationId: c.id,
          profile: mapFinderProfile(partner),
          lastMessage: c.messages[0]?.content ?? '',
          createdAt: (c.messages[0]?.createdAt ?? c.updatedAt).toISOString(),
        }
      })
      .filter(Boolean)

    return reply.send({ success: true, requests })
  })

  /** POST /api/finder/chat-requests/:conversationId/accept */
  fastify.post(
    '/chat-requests/:conversationId/accept',
    { onRequest: [fastify.authenticate] },
    async (req, reply) => {
      const params = ConversationIdParamsSchema.safeParse(req.params)
      if (!params.success) return sendError(reply, 400, 'Invalid conversationId')
      const msgSvc = MessageService.getInstance()
      await msgSvc.acceptConversationOnReply(prisma as any, params.data.conversationId)
      return reply.send({ success: true })
    }
  )

  /** POST /api/finder/chat-requests/:conversationId/decline */
  fastify.post(
    '/chat-requests/:conversationId/decline',
    { onRequest: [fastify.authenticate] },
    async (req, reply) => {
      const params = ConversationIdParamsSchema.safeParse(req.params)
      if (!params.success) return sendError(reply, 400, 'Invalid conversationId')
      await prisma.conversation.update({
        where: { id: params.data.conversationId },
        data: { status: 'DISCARDED' },
      })
      return reply.send({ success: true })
    }
  )

  /** GET /api/finder/dashboard-stats — quick counters for the Finder "At the moment you have" tile */
  fastify.get('/dashboard-stats', { onRequest: [fastify.authenticate] }, async (req, reply) => {
    const myId = req.session.profileId
    const onlineCutoff = new Date(Date.now() - 15 * 60 * 1000)
    const excluded = [myId, ...(appConfig.ADMIN_PROFILE_ID ? [appConfig.ADMIN_PROFILE_ID] : [])]

    const [unreadMails, onlineCount, favoritesCount, ordersCount, meProfile] = await Promise.all([
      prisma.mailMessage.count({
        where: { recipientId: myId, isRead: false },
      }),
      prisma.profile.count({
        where: {
          isActive: true,
          id: { notIn: excluded },
          profileImages: { some: {} },
          activitySummary: { lastSeenAt: { gte: onlineCutoff } },
        },
      }),
      prisma.favoriteProfile.count({ where: { fromId: myId } }),
      prisma.creditOrder.count({ where: { profileId: myId } }),
      prisma.profile.findUnique({ where: { id: myId }, select: { credits: true } }),
    ])

    return reply.send({
      success: true,
      stats: {
        unreadMails,
        onlineCount,
        favoritesCount,
        ordersCount,
        credits: meProfile?.credits ?? 0,
      },
    })
  })

  /** GET /api/finder/live-invites — right-sidebar live chat & CamShare invites */
  fastify.get('/live-invites', { onRequest: [fastify.authenticate] }, async (req, reply) => {
    const myId = req.session.profileId
    const [hiddenRows, convos, onlineProfiles] = await Promise.all([
      prisma.hiddenProfile.findMany({ where: { fromId: myId }, select: { toId: true } }),
      prisma.conversation.findMany({
        where: {
          status: { in: ['INITIATED', 'PENDING'] },
          initiatorProfileId: { not: myId },
          OR: [{ profileAId: myId }, { profileBId: myId }],
        },
        include: {
          profileA: { include: finderProfileInclude },
          profileB: { include: finderProfileInclude },
          messages: { orderBy: { createdAt: 'desc' }, take: 1 },
        },
        orderBy: { updatedAt: 'desc' },
        take: 4,
      }),
      prisma.profile.findMany({
        where: {
          isActive: true,
          profileKind: 'model',
          id: { notIn: [myId, ...(appConfig.ADMIN_PROFILE_ID ? [appConfig.ADMIN_PROFILE_ID] : [])] },
          profileImages: { some: {} },
        },
        include: finderProfileInclude,
        orderBy: [{ isVerified: 'desc' }, { updatedAt: 'desc' }],
        take: 6,
      }),
    ])

    const hiddenSet = new Set(hiddenRows.map((h) => h.toId))
    const seenProfileIds = new Set<string>()
    const invites: {
      inviteId: string
      mode: 'chat' | 'wave'
      conversationId?: string
      profile: ReturnType<typeof mapFinderProfile>
      message: string
      rateLabel: string
    }[] = []

    for (const c of convos) {
      const partner = c.profileAId === myId ? c.profileB : c.profileA
      if (!partner || hiddenSet.has(partner.id) || seenProfileIds.has(partner.id)) continue
      if (appConfig.ADMIN_PROFILE_ID && partner.id === appConfig.ADMIN_PROFILE_ID) continue
      seenProfileIds.add(partner.id)
      invites.push({
        inviteId: `conv-${c.id}`,
        mode: 'chat',
        conversationId: c.id,
        profile: mapFinderProfile(partner),
        message:
          c.messages[0]?.content ||
          'Hey! Just saw your profile — would love to chat right now.',
        rateLabel: '2 credits per minute or 30 cr with video.',
      })
    }

    const sampleHooks = [
      'Always up for cozy coffee talks or spontaneous weekend flights. Where are you based? ✨',
      'What is the best hidden spot in your city that tourists never find?',
      'Send a friendly Wave to say hello right now! 👋',
      'Tell me what soundtrack fits your week right now 🎧',
    ]

    for (let i = 0; i < onlineProfiles.length && invites.length < 4; i++) {
      const prof = onlineProfiles[i]!
      if (hiddenSet.has(prof.id) || seenProfileIds.has(prof.id)) continue
      seenProfileIds.add(prof.id)
      const isWave = invites.length === 0 || invites.length === 3
      invites.push({
        inviteId: `live-${prof.id}`,
        mode: isWave ? 'wave' : 'chat',
        profile: mapFinderProfile(prof),
        message: sampleHooks[i % sampleHooks.length]!,
        rateLabel: isWave
          ? 'Free Wave · instant hello'
          : '2 credits per minute or 30 cr with media.',
      })
    }

    return reply.send({ success: true, invites })
  })

  /** POST /api/finder/camshare/:profileId/charge — charges 1 minute (6 cr) for CamShare unless free account */
  fastify.post(
    '/camshare/:profileId/charge',
    { onRequest: [fastify.authenticate] },
    async (req, reply) => {
      const params = ProfileIdParamsSchema.safeParse(req.params)
      if (!params.success) return sendError(reply, 400, 'Invalid profileId')
      const myId = req.session.profileId
      const partnerId = params.data.profileId
      if (myId === partnerId) return sendError(reply, 400, 'Invalid partner')

      try {
        const creditsSvc = CreditsService.getInstance()
        const res = await creditsSvc.chargeForPartnerInteraction({
          payerId: myId,
          partnerId,
          overrideCost: 6,
          actionType: 'camshare',
          description: 'Live CamRoom video session (1 min)',
        })
        return reply.send({
          success: true,
          balance: res.balance,
          charged: res.charged,
          earned: res.earned,
          isFree: res.isFree,
        })
      } catch (err) {
        if (err instanceof InsufficientCreditsError) {
          return reply.code(402).send({
            success: false,
            code: 'INSUFFICIENT_CREDITS',
            required: err.required,
            balance: err.balance,
            message: err.message,
          })
        }
        return sendError(reply, 500, 'Failed to charge CamShare session')
      }
    }
  )

  /** GET /api/finder/banners — active ad banners in admin order + interval (>= 9) */
  fastify.get('/banners', { onRequest: [fastify.authenticate] }, async (_req, reply) => {
    const data = await bannerSvc.listPublicBanners()
    return reply.send({ success: true, ...data })
  })

  /** POST /api/finder/banners/:profileId/click — increments click counter when a user clicks an ad card */
  fastify.post(
    '/banners/:profileId/click',
    { onRequest: [fastify.authenticate] },
    async (req, reply) => {
      const params = ProfileIdParamsSchema.safeParse(req.params)
      if (!params.success) return sendError(reply, 400, 'Invalid banner id')
      await bannerSvc.recordClick(params.data.profileId)
      return reply.send({ success: true })
    }
  )
}

export default finderRoutes
