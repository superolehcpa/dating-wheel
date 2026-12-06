import type { FastifyBaseLogger } from 'fastify'
import { appConfig } from '@/lib/appconfig'
import { prisma } from '@/lib/prisma'
import { CreditPackageNotFoundError, CreditsService } from './credits.service'

export class TelegramStarsNotConfiguredError extends Error {
  readonly statusCode = 503
  constructor() {
    super(
      'Telegram Stars payments are not configured yet. Set TELEGRAM_BOT_TOKEN in .env from @BotFather.'
    )
    this.name = 'TelegramStarsNotConfiguredError'
  }
}

export class TelegramBotApiError extends Error {
  readonly statusCode = 502
  constructor(message: string) {
    super(message)
    this.name = 'TelegramBotApiError'
  }
}

export interface TelegramPreCheckoutQuery {
  id: string
  from?: { id: number; username?: string; first_name?: string }
  currency: string
  total_amount: number
  invoice_payload: string
}

export interface TelegramSuccessfulPayment {
  currency: string
  total_amount: number
  invoice_payload: string
  telegram_payment_charge_id: string
  provider_payment_charge_id?: string
}

export interface TelegramUpdate {
  update_id: number
  pre_checkout_query?: TelegramPreCheckoutQuery
  message?: {
    message_id: number
    chat: { id: number }
    from?: { id: number; username?: string }
    text?: string
    successful_payment?: TelegramSuccessfulPayment
  }
}

export interface TelegramStarsStatus {
  configured: boolean
  mode: 'webhook' | 'polling' | 'unconfigured'
  botUsername: string | null
  lastError: string | null
}

/**
 * Integrates real Telegram Stars (`XTR`) checkout via the Telegram Bot API:
 * issues `createInvoiceLink` invoices, answers `pre_checkout_query` within 10s,
 * and fulfills `successful_payment` idempotently via either Webhook or `getUpdates` polling.
 */
export class TelegramStarsService {
  private static instance: TelegramStarsService
  private cachedBotUsername: string | null = null
  private lastBotCheckAt = 0
  private lastError: string | null = null

  static getInstance(): TelegramStarsService {
    if (!TelegramStarsService.instance) {
      TelegramStarsService.instance = new TelegramStarsService()
    }
    return TelegramStarsService.instance
  }

  private getToken(): string | undefined {
    const token = process.env.TELEGRAM_BOT_TOKEN?.trim() || appConfig.TELEGRAM_BOT_TOKEN
    return token || undefined
  }

  private getWebhookUrl(): string | undefined {
    return process.env.TELEGRAM_WEBHOOK_URL?.trim() || appConfig.TELEGRAM_WEBHOOK_URL
  }

  private getWebhookSecret(): string | undefined {
    return process.env.TELEGRAM_WEBHOOK_SECRET?.trim() || appConfig.TELEGRAM_WEBHOOK_SECRET
  }

  private getApiBase(): string {
    return (process.env.TELEGRAM_API_BASE?.trim() || appConfig.TELEGRAM_API_BASE).replace(/\/+$/, '')
  }

  isConfigured(): boolean {
    return Boolean(this.getToken())
  }

  verifyWebhookSecret(headerValue: string | string[] | undefined): boolean {
    const secret = this.getWebhookSecret()
    if (!secret) return true
    const actual = Array.isArray(headerValue) ? headerValue[0] : headerValue
    return actual === secret
  }

  async callBotApi<T>(
    method: string,
    payload?: Record<string, unknown>,
    signal?: AbortSignal
  ): Promise<T> {
    const token = this.getToken()
    if (!token) throw new TelegramStarsNotConfiguredError()

    const url = `${this.getApiBase()}/bot${token}/${method}`
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload ?? {}),
      signal,
    })

    const json = (await res.json().catch(() => null)) as
      | { ok: boolean; result?: T; description?: string; error_code?: number }
      | null

    if (!res.ok || !json || !json.ok) {
      const msg = json?.description || `Telegram Bot API HTTP ${res.status} on ${method}`
      this.lastError = msg
      throw new TelegramBotApiError(msg)
    }

    this.lastError = null
    return json.result as T
  }

  async getStatus(forceRefresh = false): Promise<TelegramStarsStatus> {
    const token = this.getToken()
    if (!token) {
      return {
        configured: false,
        mode: 'unconfigured',
        botUsername: null,
        lastError: null,
      }
    }

    const now = Date.now()
    if (forceRefresh || !this.cachedBotUsername || now - this.lastBotCheckAt > 60_000) {
      try {
        const me = await this.callBotApi<{ username?: string }>('getMe')
        this.cachedBotUsername = me.username || null
        this.lastBotCheckAt = now
      } catch (err) {
        this.lastBotCheckAt = now
        this.lastError = err instanceof Error ? err.message : 'Failed to connect to Telegram Bot API'
      }
    }

    return {
      configured: true,
      mode: this.getWebhookUrl() ? 'webhook' : 'polling',
      botUsername: this.cachedBotUsername,
      lastError: this.lastError,
    }
  }

  /**
   * Creates a pending CreditOrder and issues a real Telegram Stars (`XTR`) invoice link
   * using `createInvoiceLink` (`provider_token: ""`, `currency: "XTR"`).
   */
  async createInvoiceForPackage(profileId: string, packageId: string) {
    if (!this.isConfigured()) {
      throw new TelegramStarsNotConfiguredError()
    }

    const creditsSvc = CreditsService.getInstance()
    await creditsSvc.ensureDefaultCatalog()

    const pkg = await prisma.creditPackage.findFirst({
      where: {
        OR: [{ id: packageId }, { slug: packageId }],
        isActive: true,
      },
    })
    if (!pkg) {
      throw new CreditPackageNotFoundError(packageId)
    }

    const starsAmount = Math.max(1, pkg.starsPrice)
    const order = await prisma.creditOrder.create({
      data: {
        profileId,
        packageId: pkg.id,
        packageName: pkg.name,
        credits: pkg.credits,
        amountCents: pkg.priceCents,
        starsAmount,
        currency: 'XTR',
        provider: 'telegram_stars',
        status: 'pending',
      },
    })

    try {
      const invoiceUrl = await this.callBotApi<string>('createInvoiceLink', {
        title: `${pkg.credits} Credits — ${pkg.name}`,
        description: `Add ${pkg.credits} credits to your Dating Wheel balance.`,
        payload: order.id,
        provider_token: '',
        currency: 'XTR',
        prices: [{ label: `${pkg.credits} Credits`, amount: starsAmount }],
      })

      const updatedOrder = await prisma.creditOrder.update({
        where: { id: order.id },
        data: { invoiceUrl },
      })

      const status = await this.getStatus()
      return {
        order: updatedOrder,
        invoiceUrl,
        starsAmount,
        botUsername: status.botUsername,
        pkg,
      }
    } catch (err) {
      await prisma.creditOrder
        .update({
          where: { id: order.id },
          data: { status: 'failed' },
        })
        .catch(() => {})
      throw err
    }
  }

  /**
   * Processes one incoming Telegram Bot update (`pre_checkout_query` or `message.successful_payment`).
   */
  async handleUpdate(update: TelegramUpdate, logger?: Pick<FastifyBaseLogger, 'info' | 'warn' | 'error'>) {
    if (update.pre_checkout_query) {
      const q = update.pre_checkout_query
      try {
        const order = await prisma.creditOrder.findUnique({
          where: { id: q.invoice_payload },
        })

        let ok = true
        let errorMessage: string | undefined

        if (!order) {
          ok = false
          errorMessage = 'Order not found or expired. Please generate a new payment link.'
        } else if (order.status !== 'pending') {
          ok = false
          errorMessage = 'This order has already been processed or closed.'
        } else if (q.currency !== 'XTR' || order.currency !== 'XTR') {
          ok = false
          errorMessage = 'Invalid payment currency; expected Telegram Stars (XTR).'
        } else if ((order.starsAmount ?? 0) !== q.total_amount) {
          ok = false
          errorMessage = 'Order Stars amount mismatch. Please create a fresh invoice.'
        }

        await this.callBotApi('answerPreCheckoutQuery', {
          pre_checkout_query_id: q.id,
          ok,
          ...(errorMessage ? { error_message: errorMessage } : {}),
        })

        logger?.info(
          { preCheckoutQueryId: q.id, orderId: q.invoice_payload, ok },
          'Answered Telegram pre_checkout_query'
        )
      } catch (err) {
        logger?.error({ err, preCheckoutQueryId: q.id }, 'Failed handling pre_checkout_query')
        await this.callBotApi('answerPreCheckoutQuery', {
          pre_checkout_query_id: q.id,
          ok: false,
          error_message: 'Temporary server error validating order. Please retry.',
        }).catch(() => {})
      }
    }

    const sp = update.message?.successful_payment
    if (sp && sp.currency === 'XTR') {
      try {
        const res = await CreditsService.getInstance().fulfillTelegramStarsOrder({
          orderId: sp.invoice_payload,
          telegramPaymentChargeId: sp.telegram_payment_charge_id,
          telegramUserId: update.message?.from ? String(update.message.from.id) : null,
          totalAmount: sp.total_amount,
        })

        logger?.info(
          {
            orderId: res.order.id,
            credits: res.order.credits,
            balance: res.balance,
            chargeId: sp.telegram_payment_charge_id,
            alreadyProcessed: res.alreadyProcessed,
          },
          'Fulfilled Telegram Stars payment'
        )

        if (!res.alreadyProcessed && update.message?.chat?.id) {
          await this.callBotApi('sendMessage', {
            chat_id: update.message.chat.id,
            text: `Payment confirmed! +${res.order.credits} credits added to your Dating Wheel balance (${res.balance} cr total).`,
          }).catch(() => {})
        }
      } catch (err) {
        logger?.error(
          { err, payload: sp.invoice_payload, chargeId: sp.telegram_payment_charge_id },
          'Failed fulfilling Telegram Stars successful_payment'
        )
      }
    }

    const msgText = update.message?.text?.trim()
    if (msgText && msgText.startsWith('/start') && update.message?.chat?.id) {
      await this.callBotApi('sendMessage', {
        chat_id: update.message.chat.id,
        text: 'Welcome to Dating Wheel ♥\nOpen the website to choose a credit package and pay safely with Telegram Stars.',
      }).catch(() => {})
    }
  }

  /**
   * Starts either Telegram Webhook registration (when TELEGRAM_WEBHOOK_URL is configured)
   * or `getUpdates` long polling (ideal for local/self-hosted servers without HTTPS webhooks).
   */
  startRuntime(logger: Pick<FastifyBaseLogger, 'info' | 'warn' | 'error'>): () => void {
    if (!this.isConfigured()) {
      logger.info('Telegram Stars billing standby: TELEGRAM_BOT_TOKEN not set in environment')
      return () => {}
    }

    let stopped = false
    const controller = new AbortController()
    const webhookUrl = this.getWebhookUrl()

    if (webhookUrl) {
      const secret = this.getWebhookSecret()
      this.callBotApi('setWebhook', {
        url: webhookUrl,
        allowed_updates: ['pre_checkout_query', 'message'],
        ...(secret ? { secret_token: secret } : {}),
      })
        .then(() => {
          logger.info({ webhookUrl }, 'Registered Telegram Stars webhook')
        })
        .catch((err) => {
          logger.warn({ err, webhookUrl }, 'Failed registering Telegram Stars webhook')
        })
      return () => {
        stopped = true
        controller.abort()
      }
    }

    // No webhook URL -> run getUpdates long polling so real payments confirm on localhost too
    void (async () => {
      let offset = 0
      try {
        await this.callBotApi('deleteWebhook', { drop_pending_updates: false }, controller.signal)
        const me = await this.getStatus(true)
        logger.info({ botUsername: me.botUsername }, 'Started Telegram Stars long-polling worker')
      } catch (err) {
        logger.warn({ err }, 'Telegram Stars initial bot handshake failed; retrying in loop')
      }

      while (!stopped) {
        try {
          const updates = await this.callBotApi<TelegramUpdate[]>(
            'getUpdates',
            {
              offset,
              timeout: 25,
              allowed_updates: ['pre_checkout_query', 'message'],
            },
            controller.signal
          )

          for (const upd of updates) {
            offset = Math.max(offset, upd.update_id + 1)
            await this.handleUpdate(upd, logger)
          }
        } catch (err) {
          if (stopped || controller.signal.aborted) break
          logger.warn({ err }, 'Telegram Stars polling error; backing off 3s')
          await new Promise((r) => setTimeout(r, 3000))
        }
      }
    })()

    return () => {
      stopped = true
      controller.abort()
    }
  }
}
