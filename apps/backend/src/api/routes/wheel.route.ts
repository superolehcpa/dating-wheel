import crypto from 'node:crypto'
import { FastifyPluginAsync } from 'fastify'
import { z } from 'zod'
import {
  ALL_EMOTES,
  EMOTE_COOLDOWN_MS,
  STARTER_WAVE_EMOTE,
  WHEEL_REWARDS,
  formatEmoteCooldown,
  getEmoteByKey,
} from '@shared/emotes'
import { sendError } from '../helpers'
import { CreditsService, InsufficientCreditsError } from '@/services/credits.service'
import { MessageService } from '@/services/messaging.service'
import { broadcastNewMessage } from '@/services/messageBroadcast'
import { mapMessageToDTO } from '../mappers/messaging.mappers'

const SPIN_COST_CREDITS = 10
const WELCOME_FREE_SPINS = 3
const WHEEL_SECTORS = 8

const PartnerParamsSchema = z.object({
  partnerId: z.string().min(1),
})

const WavePayloadSchema = z.object({
  emoteKey: z.string().trim().min(1).default('wave_hi'),
  note: z.string().trim().max(200).optional(),
})

class CooldownActiveError extends Error {
  constructor(public readonly nextAvailableAt: Date) {
    super('COOLDOWN_ACTIVE')
  }
}

function pickWeightedReward() {
  const totalWeight = WHEEL_REWARDS.reduce((sum, item) => sum + Math.max(1, item.weight), 0)
  let roll = crypto.randomInt(totalWeight)
  for (let i = 0; i < WHEEL_REWARDS.length; i++) {
    const w = Math.max(1, WHEEL_REWARDS[i]!.weight)
    if (roll < w) return { index: i, reward: WHEEL_REWARDS[i]! }
    roll -= w
  }
  return { index: 0, reward: WHEEL_REWARDS[0]! }
}

/**
 * Mystery Wheel & Wave/Reactions endpoints (/api/wheel/*).
 * Note: Does NOT expose prize tables upfront — only awards on spin.
 */
const wheelRoutes: FastifyPluginAsync = async (fastify) => {
  const prisma = fastify.prisma
  const creditsSvc = CreditsService.getInstance()
  const msgSvc = MessageService.getInstance()

  async function computeWheelAllowance(profileId: string) {
    const startOfDay = new Date()
    startOfDay.setUTCHours(0, 0, 0, 0)

    const [profile, totalSpins, todayFreeSpins] = await Promise.all([
      prisma.profile.findUniqueOrThrow({
        where: { id: profileId },
        select: {
          credits: true,
          profileKind: true,
          isVerified: true,
          isFreeAccount: true,
          user: { select: { isAgency: true } },
        },
      }),
      prisma.wheelSpinLog.count({ where: { profileId } }),
      prisma.wheelSpinLog.count({
        where: { profileId, costCredits: 0, createdAt: { gte: startOfDay } },
      }),
    ])

    const welcomeLeft = Math.max(0, WELCOME_FREE_SPINS - totalSpins)
    const dailyBonus = todayFreeSpins === 0 ? 1 : 0
    const freeSpinsLeft = Math.max(welcomeLeft, dailyBonus)
    const canBuyWithCredits =
      profile.profileKind === 'client' &&
      !profile.isVerified &&
      !profile.isFreeAccount &&
      !profile.user.isAgency
    const isUnlimitedFree = Boolean(profile.isFreeAccount || profile.profileKind === 'model')

    return {
      credits: profile.credits,
      freeSpinsLeft: isUnlimitedFree ? Math.max(freeSpinsLeft, 1) : freeSpinsLeft,
      isUnlimitedFree,
      canPayExtraSpins: canBuyWithCredits && profile.credits >= SPIN_COST_CREDITS,
      canBuyCredits: canBuyWithCredits,
    }
  }

  async function getUnlockedReactions(profileId: string) {
    const rows = await prisma.inventoryItem.findMany({
      where: { profileId, quantity: { gt: 0 }, emoteKey: { in: ALL_EMOTES.map((e) => e.key) } },
      orderBy: [{ updatedAt: 'desc' }],
    })

    return rows
      .map((row) => {
        const meta = getEmoteByKey(row.emoteKey)
        if (!meta || meta.key === 'wave_hi') return null
        return {
          id: row.id,
          emoteKey: row.emoteKey,
          quantity: row.quantity,
          timesUsed: row.timesUsed,
          obtainedAt: row.obtainedAt.toISOString(),
          ...meta,
        }
      })
      .filter(Boolean)
  }

  async function getActiveCooldowns(profileId: string): Promise<Record<string, string>> {
    const cutoff = new Date(Date.now() - EMOTE_COOLDOWN_MS)
    const rows = await prisma.emoteCooldown.findMany({
      where: { profileId, lastUsedAt: { gt: cutoff } },
    })
    const map: Record<string, string> = {}
    for (const r of rows) {
      map[r.emoteKey] = new Date(r.lastUsedAt.getTime() + EMOTE_COOLDOWN_MS).toISOString()
    }
    return map
  }

  /** GET /api/wheel/state — minimal state without leaking prize lists */
  fastify.get('/state', { onRequest: [fastify.authenticate] }, async (req, reply) => {
    const myId = req.session.profileId
    const [allowance, reactions, cooldowns] = await Promise.all([
      computeWheelAllowance(myId),
      getUnlockedReactions(myId),
      getActiveCooldowns(myId),
    ])

    return reply.send({
      success: true,
      sectorCount: WHEEL_SECTORS,
      spinCostCredits: SPIN_COST_CREDITS,
      ...allowance,
      inventory: reactions,
      cooldowns,
    })
  })

  /** GET /api/wheel/inventory — unlocked non-starter reactions for Wave modal & chat */
  fastify.get('/inventory', { onRequest: [fastify.authenticate] }, async (req, reply) => {
    const myId = req.session.profileId
    const [reactions, cooldowns] = await Promise.all([
      getUnlockedReactions(myId),
      getActiveCooldowns(myId),
    ])
    return reply.send({
      success: true,
      starterWave: STARTER_WAVE_EMOTE,
      inventory: reactions,
      cooldowns,
    })
  })

  /** POST /api/wheel/spin — weighted spin awarding Wave, Air Kiss, Wink, or 5..20 credits */
  fastify.post('/spin', { onRequest: [fastify.authenticate] }, async (req, reply) => {
    const myId = req.session.profileId
    const allowance = await computeWheelAllowance(myId)
    const isFree = allowance.freeSpinsLeft > 0 || allowance.isUnlimitedFree
    const costCredits = isFree ? 0 : SPIN_COST_CREDITS

    if (!isFree && !allowance.canPayExtraSpins) {
      return reply.code(402).send({
        success: false,
        code: 'INSUFFICIENT_CREDITS',
        required: SPIN_COST_CREDITS,
        balance: allowance.credits,
        message: `Need ${SPIN_COST_CREDITS} credits for an extra spin (or wait for your daily free spin).`,
      })
    }

    const { index, reward } = pickWeightedReward()
    const sectorIndex = index % WHEEL_SECTORS

    try {
      const result = await prisma.$transaction(async (tx) => {
        let balance = allowance.credits
        if (costCredits > 0) {
          balance = await creditsSvc.adjustCredits(
            myId,
            -costCredits,
            'wheel_spin',
            'Lucky Wheel spin',
            tx
          )
        }

        if (reward.kind === 'credits' && reward.creditsAmount) {
          balance = await creditsSvc.adjustCredits(
            myId,
            reward.creditsAmount,
            'wheel_win',
            `Lucky Wheel reward (+${reward.creditsAmount} credits)`,
            tx
          )
        } else if (reward.emoteKey) {
          await tx.inventoryItem.upsert({
            where: { profileId_emoteKey: { profileId: myId, emoteKey: reward.emoteKey } },
            create: { profileId: myId, emoteKey: reward.emoteKey, quantity: 1 },
            update: { quantity: { increment: 1 } },
          })
        }

        await tx.wheelSpinLog.create({
          data: {
            profileId: myId,
            emoteKey: reward.key,
            costCredits,
          },
        })

        return { balance }
      })

      const [nextAllowance, reactions] = await Promise.all([
        computeWheelAllowance(myId),
        getUnlockedReactions(myId),
      ])

      return reply.send({
        success: true,
        winningIndex: sectorIndex,
        reward,
        costCredits,
        balance: result.balance,
        freeSpinsLeft: nextAllowance.freeSpinsLeft,
        canPayExtraSpins: nextAllowance.canPayExtraSpins,
        inventory: reactions,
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
      return sendError(reply, 500, 'Spin failed')
    }
  })

  /** POST /api/wheel/wave/:partnerId — send Wave, Air Kiss, or Wink reaction to a profile */
  fastify.post('/wave/:partnerId', { onRequest: [fastify.authenticate] }, async (req, reply) => {
    const params = PartnerParamsSchema.safeParse(req.params)
    const parsed = WavePayloadSchema.safeParse(req.body ?? {})
    if (!params.success || !parsed.success) return sendError(reply, 400, 'Invalid wave payload')

    const myId = req.session.profileId
    const partnerId = params.data.partnerId
    if (myId === partnerId) return sendError(reply, 400, 'Cannot wave at yourself')

    const { emoteKey, note } = parsed.data
    const emote = ALL_EMOTES.find((e) => e.key === emoteKey)
    if (!emote) return sendError(reply, 400, 'Unknown reaction')

    try {
      const result = await prisma.$transaction(async (tx) => {
        const now = new Date()
        const cutoff = new Date(now.getTime() - EMOTE_COOLDOWN_MS)

        const existingCd = await tx.emoteCooldown.findUnique({
          where: { profileId_emoteKey: { profileId: myId, emoteKey: emote.key } },
        })
        if (existingCd && existingCd.lastUsedAt > cutoff) {
          throw new CooldownActiveError(
            new Date(existingCd.lastUsedAt.getTime() + EMOTE_COOLDOWN_MS)
          )
        }

        if (existingCd) {
          const claimed = await tx.emoteCooldown.updateMany({
            where: {
              profileId: myId,
              emoteKey: emote.key,
              lastUsedAt: { lte: cutoff },
            },
            data: { lastUsedAt: now },
          })
          if (claimed.count === 0) {
            throw new CooldownActiveError(new Date(now.getTime() + EMOTE_COOLDOWN_MS))
          }
        } else {
          await tx.emoteCooldown.create({
            data: { profileId: myId, emoteKey: emote.key, lastUsedAt: now },
          })
        }

        if (emote.key !== 'wave_hi') {
          const dec = await tx.inventoryItem.updateMany({
            where: { profileId: myId, emoteKey: emote.key, quantity: { gte: 1 } },
            data: { quantity: { decrement: 1 }, timesUsed: { increment: 1 } },
          })
          if (dec.count === 0) {
            throw new Error('NO_EMOTE_STOCK')
          }
        }

        const { convo } = await msgSvc.resolveConversation(tx, myId, partnerId)
        if (convo.status === 'BLOCKED') throw new Error('BLOCKED')
        if (convo.status === 'INITIATED' && convo.initiatorProfileId !== myId) {
          await msgSvc.acceptConversationOnReply(tx, convo.id)
        }

        const encoded = note ? `[emote:${emote.key}] ${note}` : `[emote:${emote.key}]`
        const sendRes = await msgSvc.sendMessage(tx, convo.id, myId, encoded, 'text/plain')

        await tx.conversationParticipant.updateMany({
          where: { conversationId: convo.id, profileId: myId },
          data: { lastReadAt: new Date() },
        })

        return { convoId: convo.id, message: sendRes.message }
      })

      const partnerMsg = mapMessageToDTO(result.message as any, partnerId)
      const myMsg = mapMessageToDTO(result.message as any, myId)
      await broadcastNewMessage(fastify, partnerId, partnerMsg).catch(() => {})

      const [reactions, cooldowns] = await Promise.all([
        getUnlockedReactions(myId),
        getActiveCooldowns(myId),
      ])
      return reply.send({
        success: true,
        emote,
        conversationId: result.convoId,
        message: myMsg,
        inventory: reactions,
        cooldowns,
      })
    } catch (err: any) {
      if (err instanceof CooldownActiveError || err?.code === 'P2002') {
        const cooldowns = await getActiveCooldowns(myId)
        const nextIso =
          err instanceof CooldownActiveError
            ? err.nextAvailableAt.toISOString()
            : cooldowns[emote.key] || new Date(Date.now() + EMOTE_COOLDOWN_MS).toISOString()
        const remainingMs = Math.max(0, new Date(nextIso).getTime() - Date.now())
        return reply.code(429).send({
          success: false,
          code: 'COOLDOWN_ACTIVE',
          emoteKey: emote.key,
          nextAvailableAt: nextIso,
          retryAfterSeconds: Math.ceil(remainingMs / 1000),
          cooldowns,
          message: `${emote.name} is on a 6-hour cooldown. Ready again in ${formatEmoteCooldown(remainingMs)}.`,
        })
      }
      if (err?.message === 'NO_EMOTE_STOCK') {
        return reply.code(400).send({
          success: false,
          code: 'EMPTY_EMOTE_STOCK',
          message: 'This reaction is currently unavailable.',
        })
      }
      if (err?.message === 'BLOCKED') {
        return sendError(reply, 403, 'Conversation is blocked')
      }
      fastify.log.error(err)
      return sendError(reply, 500, 'Failed to send wave')
    }
  })
}

export default wheelRoutes
