import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'

export class InsufficientCreditsError extends Error {
  readonly statusCode = 402
  constructor(
    public readonly required: number,
    public readonly balance: number
  ) {
    super(`Insufficient credits: required ${required}, balance ${balance}`)
    this.name = 'InsufficientCreditsError'
  }
}

export class CreditPackageNotFoundError extends Error {
  readonly statusCode = 404
  constructor(packageId: string) {
    super(`Credit package ${packageId} not found`)
    this.name = 'CreditPackageNotFoundError'
  }
}

const DEFAULT_PACKAGES = [
  {
    slug: 'starter',
    name: 'Starter',
    credits: 20,
    priceCents: 299,
    starsPrice: 50,
    originalPriceCents: 999,
    discountPercent: 70,
    badge: '-70% OFF',
    isActive: true,
    sortOrder: 1,
  },
  {
    slug: 'popular',
    name: 'Popular',
    credits: 100,
    priceCents: 999,
    starsPrice: 200,
    originalPriceCents: 1999,
    discountPercent: 50,
    badge: 'MOST POPULAR',
    isActive: true,
    sortOrder: 2,
  },
  {
    slug: 'vip',
    name: 'VIP',
    credits: 350,
    priceCents: 2499,
    starsPrice: 500,
    originalPriceCents: 4999,
    discountPercent: 50,
    badge: 'BEST VALUE',
    isActive: true,
    sortOrder: 3,
  },
] as const

const DEFAULT_TARIFFS = [
  {
    key: 'chat_message',
    label: 'Chat',
    category: 'chats',
    credits: 2,
    unit: 'cr/min',
    note: null,
    sortOrder: 1,
  },
  {
    key: 'chat_sticker',
    label: 'Sticker in chat',
    category: 'chats',
    credits: 10,
    unit: 'cr',
    note: null,
    sortOrder: 2,
  },
  {
    key: 'chat_photo_send',
    label: 'Sending photos in chat',
    category: 'chats',
    credits: 30,
    unit: 'cr',
    note: null,
    sortOrder: 3,
  },
  {
    key: 'chat_photo_open',
    label: 'Opening photos in chat*',
    category: 'chats',
    credits: 30,
    unit: 'cr',
    note: "*you'll be charged immediately after clicking on a photo",
    sortOrder: 4,
  },
  {
    key: 'chat_video_send',
    label: 'Sending videos in chat',
    category: 'chats',
    credits: 50,
    unit: 'cr',
    note: null,
    sortOrder: 5,
  },
  {
    key: 'chat_video_open',
    label: 'Opening videos in chat',
    category: 'chats',
    credits: 50,
    unit: 'cr',
    note: null,
    sortOrder: 6,
  },
  {
    key: 'profile_private_photo',
    label: 'Opening private photos in profile**',
    category: 'other',
    credits: 0,
    unit: 'Free',
    note: '**after your message receives a reply.',
    sortOrder: 7,
  },
  {
    key: 'profile_video',
    label: 'Opening videos in profile',
    category: 'other',
    credits: 50,
    unit: 'cr',
    note: null,
    sortOrder: 8,
  },
  {
    key: 'mail_read_first',
    label: 'Reading first mail in thread',
    category: 'mails',
    credits: 0,
    unit: 'Free',
    note: null,
    sortOrder: 9,
  },
  {
    key: 'mail_read_followup',
    label: 'Reading following mails',
    category: 'mails',
    credits: 20,
    unit: 'cr',
    note: null,
    sortOrder: 10,
  },
  {
    key: 'mail_send',
    label: 'Sending each mail',
    category: 'mails',
    credits: 10,
    unit: 'cr',
    note: null,
    sortOrder: 11,
  },
  {
    key: 'mail_photo_send',
    label: 'Sending photos in mail',
    category: 'mails',
    credits: 30,
    unit: 'cr',
    note: null,
    sortOrder: 12,
  },
  {
    key: 'mail_photo_open',
    label: 'Opening photos in mail*',
    category: 'mails',
    credits: 30,
    unit: 'cr',
    note: null,
    sortOrder: 13,
  },
  {
    key: 'mail_video_send',
    label: 'Sending videos in mail',
    category: 'mails',
    credits: 50,
    unit: 'cr',
    note: null,
    sortOrder: 14,
  },
  {
    key: 'mail_video_open',
    label: 'Opening videos in mail',
    category: 'mails',
    credits: 50,
    unit: 'cr',
    note: null,
    sortOrder: 15,
  },
] as const

let seededPromise: Promise<void> | null = null

/**
 * Manages internal credit balances, packages, tariffs, orders, and ledger transactions.
 */
export class CreditsService {
  private static instance: CreditsService

  static getInstance(): CreditsService {
    if (!CreditsService.instance) {
      CreditsService.instance = new CreditsService()
    }
    return CreditsService.instance
  }

  /** Ensures default credit packages and pricing tariffs exist in the database. */
  async ensureDefaultCatalog(): Promise<void> {
    if (!seededPromise) {
      seededPromise = (async () => {
        for (const pkg of DEFAULT_PACKAGES) {
          await prisma.creditPackage.upsert({
            where: { slug: pkg.slug },
            create: pkg,
            update: {},
          })
        }
        for (const tariff of DEFAULT_TARIFFS) {
          await prisma.creditTariff.upsert({
            where: { key: tariff.key },
            create: tariff,
            update: {},
          })
        }
      })().catch((err) => {
        seededPromise = null
        throw err
      })
    }
    return seededPromise
  }

  /** Returns the current credit balance for a profile. */
  async getBalance(profileId: string): Promise<number> {
    const row = await prisma.profile.findUnique({
      where: { id: profileId },
      select: { credits: true },
    })
    return row?.credits ?? 0
  }

  /** Returns the configured credit cost for a tariff key (defaults to fallback when missing). */
  async getTariffCost(key: string, fallback = 0): Promise<number> {
    await this.ensureDefaultCatalog()
    const row = await prisma.creditTariff.findUnique({ where: { key }, select: { credits: true } })
    return row ? row.credits : fallback
  }

  /**
   * Atomically adjusts a profile's credit balance inside a transaction and logs the ledger entry.
   * Rejects with InsufficientCreditsError when a deduction exceeds the available balance.
   */
  async adjustCredits(
    profileId: string,
    amount: number,
    type: string,
    description: string,
    txClient?: Prisma.TransactionClient
  ): Promise<number> {
    const run = async (tx: Prisma.TransactionClient) => {
      if (amount < 0) {
        const needed = Math.abs(amount)
        const updated = await tx.profile.updateMany({
          where: { id: profileId, credits: { gte: needed } },
          data: { credits: { decrement: needed } },
        })
        if (updated.count === 0) {
          const current = await tx.profile.findUnique({
            where: { id: profileId },
            select: { credits: true },
          })
          throw new InsufficientCreditsError(needed, current?.credits ?? 0)
        }
      } else if (amount > 0) {
        await tx.profile.update({
          where: { id: profileId },
          data: { credits: { increment: amount } },
        })
      }

      const fresh = await tx.profile.findUniqueOrThrow({
        where: { id: profileId },
        select: { credits: true },
      })

      if (amount !== 0) {
        await tx.creditTransaction.create({
          data: {
            profileId,
            amount,
            balanceAfter: fresh.credits,
            type,
            description,
          },
        })
      }

      return fresh.credits
    }

    return txClient ? run(txClient) : prisma.$transaction(run)
  }

  /** Charges a profile according to a tariff key inside a transaction. */
  async chargeTariff(
    profileId: string,
    tariffKey: string,
    type: string,
    description: string,
    txClient?: Prisma.TransactionClient
  ): Promise<{ charged: number; balance: number }> {
    const cost = await this.getTariffCost(tariffKey)
    if (cost <= 0) {
      const balance = await this.getBalance(profileId)
      return { charged: 0, balance }
    }
    const balance = await this.adjustCredits(profileId, -cost, type, description, txClient)
    return { charged: cost, balance }
  }

  /**
   * Charges the payer for an interaction with a partner (unless either account
   * is set to free mode) and credits verified partner/agency earnings inside
   * the same database transaction.
   */
  async chargeForPartnerInteraction(opts: {
    payerId: string
    partnerId: string
    tariffKey?: string
    overrideCost?: number
    actionType: string
    description: string
    txClient?: Prisma.TransactionClient
  }): Promise<{ charged: number; balance: number; earned: number; isFree: boolean }> {
    const { payerId, partnerId, tariffKey, overrideCost, actionType, description, txClient } = opts
    const resolvedCost =
      overrideCost !== undefined
        ? overrideCost
        : tariffKey
          ? await this.getTariffCost(tariffKey)
          : 0

    const run = async (tx: Prisma.TransactionClient) => {
      const [payer, partner] = await Promise.all([
        tx.profile.findUniqueOrThrow({
          where: { id: payerId },
          select: { id: true, credits: true, isFreeAccount: true, isVerified: true },
        }),
        tx.profile.findUnique({
          where: { id: partnerId },
          select: {
            id: true,
            isVerified: true,
            isFreeAccount: true,
            accountSource: true,
            agencyName: true,
            revenueSharePct: true,
          },
        }),
      ])

      const isVerifiedModelToClient = Boolean(payer.isVerified && !partner?.isVerified)
      const isFree = Boolean(payer.isFreeAccount || partner?.isFreeAccount || isVerifiedModelToClient)
      if (isFree || resolvedCost <= 0) {
        return { charged: 0, balance: payer.credits, earned: 0, isFree }
      }

      const balance = await this.adjustCredits(payerId, -resolvedCost, actionType, description, tx)

      let earned = 0
      if (partner?.isVerified) {
        const pct = Math.max(0, Math.min(100, partner.revenueSharePct))
        earned = pct > 0 ? Math.max(1, Math.round((resolvedCost * pct) / 100)) : 0
        if (earned > 0) {
          await tx.profile.update({
            where: { id: partner.id },
            data: { earnedCredits: { increment: earned } },
          })
        }
        await tx.profileEarning.create({
          data: {
            profileId: partner.id,
            payerId,
            actionType,
            spentCredits: resolvedCost,
            sharePct: pct,
            earnedCredits: earned,
            sourceType: partner.accountSource || 'direct',
            agencyName: partner.agencyName || '',
            description,
          },
        })
      }

      return { charged: resolvedCost, balance, earned, isFree: false }
    }

    return txClient ? run(txClient) : prisma.$transaction(run)
  }

  /** Completes a demo credit package purchase and records both order and transaction. */
  async purchasePackage(profileId: string, packageId: string) {
    await this.ensureDefaultCatalog()
    const pkg = await prisma.creditPackage.findFirst({
      where: {
        OR: [{ id: packageId }, { slug: packageId }],
        isActive: true,
      },
    })
    if (!pkg) {
      throw new CreditPackageNotFoundError(packageId)
    }

    return prisma.$transaction(async (tx) => {
      const balance = await this.adjustCredits(
        profileId,
        pkg.credits,
        'topup',
        `Purchased ${pkg.name} (${pkg.credits} credits)`,
        tx
      )
      const order = await tx.creditOrder.create({
        data: {
          profileId,
          packageId: pkg.id,
          packageName: pkg.name,
          credits: pkg.credits,
          amountCents: pkg.priceCents,
          starsAmount: pkg.starsPrice,
          currency: 'USD',
          provider: 'demo',
          status: 'paid',
          paidAt: new Date(),
        },
      })
      return { balance, order, pkg }
    })
  }

  /**
   * Idempotently fulfills a pending Telegram Stars (XTR) CreditOrder after Telegram sends
   * `successful_payment`, crediting the profile atomically inside a transaction.
   */
  async fulfillTelegramStarsOrder(input: {
    orderId: string
    telegramPaymentChargeId: string
    telegramUserId?: string | null
    totalAmount: number
  }) {
    const existingByCharge = await prisma.creditOrder.findUnique({
      where: { telegramPaymentChargeId: input.telegramPaymentChargeId },
    })
    if (existingByCharge) {
      const balance = await this.getBalance(existingByCharge.profileId)
      return { alreadyProcessed: true, balance, order: existingByCharge }
    }

    return prisma.$transaction(async (tx) => {
      const order = await tx.creditOrder.findUnique({ where: { id: input.orderId } })
      if (!order) {
        throw new Error(`Order ${input.orderId} not found`)
      }
      if (order.currency !== 'XTR') {
        throw new Error(`Order ${input.orderId} currency mismatch (${order.currency})`)
      }
      const expectedStars = order.starsAmount ?? 0
      if (input.totalAmount < expectedStars) {
        throw new Error(`Underpaid Stars amount: expected ${expectedStars}, got ${input.totalAmount}`)
      }

      const transitioned = await tx.creditOrder.updateMany({
        where: { id: order.id, status: 'pending' },
        data: {
          status: 'paid',
          telegramPaymentChargeId: input.telegramPaymentChargeId,
          telegramUserId: input.telegramUserId ?? null,
          paidAt: new Date(),
        },
      })

      if (transitioned.count === 0) {
        const refreshed = await tx.creditOrder.findUniqueOrThrow({ where: { id: order.id } })
        const balance = await this.getBalance(order.profileId)
        return { alreadyProcessed: true, balance, order: refreshed }
      }

      const balance = await this.adjustCredits(
        order.profileId,
        order.credits,
        'topup',
        `Telegram Stars (${expectedStars} XTR) — ${order.packageName} (${order.credits} cr)`,
        tx
      )
      const paidOrder = await tx.creditOrder.findUniqueOrThrow({ where: { id: order.id } })
      return { alreadyProcessed: false, balance, order: paidOrder }
    })
  }
}
