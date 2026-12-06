export type EmoteRarity = 'starter' | 'rare' | 'epic' | 'legendary'

export interface EmoteDefinition {
  key: string
  name: string
  tagline: string
  rarity: EmoteRarity
  bgColor: string
  accentColor: string
  glowColor: string
  labelColor: string
  effect: 'wave' | 'pulse' | 'float'
  svgMarkup: string
}

export interface WheelRewardDefinition {
  key: string
  kind: 'emote' | 'credits'
  name: string
  subtitle: string
  emoteKey?: string
  creditsAmount?: number
  weight: number
  accentColor: string
  glowColor: string
  svgMarkup: string
}

export const STARTER_WAVE_EMOTE: EmoteDefinition = {
  key: 'wave_hi',
  name: 'Wave',
  tagline: 'Send a friendly wave',
  rarity: 'starter',
  bgColor: '#1E3A8A',
  accentColor: '#60A5FA',
  glowColor: 'rgba(37, 99, 235, 0.28)',
  labelColor: '#FFFFFF',
  effect: 'wave',
  svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64">
    <circle cx="32" cy="32" r="28" fill="#EFF6FF"/>
    <path d="M22 33V19a3 3 0 0 1 6 0v11m0-13a3 3 0 0 1 6 0v13m0-11a3 3 0 0 1 6 0v13m0-8a3 3 0 0 1 6 0v13c0 8.5-6.2 14.5-14.5 14.5-6.6 0-11.3-3.6-14.5-9.5l-4-7.4a3 3 0 0 1 5.2-3l3.8 6.4" fill="#FDBA74" stroke="#15325C" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M13 15c2-3 5-5 8-6M47 12c3 1.5 5.5 4 7 7" stroke="#2563EB" stroke-width="2.6" stroke-linecap="round"/>
  </svg>`,
}

export const AIR_KISS_EMOTE: EmoteDefinition = {
  key: 'air_kiss',
  name: 'Air Kiss',
  tagline: 'Warm blowing kiss',
  rarity: 'epic',
  bgColor: '#BE185D',
  accentColor: '#FDA4AF',
  glowColor: 'rgba(216, 49, 91, 0.34)',
  labelColor: '#FFFFFF',
  effect: 'float',
  svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64">
    <circle cx="32" cy="32" r="28" fill="#FFF1F2"/>
    <path d="M15 35c5-6.5 11.5-7 17-3 5.5-4 12-3.5 17 3-5.5 7-11 10.5-17 10.5S20.5 42 15 35Z" fill="#FB7185" stroke="#9F1239" stroke-width="2.4" stroke-linejoin="round"/>
    <path d="M46 21c-2.5-3.2-7-2.2-7 1.5 0 3.2 4 6 7 8 3-2 7-4.8 7-8 0-3.7-4.5-4.7-7-1.5Z" fill="#E11D48"/>
    <path d="M17 24c2-1.8 4-2.5 6-2.5" stroke="#FB7185" stroke-width="2.2" stroke-linecap="round"/>
  </svg>`,
}

export const WINK_EMOTE: EmoteDefinition = {
  key: 'wink',
  name: 'Wink',
  tagline: 'Playful wink',
  rarity: 'rare',
  bgColor: '#15325C',
  accentColor: '#FDE047',
  glowColor: 'rgba(21, 50, 92, 0.28)',
  labelColor: '#FFFFFF',
  effect: 'pulse',
  svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64">
    <circle cx="32" cy="32" r="26" fill="#FEF08A" stroke="#15325C" stroke-width="2.5"/>
    <circle cx="24" cy="27" r="3.4" fill="#15325C"/>
    <path d="M36 27c2.2-3 6.4-3 8.6 0" fill="none" stroke="#15325C" stroke-width="2.8" stroke-linecap="round"/>
    <path d="M22 38c3.6 4.8 10.4 6.5 18 3.6" fill="none" stroke="#15325C" stroke-width="2.8" stroke-linecap="round"/>
    <path d="m49 14 1.8 3.8 3.8 1.8-3.8 1.8-1.8 3.8-1.8-3.8-3.8-1.8 3.8-1.8Z" fill="#60A5FA" stroke="#15325C" stroke-width="1.3"/>
  </svg>`,
}

export const ALL_EMOTES: EmoteDefinition[] = [
  STARTER_WAVE_EMOTE,
  AIR_KISS_EMOTE,
  WINK_EMOTE,
]

function creditBadgeSvg(amount: number): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64">
    <circle cx="32" cy="32" r="27" fill="#FEF9EC" stroke="#D97706" stroke-width="2.6"/>
    <circle cx="32" cy="32" r="21" fill="none" stroke="#F59E0B" stroke-width="1.4" stroke-dasharray="3 3"/>
    <text x="32" y="38" text-anchor="middle" font-family="system-ui, -apple-system, sans-serif" font-size="18" font-weight="800" fill="#15325C">+${amount}</text>
  </svg>`
}

export const WHEEL_REWARDS: WheelRewardDefinition[] = [
  {
    key: 'wave_hi',
    kind: 'emote',
    emoteKey: 'wave_hi',
    name: 'Wave',
    subtitle: 'Friendly wave unlocked',
    weight: 18,
    accentColor: '#2563EB',
    glowColor: STARTER_WAVE_EMOTE.glowColor,
    svgMarkup: STARTER_WAVE_EMOTE.svgMarkup,
  },
  {
    key: 'credits_5',
    kind: 'credits',
    creditsAmount: 5,
    name: '+5 Credits',
    subtitle: 'Added to your balance',
    weight: 22,
    accentColor: '#D97706',
    glowColor: 'rgba(217, 119, 6, 0.28)',
    svgMarkup: creditBadgeSvg(5),
  },
  {
    key: 'air_kiss',
    kind: 'emote',
    emoteKey: 'air_kiss',
    name: 'Air Kiss',
    subtitle: 'Special reaction unlocked',
    weight: 14,
    accentColor: '#D8315B',
    glowColor: AIR_KISS_EMOTE.glowColor,
    svgMarkup: AIR_KISS_EMOTE.svgMarkup,
  },
  {
    key: 'credits_10',
    kind: 'credits',
    creditsAmount: 10,
    name: '+10 Credits',
    subtitle: 'Added to your balance',
    weight: 16,
    accentColor: '#D97706',
    glowColor: 'rgba(217, 119, 6, 0.3)',
    svgMarkup: creditBadgeSvg(10),
  },
  {
    key: 'wink',
    kind: 'emote',
    emoteKey: 'wink',
    name: 'Wink',
    subtitle: 'Special reaction unlocked',
    weight: 14,
    accentColor: '#15325C',
    glowColor: WINK_EMOTE.glowColor,
    svgMarkup: WINK_EMOTE.svgMarkup,
  },
  {
    key: 'credits_15',
    kind: 'credits',
    creditsAmount: 15,
    name: '+15 Credits',
    subtitle: 'Added to your balance',
    weight: 10,
    accentColor: '#B45309',
    glowColor: 'rgba(180, 83, 9, 0.32)',
    svgMarkup: creditBadgeSvg(15),
  },
  {
    key: 'credits_20',
    kind: 'credits',
    creditsAmount: 20,
    name: '+20 Credits',
    subtitle: 'Top credit prize added',
    weight: 6,
    accentColor: '#B45309',
    glowColor: 'rgba(180, 83, 9, 0.38)',
    svgMarkup: creditBadgeSvg(20),
  },
]

export const EMOTE_COOLDOWN_HOURS = 6
export const EMOTE_COOLDOWN_MS = EMOTE_COOLDOWN_HOURS * 60 * 60 * 1000

export function formatEmoteCooldown(remainingMs: number): string {
  const totalSec = Math.max(0, Math.ceil(remainingMs / 1000))
  const hours = Math.floor(totalSec / 3600)
  const mins = Math.floor((totalSec % 3600) / 60)
  const secs = totalSec % 60
  if (hours > 0) return `${hours}h ${String(mins).padStart(2, '0')}m`
  if (mins > 0) return `${mins}m ${String(secs).padStart(2, '0')}s`
  return `${secs}s`
}

export function getEmoteByKey(key: string): EmoteDefinition | undefined {
  return ALL_EMOTES.find((e) => e.key === key)
}

export function parseEmoteMessage(content: string): { emote: EmoteDefinition; note: string } | null {
  const m = /^\[emote:([a-z0-9_]+)\](?:\s+(.*))?$/is.exec(content.trim())
  if (!m) return null
  const emote = getEmoteByKey(m[1]!)
  if (!emote) return null
  return { emote, note: (m[2] ?? '').trim() }
}
