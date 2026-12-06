export interface AdminProfileRow {
  id: string
  userId: string
  email: string
  roles: string[]
  isBlocked: boolean
  isAgency?: boolean
  agencyTitle?: string
  profileKind: 'client' | 'model'
  agencyOwnerId?: string | null
  publicName: string
  age: number | null
  gender: string | null
  country: string
  cityName: string
  occupation: string
  isActive: boolean
  isVerified: boolean
  accountSource: 'direct' | 'agency'
  agencyName: string
  isFreeAccount: boolean
  revenueSharePct: number
  earnedCredits: number
  credits: number
  photoCount: number
  primaryPhotoUrl?: string
  lastSeenAt?: string | null
  createdAt: string
}

export interface AgencyOption {
  userId: string
  email: string
  agencyTitle: string
  ownerName: string
}

export interface AgencyCardRow {
  userId: string
  profileId: string | null
  email: string
  ownerName: string
  agencyTitle: string
  modelsCount: number
  verifiedCount: number
  onlineCount: number
  freeCount: number
  totalEarnedCredits: number
  models: AdminProfileRow[]
}

export function friendlyApiError(err: unknown, fallback: string): string {
  const raw = err instanceof Error ? err.message : ''
  const body = raw.replace(/^\d{3}:\s*/, '')
  try {
    const parsed = JSON.parse(body)
    if (parsed?.message) return String(parsed.message)
  } catch {
    if (body) return body
  }
  return fallback
}

export function formatRuDate(value: string): string {
  return new Date(value).toLocaleDateString('ru-RU')
}

export function downloadCsv(filename: string, headers: string[], rows: (string | number | null | undefined)[][]) {
  const csv = [headers, ...rows]
    .map((row) => row.map((cell) => `"${String(cell ?? '').replace(/"/g, '""')}"`).join(','))
    .join('\n')
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' })
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = filename
  link.click()
  URL.revokeObjectURL(link.href)
}
