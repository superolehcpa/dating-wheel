<script setup lang="ts">
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '@/features/auth/stores/authStore'
import { useVelvetStore } from '../stores/velvetStore'
import {
  playMailReceivedSound,
  playMessageReceivedSound,
  playMessageSentSound,
  soundsEnabled,
  toggleSounds,
} from '../utils/velvetSounds'

const router = useRouter()
const authStore = useAuthStore()
const store = useVelvetStore()
const policyModal = ref<string | null>(null)

async function handleLogout() {
  await authStore.logout()
  router.push('/auth')
}
</script>

<template>
  <div class="vd-settings-page">
    <div class="vd-card vd-settings-head">
      <RouterLink to="/my-profile" class="vd-back-btn">‹</RouterLink>
      <h1>Settings</h1>
    </div>

    <div class="vd-card vd-sound-card" data-testid="settings-sound-card">
      <div class="vd-sound-head">
        <div>
          <h2>Notification Sounds</h2>
          <p>Soft Apple-style acoustic chimes for incoming mails, incoming messages, and sent replies.</p>
        </div>
        <button
          type="button"
          class="vd-sound-switch"
          :class="{ active: soundsEnabled }"
          data-testid="settings-sound-toggle"
          @click="toggleSounds()"
        >
          {{ soundsEnabled ? 'Enabled' : 'Muted' }}
        </button>
      </div>

      <div class="vd-sound-previews">
        <button
          type="button"
          class="vd-sound-preview-btn"
          data-testid="preview-mail-sound"
          @click="playMailReceivedSound(undefined, true)"
        >
          <span>▶</span>
          <span>Incoming Mail (0.56s)</span>
        </button>
        <button
          type="button"
          class="vd-sound-preview-btn"
          data-testid="preview-msg-in-sound"
          @click="playMessageReceivedSound(undefined, true)"
        >
          <span>▶</span>
          <span>Incoming Message (0.27s)</span>
        </button>
        <button
          type="button"
          class="vd-sound-preview-btn"
          data-testid="preview-msg-out-sound"
          @click="playMessageSentSound(true)"
        >
          <span>▶</span>
          <span>Outgoing Message (0.13s)</span>
        </button>
      </div>
    </div>

    <div class="vd-card vd-settings-list">
      <RouterLink to="/my-profile/edit" class="vd-set-row">
        <span>👤 Profile Settings</span>
        <span class="vd-chev">›</span>
      </RouterLink>

      <button type="button" class="vd-set-row" @click="policyModal = 'notifications'">
        <span>🔔 Mails &amp; Notifications</span>
        <span class="vd-chev">›</span>
      </button>

      <button type="button" class="vd-set-row text-danger" @click="handleLogout">
        <span>🚪 Log Out</span>
        <span class="vd-chev">›</span>
      </button>
    </div>

    <div class="vd-card vd-settings-list">
      <button type="button" class="vd-set-row" @click="policyModal = 'terms'">
        <span>Terms &amp; Conditions</span>
        <span class="vd-chev">›</span>
      </button>
      <button type="button" class="vd-set-row" @click="policyModal = 'privacy'">
        <span>Privacy policy</span>
        <span class="vd-chev">›</span>
      </button>
      <button type="button" class="vd-set-row" @click="policyModal = 'refund'">
        <span>Billing &amp; Refund policy</span>
        <span class="vd-chev">›</span>
      </button>
    </div>

    <div v-if="policyModal" class="vd-modal-backdrop" @click.self="policyModal = null">
      <div class="vd-modal-card">
        <button type="button" class="vd-modal-close" @click="policyModal = null">×</button>
        <h3 class="text-capitalize">{{ policyModal }}</h3>
        <p v-if="policyModal === 'notifications'" class="text-muted">
          Signed-in email: <strong>{{ store.me?.email }}</strong>. Transactional emails are routed to Mailpit in local dev (`http://localhost:1080`).
        </p>
        <p v-else class="text-muted">
          {{ store.siteName }} — Conversations That Matter. Local instance running on Fastify, Prisma, PostgreSQL, and Vue 3.
        </p>
      </div>
    </div>
  </div>
</template>

<style scoped>
.vd-settings-page {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.vd-settings-head {
  padding: 16px 20px;
  display: flex;
  align-items: center;
  gap: 12px;
}

.vd-settings-head h1 {
  margin: 0;
  font-size: 18px;
  font-weight: 700;
}

.vd-back-btn {
  width: 32px;
  height: 32px;
  border-radius: 50%;
  background: #f4f4f6;
  color: #1c1d21;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  text-decoration: none;
  font-size: 20px;
}

.vd-settings-list {
  overflow: hidden;
  display: flex;
  flex-direction: column;
}

.vd-set-row {
  background: none;
  border: none;
  border-bottom: 1px solid #f1f2f5;
  padding: 16px 20px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 15px;
  font-weight: 500;
  color: inherit;
  text-decoration: none;
  cursor: pointer;
  text-align: left;
  width: 100%;
}

.vd-set-row:last-child {
  border-bottom: none;
}

.vd-set-row:hover {
  background: #fafafa;
}

.vd-chev {
  color: #8b909a;
  font-size: 20px;
}

.vd-modal-backdrop {
  position: fixed;
  inset: 0;
  background: rgba(15, 17, 22, 0.55);
  z-index: 999;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
}

.vd-modal-card {
  width: 100%;
  max-width: 440px;
  background: #ffffff;
  border-radius: 16px;
  padding: 24px;
  position: relative;
}

.vd-modal-close {
  position: absolute;
  top: 12px;
  right: 16px;
  background: none;
  border: none;
  font-size: 24px;
  cursor: pointer;
}

.vd-sound-card {
  padding: 18px 20px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.vd-sound-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.vd-sound-head h2 {
  font-size: 16px;
  font-weight: 700;
  margin: 0 0 4px;
}

.vd-sound-head p {
  margin: 0;
  font-size: 13px;
  color: var(--vd-muted);
}

.vd-sound-switch {
  border: 1px solid rgba(21, 50, 92, 0.14);
  background: #f1f4f9;
  color: var(--vd-muted);
  border-radius: 999px;
  padding: 6px 14px;
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
  flex-shrink: 0;
}

.vd-sound-switch.active {
  background: linear-gradient(135deg, #3a7d44 0%, #2f6938 100%);
  color: #ffffff;
  border-color: transparent;
}

.vd-sound-previews {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.vd-sound-preview-btn {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  border: 1px solid rgba(31, 95, 214, 0.18);
  background: rgba(235, 241, 252, 0.72);
  color: var(--vd-luminous-blue);
  border-radius: 10px;
  padding: 7px 12px;
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
}

.vd-sound-preview-btn:hover {
  background: rgba(217, 230, 255, 0.96);
}
</style>
