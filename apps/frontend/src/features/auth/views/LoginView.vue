<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { type UserIdentifyPayload } from '@zod/user/user.dto'

import { api } from '@/lib/api'
import { bootstrapReady } from '@/lib/auth'
import { useI18nStore } from '@/store/i18nStore'
import { useAuthStore } from '../stores/authStore'
import { tracker } from '@/lib/umami'
import { loginRedirect, DEFAULT_LANDING } from '@/router/loginRedirect'
import LoginForm from '../components/LoginForm.vue'
import LocaleSelector from '../../shared/ui/LocaleSelector.vue'

import ErrorComponent from '@/features/shared/ui/ErrorComponent.vue'
import AuthLayout from '../components/AuthLayout.vue'
import LogoComponent from '@/features/shared/ui/LogoComponent.vue'

interface DemoAccount {
  email: string
  publicName: string
  cityName: string
  country: string
  credits: number
  earnedCredits?: number
  isAdmin: boolean
  isAgency?: boolean
  agencyTitle?: string
  profileKind?: 'client' | 'model'
  isVerified?: boolean
}

type AuthTab = 'register' | 'login' | 'magic'

// State
const authTab = ref<AuthTab>('register')
const error = ref('')
const isLoading = ref(false)
const demoAccounts = ref<DemoAccount[]>([])
const showDemo = __APP_CONFIG__.DEV_AUTH_BYPASS_ENABLED

const registerForm = reactive({
  publicName: '',
  email: '',
  password: '',
  gender: 'male' as 'male' | 'female' | 'other',
  age: 25,
})

const loginForm = reactive({
  email: '',
  password: '',
})

const router = useRouter()
const route = useRoute()
const authStore = useAuthStore()
const i18nStore = useI18nStore()
const { t } = useI18n()

onMounted(async () => {
  if (!showDemo) return
  try {
    const { data } = await api.get<{ success: boolean; accounts: DemoAccount[] }>(
      '/auth/dev/demo-accounts'
    )
    if (data.success) demoAccounts.value = data.accounts
  } catch {
    // non-fatal if offline or unavailable
  }
})

async function finishAuthenticatedRedirect() {
  await bootstrapReady().catch(() => {})
  await router.replace(loginRedirect(router, route.query.redirect) ?? DEFAULT_LANDING)
}

function switchTab(nextTab: AuthTab) {
  error.value = ''
  authTab.value = nextTab
}

async function handleRegisterSubmit() {
  if (isLoading.value) return
  const publicName = registerForm.publicName.trim()
  const email = registerForm.email.trim()
  const password = registerForm.password

  if (!publicName) {
    error.value = 'Please enter your name.'
    return
  }
  if (!email) {
    error.value = 'Please enter your email address.'
    return
  }
  if (password.length < 4) {
    error.value = 'Password must be at least 4 characters.'
    return
  }

  isLoading.value = true
  error.value = ''
  try {
    const res = await authStore.registerWithPassword({
      publicName,
      email,
      password,
      gender: registerForm.gender,
      age: Number(registerForm.age) || 25,
      language: i18nStore.getLanguage() || 'en',
    })
    if (!res.success) {
      error.value = res.message || 'Registration failed'
      return
    }
    await finishAuthenticatedRedirect()
  } finally {
    isLoading.value = false
  }
}

async function handlePasswordLoginSubmit() {
  if (isLoading.value) return
  const email = loginForm.email.trim()
  const password = loginForm.password

  if (!email || !password) {
    error.value = 'Please enter your email and password.'
    return
  }

  isLoading.value = true
  error.value = ''
  try {
    const res = await authStore.loginWithPassword({ email, password })
    if (!res.success) {
      error.value = res.message || 'Invalid email or password.'
      return
    }
    await finishAuthenticatedRedirect()
  } finally {
    isLoading.value = false
  }
}

async function handleQuickLogin(email = 'me@example.org') {
  if (isLoading.value) return
  isLoading.value = true
  error.value = ''
  try {
    const ok = await authStore.quickDemoLogin(email)
    if (!ok) {
      error.value = 'Quick MVP login failed'
      return
    }
    await finishAuthenticatedRedirect()
  } finally {
    isLoading.value = false
  }
}

// Legacy magic-link login handler (kept for email-link login option & tests)
async function handleSendOtp(authIdCaptcha: UserIdentifyPayload) {
  const redirect = loginRedirect(router, route.query.redirect)
  const payload = {
    ...authIdCaptcha,
    language: i18nStore.getLanguage() || 'en',
    redirect,
  }
  try {
    error.value = ''
    isLoading.value = true
    const res = await authStore.sendMagicLink(payload)
    if (res.success) {
      router.push({ name: 'MagicLink', query: { redirect } })
    } else {
      tracker.track(`auth-magic-link-failed:${res.code}`)
      error.value = res.message || t('auth.unknown_error')
    }
  } finally {
    isLoading.value = false
  }
}

const handleSetLanguage = (lang: string) => {
  i18nStore.setLanguage(lang)
}

const defaultAuthId = localStorage.getItem('authId') || ''
</script>

<template>
  <AuthLayout>
    <LogoComponent class="mb-2 mb-md-3 auth-logo" />

    <ErrorComponent :error="error" />

    <div class="auth-card mb-3">
      <div class="auth-tabs" role="tablist">
        <button
          type="button"
          class="auth-tab"
          :class="{ active: authTab === 'register' }"
          data-testid="tab-register"
          @click="switchTab('register')"
        >
          Create Account
        </button>
        <button
          type="button"
          class="auth-tab"
          :class="{ active: authTab === 'login' }"
          data-testid="tab-login"
          @click="switchTab('login')"
        >
          Sign In
        </button>
      </div>

      <!-- Regular User Registration (no email confirmation needed) -->
      <form
        v-if="authTab === 'register'"
        class="auth-form"
        data-testid="register-form"
        @submit.prevent="handleRegisterSubmit"
      >
        <div class="auth-field">
          <label class="auth-label" for="reg-name">Your name</label>
          <input
            id="reg-name"
            v-model.trim="registerForm.publicName"
            type="text"
            class="form-control"
            placeholder="e.g. Alex"
            maxlength="80"
            data-testid="register-name"
            :disabled="isLoading"
            required
          />
        </div>

        <div class="auth-field">
          <label class="auth-label" for="reg-email">Email</label>
          <input
            id="reg-email"
            v-model.trim="registerForm.email"
            type="email"
            class="form-control"
            placeholder="you@example.com"
            maxlength="120"
            data-testid="register-email"
            :disabled="isLoading"
            required
          />
        </div>

        <div class="auth-field">
          <label class="auth-label" for="reg-password">Password</label>
          <input
            id="reg-password"
            v-model="registerForm.password"
            type="password"
            class="form-control"
            placeholder="Min 4 characters"
            maxlength="128"
            data-testid="register-password"
            :disabled="isLoading"
            required
          />
        </div>

        <div class="auth-row">
          <div class="auth-field">
            <label class="auth-label" for="reg-gender">I am</label>
            <select
              id="reg-gender"
              v-model="registerForm.gender"
              class="form-select"
              data-testid="register-gender"
              :disabled="isLoading"
            >
              <option value="male">Man</option>
              <option value="female">Woman</option>
              <option value="other">Other</option>
            </select>
          </div>
          <div class="auth-field auth-age-col">
            <label class="auth-label" for="reg-age">Age</label>
            <input
              id="reg-age"
              v-model.number="registerForm.age"
              type="number"
              min="18"
              max="99"
              class="form-control"
              data-testid="register-age"
              :disabled="isLoading"
            />
          </div>
        </div>

        <button
          type="submit"
          class="btn btn-primary btn-lg w-100 auth-submit-btn"
          data-testid="register-submit"
          :disabled="isLoading"
        >
          {{ isLoading ? 'Creating account...' : 'Create Account & Enter' }}
        </button>

        <div class="auth-note">
          Instant access as a regular member — no email verification required.
        </div>
      </form>

      <!-- Direct Email + Password Sign In -->
      <form
        v-else-if="authTab === 'login'"
        class="auth-form"
        data-testid="login-form"
        @submit.prevent="handlePasswordLoginSubmit"
      >
        <div class="auth-field">
          <label class="auth-label" for="login-email">Email</label>
          <input
            id="login-email"
            v-model.trim="loginForm.email"
            type="email"
            class="form-control"
            placeholder="you@example.com"
            maxlength="120"
            data-testid="login-email"
            :disabled="isLoading"
            required
          />
        </div>

        <div class="auth-field">
          <label class="auth-label" for="login-password">Password</label>
          <input
            id="login-password"
            v-model="loginForm.password"
            type="password"
            class="form-control"
            placeholder="Your password"
            maxlength="128"
            data-testid="login-password"
            :disabled="isLoading"
            required
          />
        </div>

        <button
          type="submit"
          class="btn btn-primary btn-lg w-100 auth-submit-btn"
          data-testid="login-submit"
          :disabled="isLoading"
        >
          {{ isLoading ? 'Signing in...' : 'Sign In' }}
        </button>

        <div v-if="showDemo" class="auth-note">
          Existing accounts without a password can enter any password (4+ chars) to sign in.
        </div>
      </form>

      <!-- Legacy Magic Link Login (kept hidden so registration never asks for email confirmation) -->
      <div v-show="false" class="auth-magic-wrap">
        <LoginForm
          :isLoading="isLoading"
          :defaultAuthId="defaultAuthId"
          @updated="handleSendOtp"
        />
      </div>
    </div>

    <div v-if="showDemo" class="mvp-demo-card mb-3">
      <div class="mvp-demo-head">
        <span class="mvp-demo-badge">MVP ONE-CLICK</span>
        <span class="mvp-demo-sub">Quick switch to seeded demo accounts</span>
      </div>
      <button
        type="button"
        class="btn btn-outline-primary btn-sm w-100 fw-semibold mb-2"
        :disabled="isLoading"
        @click="handleQuickLogin('me@example.org')"
      >
        {{ isLoading ? 'Entering...' : 'Enter Dating Wheel as Alex (Admin)' }}
      </button>
      <div v-if="demoAccounts.length > 1" class="mvp-demo-list">
        <button
          v-for="acc in demoAccounts.slice(1, 10)"
          :key="acc.email"
          type="button"
          class="mvp-demo-chip"
          :disabled="isLoading"
          @click="handleQuickLogin(acc.email)"
        >
          {{ acc.publicName }} ({{ acc.cityName || 'World' }}) ·
          <template v-if="acc.isAgency">Agency</template>
          <template v-else-if="acc.profileKind === 'model' || acc.isVerified">Model · {{ acc.earnedCredits ?? 0 }} cr</template>
          <template v-else>Client · {{ acc.credits }} cr</template>
        </button>
      </div>
    </div>

    <div class="d-flex justify-content-center align-items-center mt-2 text-center">
      <LocaleSelector @language:select="(lang: string) => handleSetLanguage(lang)" />
    </div>
  </AuthLayout>
</template>

<style scoped lang="scss">
.auth-logo {
  width: 100%;
  max-width: 280px;
}

.auth-card {
  width: 100%;
  max-width: 420px;
  padding: 18px;
  border-radius: 16px;
  background: #ffffff;
  border: 1px solid #f0e4e0;
  box-shadow: 0 10px 30px rgba(28, 29, 33, 0.06);
}

.auth-tabs {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 6px;
  padding: 4px;
  border-radius: 12px;
  background: #f5f3f5;
  margin-bottom: 16px;
}

.auth-tab {
  border: none;
  background: transparent;
  padding: 8px 12px;
  border-radius: 9px;
  font-size: 14px;
  font-weight: 600;
  color: #5b5e6b;
  cursor: pointer;
  transition: all 0.15s ease;
}

.auth-tab.active {
  background: #ffffff;
  color: #d8315b;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.06);
}

.auth-form {
  display: flex;
  flex-direction: column;
  gap: 11px;
}

.auth-field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  flex: 1;
}

.auth-label {
  font-size: 12px;
  font-weight: 600;
  color: #4b5563;
}

.auth-row {
  display: flex;
  gap: 10px;
}

.auth-age-col {
  flex: 0 0 96px;
}

.auth-submit-btn {
  margin-top: 4px;
  font-weight: 600;
}

.auth-note {
  font-size: 12px;
  color: #6b7280;
  text-align: center;
}

.auth-magic-wrap {
  padding-top: 4px;
}

.auth-magic-toggle {
  margin-top: 12px;
  padding-top: 10px;
  border-top: 1px solid #f3f4f6;
  text-align: center;
}

.auth-link-btn {
  border: none;
  background: transparent;
  color: #6b7280;
  font-size: 12px;
  cursor: pointer;
  text-decoration: underline;
}

.auth-link-btn:hover {
  color: #d8315b;
}

.mvp-demo-card {
  width: 100%;
  max-width: 420px;
  padding: 12px 14px;
  border-radius: 14px;
  background: #fff7f2;
  border: 1px solid #ffd5be;
}

.mvp-demo-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 8px;
}

.mvp-demo-badge {
  background: #e86f31;
  color: #fff;
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.06em;
  padding: 2px 8px;
  border-radius: 999px;
}

.mvp-demo-sub {
  font-size: 11px;
  color: #6b7280;
}

.mvp-demo-list {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.mvp-demo-chip {
  border: 1px solid #f0d7c9;
  background: #fff;
  color: #374151;
  font-size: 12px;
  padding: 4px 10px;
  border-radius: 999px;
  cursor: pointer;
}

.mvp-demo-chip:hover {
  border-color: #e86f31;
  color: #e86f31;
}
</style>
