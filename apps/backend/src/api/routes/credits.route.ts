import { FastifyPluginAsync } from 'fastify'
import { z } from 'zod'
import { sendError } from '../helpers'
import {
  CreditPackageNotFoundError,
  CreditsService,
} from '@/services/credits.service'
import {
  TelegramBotApiError,
  TelegramStarsNotConfiguredError,
  TelegramStarsService,
  type TelegramUpdate,
} from '@/services/telegram-stars.service'

const PurchasePayloadSchema = z.object({
  packageId: z.string().min(1),
})

const OrderIdParamsSchema = z.object({
  orderId: z.string().min(1),
})

/**
 * Credits balance, packages, tariffs, Telegram Stars (XTR) invoices, and order history endpoints.
 */
const creditsRoutes: FastifyPluginAsync = async (fastify) => {
  const prisma = fastify.prisma
  const creditsSvc = CreditsService.getInstance()
  const tgStarsSvc = TelegramStarsService.getInstance()

  async function assertClientCanPurchase(profileId: string) {
    const profile = await prisma.profile.findUnique({
      where: { id: profileId },
      select: {
        profileKind: true,
        isVerified: true,
        isFreeAccount: true,
        user: { select: { isAgency: true } },
      },
    })
    if (!profile) {
      return { ok: false as const, status: 404, code: 'NOT_FOUND', message: 'Profile not found' }
    }
    if (
      profile.profileKind !== 'client' ||
      profile.isVerified ||
      profile.isFreeAccount ||
      profile.user.isAgency
    ) {
      return {
        ok: false as const,
        status: 403,
        code: 'CREDIT_PURCHASE_DISABLED',
        message:
          profile.profileKind === 'model' || profile.isVerified
            ? 'Credit purchases are disabled for models and verified accounts.'
            : profile.user.isAgency
              ? 'Credit purchases are disabled for agency accounts.'
              : 'Credit purchases are disabled for free-mode accounts.',
      }
    }
    return { ok: true as const }
  }

  /** GET /api/credits/summary */
  fastify.get('/summary', { onRequest: [fastify.authenticate] }, async (req, reply) => {
    await creditsSvc.ensureDefaultCatalog()
    const myId = req.session.profileId

    const [profile, balance, packages, tariffs, transactions, telegramStars] = await Promise.all([
      prisma.profile.findUnique({
        where: { id: myId },
        select: {
          profileKind: true,
          isVerified: true,
          isFreeAccount: true,
          accountSource: true,
          agencyName: true,
          revenueSharePct: true,
          earnedCredits: true,
          user: { select: { isAgency: true } },
        },
      }),
      creditsSvc.getBalance(myId),
      prisma.creditPackage.findMany({
        where: { isActive: true },
        orderBy: { sortOrder: 'asc' },
      }),
      prisma.creditTariff.findMany({
        orderBy: { sortOrder: 'asc' },
      }),
      prisma.creditTransaction.findMany({
        where: { profileId: myId },
        orderBy: { createdAt: 'desc' },
        take: 25,
      }),
      tgStarsSvc.getStatus(),
    ])

    const canPurchaseCredits = Boolean(
      profile &&
        profile.profileKind === 'client' &&
        !profile.isVerified &&
        !profile.isFreeAccount &&
        !profile.user.isAgency
    )

    return reply.send({
      success: true,
      balance,
      canPurchaseCredits,
      profileStatus: profile,
      packages,
      tariffs,
      transactions,
      telegramStars: {
        enabled: telegramStars.configured,
        botUsername: telegramStars.botUsername,
        lastError: telegramStars.lastError,
      },
    })
  })

  /** GET /api/credits/orders */
  fastify.get('/orders', { onRequest: [fastify.authenticate] }, async (req, reply) => {
    const orders = await prisma.creditOrder.findMany({
      where: { profileId: req.session.profileId },
      orderBy: { createdAt: 'desc' },
    })
    return reply.send({ success: true, orders })
  })

  /** GET /api/credits/orders/:orderId — poll real-time Telegram Stars confirmation */
  fastify.get('/orders/:orderId', { onRequest: [fastify.authenticate] }, async (req, reply) => {
    const params = OrderIdParamsSchema.safeParse(req.params)
    if (!params.success) return sendError(reply, 400, 'Invalid orderId')

    const [order, balance] = await Promise.all([
      prisma.creditOrder.findFirst({
        where: { id: params.data.orderId, profileId: req.session.profileId },
      }),
      creditsSvc.getBalance(req.session.profileId),
    ])
    if (!order) return sendError(reply, 404, 'Order not found')

    return reply.send({
      success: true,
      order,
      balance,
    })
  })

  /** POST /api/credits/telegram/invoice — creates a real Telegram Stars (XTR) invoice link */
  fastify.post('/telegram/invoice', { onRequest: [fastify.authenticate] }, async (req, reply) => {
    const parsed = PurchasePayloadSchema.safeParse(req.body)
    if (!parsed.success) return sendError(reply, 400, 'Invalid packageId')

    const gate = await assertClientCanPurchase(req.session.profileId)
    if (!gate.ok) {
      return reply.code(gate.status).send({
        success: false,
        code: gate.code,
        message: gate.message,
      })
    }

    try {
      const result = await tgStarsSvc.createInvoiceForPackage(
        req.session.profileId,
        parsed.data.packageId
      )
      return reply.send({
        success: true,
        orderId: result.order.id,
        invoiceUrl: result.invoiceUrl,
        starsAmount: result.starsAmount,
        credits: result.pkg.credits,
        packageName: result.pkg.name,
        botUsername: result.botUsername,
      })
    } catch (err) {
      if (err instanceof TelegramStarsNotConfiguredError) {
        return reply.code(503).send({
          success: false,
          code: 'TELEGRAM_BOT_NOT_CONFIGURED',
          message: err.message,
        })
      }
      if (err instanceof CreditPackageNotFoundError) {
        return sendError(reply, 404, err.message)
      }
      if (err instanceof TelegramBotApiError) {
        return reply.code(502).send({
          success: false,
          code: 'TELEGRAM_API_ERROR',
          message: err.message,
        })
      }
      fastify.log.error(err)
      return sendError(reply, 500, 'Failed to create Telegram Stars invoice')
    }
  })

  /** POST /api/credits/telegram/webhook — Telegram Bot API payment webhook */
  fastify.post('/telegram/webhook', async (req, reply) => {
    if (!tgStarsSvc.verifyWebhookSecret(req.headers['x-telegram-bot-api-secret-token'])) {
      return reply.code(403).send({ ok: false })
    }
    const update = req.body as TelegramUpdate | undefined
    if (update && typeof update.update_id === 'number') {
      await tgStarsSvc.handleUpdate(update, fastify.log)
    }
    return reply.send({ ok: true })
  })

  /** POST /api/credits/purchase — disabled for real Telegram Stars billing */
  fastify.post('/purchase', { onRequest: [fastify.authenticate] }, async (req, reply) => {
    const parsed = PurchasePayloadSchema.safeParse(req.body)
    if (!parsed.success) return sendError(reply, 400, 'Invalid packageId')

    const gate = await assertClientCanPurchase(req.session.profileId)
    if (!gate.ok) {
      return reply.code(gate.status).send({
        success: false,
        code: gate.code,
        message: gate.message,
      })
    }

    return reply.code(410).send({
      success: false,
      code: 'TELEGRAM_STARS_REQUIRED',
      message: 'Instant demo billing is disabled. Please pay via Telegram Stars (/api/credits/telegram/invoice).',
    })
  })
}

export default creditsRoutes
