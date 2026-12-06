<script setup lang="ts">
import { computed, onMounted, onUnmounted } from 'vue'
import { useRoute } from 'vue-router'
import { bus } from '@/lib/bus'
import { useVelvetStore } from '../stores/velvetStore'
import { initSoundUnlock, playMessageReceivedSound } from '../utils/velvetSounds'
import SidebarMessagesWidget from './SidebarMessagesWidget.vue'
import WaveEmoteModal from './WaveEmoteModal.vue'
import '../velvet.css'

const route = useRoute()
const store = useVelvetStore()

let pollTimer: number | null = null

function handleWsIncomingMessage(msg: { id?: string; sender?: { id?: string } }) {
  const senderId = msg?.sender?.id
  if (senderId && store.me?.id && senderId === store.me.id) return
  playMessageReceivedSound(msg?.id)
  void store.loadDialogs()
}

const isDialogsPage = computed(() => route.path.startsWith('/dialogs'))
const isUpgradePage = computed(
  () =>
    route.path.startsWith('/upgrade') ||
    route.path.startsWith('/my-stats') ||
    route.path.startsWith('/agency') ||
    route.path.startsWith('/wheel')
)

const brandParts = computed(() => {
  const name = (store.siteName || 'Dating Wheel').trim()
  const spaceIdx = name.indexOf(' ')
  if (spaceIdx > 0) {
    return { left: name.slice(0, spaceIdx).trim(), right: name.slice(spaceIdx + 1).trim() }
  }
  const idx = name.toUpperCase().indexOf('WHEEL')
  if (idx > 0) {
    return { left: name.slice(0, idx).trim(), right: name.slice(idx).trim() }
  }
  const mid = Math.ceil(name.length / 2)
  return { left: name.slice(0, mid), right: name.slice(mid) }
})

const creditsUrl = computed(() => ({
  path: '/upgrade/balance',
  query: { funnel: 'header_button', success_url: route.fullPath },
}))

onMounted(async () => {
  document.body.classList.add('vd-body')
  document.documentElement.setAttribute('data-bs-theme', 'light')
  initSoundUnlock()
  bus.on('ws:new_message', handleWsIncomingMessage)
  await Promise.all([
    store.loadMe(),
    store.loadChatRequests(),
    store.loadDashboardStats(),
    store.refreshSidebarCounts(),
    store.loadInventory(),
  ])
  pollTimer = window.setInterval(() => {
    store.loadChatRequests()
    store.loadDashboardStats()
    store.refreshSidebarCounts()
  }, 15000)
})

onUnmounted(() => {
  document.body.classList.remove('vd-body')
  bus.off('ws:new_message', handleWsIncomingMessage)
  if (pollTimer !== null) window.clearInterval(pollTimer)
})
</script>

<template>
  <div class="vd-shell">
    <!-- Top Floating Glass Pill Header (2027 Layout) -->
    <div class="vd-header-wrap">
      <header class="vd-header">
        <RouterLink to="/finder" class="vd-logo" aria-label="logo">
          <span class="vd-logo-mark">
            <svg class="vd-logo-heart" viewBox="0 0 28 24" width="22" height="19" aria-hidden="true">
              <path
                d="M14 22.5C14 22.5 2 14.8 2 7.2C2 3.5 4.9 1 8.2 1C10.5 1 12.6 2.2 14 4.1C15.4 2.2 17.5 1 19.8 1C23.1 1 26 3.5 26 7.2C26 14.8 14 22.5 14 22.5Z"
                fill="#d8315b"
              />
              <path
                d="M14 4.1C15.4 2.2 17.5 1 19.8 1C23.1 1 26 3.5 26 7.2C26 14.8 14 22.5 14 22.5V4.1Z"
                fill="#ff6b35"
              />
            </svg>
          </span>
          <span class="vd-logo-word">
            <span class="vd-logo-left">{{ brandParts.left }}</span>
            <span class="vd-logo-right">{{ brandParts.right }}</span>
          </span>
        </RouterLink>

        <nav class="vd-nav-center" aria-label="Primary">
          <RouterLink
            to="/finder"
            class="vd-nav-link"
            :class="{ active: route.path.startsWith('/finder') || route.path.startsWith('/user') }"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <circle cx="12" cy="12" r="9" />
              <polygon points="15.5 8.5 13.5 13.5 8.5 15.5 10.5 10.5 15.5 8.5" fill="currentColor" stroke="none" />
            </svg>
            <span>Finder</span>
          </RouterLink>

          <RouterLink
            to="/dialogs"
            class="vd-nav-link"
            :class="{ active: route.path.startsWith('/dialogs') }"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M4 6a3 3 0 0 1 3-3h10a3 3 0 0 1 3 3v7a3 3 0 0 1-3 3h-5l-4.5 3.5V16H7a3 3 0 0 1-3-3V6Z" />
              <circle cx="9.5" cy="9.5" r="1" fill="currentColor" stroke="none" />
              <circle cx="12" cy="9.5" r="1" fill="currentColor" stroke="none" />
              <circle cx="14.5" cy="9.5" r="1" fill="currentColor" stroke="none" />
            </svg>
            <span>Messages</span>
            <span v-if="store.unreadDialogs > 0" class="vd-nav-badge">{{ store.unreadDialogs }}</span>
          </RouterLink>

          <RouterLink
            to="/mails"
            class="vd-nav-link"
            :class="{ active: route.path.startsWith('/mails') }"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M3 8.5 12 3l9 5.5V18a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8.5Z" />
              <path d="m3 9 9 5.5L21 9" />
            </svg>
            <span>Mails</span>
            <span v-if="store.unreadMails > 0" class="vd-nav-badge">{{ store.unreadMails }}</span>
          </RouterLink>
        </nav>

        <div class="vd-nav-actions">
          <RouterLink v-if="store.canBuyCredits" :to="creditsUrl" class="vd-credits-btn">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor">
              <path d="M12 2 4.5 9.5 12 22l7.5-12.5L12 2Zm0 3.3 4.3 4.2H7.7L12 5.3Z" />
            </svg>
            <span class="vd-credits-count">{{ store.creditsBalance }} cr</span>
            <span class="vd-credits-plus">+</span>
          </RouterLink>

          <RouterLink
            v-else-if="store.isModel"
            to="/my-stats"
            class="vd-status-pill"
            :class="[store.me?.isFreeAccount ? 'is-free' : 'is-verified', { active: route.path.startsWith('/my-stats') }]"
            title="Personal Model Statistics"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
              <path d="M4 19V5M4 19h16M8 15v-4M13 15V8M18 15v-6" stroke-linecap="round" />
            </svg>
            <span>
              {{
                store.me?.isFreeAccount
                  ? `∞ Free · ${store.me?.earnedCredits ?? 0} cr`
                  : `Stats · ${store.me?.earnedCredits ?? 0} cr`
              }}
            </span>
          </RouterLink>

          <RouterLink
            v-else-if="store.me && !store.isAgency"
            to="/my-profile"
            class="vd-status-pill is-free"
            title="Account Status"
          >
            <span>{{ store.me.isFreeAccount ? '∞ Free Account (0 cr)' : `${store.creditsBalance} cr` }}</span>
          </RouterLink>

          <RouterLink
            v-if="store.isAgency"
            to="/agency"
            class="vd-agency-btn"
            :class="{ active: route.path.startsWith('/agency') }"
            title="Agency Cabinet — Add & Manage Models"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <rect x="3" y="7" width="18" height="14" rx="2.5" />
              <path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
            </svg>
            <span>Agency</span>
          </RouterLink>

          <a v-if="store.isAdmin" href="/admin/" class="vd-admin-btn" title="Open Main Admin Panel">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M12 3 4 7v5c0 5 3.4 9.2 8 10 4.6-.8 8-5 8-10V7l-8-4Z" />
              <circle cx="12" cy="11.5" r="2.2" fill="currentColor" stroke="none" />
            </svg>
            <span>Admin</span>
          </a>

          <RouterLink
            to="/my-profile"
            class="vd-avatar-pill"
            :class="{ active: route.path.startsWith('/my-profile') }"
            aria-label="My Profile"
            title="My Profile"
          >
            <span class="vd-avatar-circle">
              <img
                v-if="store.me?.primaryPhotoUrl"
                :src="store.me.primaryPhotoUrl"
                alt="Me"
                class="vd-avatar-img"
              />
              <svg v-else width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
                <path d="M12 12a4 4 0 1 0-4-4 4 4 0 0 0 4 4Zm0 2c-4.42 0-8 2-8 4.5V20h16v-1.5c0-2.5-3.58-4.5-8-4.5Z" />
              </svg>
            </span>
            <span v-if="store.me?.publicName" class="vd-avatar-name">{{ store.me.publicName }}</span>
          </RouterLink>
        </div>
      </header>
    </div>

    <!-- Main Container -->
    <div class="vd-container" :class="{ 'is-single': isUpgradePage }">
      <main class="vd-main">
        <RouterView />
      </main>

      <aside v-if="!isUpgradePage" class="vd-sidebar">
        <!-- Optional slot rendered by DialogsPage via Teleport -->
        <div id="vd-sidebar-top-slot" />

        <SidebarMessagesWidget v-if="!isDialogsPage" />

        <div class="vd-sidebar-footer">
          <RouterLink to="/my-profile/settings">Privacy Policy</RouterLink>
        </div>
      </aside>
    </div>

    <WaveEmoteModal v-if="store.waveTargetProfile" />
  </div>
</template>

<style scoped>
.vd-shell {
  min-height: 100vh;
  display: flex;
  flex-direction: column;
}

.vd-header-wrap {
  position: sticky;
  top: 12px;
  z-index: 100;
  max-width: 1320px;
  width: 100%;
  margin: 12px auto 0;
  padding: 0 24px;
}

.vd-header {
  height: 60px;
  padding: 0 14px 0 20px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.78);
  backdrop-filter: blur(22px) saturate(160%);
  -webkit-backdrop-filter: blur(22px) saturate(160%);
  border: 1px solid rgba(255, 255, 255, 0.92);
  box-shadow:
    0 10px 30px rgba(21, 50, 92, 0.08),
    inset 0 1px 0 rgba(255, 255, 255, 0.9);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}

.vd-logo {
  display: inline-flex;
  align-items: center;
  gap: 9px;
  text-decoration: none;
  flex-shrink: 0;
}

.vd-logo-mark {
  width: 32px;
  height: 32px;
  border-radius: 10px;
  background: rgba(216, 49, 91, 0.08);
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.vd-logo-heart {
  flex-shrink: 0;
}

.vd-logo-word {
  display: inline-flex;
  align-items: baseline;
  gap: 5px;
  font-size: 17px;
  font-weight: 800;
  letter-spacing: -0.02em;
  text-transform: none;
}

.vd-logo-left {
  color: var(--vd-luminous-blue);
}

.vd-logo-right {
  color: #d8315b;
}

.vd-nav-center {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  background: rgba(21, 50, 92, 0.06);
  padding: 4px;
  border-radius: 999px;
  border: 1px solid rgba(21, 50, 92, 0.05);
}

.vd-nav-link {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  text-decoration: none;
  color: rgba(21, 50, 92, 0.72);
  font-size: 13.5px;
  font-weight: 600;
  padding: 7px 16px;
  border-radius: 999px;
  transition: all 0.16s ease;
  white-space: nowrap;
}

.vd-nav-link:hover {
  color: var(--vd-luminous-blue);
  background: rgba(255, 255, 255, 0.65);
}

.vd-nav-link.active {
  background: var(--vd-luminous-blue);
  color: #ffffff;
  box-shadow: 0 4px 14px rgba(21, 50, 92, 0.24);
}

.vd-nav-badge {
  background: var(--vd-pop-pink);
  color: #ffffff;
  font-size: 11px;
  font-weight: 700;
  padding: 1px 6px;
  border-radius: 999px;
  line-height: 1.35;
}

.vd-nav-actions {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}

.vd-credits-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 38px;
  background: linear-gradient(135deg, var(--vd-orange) 0%, #ff824d 100%);
  color: #ffffff;
  text-decoration: none;
  font-size: 13px;
  font-weight: 700;
  padding: 0 12px 0 13px;
  border-radius: 999px;
  box-shadow: 0 4px 12px rgba(255, 107, 53, 0.28);
  transition: transform 0.12s ease, filter 0.15s ease;
  white-space: nowrap;
}

.vd-credits-btn:hover {
  filter: brightness(0.95);
  transform: translateY(-1px);
  color: #ffffff;
}

.vd-credits-plus {
  width: 20px;
  height: 20px;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.24);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 14px;
  font-weight: 700;
  line-height: 1;
}

.vd-admin-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 38px;
  background: rgba(21, 50, 92, 0.06);
  color: var(--vd-luminous-blue);
  border: 1px solid rgba(21, 50, 92, 0.09);
  text-decoration: none;
  font-size: 13px;
  font-weight: 600;
  padding: 0 13px;
  border-radius: 999px;
  transition: all 0.15s ease;
  white-space: nowrap;
}

.vd-admin-btn:hover {
  background: rgba(21, 50, 92, 0.12);
  color: var(--vd-luminous-blue);
}

.vd-status-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 38px;
  padding: 0 13px;
  border-radius: 999px;
  text-decoration: none;
  font-size: 13px;
  font-weight: 700;
  white-space: nowrap;
  transition: transform 0.12s ease, filter 0.15s ease;
}

.vd-status-pill.is-verified {
  background: rgba(37, 99, 235, 0.1);
  color: var(--vd-luminous-blue);
  border: 1px solid rgba(37, 99, 235, 0.24);
}

.vd-status-pill.is-free {
  background: rgba(16, 185, 129, 0.12);
  color: #047857;
  border: 1px solid rgba(16, 185, 129, 0.28);
}

.vd-status-pill:hover,
.vd-status-pill.active {
  transform: translateY(-1px);
  filter: brightness(0.96);
  border-color: var(--vd-electric-blue);
}

.vd-agency-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 38px;
  background: linear-gradient(135deg, #15325c 0%, #2563eb 100%);
  color: #ffffff;
  text-decoration: none;
  font-size: 13px;
  font-weight: 700;
  padding: 0 13px;
  border-radius: 999px;
  box-shadow: 0 4px 12px rgba(21, 50, 92, 0.24);
  transition: transform 0.12s ease, filter 0.15s ease;
  white-space: nowrap;
}

.vd-agency-btn:hover,
.vd-agency-btn.active {
  filter: brightness(1.06);
  transform: translateY(-1px);
  color: #ffffff;
}

.vd-avatar-pill {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  height: 38px;
  padding: 3px 12px 3px 4px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.85);
  border: 1px solid rgba(21, 50, 92, 0.1);
  color: var(--vd-luminous-blue);
  text-decoration: none;
  font-size: 13px;
  font-weight: 600;
  transition: all 0.15s ease;
}

.vd-avatar-pill:hover,
.vd-avatar-pill.active {
  border-color: var(--vd-orange);
  background: var(--vd-orange-soft);
  color: var(--vd-orange-hover);
}

.vd-avatar-circle {
  width: 30px;
  height: 30px;
  border-radius: 50%;
  background: rgba(21, 50, 92, 0.1);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  flex-shrink: 0;
}

.vd-avatar-name {
  max-width: 84px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.vd-avatar-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.vd-container {
  max-width: 1320px;
  width: 100%;
  margin: 0 auto;
  padding: 16px 24px 36px;
  display: flex;
  align-items: flex-start;
  gap: 20px;
  flex: 1;
}

.vd-container.is-single {
  justify-content: center;
}

.vd-main {
  flex: 1;
  min-width: 0;
}

.vd-sidebar {
  width: 318px;
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  gap: 12px;
  position: sticky;
  top: 84px;
}

.vd-sidebar-footer {
  text-align: center;
  font-size: 12px;
}

.vd-sidebar-footer a {
  color: #8c929e;
  text-decoration: none;
}

@media (max-width: 1080px) {
  .vd-sidebar {
    display: none;
  }
}

@media (max-width: 920px) {
  .vd-header-wrap {
    padding: 0 12px;
    top: 8px;
    margin-top: 8px;
  }
  .vd-header {
    height: 54px;
    padding: 0 10px;
    gap: 8px;
  }
  .vd-nav-link {
    padding: 6px 10px;
  }
  .vd-nav-link span:not(.vd-nav-badge),
  .vd-admin-btn span,
  .vd-avatar-name {
    display: none;
  }
  .vd-avatar-pill {
    padding: 3px;
  }
  .vd-container {
    padding: 12px;
  }
}

@media (max-width: 600px) {
  .vd-header-wrap {
    padding: 0 10px;
  }
  .vd-header {
    padding: 0 8px;
    gap: 6px;
  }
  .vd-logo-word,
  .vd-credits-plus {
    display: none;
  }
  .vd-nav-center {
    padding: 3px;
    gap: 2px;
  }
  .vd-nav-link {
    padding: 6px 8px;
  }
  .vd-nav-actions {
    gap: 5px;
  }
  .vd-credits-btn {
    height: 32px;
    padding: 0 9px;
    font-size: 12px;
  }
  .vd-admin-btn {
    height: 32px;
    padding: 0 9px;
  }
  .vd-avatar-pill {
    height: 32px;
    padding: 2px;
  }
  .vd-avatar-circle {
    width: 26px;
    height: 26px;
  }
}
</style>
