import { describe, expect, it, vi } from 'vitest'
import {
  AdBannerService,
  MIN_BANNER_INTERVAL,
  normalizeBannerTargetUrl,
} from '../../services/ad-banner.service'

describe('normalizeBannerTargetUrl', () => {
  it('accepts https, http, bare hostnames, and relative app paths', () => {
    expect(normalizeBannerTargetUrl('https://t.me/DatingWheel_bot')).toBe('https://t.me/DatingWheel_bot')
    expect(normalizeBannerTargetUrl('http://example.org/promo')).toBe('http://example.org/promo')
    expect(normalizeBannerTargetUrl('t.me/DatingWheel_bot')).toBe('https://t.me/DatingWheel_bot')
    expect(normalizeBannerTargetUrl('/wheel')).toBe('/wheel')
  })

  it('rejects empty and dangerous URI schemes', () => {
    expect(normalizeBannerTargetUrl('')).toBeNull()
    expect(normalizeBannerTargetUrl('javascript:alert(1)')).toBeNull()
    expect(normalizeBannerTargetUrl('data:text/html,hi')).toBeNull()
    expect(normalizeBannerTargetUrl('//evil.example')).toBeNull()
  })
})

describe('AdBannerService', () => {
  it('enforces a minimum interval of 9 profiles per banner', async () => {
    const upsert = vi.fn().mockImplementation(async ({ create }) => create)
    const prisma: any = {
      adBannerSettings: {
        findUnique: vi.fn().mockResolvedValue({ intervalProfiles: 3 }),
        upsert,
      },
    }
    const svc = new AdBannerService(prisma)

    expect(await svc.getIntervalProfiles()).toBe(MIN_BANNER_INTERVAL)
    const updated = await svc.updateIntervalProfiles(2)
    expect(updated).toBe(MIN_BANNER_INTERVAL)
    expect(upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: { id: 'default', intervalProfiles: MIN_BANNER_INTERVAL },
      })
    )
  })

  it('reorders banners sequentially inside a transaction', async () => {
    const update = vi.fn().mockResolvedValue({})
    const prisma: any = {
      adBanner: {
        findMany: vi
          .fn()
          .mockResolvedValueOnce([{ id: 'b1' }, { id: 'b2' }, { id: 'b3' }])
          .mockResolvedValueOnce([
            { id: 'b2', sortOrder: 0 },
            { id: 'b3', sortOrder: 1 },
            { id: 'b1', sortOrder: 2 },
          ]),
        update,
      },
      $transaction: vi.fn().mockResolvedValue([]),
    }

    const svc = new AdBannerService(prisma)
    const res = await svc.reorderBanners(['b2', 'b3'])

    expect(update).toHaveBeenCalledWith({ where: { id: 'b2' }, data: { sortOrder: 0 } })
    expect(update).toHaveBeenCalledWith({ where: { id: 'b3' }, data: { sortOrder: 1 } })
    expect(update).toHaveBeenCalledWith({ where: { id: 'b1' }, data: { sortOrder: 2 } })
    expect(res.map((r: any) => r.id)).toEqual(['b2', 'b3', 'b1'])
  })
})
