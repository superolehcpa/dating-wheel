import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { setActivePinia, createPinia } from 'pinia'
import QRCode from 'qrcode'
import { api } from '@/lib/api'
import { detectMobile } from '@/lib/mobile-detect'

vi.mock('@/lib/api', () => ({
  api: { get: vi.fn(), post: vi.fn() },
}))

vi.mock('@/lib/mobile-detect', () => ({ detectMobile: vi.fn() }))

vi.mock('qrcode', () => ({ default: { toDataURL: vi.fn() } }))

vi.mock('vue-router', () => ({
  useRoute: () => ({ query: {} }),
  useRouter: () => ({ push: vi.fn() }),
}))

import UpgradeBalancePage from '../UpgradeBalancePage.vue'

const pkg = (id: string, name: string, credits: number, starsPrice: number) => ({
  id,
  slug: id,
  name,
  credits,
  priceCents: 0,
  starsPrice,
  originalPriceCents: null,
  discountPercent: null,
  badge: null,
})

const mockSummary = (canPurchaseCredits: boolean) => ({
  data: {
    success: true,
    balance: 0,
    canPurchaseCredits,
    packages: [pkg('starter', 'Starter', 20, 50), pkg('popular', 'Popular', 100, 200)],
    telegramStars: { enabled: true, botUsername: 'test_bot', lastError: null },
  },
})

const mockInvoice = {
  data: {
    success: true,
    orderId: 'order-1',
    invoiceUrl: 'https://t.me/$test-invoice',
    starsAmount: 50,
    credits: 20,
    packageName: 'Starter',
    botUsername: 'test_bot',
  },
}

const fakeTab = () => ({ opener: window, location: { href: '' }, close: vi.fn() })

const mountPage = async (canPurchaseCredits = true) => {
  ;(api.get as any).mockResolvedValue(mockSummary(canPurchaseCredits))
  const wrapper = mount(UpgradeBalancePage)
  await flushPromises()
  return wrapper
}

describe('UpgradeBalancePage', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
    ;(detectMobile as any).mockReturnValue(false)
    ;(QRCode.toDataURL as any).mockResolvedValue('data:image/png;base64,QR')
    vi.spyOn(window, 'open').mockReturnValue(null)
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('offers bank card and crypto as coming soon, with Telegram Stars active', async () => {
    const wrapper = await mountPage()

    for (const method of ['card', 'crypto']) {
      const tile = wrapper.find(`[data-testid="pay-method-${method}"]`)
      expect(tile.attributes('disabled')).toBeDefined()
      expect(tile.text()).toContain('Soon')
    }
    const stars = wrapper.find('[data-testid="pay-method-stars"]')
    expect(stars.attributes('disabled')).toBeUndefined()
    expect(stars.attributes('aria-pressed')).toBe('true')
    expect(stars.text()).toContain('Telegram Stars')
  })

  it('shows the Apple Pay / Google Pay hint', async () => {
    const wrapper = await mountPage()

    const hint = wrapper.find('[data-testid="wallet-pay-hint"]')
    expect(hint.text()).toContain('Apple Pay')
    expect(hint.text()).toContain('Google Pay')
  })

  it('prices the pay button from the selected package', async () => {
    const wrapper = await mountPage()
    const payBtn = wrapper.find('[data-testid="tg-stars-pay-btn"]')
    expect(payBtn.text()).toBe('Pay ★ 50 with Telegram Stars')

    await wrapper.findAll('.vd-pkg-tile')[1]!.trigger('click')
    expect(payBtn.text()).toBe('Pay ★ 200 with Telegram Stars')
  })

  it('names the invoice bot in the note', async () => {
    const wrapper = await mountPage()

    expect(wrapper.find('[data-testid="tg-demo-note"]').text()).toContain(
      'invoice from @test_bot — credits unlock'
    )
  })

  it('hides payment options when credit purchases are disabled', async () => {
    const wrapper = await mountPage(false)

    expect(wrapper.find('[data-testid="pay-method-stars"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="wallet-pay-hint"]').exists()).toBe(false)
  })

  it('opens Telegram from the pay button and shows a QR code on a computer', async () => {
    const tab = fakeTab()
    const openSpy = vi.spyOn(window, 'open').mockReturnValue(tab as unknown as Window)
    ;(api.post as any).mockResolvedValue(mockInvoice)
    const wrapper = await mountPage()

    await wrapper.find('[data-testid="tg-stars-pay-btn"]').trigger('click')
    await flushPromises()

    expect(openSpy).toHaveBeenCalledWith('', '_blank')
    expect(tab.opener).toBeNull()
    expect(tab.location.href).toBe('https://t.me/$test-invoice')
    expect(QRCode.toDataURL).toHaveBeenCalledWith('https://t.me/$test-invoice', expect.any(Object))
    expect(wrapper.find('[data-testid="tg-invoice-qr"] img').attributes('src')).toBe(
      'data:image/png;base64,QR'
    )
    expect(wrapper.find('[data-testid="tg-waiting"]').text()).toContain(
      'Waiting for payment in Telegram...'
    )
    expect(wrapper.find('[data-testid="tg-demo-note"]').exists()).toBe(false)

    await wrapper.find('[data-testid="tg-waiting"] button').trigger('click')
    expect(wrapper.find('[data-testid="tg-invoice-qr"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="tg-waiting"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="tg-demo-note"]').exists()).toBe(true)
    wrapper.unmount()
  })

  it('reopens the waiting invoice when pay is pressed again', async () => {
    const openSpy = vi.spyOn(window, 'open').mockReturnValue(fakeTab() as unknown as Window)
    ;(api.post as any).mockResolvedValue(mockInvoice)
    const wrapper = await mountPage()
    const payBtn = wrapper.find('[data-testid="tg-stars-pay-btn"]')

    await payBtn.trigger('click')
    await flushPromises()
    await payBtn.trigger('click')
    await flushPromises()

    expect(api.post).toHaveBeenCalledTimes(1)
    expect(openSpy).toHaveBeenLastCalledWith(
      'https://t.me/$test-invoice',
      '_blank',
      'noopener,noreferrer'
    )
    expect(wrapper.find('[data-testid="tg-invoice-qr"]').exists()).toBe(true)
    wrapper.unmount()
  })

  it('drops the invoice when another package is picked', async () => {
    ;(api.post as any).mockResolvedValue(mockInvoice)
    const wrapper = await mountPage()
    const payBtn = wrapper.find('[data-testid="tg-stars-pay-btn"]')
    await payBtn.trigger('click')
    await flushPromises()
    expect(wrapper.find('[data-testid="tg-invoice-qr"]').exists()).toBe(true)

    await wrapper.findAll('.vd-pkg-tile')[1]!.trigger('click')
    expect(wrapper.find('[data-testid="tg-invoice-qr"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="tg-waiting"]').exists()).toBe(false)

    await payBtn.trigger('click')
    await flushPromises()
    expect(api.post).toHaveBeenLastCalledWith('/credits/telegram/invoice', { packageId: 'popular' })
    wrapper.unmount()
  })

  it('opens Telegram straight away on a phone', async () => {
    ;(detectMobile as any).mockReturnValue(true)
    const tab = fakeTab()
    const openSpy = vi.spyOn(window, 'open').mockReturnValue(tab as unknown as Window)
    ;(api.post as any).mockResolvedValue(mockInvoice)
    const wrapper = await mountPage()

    await wrapper.find('[data-testid="tg-stars-pay-btn"]').trigger('click')
    await flushPromises()

    expect(openSpy).toHaveBeenCalledWith('', '_blank')
    expect(tab.opener).toBeNull()
    expect(tab.location.href).toBe('https://t.me/$test-invoice')
    expect(QRCode.toDataURL).not.toHaveBeenCalled()
    expect(wrapper.find('[data-testid="tg-invoice-qr"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="tg-waiting"]').text()).toContain(
      'Waiting for payment in Telegram...'
    )
    wrapper.unmount()
  })

  it('closes the opened tab when the invoice cannot be created', async () => {
    const tab = fakeTab()
    vi.spyOn(window, 'open').mockReturnValue(tab as unknown as Window)
    ;(api.post as any).mockRejectedValue({ response: { data: { message: 'Telegram is down' } } })
    const wrapper = await mountPage()

    await wrapper.find('[data-testid="tg-stars-pay-btn"]').trigger('click')
    await flushPromises()

    expect(tab.close).toHaveBeenCalled()
    expect(wrapper.find('[data-testid="tg-error-banner"]').text()).toBe('Telegram is down')
    expect(wrapper.find('[data-testid="tg-waiting"]').exists()).toBe(false)
  })

  it('uses the native invoice sheet inside the Telegram app', async () => {
    const openInvoice = vi.fn()
    vi.stubGlobal('Telegram', { WebApp: { openInvoice } })
    const openSpy = vi.spyOn(window, 'open')
    ;(api.post as any).mockResolvedValue(mockInvoice)
    const wrapper = await mountPage()

    await wrapper.find('[data-testid="tg-stars-pay-btn"]').trigger('click')
    await flushPromises()

    expect(openInvoice).toHaveBeenCalledWith('https://t.me/$test-invoice', expect.any(Function))
    expect(openSpy).not.toHaveBeenCalled()
    expect(QRCode.toDataURL).not.toHaveBeenCalled()

    await wrapper.find('[data-testid="tg-stars-pay-btn"]').trigger('click')
    await flushPromises()
    expect(openInvoice).toHaveBeenCalledTimes(2)
    expect(api.post).toHaveBeenCalledTimes(1)
    wrapper.unmount()
  })
})
