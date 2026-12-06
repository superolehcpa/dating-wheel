import { FastifyPluginAsync } from 'fastify'
import { z } from 'zod'
import { sendError } from '../helpers'
import { CreditsService, InsufficientCreditsError } from '@/services/credits.service'
import { finderProfileInclude, mapFinderProfile } from '@/services/finder.mapper'
import { ImageService } from '@/services/image.service'
import { claimSocialMailBonus, parseMailButtons, recordSocialClick } from '@/services/system-broadcast.service'

const MailListQuerySchema = z.object({
  box: z.enum(['all', 'inbox', 'outbox']).default('all'),
  partnerId: z.string().optional(),
})

const SendMailSchema = z.object({
  recipientId: z.string().min(1),
  subject: z.string().trim().min(1).max(200),
  body: z.string().trim().min(1).max(10000),
  imageIds: z.array(z.string()).max(5).optional(),
})

const SocialClickBodySchema = z.object({
  campaignKey: z.string().trim().min(1).max(80),
  buttonId: z.string().trim().min(1).max(40),
  mailId: z.string().trim().optional(),
})

const ClaimBonusBodySchema = z.object({
  campaignKey: z.string().trim().min(1).max(80),
  mailId: z.string().trim().optional(),
})

const MailIdParamsSchema = z.object({
  id: z.string().min(1),
})

/**
 * Long-form Mails endpoints (/mails) with credit charging and unlock-to-read support.
 */
const mailsRoutes: FastifyPluginAsync = async (fastify) => {
  const prisma = fastify.prisma
  const creditsSvc = CreditsService.getInstance()
  const imgSvc = ImageService.getInstance()

  /** GET /api/mails?box=all|inbox|outbox */
  fastify.get('/', { onRequest: [fastify.authenticate] }, async (req, reply) => {
    const parsed = MailListQuerySchema.safeParse(req.query)
    if (!parsed.success) return sendError(reply, 400, 'Invalid query parameters')

    await creditsSvc.ensureDefaultCatalog()
    const myId = req.session.profileId
    const { box, partnerId } = parsed.data

    const where: any =
      box === 'inbox'
        ? { recipientId: myId }
        : box === 'outbox'
          ? { senderId: myId }
          : { OR: [{ senderId: myId }, { recipientId: myId }] }

    if (partnerId) {
      where.AND = [{ OR: [{ senderId: partnerId }, { recipientId: partnerId }] }]
    }

    const [rows, bonusClaims, unlockCost, sendCost, photoCost, balance] = await Promise.all([
      prisma.mailMessage.findMany({
        where,
        include: {
          sender: { include: finderProfileInclude },
          recipient: { include: finderProfileInclude },
        },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.mailBonusClaim.findMany({ where: { profileId: myId } }),
      creditsSvc.getTariffCost('mail_read_followup', 20),
      creditsSvc.getTariffCost('mail_send', 10),
      creditsSvc.getTariffCost('mail_photo_send', 30),
      creditsSvc.getBalance(myId),
    ])

    const claimsByCampaign = new Map(bonusClaims.map((c) => [c.campaignKey, c]))

    const mails = rows.map((m) => {
      const isMine = m.senderId === myId
      const accessible = isMine || m.isUnlocked || m.isOfficial
      const claim = m.campaignKey ? claimsByCampaign.get(m.campaignKey) : undefined
      return {
        id: m.id,
        isMine,
        isOfficial: m.isOfficial,
        campaignKey: m.campaignKey,
        buttons: accessible ? parseMailButtons(m.buttonsJson) : [],
        bonusState: m.campaignKey
          ? {
              clickedKeys: claim?.clickedKeys ?? [],
              claimed: Boolean(claim?.claimedAt),
              claimedCredits: claim?.credits ?? 0,
            }
          : null,
        subject: m.subject,
        body: accessible ? m.body : `${m.body.slice(0, 90)}${m.body.length > 90 ? '...' : ''}`,
        isUnlocked: accessible,
        isRead: m.isRead,
        unlockCost: accessible ? 0 : unlockCost,
        imageUrls: accessible ? m.imagePaths : [],
        imageCount: m.imagePaths.length,
        createdAt: m.createdAt.toISOString(),
        sender: mapFinderProfile(m.sender),
        recipient: mapFinderProfile(m.recipient),
        partner: mapFinderProfile(isMine ? m.recipient : m.sender),
      }
    })

    return reply.send({
      success: true,
      mails,
      bonusStates: Object.fromEntries(
        bonusClaims.map((c) => [
          c.campaignKey,
          { clickedKeys: c.clickedKeys, claimed: Boolean(c.claimedAt), claimedCredits: c.credits },
        ])
      ),
      balance,
      tariffs: { sendCost, unlockCost, photoCost },
    })
  })

  /** GET /api/mails/bonus-states — per-campaign click/claim state for cards rendered in Mails or Chat */
  fastify.get('/bonus-states', { onRequest: [fastify.authenticate] }, async (req, reply) => {
    const claims = await prisma.mailBonusClaim.findMany({ where: { profileId: req.session.profileId } })
    return reply.send({
      success: true,
      bonusStates: Object.fromEntries(
        claims.map((c) => [
          c.campaignKey,
          { clickedKeys: c.clickedKeys, claimed: Boolean(c.claimedAt), claimedCredits: c.credits },
        ])
      ),
    })
  })

  /** POST /api/mails/mark-read — marks unlocked inbox mails read */
  fastify.post('/mark-read', { onRequest: [fastify.authenticate] }, async (req, reply) => {
    await prisma.mailMessage.updateMany({
      where: {
        recipientId: req.session.profileId,
        isRead: false,
        OR: [{ isUnlocked: true }, { isOfficial: true }],
      },
      data: { isRead: true },
    })
    return reply.send({ success: true })
  })

  /** POST /api/mails/social-click — records click on a DatingWheel action link button (Telegram / X) */
  fastify.post('/social-click', { onRequest: [fastify.authenticate] }, async (req, reply) => {
    const parsed = SocialClickBodySchema.safeParse(req.body)
    if (!parsed.success) return sendError(reply, 400, 'Invalid social click payload')
    const bonusState = await recordSocialClick(
      prisma,
      req.session.profileId,
      parsed.data.campaignKey,
      parsed.data.buttonId,
      parsed.data.mailId
    )
    return reply.send({ success: true, bonusState })
  })

  /** POST /api/mails/claim-bonus — grants bonus credits once required social buttons are visited */
  fastify.post('/claim-bonus', { onRequest: [fastify.authenticate] }, async (req, reply) => {
    const parsed = ClaimBonusBodySchema.safeParse(req.body)
    if (!parsed.success) return sendError(reply, 400, 'Invalid claim payload')
    const res = await claimSocialMailBonus(
      prisma,
      req.session.profileId,
      parsed.data.campaignKey,
      parsed.data.mailId
    )
    if (!res.success) {
      return reply.code(400).send(res)
    }
    return reply.send(res)
  })

  /** POST /api/mails — send a letter and charge credits */
  fastify.post('/', { onRequest: [fastify.authenticate] }, async (req, reply) => {
    const parsed = SendMailSchema.safeParse(req.body)
    if (!parsed.success) return sendError(reply, 400, 'Invalid mail payload')

    const myId = req.session.profileId
    const { recipientId, subject, body, imageIds = [] } = parsed.data
    if (myId === recipientId) return sendError(reply, 400, 'Cannot send mail to yourself')

    const recipient = await prisma.profile.findUnique({ where: { id: recipientId }, select: { id: true } })
    if (!recipient) return sendError(reply, 404, 'Recipient not found')

    let imageUrls: string[] = []
    if (imageIds.length > 0) {
      const images = await prisma.image.findMany({
        where: { id: { in: imageIds }, ownerProfileId: myId },
        select: { storagePath: true },
      })
      imageUrls = images.map((img) => {
        const urls = imgSvc.getImageUrls(img)
        return urls.find((u) => u.size === 'profile')?.url ?? urls[0]?.url ?? ''
      }).filter(Boolean)
    }

    try {
      const result = await prisma.$transaction(async (tx) => {
        const sendCost = await creditsSvc.getTariffCost('mail_send', 10)
        const photoCost = imageUrls.length > 0 ? await creditsSvc.getTariffCost('mail_photo_send', 30) * imageUrls.length : 0
        const totalCost = sendCost + photoCost

        const chargeRes = await creditsSvc.chargeForPartnerInteraction({
          payerId: myId,
          partnerId: recipientId,
          overrideCost: totalCost,
          actionType: 'mail_send',
          description: `Sent mail${imageUrls.length ? ` with ${imageUrls.length} photo(s)` : ''}`,
          txClient: tx,
        })
        const balance = chargeRes.balance

        // First mail ever from sender -> recipient is free for the recipient to read
        const priorCount = await tx.mailMessage.count({
          where: { senderId: myId, recipientId },
        })

        const mail = await tx.mailMessage.create({
          data: {
            senderId: myId,
            recipientId,
            subject,
            body,
            imagePaths: imageUrls,
            isUnlocked: priorCount === 0,
            unlockedAt: priorCount === 0 ? new Date() : null,
          },
          include: {
            sender: { include: finderProfileInclude },
            recipient: { include: finderProfileInclude },
          },
        })

        return { mail, balance }
      })

      return reply.code(201).send({
        success: true,
        balance: result.balance,
        mail: {
          id: result.mail.id,
          isMine: true,
          subject: result.mail.subject,
          body: result.mail.body,
          isUnlocked: true,
          isRead: true,
          unlockCost: 0,
          imageUrls: result.mail.imagePaths,
          imageCount: result.mail.imagePaths.length,
          createdAt: result.mail.createdAt.toISOString(),
          sender: mapFinderProfile(result.mail.sender),
          recipient: mapFinderProfile(result.mail.recipient),
          partner: mapFinderProfile(result.mail.recipient),
        },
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
      fastify.log.error(err)
      return sendError(reply, 500, 'Failed to send mail')
    }
  })

  /** POST /api/mails/:id/unlock — pay credits to read a locked incoming letter */
  fastify.post('/:id/unlock', { onRequest: [fastify.authenticate] }, async (req, reply) => {
    const params = MailIdParamsSchema.safeParse(req.params)
    if (!params.success) return sendError(reply, 400, 'Invalid mail id')

    const myId = req.session.profileId
    const mail = await prisma.mailMessage.findUnique({
      where: { id: params.data.id },
      include: {
        sender: { include: finderProfileInclude },
        recipient: { include: finderProfileInclude },
      },
    })
    if (!mail) return sendError(reply, 404, 'Mail not found')
    if (mail.recipientId !== myId && mail.senderId !== myId) {
      return sendError(reply, 403, 'Forbidden')
    }

    if (mail.senderId === myId || mail.isUnlocked) {
      if (mail.recipientId === myId && !mail.isRead) {
        await prisma.mailMessage.update({ where: { id: mail.id }, data: { isRead: true } })
      }
      const balance = await creditsSvc.getBalance(myId)
      return reply.send({
        success: true,
        balance,
        mail: {
          id: mail.id,
          isMine: mail.senderId === myId,
          subject: mail.subject,
          body: mail.body,
          isUnlocked: true,
          isRead: true,
          unlockCost: 0,
          imageUrls: mail.imagePaths,
          imageCount: mail.imagePaths.length,
          createdAt: mail.createdAt.toISOString(),
          sender: mapFinderProfile(mail.sender),
          recipient: mapFinderProfile(mail.recipient),
          partner: mapFinderProfile(mail.senderId === myId ? mail.recipient : mail.sender),
        },
      })
    }

    try {
      const result = await prisma.$transaction(async (tx) => {
        const { balance } = await creditsSvc.chargeForPartnerInteraction({
          payerId: myId,
          partnerId: mail.senderId,
          tariffKey: 'mail_read_followup',
          actionType: 'mail_unlock',
          description: `Opened mail from ${mail.sender.publicName}`,
          txClient: tx,
        })
        const updated = await tx.mailMessage.update({
          where: { id: mail.id },
          data: { isUnlocked: true, unlockedAt: new Date(), isRead: true },
        })
        return { balance, updated }
      })

      return reply.send({
        success: true,
        balance: result.balance,
        mail: {
          id: mail.id,
          isMine: false,
          subject: mail.subject,
          body: mail.body,
          isUnlocked: true,
          isRead: true,
          unlockCost: 0,
          imageUrls: mail.imagePaths,
          imageCount: mail.imagePaths.length,
          createdAt: mail.createdAt.toISOString(),
          sender: mapFinderProfile(mail.sender),
          recipient: mapFinderProfile(mail.recipient),
          partner: mapFinderProfile(mail.sender),
        },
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
      fastify.log.error(err)
      return sendError(reply, 500, 'Failed to unlock mail')
    }
  })
}

export default mailsRoutes
