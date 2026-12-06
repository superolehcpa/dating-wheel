import { appConfig } from '@/lib/appconfig'
import { ImageService } from '@/services/image.service'

const ONLINE_WINDOW_MS = 15 * 60 * 1000

/** Computes whole years from a Date of birth, or null if absent. */
export function computeAge(birthday: Date | null | undefined): number | null {
  if (!birthday) return null
  const now = new Date()
  let age = now.getUTCFullYear() - birthday.getUTCFullYear()
  const monthDiff = now.getUTCMonth() - birthday.getUTCMonth()
  if (monthDiff < 0 || (monthDiff === 0 && now.getUTCDate() < birthday.getUTCDate())) {
    age--
  }
  return age
}

/** Formats a Profile record into the Finder/Public/Sidebar DTO expected by the UI. */
export function mapFinderProfile(
  profile: {
    id: string
    publicName: string
    country: string
    cityName: string
    birthday: Date | null
    gender: string | null
    relationship: string | null
    work: string
    languages: string[]
    prefAgeMin: number | null
    prefAgeMax: number | null
    profileKind?: string
    isVerified: boolean
    accountSource: string
    agencyName: string
    agencyOwnerId?: string | null
    isFreeAccount: boolean
    revenueSharePct: number
    earnedCredits: number
    videoCount: number
    bodyType: string
    englishLevel: string
    lookingFor: string
    personalityType: string
    traits: string[]
    hobbies: string[]
    activitySummary?: { lastSeenAt: Date } | null
    localized?: { field: string; locale: string; value: string }[]
    profileImages?: {
      isRestricted: boolean
      image: { id: string; storagePath: string; altText: string }
    }[]
  },
  options: {
    isFavorited?: boolean
    isLiked?: boolean
    isBlocked?: boolean
    isHidden?: boolean
  } = {}
) {
  const imgSvc = ImageService.getInstance()
  const photos = (profile.profileImages ?? []).map((att) => {
    const urls = imgSvc.getImageUrls(att.image)
    const bySize = Object.fromEntries(urls.map((u) => [u.size, u.url]))
    return {
      id: att.image.id,
      thumb: bySize.thumb ?? bySize.card ?? '',
      card: bySize.card ?? bySize.profile ?? '',
      profile: bySize.profile ?? bySize.full ?? bySize.card ?? '',
      full: bySize.full ?? bySize.original ?? '',
      isRestricted: att.isRestricted,
      altText: att.image.altText,
    }
  })

  const bioEntry =
    profile.localized?.find((f) => f.field === 'introDating' && f.locale === 'en') ??
    profile.localized?.find((f) => f.field === 'introSocial' && f.locale === 'en') ??
    profile.localized?.[0]

  const lastSeenAt = profile.activitySummary?.lastSeenAt
  const isOnline = lastSeenAt ? Date.now() - lastSeenAt.getTime() < ONLINE_WINDOW_MS : false

  return {
    id: profile.id,
    publicName: profile.publicName,
    age: computeAge(profile.birthday) ?? 25,
    gender: profile.gender ?? 'unspecified',
    country: profile.country,
    cityName: profile.cityName,
    profileKind: profile.profileKind ?? 'client',
    isVerified: profile.isVerified,
    isSystemSender: Boolean(appConfig.ADMIN_PROFILE_ID && profile.id === appConfig.ADMIN_PROFILE_ID),
    accountSource: profile.accountSource,
    agencyName: profile.agencyName,
    agencyOwnerId: profile.agencyOwnerId ?? null,
    isFreeAccount: profile.isFreeAccount,
    revenueSharePct: profile.revenueSharePct,
    earnedCredits: profile.earnedCredits,
    isOnline,
    photoCount: photos.length,
    videoCount: profile.videoCount,
    primaryPhotoUrl: photos[0]?.card || photos[0]?.profile || '',
    photos,
    bio: bioEntry?.value ?? '',
    lookingFor: profile.lookingFor || 'Serious relationship',
    agePrefMin: profile.prefAgeMin ?? 18,
    agePrefMax: profile.prefAgeMax ?? 100,
    personalityType: profile.personalityType,
    bodyType: profile.bodyType,
    relationship: profile.relationship ?? 'unspecified',
    occupation: profile.work,
    englishLevel: profile.englishLevel,
    otherLanguages: profile.languages,
    traits: profile.traits,
    hobbies: profile.hobbies,
    isFavorited: Boolean(options.isFavorited),
    isLiked: Boolean(options.isLiked),
    isBlocked: Boolean(options.isBlocked),
    isHidden: Boolean(options.isHidden),
  }
}

export const finderProfileInclude = {
  activitySummary: { select: { lastSeenAt: true } },
  localized: { select: { field: true, locale: true, value: true } },
  profileImages: {
    orderBy: { position: 'asc' as const },
    include: {
      image: { select: { id: true, storagePath: true, altText: true } },
    },
  },
}
