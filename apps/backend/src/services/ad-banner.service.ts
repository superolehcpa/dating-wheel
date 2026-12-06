import crypto from 'node:crypto'
import fsp from 'node:fs/promises'
import path from 'node:path'
import type { PrismaClient } from '@prisma/client'
import sharp from 'sharp'
import { appConfig } from '@/lib/appconfig'
import { decodeBase64Image } from '@/services/model-provisioning.service'

export const MIN_BANNER_INTERVAL = 9
export const DEFAULT_BANNER_INTERVAL = 10
const BANNER_DIR_NAME = 'banners'

export function normalizeBannerTargetUrl(raw: string): string | null {
  const trimmed = raw.trim()
  if (!trimmed || trimmed.startsWith('//') || trimmed.startsWith('\\\\')) return null
  if (/^\/(?![/\\])/.test(trimmed)) return trimmed
  const candidate = /^[a-z][a-z0-9+.-]*:/i.test(trimmed) ? trimmed : `https://${trimmed}`
  try {
    const url = new URL(candidate)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
    return url.toString()
  } catch {
    return null
  }
}

export function normalizeBannerImageUrl(raw: string): string | null {
  const trimmed = raw.trim()
  if (!trimmed || trimmed.startsWith('//') || trimmed.startsWith('\\\\')) return null
  if (/^\/(?![/\\])/.test(trimmed)) return trimmed
  try {
    const url = new URL(trimmed)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
    return url.toString()
  } catch {
    return null
  }
}

function getBannersUploadDir(): string {
  return path.resolve(appConfig.MEDIA_UPLOAD_DIR, BANNER_DIR_NAME)
}

function getMediaUrlBase(): string {
  return (appConfig.MEDIA_URL_BASE || '/user-content').replace(/\/+$/, '')
}

async function saveBannerImageFromBase64(
  imageBase64: string
): Promise<{ imageUrl: string; imagePath: string }> {
  const buf = decodeBase64Image(imageBase64)
  if (!buf) {
    throw new Error('Invalid image file payload')
  }

  const dir = getBannersUploadDir()
  await fsp.mkdir(dir, { recursive: true })

  const filename = `banner-${Date.now().toString(36)}-${crypto.randomBytes(4).toString('hex')}.jpg`
  const filePath = path.join(dir, filename)

  // Match Finder card proportions (3 / 3.65) so banner cards look identical to model cards
  await sharp(buf)
    .rotate()
    .resize(900, 1095, { fit: 'cover', position: 'attention' })
    .jpeg({ quality: 88, progressive: true })
    .toFile(filePath)

  const relPath = `${BANNER_DIR_NAME}/${filename}`
  return {
    imageUrl: `${getMediaUrlBase()}/${relPath}`,
    imagePath: relPath,
  }
}

async function removeStoredBannerFile(imagePath: string): Promise<void> {
  if (!imagePath) return
  const baseDir = path.resolve(appConfig.MEDIA_UPLOAD_DIR)
  const bannersDir = getBannersUploadDir()
  const target = path.resolve(baseDir, imagePath)
  if (!target.startsWith(bannersDir + path.sep)) return
  try {
    await fsp.rm(target, { force: true })
  } catch {
    // Best-effort file cleanup
  }
}

export interface SaveBannerInput {
  title?: string
  subtitle?: string
  badgeText?: string
  ctaText?: string
  showBadge?: boolean
  showTitle?: boolean
  showCta?: boolean
  targetUrl: string
  imageBase64?: string
  imageUrl?: string
  isActive?: boolean
}

export class AdBannerService {
  constructor(private readonly prisma: PrismaClient) {}

  async getIntervalProfiles(): Promise<number> {
    const row = await this.prisma.adBannerSettings.findUnique({
      where: { id: 'default' },
      select: { intervalProfiles: true },
    })
    return Math.max(MIN_BANNER_INTERVAL, row?.intervalProfiles ?? DEFAULT_BANNER_INTERVAL)
  }

  async updateIntervalProfiles(intervalProfiles: number): Promise<number> {
    const clamped = Math.max(MIN_BANNER_INTERVAL, Math.min(100, Math.round(intervalProfiles)))
    const saved = await this.prisma.adBannerSettings.upsert({
      where: { id: 'default' },
      create: { id: 'default', intervalProfiles: clamped },
      update: { intervalProfiles: clamped },
    })
    return saved.intervalProfiles
  }

  async listAdminBanners() {
    const [banners, intervalProfiles, activeModelsCount] = await Promise.all([
      this.prisma.adBanner.findMany({
        orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
      }),
      this.getIntervalProfiles(),
      this.prisma.profile.count({
        where: { profileKind: 'model', isActive: true },
      }),
    ])
    return {
      banners,
      settings: { intervalProfiles },
      activeModelsCount,
    }
  }

  async listPublicBanners() {
    const [banners, intervalProfiles] = await Promise.all([
      this.prisma.adBanner.findMany({
        where: { isActive: true },
        orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
        select: {
          id: true,
          title: true,
          subtitle: true,
          badgeText: true,
          ctaText: true,
          showBadge: true,
          showTitle: true,
          showCta: true,
          targetUrl: true,
          imageUrl: true,
          sortOrder: true,
        },
      }),
      this.getIntervalProfiles(),
    ])
    return { banners, intervalProfiles }
  }

  async createBanner(input: SaveBannerInput) {
    const targetUrl = normalizeBannerTargetUrl(input.targetUrl)
    if (!targetUrl) {
      throw new Error('INVALID_TARGET_URL')
    }

    let imageUrl = ''
    let imagePath = ''
    if (input.imageBase64 && input.imageBase64.trim()) {
      const saved = await saveBannerImageFromBase64(input.imageBase64)
      imageUrl = saved.imageUrl
      imagePath = saved.imagePath
    } else if (input.imageUrl) {
      const normalized = normalizeBannerImageUrl(input.imageUrl)
      if (!normalized) throw new Error('INVALID_IMAGE_URL')
      imageUrl = normalized
    } else {
      throw new Error('IMAGE_REQUIRED')
    }

    const agg = await this.prisma.adBanner.aggregate({ _max: { sortOrder: true } })
    const nextOrder = (agg._max.sortOrder ?? -1) + 1

    return this.prisma.adBanner.create({
      data: {
        title: (input.title ?? '').trim(),
        subtitle: (input.subtitle ?? '').trim(),
        badgeText: (input.badgeText ?? 'Ad').trim() || 'Ad',
        ctaText: (input.ctaText ?? 'Open').trim() || 'Open',
        showBadge: input.showBadge ?? true,
        showTitle: input.showTitle ?? true,
        showCta: input.showCta ?? true,
        targetUrl,
        imageUrl,
        imagePath,
        isActive: input.isActive ?? true,
        sortOrder: nextOrder,
      },
    })
  }

  async updateBanner(id: string, input: Partial<SaveBannerInput>) {
    const existing = await this.prisma.adBanner.findUnique({ where: { id } })
    if (!existing) return null

    let nextTargetUrl = existing.targetUrl
    if (input.targetUrl !== undefined) {
      const normalized = normalizeBannerTargetUrl(input.targetUrl)
      if (!normalized) throw new Error('INVALID_TARGET_URL')
      nextTargetUrl = normalized
    }

    let nextImageUrl = existing.imageUrl
    let nextImagePath = existing.imagePath
    let oldPathToDelete = ''

    if (input.imageBase64 && input.imageBase64.trim()) {
      const saved = await saveBannerImageFromBase64(input.imageBase64)
      oldPathToDelete = existing.imagePath
      nextImageUrl = saved.imageUrl
      nextImagePath = saved.imagePath
    } else if (input.imageUrl !== undefined && input.imageUrl.trim() !== existing.imageUrl) {
      const normalized = normalizeBannerImageUrl(input.imageUrl)
      if (!normalized) throw new Error('INVALID_IMAGE_URL')
      oldPathToDelete = existing.imagePath
      nextImageUrl = normalized
      nextImagePath = ''
    }

    const updated = await this.prisma.adBanner.update({
      where: { id },
      data: {
        ...(input.title !== undefined ? { title: input.title.trim() } : {}),
        ...(input.subtitle !== undefined ? { subtitle: input.subtitle.trim() } : {}),
        ...(input.badgeText !== undefined ? { badgeText: input.badgeText.trim() || 'Ad' } : {}),
        ...(input.ctaText !== undefined ? { ctaText: input.ctaText.trim() || 'Open' } : {}),
        ...(input.showBadge !== undefined ? { showBadge: input.showBadge } : {}),
        ...(input.showTitle !== undefined ? { showTitle: input.showTitle } : {}),
        ...(input.showCta !== undefined ? { showCta: input.showCta } : {}),
        targetUrl: nextTargetUrl,
        imageUrl: nextImageUrl,
        imagePath: nextImagePath,
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
      },
    })

    if (oldPathToDelete) {
      await removeStoredBannerFile(oldPathToDelete)
    }

    return updated
  }

  async reorderBanners(ids: string[]) {
    const existing = await this.prisma.adBanner.findMany({
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
      select: { id: true },
    })
    const existingSet = new Set(existing.map((b) => b.id))
    const orderedIds = ids.filter((id) => existingSet.has(id))
    for (const row of existing) {
      if (!orderedIds.includes(row.id)) orderedIds.push(row.id)
    }

    await this.prisma.$transaction(
      orderedIds.map((id, idx) =>
        this.prisma.adBanner.update({
          where: { id },
          data: { sortOrder: idx },
        })
      )
    )

    return this.prisma.adBanner.findMany({
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
    })
  }

  async deleteBanner(id: string): Promise<boolean> {
    const existing = await this.prisma.adBanner.findUnique({ where: { id } })
    if (!existing) return false
    await this.prisma.adBanner.delete({ where: { id } })
    await removeStoredBannerFile(existing.imagePath)
    return true
  }

  async recordClick(id: string): Promise<void> {
    await this.prisma.adBanner.updateMany({
      where: { id, isActive: true },
      data: { clicksCount: { increment: 1 } },
    })
  }
}
