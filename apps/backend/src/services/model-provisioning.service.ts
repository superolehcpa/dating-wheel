import fs from 'node:fs'
import path from 'node:path'
import type { PrismaClient } from '@prisma/client'
import sharp from 'sharp'
import { z } from 'zod'
import { appConfig } from '@/lib/appconfig'

export const StringListSchema = z
  .union([z.array(z.string()), z.string()])
  .optional()
  .transform((val) => {
    if (!val) return []
    if (Array.isArray(val)) return val.map((s) => s.trim()).filter(Boolean)
    return val
      .split(/[;,]/)
      .map((s) => s.trim())
      .filter(Boolean)
  })

export const BulkImportItemSchema = z.object({
  email: z.string().trim().email().optional().or(z.literal('')),
  publicName: z.string().trim().min(1).max(80),
  age: z.coerce.number().int().min(18).max(99).optional(),
  gender: z.enum(['male', 'female', 'unspecified', 'other']).optional(),
  country: z.string().trim().max(80).optional(),
  cityName: z.string().trim().max(80).optional(),
  work: z.string().trim().max(120).optional(),
  bio: z.string().trim().max(2000).optional(),
  lookingFor: z.string().trim().max(120).optional(),
  bodyType: z.string().trim().max(60).optional(),
  englishLevel: z.string().trim().max(60).optional(),
  personalityType: z.string().trim().max(60).optional(),
  traits: StringListSchema,
  hobbies: StringListSchema,
  credits: z.coerce.number().int().min(0).optional(),
  isVerified: z.boolean().optional(),
  isOnline: z.boolean().optional(),
  profileKind: z.enum(['client', 'model']).optional(),
  accountSource: z.enum(['direct', 'agency']).optional(),
  agencyName: z.string().trim().max(80).optional(),
  agencyOwnerId: z.string().trim().nullable().optional(),
  isFreeAccount: z.boolean().optional(),
  revenueSharePct: z.coerce.number().int().min(0).max(100).optional(),
  photoBase64: z.string().optional(),
  photoUrl: z.string().trim().optional(),
})

export const BulkImportOptionsSchema = z.object({
  defaultGender: z.enum(['male', 'female', 'unspecified', 'other']).default('female'),
  defaultCountry: z.string().trim().max(80).default(''),
  defaultCredits: z.coerce.number().int().min(0).default(20),
  defaultKind: z.enum(['client', 'model']).default('model'),
  defaultVerified: z.boolean().default(true),
  defaultOnline: z.boolean().default(true),
  defaultSource: z.enum(['direct', 'agency']).default('direct'),
  defaultAgencyName: z.string().trim().max(80).default(''),
  defaultAgencyOwnerId: z.string().trim().nullable().optional(),
  defaultFreeAccount: z.boolean().default(false),
  defaultRevenueSharePct: z.coerce.number().int().min(0).max(100).default(50),
  generateAvatarIfEmpty: z.boolean().default(true),
  updateExisting: z.boolean().default(true),
})

export type BulkImportItemInput = z.infer<typeof BulkImportItemSchema>
export type BulkImportOptions = z.infer<typeof BulkImportOptionsSchema>

const AVATAR_PALETTES = [
  { bg1: '#DBEAFE', bg2: '#60A5FA', accent: '#15325C', hair: '#27272A', skin: '#F2D0BD' },
  { bg1: '#FFE4E6', bg2: '#FDA4AF', accent: '#D8315B', hair: '#4A2C2A', skin: '#F5D5C6' },
  { bg1: '#FFEDD5', bg2: '#FDBA74', accent: '#FF6B35', hair: '#3B2314', skin: '#EFC6AF' },
  { bg1: '#D1FAE5', bg2: '#6EE7B7', accent: '#3A7D44', hair: '#2D1E18', skin: '#EAC1A9' },
  { bg1: '#EDE9FE', bg2: '#C4B5FD', accent: '#4C1D95', hair: '#1F1B24', skin: '#F6DBD0' },
]

export function makeStudioPortraitSvg(idx: number): Buffer {
  const pal = AVATAR_PALETTES[Math.abs(idx) % AVATAR_PALETTES.length]!
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="1000" viewBox="0 0 900 1000">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${pal.bg1}" />
        <stop offset="100%" stop-color="${pal.bg2}" />
      </linearGradient>
      <radialGradient id="glow" cx="50%" cy="38%" r="48%">
        <stop offset="0%" stop-color="#FFFFFF" stop-opacity="0.72" />
        <stop offset="100%" stop-color="#FFFFFF" stop-opacity="0" />
      </radialGradient>
    </defs>
    <rect width="900" height="1000" fill="url(#bg)" />
    <circle cx="450" cy="360" r="360" fill="url(#glow)" />
    <circle cx="170" cy="210" r="85" fill="#FFFFFF" fill-opacity="0.24" />
    <circle cx="740" cy="250" r="65" fill="#FFFFFF" fill-opacity="0.2" />
    <path d="M210 1000 C215 760 305 660 450 660 C595 660 685 760 690 1000 Z" fill="${pal.accent}" fill-opacity="0.92" />
    <rect x="405" y="545" width="90" height="145" rx="44" fill="${pal.skin}" />
    <ellipse cx="450" cy="405" rx="145" ry="175" fill="${pal.hair}" />
    <ellipse cx="450" cy="425" rx="115" ry="145" fill="${pal.skin}" />
    <path d="M332 395 C340 285 560 285 568 395 C540 340 365 340 332 395 Z" fill="${pal.hair}" />
    <circle cx="408" cy="422" r="9" fill="#27272A" fill-opacity="0.78" />
    <circle cx="492" cy="422" r="9" fill="#27272A" fill-opacity="0.78" />
    <path d="M418 485 Q450 510 482 485" fill="none" stroke="${pal.accent}" stroke-width="7" stroke-linecap="round" />
  </svg>`
  return Buffer.from(svg)
}

export function decodeBase64Image(input: string): Buffer | null {
  try {
    const clean = input.includes(',') ? input.slice(input.indexOf(',') + 1) : input
    const buf = Buffer.from(clean, 'base64')
    return buf.length > 0 ? buf : null
  } catch {
    return null
  }
}

export async function fetchSafeRemoteImage(rawUrl: string): Promise<Buffer | null> {
  try {
    const url = new URL(rawUrl)
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null
    const host = url.hostname.toLowerCase()
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return null
    }
    const resp = await fetch(url.toString(), { signal: AbortSignal.timeout(5000) })
    if (!resp.ok) return null
    const len = Number(resp.headers.get('content-length') || 0)
    if (len > 8 * 1024 * 1024) return null
    const arr = await resp.arrayBuffer()
    if (arr.byteLength === 0 || arr.byteLength > 8 * 1024 * 1024) return null
    return Buffer.from(arr)
  } catch {
    return null
  }
}

export async function saveProfilePortrait(
  prisma: PrismaClient,
  profileId: string,
  sourceBuf: Buffer,
  altText: string
) {
  const slug = `imp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
  const uploadDir = path.join(path.resolve(appConfig.MEDIA_UPLOAD_DIR), 'images', profileId)
  fs.mkdirSync(uploadDir, { recursive: true })

  const img = sharp(sourceBuf).rotate()
  await img.clone().resize(128, 128, { fit: 'cover' }).webp({ quality: 80 }).toFile(path.join(uploadDir, `${slug}-thumb.webp`))
  await img.clone().resize(600, 760, { fit: 'cover' }).webp({ quality: 82 }).toFile(path.join(uploadDir, `${slug}-card.webp`))
  await img.clone().resize(900, 1000, { fit: 'cover' }).webp({ quality: 84 }).toFile(path.join(uploadDir, `${slug}-profile.webp`))
  await img.clone().resize(1000, null, { fit: 'inside' }).webp({ quality: 85 }).toFile(path.join(uploadDir, `${slug}-full.webp`))
  await img.clone().resize(1000, null, { fit: 'inside' }).jpeg({ quality: 85 }).toFile(path.join(uploadDir, `${slug}-original.jpg`))

  const createdImg = await prisma.image.create({
    data: {
      ownerProfileId: profileId,
      storagePath: `${profileId}/${slug}`,
      mimeType: 'image/jpeg',
      width: 900,
      height: 1000,
      hasFace: true,
      isModerated: true,
      altText: altText.slice(0, 80),
    },
  })

  await prisma.imageAttachment.create({
    data: {
      imageId: createdImg.id,
      profileId,
      isRestricted: false,
    },
  })
}

export interface AgencyProvisionContext {
  agencyOwnerId: string
  agencyTitle: string
}

/**
 * Provisions or updates one or more profiles from structured import data.
 * Used identically by both Main Admin bulk import and the Agency Cabinet.
 */
export async function bulkProvisionProfiles(
  prisma: PrismaClient,
  profiles: BulkImportItemInput[],
  options: BulkImportOptions,
  agencyContext?: AgencyProvisionContext
) {
  const originDomain = appConfig.brands[0]?.domain ?? 'localhost'
  let created = 0
  let updated = 0
  let skipped = 0
  const errors: { index: number; name: string; message: string }[] = []
  const importedIds: string[] = []

  for (let i = 0; i < profiles.length; i++) {
    const item = profiles[i]!
    try {
      const slugBase =
        item.publicName
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '') || 'member'
      const email =
        item.email && item.email.trim()
          ? item.email.trim().toLowerCase()
          : `${slugBase}-${Date.now().toString(36)}${i}@velvet.local`

      const existingUser = await prisma.user.findUnique({
        where: { email },
        include: { profile: { select: { id: true, agencyOwnerId: true } } },
      })

      if (existingUser && agencyContext && existingUser.profile?.agencyOwnerId !== agencyContext.agencyOwnerId) {
        errors.push({
          index: i,
          name: item.publicName,
          message: 'Email belongs to an account outside this agency',
        })
        continue
      }

      if (existingUser && !options.updateExisting) {
        skipped++
        continue
      }

      const age = item.age ?? 26
      const birthday = new Date(Date.UTC(new Date().getUTCFullYear() - age, 5, 15))
      const gender = item.gender ?? options.defaultGender
      const pronouns: 'she_her' | 'he_him' | 'they_them' =
        gender === 'female' ? 'she_her' : gender === 'male' ? 'he_him' : 'they_them'
      const country = item.country?.trim() || options.defaultCountry || ''
      const cityName = item.cityName?.trim() || ''
      const isVerified = agencyContext ? false : (item.isVerified ?? options.defaultVerified)
      const isOnline = item.isOnline ?? options.defaultOnline
      const credits = agencyContext ? (item.credits ?? 0) : (item.credits ?? options.defaultCredits)

      const accountSource = agencyContext ? 'agency' : (item.accountSource ?? options.defaultSource)
      const agencyName = agencyContext
        ? agencyContext.agencyTitle
        : accountSource === 'agency'
          ? (item.agencyName ?? options.defaultAgencyName ?? '')
          : ''

      let imgBuf: Buffer | null = null
      if (item.photoBase64) {
        imgBuf = decodeBase64Image(item.photoBase64)
      } else if (item.photoUrl) {
        imgBuf = await fetchSafeRemoteImage(item.photoUrl)
      }
      if (!imgBuf && !existingUser && options.generateAvatarIfEmpty) {
        imgBuf = makeStudioPortraitSvg(i)
      }

      const user = existingUser
        ? await prisma.user.update({
            where: { id: existingUser.id },
            data: { isRegistrationConfirmed: true },
          })
        : await prisma.user.create({
            data: {
              email,
              roles: ['user', 'user_dating'],
              originDomain,
              isRegistrationConfirmed: true,
              language: 'en',
            },
          })

      const profileKind = agencyContext ? 'model' : (item.profileKind ?? options.defaultKind ?? 'model')
      const resolvedAgencyOwnerId = agencyContext
        ? agencyContext.agencyOwnerId
        : accountSource === 'agency'
          ? (item.agencyOwnerId ?? options.defaultAgencyOwnerId ?? undefined)
          : undefined

      const profileData = {
        publicName: item.publicName,
        profileKind,
        gender,
        pronouns,
        birthday,
        country,
        cityName,
        work: item.work ?? '',
        lookingFor: item.lookingFor || 'Serious relationship',
        bodyType: item.bodyType || '',
        englishLevel: item.englishLevel || 'Good',
        personalityType: item.personalityType || 'Romantic',
        traits: item.traits,
        hobbies: item.hobbies,
        isVerified,
        accountSource,
        agencyName,
        ...(resolvedAgencyOwnerId ? { agencyOwnerId: resolvedAgencyOwnerId } : {}),
        isFreeAccount: item.isFreeAccount ?? options.defaultFreeAccount,
        revenueSharePct: item.revenueSharePct ?? options.defaultRevenueSharePct,
        isActive: true,
        isOnboarded: true,
        isSocialActive: true,
        isDatingActive: true,
        hasFace: Boolean(imgBuf) || Boolean(existingUser),
        languages: ['en'],
      }

      const prof = await prisma.profile.upsert({
        where: { userId: user.id },
        update: {
          ...profileData,
          ...(item.credits !== undefined ? { credits: item.credits } : {}),
        },
        create: {
          userId: user.id,
          ...profileData,
          credits,
        },
      })

      if (item.bio) {
        await prisma.localizedProfileField.upsert({
          where: {
            profileId_field_locale: { profileId: prof.id, field: 'introDating', locale: 'en' },
          },
          create: { profileId: prof.id, field: 'introDating', locale: 'en', value: item.bio },
          update: { value: item.bio },
        })
      }

      const lastSeenAt = isOnline
        ? new Date(Date.now() - 2 * 60 * 1000)
        : new Date(Date.now() - 4 * 60 * 60 * 1000)
      await prisma.profileActivitySummary.upsert({
        where: { profileId: prof.id },
        create: { profileId: prof.id, lastSeenAt, activeDays28: 8, sessions28: 16 },
        update: { lastSeenAt },
      })

      if (imgBuf) {
        await saveProfilePortrait(prisma, prof.id, imgBuf, item.publicName)
      }

      importedIds.push(prof.id)
      if (existingUser) updated++
      else created++
    } catch (err: any) {
      errors.push({
        index: i,
        name: item.publicName,
        message: err?.message || 'Failed to provision profile',
      })
    }
  }

  return {
    total: profiles.length,
    created,
    updated,
    skipped,
    failed: errors.length,
    errors,
    importedIds,
  }
}
