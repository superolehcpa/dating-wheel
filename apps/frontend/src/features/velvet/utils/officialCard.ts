export type MailActionVariant = 'telegram' | 'x' | 'bonus' | 'primary' | 'dark' | 'outline'

export interface MailActionButton {
  id: string
  label: string
  url?: string
  variant: MailActionVariant
  action: 'link' | 'claim_bonus'
  bonusCredits?: number
}

export interface BonusClaimState {
  clickedKeys: string[]
  claimed: boolean
  claimedCredits: number
}

export interface OfficialChatCardPayload {
  subject: string
  body: string
  campaignKey: string
  buttons: MailActionButton[]
}

const DW_CARD_PREFIX = '[dw_card]'

export function parseOfficialChatCard(content?: string | null): OfficialChatCardPayload | null {
  if (!content || !content.startsWith(DW_CARD_PREFIX)) return null
  try {
    const raw = JSON.parse(content.slice(DW_CARD_PREFIX.length))
    if (raw && typeof raw === 'object' && typeof raw.body === 'string') {
      return {
        subject: typeof raw.subject === 'string' ? raw.subject : 'DatingWheel Official',
        body: raw.body,
        campaignKey: typeof raw.campaignKey === 'string' ? raw.campaignKey : '',
        buttons: Array.isArray(raw.buttons) ? raw.buttons : [],
      }
    }
  } catch {
    return null
  }
  return null
}

export function formatOfficialCardPreview(content?: string | null): string | null {
  const card = parseOfficialChatCard(content)
  if (!card) return null
  return `📢 ${card.subject}`
}
