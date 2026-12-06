import crypto from 'crypto'
import type { FastifyInstance } from 'fastify'
import type { Prisma, PrismaClient } from '@prisma/client'
import { z } from 'zod'
import { appConfig } from '@/lib/appconfig'
import { saveProfilePortrait } from '@/services/model-provisioning.service'
import { finderProfileInclude } from '@/services/finder.mapper'
import { MessageService, messageWithSenderInclude } from '@/services/messaging.service'
import { mapMessageToDTO } from '@/api/mappers/messaging.mappers'
import { broadcastNewMessage } from '@/services/messageBroadcast'

export const WELCOME_CAMPAIGN_KEY = 'welcome_social_20'

export const MailActionButtonSchema = z.object({
  id: z.string().trim().min(1).max(40),
  label: z.string().trim().min(1).max(80),
  url: z.string().trim().max(500).optional().default(''),
  variant: z.enum(['telegram', 'x', 'bonus', 'primary', 'dark', 'outline']).default('primary'),
  action: z.enum(['link', 'claim_bonus']).default('link'),
  bonusCredits: z.coerce.number().int().min(0).max(5000).optional().default(0),
})

export type MailActionButton = z.infer<typeof MailActionButtonSchema>

export const UpdateBroadcastConfigSchema = z.object({
  senderName: z.string().trim().min(1).max(60).optional(),
  welcomeEnabled: z.boolean().optional(),
  welcomeSendToChat: z.boolean().optional(),
  welcomeSubject: z.string().trim().min(1).max(200).optional(),
  welcomeBody: z.string().trim().min(1).max(8000).optional(),
  telegramUrl: z.string().trim().max(500).optional(),
  telegramLabel: z.string().trim().max(80).optional(),
  xUrl: z.string().trim().max(500).optional(),
  xLabel: z.string().trim().max(80).optional(),
  bonusCredits: z.coerce.number().int().min(0).max(5000).optional(),
})

export const SendBroadcastSchema = z.object({
  target: z.enum(['all', 'clients', 'models', 'single']).default('all'),
  recipientProfileId: z.string().trim().optional(),
  delivery: z.enum(['mail', 'chat', 'both']).default('mail'),
  subject: z.string().trim().min(1).max(200),
  body: z.string().trim().min(1).max(10000),
  campaignKey: z.string().trim().max(80).optional(),
  buttons: z.array(MailActionButtonSchema).max(6).default([]),
})

export interface BonusClaimState {
  clickedKeys: string[]
  claimed: boolean
  claimedCredits: number
}

export function parseMailButtons(raw?: string | null): MailActionButton[] {
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? (parsed as MailActionButton[]) : []
  } catch {
    return []
  }
}

function makeDatingWheelAvatarSvg(): Buffer {
  const svg = `<svg width="640" height="640" viewBox="0 0 640 640" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#0f2547"/>
        <stop offset="55%" stop-color="#1f5fd6"/>
        <stop offset="100%" stop-color="#ff6b35"/>
      </linearGradient>
      <linearGradient id="heart" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#ff7a45"/>
        <stop offset="100%" stop-color="#d8315b"/>
      </linearGradient>
    </defs>
    <rect width="640" height="640" fill="url(#bg)"/>
    <circle cx="320" cy="320" r="196" fill="rgba(255,255,255,0.14)" stroke="rgba(255,255,255,0.38)" stroke-width="6"/>
    <circle cx="320" cy="320" r="154" fill="#ffffff"/>
    <path d="M320 422 C320 422 204 344 204 268 C204 228 234 202 270 202 C294 202 312 214 320 232 C328 214 346 202 370 202 C406 202 436 228 436 268 C436 344 320 422 320 422 Z" fill="url(#heart)"/>
    <path d="M320 232 C328 214 346 202 370 202 C406 202 436 228 436 268 C436 344 320 422 320 422 Z" fill="#ff8f4e" fill-opacity="0.45"/>
  </svg>`
  return Buffer.from(svg, 'utf8')
}

export async function getBroadcastConfig(prisma: PrismaClient) {
  return prisma.systemBroadcastConfig.upsert({
    where: { id: 'default' },
    update: {},
    create: {
      id: 'default',
      senderName: 'DatingWheel',
      welcomeEnabled: true,
      welcomeSendToChat: false,
      welcomeSubject: 'Welcome to DatingWheel! Claim +20 Bonus Credits',
      welcomeBody:
        'Welcome to DatingWheel! We are excited to have you on the platform.\n\nTo receive +20 bonus credits on your account, subscribe to our official Telegram channel and follow us on X below, then press Claim +20 Credits!',
      telegramUrl: 'https://t.me/DatingWheel',
      telegramLabel: 'Subscribe to Telegram',
      xUrl: 'https://x.com/DatingWheel',
      xLabel: 'Follow on X',
      bonusCredits: 20,
    },
  })
}

export async function updateBroadcastConfig(
  prisma: PrismaClient,
  input: z.infer<typeof UpdateBroadcastConfigSchema>
) {
  await getBroadcastConfig(prisma)
  const updated = await prisma.systemBroadcastConfig.update({
    where: { id: 'default' },
    data: {
      ...(input.senderName !== undefined && { senderName: input.senderName }),
      ...(input.welcomeEnabled !== undefined && { welcomeEnabled: input.welcomeEnabled }),
      ...(input.welcomeSendToChat !== undefined && { welcomeSendToChat: input.welcomeSendToChat }),
      ...(input.welcomeSubject !== undefined && { welcomeSubject: input.welcomeSubject }),
      ...(input.welcomeBody !== undefined && { welcomeBody: input.welcomeBody }),
      ...(input.telegramUrl !== undefined && { telegramUrl: input.telegramUrl }),
      ...(input.telegramLabel !== undefined && { telegramLabel: input.telegramLabel }),
      ...(input.xUrl !== undefined && { xUrl: input.xUrl }),
      ...(input.xLabel !== undefined && { xLabel: input.xLabel }),
      ...(input.bonusCredits !== undefined && { bonusCredits: input.bonusCredits }),
    },
  })

  if (input.senderName) {
    const senderId = appConfig.ADMIN_PROFILE_ID || 'ce2esystem0000000000001'
    await prisma.profile
      .update({
        where: { id: senderId },
        data: { publicName: input.senderName },
      })
      .catch(() => {})
  }

  return updated
}

export async function ensureDatingWheelSender(prisma: PrismaClient) {
  const cfg = await getBroadcastConfig(prisma)
  const systemProfileId = appConfig.ADMIN_PROFILE_ID || 'ce2esystem0000000000001'
  const senderName = cfg.senderName.trim() || 'DatingWheel'

  let profile = await prisma.profile.findUnique({
    where: { id: systemProfileId },
    include: { profileImages: { select: { imageId: true } } },
  })

  if (!profile) {
    let sysUser = await prisma.user.findFirst({
      where: { OR: [{ email: 'system@opencupid.local' }, { email: 'system@datingwheel.local' }] },
      select: { id: true },
    })
    if (!sysUser) {
      sysUser = await prisma.user.create({
        data: {
          email: 'system@datingwheel.local',
          roles: ['admin'],
          isRegistrationConfirmed: true,
          isActive: true,
          language: 'en',
          originDomain: 'localhost',
        },
        select: { id: true },
      })
    }

    profile = await prisma.profile.create({
      data: {
        id: systemProfileId,
        userId: sysUser.id,
        publicName: senderName,
        profileKind: 'client',
        country: '',
        cityName: 'Official',
        work: 'Official Platform',
        isActive: true,
        isOnboarded: true,
        isSocialActive: false,
        isDatingActive: false,
        isVerified: true,
        isFreeAccount: true,
        hasFace: true,
        languages: ['en'],
      },
      include: { profileImages: { select: { imageId: true } } },
    })
  } else if (profile.publicName !== senderName || !profile.isVerified || !profile.isFreeAccount) {
    profile = await prisma.profile.update({
      where: { id: profile.id },
      data: {
        publicName: senderName,
        work: profile.work || 'Official Platform',
        isVerified: true,
        isFreeAccount: true,
        isSocialActive: false,
        isDatingActive: false,
      },
      include: { profileImages: { select: { imageId: true } } },
    })
  }

  if (profile.profileImages.length === 0) {
    await saveProfilePortrait(prisma, profile.id, makeDatingWheelAvatarSvg(), `${senderName} Official`)
  }

  return prisma.profile.findUniqueOrThrow({
    where: { id: profile.id },
    include: finderProfileInclude,
  })
}

export function buildWelcomeButtons(cfg: {
  telegramUrl: string
  telegramLabel: string
  xUrl: string
  xLabel: string
  bonusCredits: number
}): MailActionButton[] {
  const buttons: MailActionButton[] = []
  if (cfg.telegramUrl.trim()) {
    buttons.push({
      id: 'telegram',
      label: cfg.telegramLabel.trim() || 'Subscribe to Telegram',
      url: cfg.telegramUrl.trim(),
      variant: 'telegram',
      action: 'link',
      bonusCredits: 0,
    })
  }
  if (cfg.xUrl.trim()) {
    buttons.push({
      id: 'x',
      label: cfg.xLabel.trim() || 'Follow on X',
      url: cfg.xUrl.trim(),
      variant: 'x',
      action: 'link',
      bonusCredits: 0,
    })
  }
  if (cfg.bonusCredits > 0) {
    buttons.push({
      id: 'claim_bonus',
      label: `Claim +${cfg.bonusCredits} Bonus Credits`,
      url: '',
      variant: 'bonus',
      action: 'claim_bonus',
      bonusCredits: cfg.bonusCredits,
    })
  }
  return buttons
}

export function encodeOfficialChatCard(payload: {
  subject: string
  body: string
  campaignKey: string
  buttons: MailActionButton[]
}): string {
  return `[dw_card]${JSON.stringify(payload)}`
}

async function deliverChatBroadcastMessage(
  prisma: PrismaClient,
  senderId: string,
  recipientId: string,
  encodedContent: string,
  fastify?: FastifyInstance
) {
  const msgSvc = MessageService.getInstance()
  const message = await prisma.$transaction(async (tx) => {
    const { convo } = await msgSvc.resolveConversation(tx, senderId, recipientId)
    if (convo.status !== 'ACCEPTED') {
      await tx.conversation.update({
        where: { id: convo.id },
        data: { status: 'ACCEPTED' },
      })
    }
    const { message: created } = await msgSvc.sendMessage(tx, convo.id, senderId, encodedContent, 'text/plain')
    return tx.message.findUniqueOrThrow({
      where: { id: created.id },
      include: messageWithSenderInclude,
    })
  })

  if (fastify) {
    const dto = mapMessageToDTO(message as any, recipientId)
    await broadcastNewMessage(fastify, recipientId, dto).catch(() => {})
  }
}

/**
 * Automatically delivers the official DatingWheel welcome letter (and optional chat card)
 * once per newly onboarded/registered user.
 */
export async function sendWelcomeMailToProfile(
  prisma: PrismaClient,
  recipientProfileId: string,
  options: { fastify?: FastifyInstance; forceResend?: boolean } = {}
): Promise<boolean> {
  const cfg = await getBroadcastConfig(prisma)
  if (!cfg.welcomeEnabled && !options.forceResend) return false

  const sender = await ensureDatingWheelSender(prisma)
  if (sender.id === recipientProfileId) return false

  if (!options.forceResend) {
    const existing = await prisma.mailMessage.findFirst({
      where: { recipientId: recipientProfileId, campaignKey: WELCOME_CAMPAIGN_KEY },
      select: { id: true },
    })
    if (existing) return false
  }

  const buttons = buildWelcomeButtons(cfg)

  await prisma.mailMessage.create({
    data: {
      senderId: sender.id,
      recipientId: recipientProfileId,
      subject: cfg.welcomeSubject,
      body: cfg.welcomeBody,
      isOfficial: true,
      campaignKey: WELCOME_CAMPAIGN_KEY,
      buttonsJson: JSON.stringify(buttons),
      isUnlocked: true,
      unlockedAt: new Date(),
      isRead: false,
    },
  })

  if (cfg.welcomeSendToChat) {
    const encoded = encodeOfficialChatCard({
      subject: cfg.welcomeSubject,
      body: cfg.welcomeBody,
      campaignKey: WELCOME_CAMPAIGN_KEY,
      buttons,
    })
    await deliverChatBroadcastMessage(prisma, sender.id, recipientProfileId, encoded, options.fastify)
  }

  return true
}

/**
 * Sends a custom official broadcast from DatingWheel to matching profiles via Mail and/or Chat.
 */
export async function sendOfficialBroadcast(
  prisma: PrismaClient,
  input: z.infer<typeof SendBroadcastSchema>,
  fastify?: FastifyInstance
) {
  const sender = await ensureDatingWheelSender(prisma)
  const hasBonusBtn = input.buttons.some((b) => b.action === 'claim_bonus' && (b.bonusCredits ?? 0) > 0)
  const resolvedCampaignKey =
    input.campaignKey?.trim() || (hasBonusBtn ? `bc-${Date.now().toString(36)}` : '')

  const where: Prisma.ProfileWhereInput = {
    isActive: true,
    isOnboarded: true,
    id: { not: sender.id },
  }

  if (input.target === 'single') {
    if (!input.recipientProfileId) {
      throw new Error('Select a recipient profile')
    }
    where.id = input.recipientProfileId
  } else if (input.target === 'clients') {
    where.profileKind = 'client'
  } else if (input.target === 'models') {
    where.profileKind = 'model'
  }

  const recipients = await prisma.profile.findMany({
    where,
    select: { id: true },
  })

  if (recipients.length === 0) {
    return { recipientCount: 0, mailCount: 0, chatCount: 0 }
  }

  let mailCount = 0
  let chatCount = 0

  if (input.delivery === 'mail' || input.delivery === 'both') {
    const now = new Date()
    await prisma.mailMessage.createMany({
      data: recipients.map((r) => ({
        id: crypto.randomUUID(),
        senderId: sender.id,
        recipientId: r.id,
        subject: input.subject,
        body: input.body,
        isOfficial: true,
        campaignKey: resolvedCampaignKey,
        buttonsJson: JSON.stringify(input.buttons),
        isUnlocked: true,
        unlockedAt: now,
        isRead: false,
      })),
    })
    mailCount = recipients.length
  }

  if (input.delivery === 'chat' || input.delivery === 'both') {
    const encoded = encodeOfficialChatCard({
      subject: input.subject,
      body: input.body,
      campaignKey: resolvedCampaignKey,
      buttons: input.buttons,
    })
    for (const r of recipients) {
      if (r.id === sender.id) continue
      await deliverChatBroadcastMessage(prisma, sender.id, r.id, encoded, fastify)
      chatCount++
    }
  }

  return {
    recipientCount: recipients.length,
    mailCount,
    chatCount,
    campaignKey: resolvedCampaignKey,
  }
}

export async function recordSocialClick(
  prisma: PrismaClient,
  profileId: string,
  campaignKey: string,
  buttonId: string,
  mailId?: string
): Promise<BonusClaimState> {
  const existing = await prisma.mailBonusClaim.findUnique({
    where: { profileId_campaignKey: { profileId, campaignKey } },
  })

  const nextClicks = Array.from(new Set([...(existing?.clickedKeys ?? []), buttonId]))

  const saved = existing
    ? await prisma.mailBonusClaim.update({
        where: { id: existing.id },
        data: {
          clickedKeys: nextClicks,
          ...(mailId && !existing.mailId ? { mailId } : {}),
        },
      })
    : await prisma.mailBonusClaim.create({
        data: {
          profileId,
          campaignKey,
          mailId: mailId || null,
          clickedKeys: nextClicks,
        },
      })

  return {
    clickedKeys: saved.clickedKeys,
    claimed: Boolean(saved.claimedAt),
    claimedCredits: saved.credits,
  }
}

export async function claimSocialMailBonus(
  prisma: PrismaClient,
  profileId: string,
  campaignKey: string,
  mailId?: string
): Promise<
  | { success: true; alreadyClaimed: boolean; balance: number; bonusCredits: number; bonusState: BonusClaimState }
  | { success: false; code: string; missingKeys?: string[]; message: string }
> {
  const cfg = await getBroadcastConfig(prisma)
  const mail = mailId
    ? await prisma.mailMessage.findUnique({ where: { id: mailId } })
    : await prisma.mailMessage.findFirst({
        where: { recipientId: profileId, campaignKey, isOfficial: true },
        orderBy: { createdAt: 'desc' },
      })

  let buttons: MailActionButton[] = []
  if (mail) {
    buttons = parseMailButtons(mail.buttonsJson)
  } else if (campaignKey === WELCOME_CAMPAIGN_KEY) {
    buttons = buildWelcomeButtons(cfg)
  }

  const bonusBtn = buttons.find((b) => b.action === 'claim_bonus')
  const rewardAmount = bonusBtn?.bonusCredits || (campaignKey === WELCOME_CAMPAIGN_KEY ? cfg.bonusCredits : 0)
  if (rewardAmount <= 0) {
    return { success: false, code: 'NO_BONUS_AVAILABLE', message: 'No bonus credits configured for this message' }
  }

  const requiredLinkIds = buttons
    .filter((b) => b.action === 'link' && Boolean(b.url?.trim()))
    .map((b) => b.id)

  const existingClaim = await prisma.mailBonusClaim.findUnique({
    where: { profileId_campaignKey: { profileId, campaignKey } },
  })

  if (existingClaim?.claimedAt) {
    const prof = await prisma.profile.findUnique({ where: { id: profileId }, select: { credits: true } })
    return {
      success: true,
      alreadyClaimed: true,
      balance: prof?.credits ?? 0,
      bonusCredits: existingClaim.credits,
      bonusState: {
        clickedKeys: existingClaim.clickedKeys,
        claimed: true,
        claimedCredits: existingClaim.credits,
      },
    }
  }

  const clickedSet = new Set(existingClaim?.clickedKeys ?? [])
  const missingKeys = requiredLinkIds.filter((k) => !clickedSet.has(k))
  if (missingKeys.length > 0) {
    return {
      success: false,
      code: 'SOCIAL_LINKS_REQUIRED',
      missingKeys,
      message: 'Please open the Telegram and X links first, then claim your credits.',
    }
  }

  const outcome = await prisma.$transaction(async (tx) => {
    const updatedProfile = await tx.profile.update({
      where: { id: profileId },
      data: { credits: { increment: rewardAmount } },
      select: { credits: true },
    })

    await tx.creditTransaction.create({
      data: {
        profileId,
        amount: rewardAmount,
        balanceAfter: updatedProfile.credits,
        type: 'social_bonus',
        description: `DatingWheel welcome bonus (+${rewardAmount} cr)`,
      },
    })

    const claim = await tx.mailBonusClaim.upsert({
      where: { profileId_campaignKey: { profileId, campaignKey } },
      update: {
        credits: rewardAmount,
        claimedAt: new Date(),
        ...(mailId && { mailId }),
      },
      create: {
        profileId,
        campaignKey,
        mailId: mailId || mail?.id || null,
        clickedKeys: Array.from(clickedSet),
        credits: rewardAmount,
        claimedAt: new Date(),
      },
    })

    if (mail) {
      await tx.mailMessage
        .update({
          where: { id: mail.id },
          data: { isRead: true },
        })
        .catch(() => {})
    }

    return { balance: updatedProfile.credits, claim }
  })

  return {
    success: true,
    alreadyClaimed: false,
    balance: outcome.balance,
    bonusCredits: rewardAmount,
    bonusState: {
      clickedKeys: outcome.claim.clickedKeys,
      claimed: true,
      claimedCredits: outcome.claim.credits,
    },
  }
}
