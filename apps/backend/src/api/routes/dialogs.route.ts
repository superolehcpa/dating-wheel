import { FastifyPluginAsync } from 'fastify'
import { z } from 'zod'
import { sendError } from '../helpers'
import { MessageService, messageWithSenderInclude } from '@/services/messaging.service'
import { mapMessageToDTO } from '../mappers/messaging.mappers'
import { broadcastNewMessage } from '@/services/messageBroadcast'
import { CreditsService, InsufficientCreditsError } from '@/services/credits.service'
import { finderProfileInclude, mapFinderProfile } from '@/services/finder.mapper'
import { appConfig } from '@/lib/appconfig'

const PartnerParamsSchema = z.object({
  profileId: z.string().min(1),
})

const SendDialogMessageSchema = z.object({
  content: z.string().trim().max(1000).default(''),
  kind: z.enum(['text', 'sticker', 'photo']).default('text'),
  stickerId: z.string().optional(),
  imageIds: z.array(z.string()).max(4).optional(),
})

/**
 * VelvetDates 3-column chat & dialogs API (/api/dialogs) with credit tariffs and WS broadcast.
 */
const dialogsRoutes: FastifyPluginAsync = async (fastify) => {
  const prisma = fastify.prisma
  const msgSvc = MessageService.getInstance()
  const creditsSvc = CreditsService.getInstance()

  /** GET /api/dialogs — conversation list with partner summary and search */
  fastify.get('/', { onRequest: [fastify.authenticate] }, async (req, reply) => {
    const myId = req.session.profileId
    const search = ((req.query as { search?: string }).search ?? '').trim().toLowerCase()

    const convos = await prisma.conversation.findMany({
      where: {
        status: { in: ['INITIATED', 'ACCEPTED', 'ARCHIVED'] },
        OR: [{ profileAId: myId }, { profileBId: myId }],
      },
      include: {
        profileA: { include: finderProfileInclude },
        profileB: { include: finderProfileInclude },
        participants: { where: { profileId: myId }, select: { lastReadAt: true } },
        messages: { orderBy: { createdAt: 'desc' }, take: 1 },
      },
      orderBy: { updatedAt: 'desc' },
    })

    const dialogs = convos
      .map((c) => {
        const partner = c.profileAId === myId ? c.profileB : c.profileA
        if (!partner) return null
        if (search && !partner.publicName.toLowerCase().includes(search)) return null
        const lastMsg = c.messages[0]
        const myLastRead = c.participants[0]?.lastReadAt
        const unread =
          Boolean(lastMsg) &&
          lastMsg.senderId !== myId &&
          (!myLastRead || lastMsg.createdAt > myLastRead)
        return {
          conversationId: c.id,
          partner: mapFinderProfile(partner),
          lastMessage: lastMsg
            ? {
                content: lastMsg.content,
                messageType: lastMsg.messageType,
                createdAt: lastMsg.createdAt.toISOString(),
                isMine: lastMsg.senderId === myId,
              }
            : null,
          unread,
          updatedAt: c.updatedAt.toISOString(),
        }
      })
      .filter(Boolean)

    return reply.send({ success: true, dialogs })
  })

  /** GET /api/dialogs/:profileId — partner profile, message thread, and chat tariffs */
  fastify.get('/:profileId', { onRequest: [fastify.authenticate] }, async (req, reply) => {
    const params = PartnerParamsSchema.safeParse(req.params)
    if (!params.success) return sendError(reply, 400, 'Invalid profileId')

    await creditsSvc.ensureDefaultCatalog()
    const myId = req.session.profileId
    const partnerId = params.data.profileId

    const [partner, fav, like, convo, tariffs, balance] = await Promise.all([
      prisma.profile.findUnique({ where: { id: partnerId }, include: finderProfileInclude }),
      prisma.favoriteProfile.findUnique({ where: { fromId_toId: { fromId: myId, toId: partnerId } } }),
      prisma.likedProfile.findUnique({ where: { fromId_toId: { fromId: myId, toId: partnerId } } }),
      prisma.conversation.findFirst({
        where: {
          status: { not: 'DISCARDED' },
          OR: [
            { profileAId: myId, profileBId: partnerId },
            { profileAId: partnerId, profileBId: myId },
          ],
        },
        include: {
          messages: {
            orderBy: { createdAt: 'asc' },
            include: messageWithSenderInclude,
          },
        },
      }),
      prisma.creditTariff.findMany({
        where: { category: 'chats' },
        orderBy: { sortOrder: 'asc' },
      }),
      creditsSvc.getBalance(myId),
    ])

    if (!partner) return sendError(reply, 404, 'Profile not found')

    if (convo) {
      await prisma.conversationParticipant.updateMany({
        where: { conversationId: convo.id, profileId: myId },
        data: { lastReadAt: new Date() },
      })
    }

    const mappedMessages = (convo?.messages ?? []).map((m) => ({
      ...mapMessageToDTO(m as any, myId),
      createdAt: m.createdAt.toISOString(),
    }))

    return reply.send({
      success: true,
      conversationId: convo?.id ?? null,
      partner: mapFinderProfile(partner, {
        isFavorited: Boolean(fav),
        isLiked: Boolean(like),
      }),
      messages: mappedMessages,
      balance,
      tariffs,
    })
  })

  /** POST /api/dialogs/:profileId/send — send text/sticker/photo and deduct credits */
  fastify.post('/:profileId/send', { onRequest: [fastify.authenticate] }, async (req, reply) => {
    const params = PartnerParamsSchema.safeParse(req.params)
    const body = SendDialogMessageSchema.safeParse(req.body)
    if (!params.success || !body.success) return sendError(reply, 400, 'Invalid payload')

    const myId = req.session.profileId
    const partnerId = params.data.profileId
    if (myId === partnerId) return sendError(reply, 400, 'Cannot message yourself')

    const { content, kind, stickerId, imageIds = [] } = body.data
    const textContent = kind === 'sticker' ? `[sticker:${stickerId || 'heart'}]` : content
    if (!textContent && imageIds.length === 0) {
      return sendError(reply, 400, 'Message cannot be empty')
    }

    const tariffKey =
      kind === 'photo' || imageIds.length > 0
        ? 'chat_photo_send'
        : kind === 'sticker'
          ? 'chat_sticker'
          : 'chat_message'

    try {
      const result = await prisma.$transaction(async (tx) => {
        const { balance, charged } = await creditsSvc.chargeForPartnerInteraction({
          payerId: myId,
          partnerId,
          tariffKey,
          actionType: `chat_${kind}`,
          description: `Chat ${kind} message`,
          txClient: tx,
        })

        const { convo } = await msgSvc.resolveConversation(tx, myId, partnerId)
        if (convo.status === 'BLOCKED') {
          throw new Error('BLOCKED')
        }
        if (convo.status === 'INITIATED' && convo.initiatorProfileId !== myId) {
          await msgSvc.acceptConversationOnReply(tx, convo.id)
        }

        const sendRes = await msgSvc.sendMessage(
          tx,
          convo.id,
          myId,
          textContent || '📷 Photo',
          'text/plain',
          undefined,
          imageIds.length > 0 ? imageIds : undefined
        )

        await tx.conversationParticipant.updateMany({
          where: { conversationId: convo.id, profileId: myId },
          data: { lastReadAt: new Date() },
        })

        return { convoId: convo.id, message: sendRes.message, balance, charged }
      })

      const messageForPartner = mapMessageToDTO(result.message as any, partnerId)
      const messageForMe = mapMessageToDTO(result.message as any, myId)

      await broadcastNewMessage(fastify, partnerId, messageForPartner).catch(() => {})

      return reply.send({
        success: true,
        conversationId: result.convoId,
        message: messageForMe,
        balance: result.balance,
        charged: result.charged,
      })
    } catch (err: any) {
      if (err instanceof InsufficientCreditsError) {
        return reply.code(402).send({
          success: false,
          code: 'INSUFFICIENT_CREDITS',
          required: err.required,
          balance: err.balance,
          message: err.message,
        })
      }
      if (err?.message === 'BLOCKED') {
        return sendError(reply, 403, 'Conversation is blocked')
      }
      fastify.log.error(err)
      return sendError(reply, 500, 'Failed to send message')
    }
  })
}

export default dialogsRoutes
