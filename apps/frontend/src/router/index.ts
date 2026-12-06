import { createRouter, createWebHistory } from 'vue-router'
import type { RouteRecordRaw } from 'vue-router'

import { useAuthStore } from '@/features/auth/stores/authStore'
import { bootstrapReady } from '@/lib/auth'
import { loginRedirect, loginRoute, utmQuery } from './loginRedirect'
import { onboardingRedirect } from './onboardingGate'

import OnboardingLayout from '@/features/app/views/OnboardingLayout.vue'
import LoginView from '@/features/auth/views/LoginView.vue'
import MagicLink from '@/features/auth/views/MagicLink.vue'

const VelvetShell = () => import('@/features/velvet/components/VelvetShell.vue')
const FinderPage = () => import('@/features/velvet/views/FinderPage.vue')
const UserProfilePage = () => import('@/features/velvet/views/UserProfilePage.vue')
const DialogsPage = () => import('@/features/velvet/views/DialogsPage.vue')
const MailsPage = () => import('@/features/velvet/views/MailsPage.vue')
const UpgradeBalancePage = () => import('@/features/velvet/views/UpgradeBalancePage.vue')
const MyProfilePage = () => import('@/features/velvet/views/MyProfilePage.vue')
const MyProfileEditPage = () => import('@/features/velvet/views/MyProfileEditPage.vue')
const PricingPage = () => import('@/features/velvet/views/PricingPage.vue')
const OrdersPage = () => import('@/features/velvet/views/OrdersPage.vue')
const BlockedHiddenPage = () => import('@/features/velvet/views/BlockedHiddenPage.vue')
const SettingsPage = () => import('@/features/velvet/views/SettingsPage.vue')
const ModelStatsPage = () => import('@/features/velvet/views/ModelStatsPage.vue')
const AgencyCabinetPage = () => import('@/features/velvet/views/AgencyCabinetPage.vue')
const WheelOfFortunePage = () => import('@/features/velvet/views/WheelOfFortunePage.vue')

const OnboardingView = () => import('@/features/onboarding/views/Onboarding.vue')
const UnsubscribeView = () => import('@/features/unsubscribe/views/UnsubscribeView.vue')
const AccountDeletedView = () => import('@/features/settings/views/AccountDeletedView.vue')

const routes: Array<RouteRecordRaw> = [
  {
    path: '/auth',
    name: 'Login',
    component: LoginView,
    meta: { requiresAuth: false },
  },
  {
    path: '/magic-link',
    name: 'MagicLink',
    component: MagicLink,
    meta: { requiresAuth: false },
  },
  {
    path: '/unsubscribe/:token',
    name: 'Unsubscribe',
    component: UnsubscribeView,
    meta: { requiresAuth: false },
  },
  {
    path: '/account-deleted',
    name: 'AccountDeleted',
    component: AccountDeletedView,
    meta: { requiresAuth: false },
  },
  {
    path: '/onboarding',
    component: OnboardingLayout,
    meta: { requiresAuth: true },
    children: [{ path: '', name: 'Onboarding', component: OnboardingView }],
  },
  {
    path: '/',
    component: VelvetShell,
    meta: { requiresAuth: true },
    children: [
      { path: '', redirect: { name: 'Finder' } },
      { path: 'browse', redirect: { name: 'Finder' } },
      { path: 'finder', name: 'Finder', component: FinderPage },
      { path: 'finder/favorites', name: 'FinderFavorites', component: FinderPage },
      { path: 'user/:profileId', name: 'UserProfile', component: UserProfilePage },
      { path: 'profile/:profileId', redirect: (to) => `/user/${to.params.profileId}` },
      { path: 'dialogs', name: 'Dialogs', component: DialogsPage },
      { path: 'dialogs/:profileId', name: 'DialogThread', component: DialogsPage },
      { path: 'inbox', redirect: { name: 'Dialogs' } },
      { path: 'mails', name: 'Mails', component: MailsPage },
      { path: 'upgrade/balance', name: 'UpgradeBalance', component: UpgradeBalancePage },
      { path: 'my-profile', name: 'MyProfile', component: MyProfilePage },
      { path: 'me', redirect: { name: 'MyProfile' } },
      { path: 'my-profile/edit', name: 'MyProfileEdit', component: MyProfileEditPage },
      { path: 'my-profile/pricing', name: 'Pricing', component: PricingPage },
      { path: 'my-profile/orders', name: 'Orders', component: OrdersPage },
      { path: 'my-profile/blocked-and-hidden', name: 'BlockedHidden', component: BlockedHiddenPage },
      { path: 'my-profile/settings', name: 'Settings', component: SettingsPage },
      { path: 'my-stats', name: 'ModelStats', component: ModelStatsPage },
      { path: 'agency', name: 'AgencyCabinet', component: AgencyCabinetPage },
      { path: 'wheel', name: 'WheelOfFortune', component: WheelOfFortunePage },
    ],
  },
]

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes,
})

router.beforeEach(async (to) => {
  const authStore = useAuthStore()

  if (
    to.meta.requiresAuth &&
    !authStore.isLoggedIn &&
    __APP_CONFIG__.DEV_AUTH_BYPASS_ENABLED &&
    !sessionStorage.getItem('vd_manual_logout')
  ) {
    const ok = await authStore.quickDemoLogin('me@example.org')
    if (ok) {
      await bootstrapReady().catch(() => {})
    }
  }

  if (to.meta.requiresAuth && !authStore.isLoggedIn) {
    return loginRoute(to)
  }

  if (!to.meta.requiresAuth && authStore.isLoggedIn && to.name !== 'Unsubscribe') {
    const target = loginRedirect(router, to.query.redirect)
    const utm = utmQuery(to.query)
    if (!target) return { name: 'Finder', query: utm }
    const { path, query, hash } = router.resolve(target)
    return { path, query: { ...query, ...utm }, hash }
  }

  return onboardingRedirect(to)
})

import { setPreviousUrl } from './history'

router.afterEach((to, from) => {
  setPreviousUrl(from.fullPath)
})

export { getPreviousUrl } from './history'
export default router
