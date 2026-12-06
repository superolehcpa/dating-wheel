import { flushPromises, mount } from '@vue/test-utils'
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { nextTick } from 'vue'

const push = vi.fn()
const replace = vi.fn()
const route = { query: {} as Record<string, unknown> }
const resolve = vi.fn((path: string) => ({ fullPath: path, meta: { requiresAuth: true } }))
const sendMagicLink = vi.fn()
const registerWithPassword = vi.fn()
const loginWithPassword = vi.fn()
const setLanguage = vi.fn()
const track = vi.hoisted(() => vi.fn())

vi.mock('@/lib/umami', () => ({ tracker: { track } }))
vi.mock('vue-router', () => ({
  useRoute: () => route,
  useRouter: () => ({ push, replace, resolve }),
}))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))
vi.mock('../stores/authStore', () => ({
  useAuthStore: () => ({ sendMagicLink, registerWithPassword, loginWithPassword }),
}))
vi.mock('@/store/i18nStore', () => ({
  useI18nStore: () => ({
    getLanguage: () => 'en',
    setLanguage,
  }),
}))

import LoginView from '../views/LoginView.vue'

describe('LoginView', () => {
  beforeEach(() => {
    localStorage.clear()
    push.mockReset()
    replace.mockReset()
    route.query = {}
    sendMagicLink.mockReset()
    registerWithPassword.mockReset()
    loginWithPassword.mockReset()
    setLanguage.mockReset()
    track.mockReset()
  })

  it('prefills auth id input from localStorage', async () => {
    localStorage.setItem('authId', 'test@example.com')

    const wrapper = mount(LoginView, {
      global: {
        stubs: {
          LoginForm: {
            props: ['isLoading', 'defaultAuthId'],
            template:
              '<div data-test="auth-id-component" :data-default-auth-id="defaultAuthId"></div>',
          },
          LocaleSelector: { template: '<div />' },
          ErrorComponent: { template: '<div />' },
          LogoComponent: { template: '<div />' },
        },
      },
    })

    await nextTick()

    expect(wrapper.get('[data-test="auth-id-component"]').attributes('data-default-auth-id')).toBe(
      'test@example.com'
    )
  })

  const mountWithSubmittingLoginForm = () =>
    mount(LoginView, {
      global: {
        stubs: {
          LoginForm: {
            template:
              "<button data-test=\"submit\" @click=\"$emit('updated', { email: 'test@example.com', captchaSolution: 'ok', language: '' })\" />",
          },
          LocaleSelector: { template: '<div />' },
          ErrorComponent: { template: '<div />' },
          LogoComponent: { template: '<div />' },
        },
      },
    })

  it('tracks auth-magic-link-failed:<code> when sending the magic link fails', async () => {
    sendMagicLink.mockResolvedValue({
      success: false,
      code: 'AUTH_RATE_LIMITED',
      message: 'slow down',
      restart: 'userid',
    })

    const wrapper = mountWithSubmittingLoginForm()
    await wrapper.get('[data-test="submit"]').trigger('click')
    await flushPromises()

    expect(track).toHaveBeenCalledWith('auth-magic-link-failed:AUTH_RATE_LIMITED')
    expect(push).not.toHaveBeenCalled()
  })

  it('does not track failure events when the magic link is sent', async () => {
    sendMagicLink.mockResolvedValue({ success: true, user: {} })

    const wrapper = mountWithSubmittingLoginForm()
    await wrapper.get('[data-test="submit"]').trigger('click')
    await flushPromises()

    expect(track).not.toHaveBeenCalled()
    expect(sendMagicLink).toHaveBeenCalledWith(expect.objectContaining({ redirect: undefined }))
    expect(push).toHaveBeenCalledWith({ name: 'MagicLink', query: { redirect: undefined } })
  })

  it('forwards the deep link from the redirect query to the magic link request', async () => {
    route.query = { redirect: '/inbox/abc' }
    sendMagicLink.mockResolvedValue({ success: true, user: {} })

    const wrapper = mountWithSubmittingLoginForm()
    await wrapper.get('[data-test="submit"]').trigger('click')
    await flushPromises()

    expect(sendMagicLink).toHaveBeenCalledWith(expect.objectContaining({ redirect: '/inbox/abc' }))
    expect(push).toHaveBeenCalledWith({ name: 'MagicLink', query: { redirect: '/inbox/abc' } })
  })

  it('drops a redirect that is not an in-app path', async () => {
    route.query = { redirect: '//evil.example' }
    sendMagicLink.mockResolvedValue({ success: true, user: {} })

    const wrapper = mountWithSubmittingLoginForm()
    await wrapper.get('[data-test="submit"]').trigger('click')
    await flushPromises()

    expect(sendMagicLink).toHaveBeenCalledWith(expect.objectContaining({ redirect: undefined }))
  })

  it('registers a regular account immediately without magic links', async () => {
    registerWithPassword.mockResolvedValue({ success: true, status: '' })

    const wrapper = mountWithSubmittingLoginForm()
    await wrapper.get('[data-testid="register-name"]').setValue('Kirill')
    await wrapper.get('[data-testid="register-email"]').setValue('kirill@example.com')
    await wrapper.get('[data-testid="register-password"]').setValue('pass123')
    await wrapper.get('[data-testid="register-form"]').trigger('submit')
    await flushPromises()

    expect(registerWithPassword).toHaveBeenCalledWith(
      expect.objectContaining({
        publicName: 'Kirill',
        email: 'kirill@example.com',
        password: 'pass123',
      })
    )
    expect(replace).toHaveBeenCalledWith('/finder')
  })

  it('logs in directly on the Sign In tab', async () => {
    loginWithPassword.mockResolvedValue({ success: true, status: '' })

    const wrapper = mountWithSubmittingLoginForm()
    await wrapper.get('[data-testid="tab-login"]').trigger('click')
    await wrapper.get('[data-testid="login-email"]').setValue('kirill@example.com')
    await wrapper.get('[data-testid="login-password"]').setValue('pass123')
    await wrapper.get('[data-testid="login-form"]').trigger('submit')
    await flushPromises()

    expect(loginWithPassword).toHaveBeenCalledWith({
      email: 'kirill@example.com',
      password: 'pass123',
    })
    expect(replace).toHaveBeenCalledWith('/finder')
  })
})
