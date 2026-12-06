<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { api } from '@/lib/api'
import OfficialActionButtons from '../components/OfficialActionButtons.vue'
import { useVelvetStore, type FinderProfile } from '../stores/velvetStore'
import type { BonusClaimState, MailActionButton } from '../utils/officialCard'
import { playMessageSentSound } from '../utils/velvetSounds'

interface MailItem {
  id: string
  isMine: boolean
  isOfficial?: boolean
  campaignKey?: string
  buttons?: MailActionButton[]
  bonusState?: BonusClaimState | null
  subject: string
  body: string
  isUnlocked: boolean
  isRead: boolean
  unlockCost: number
  imageUrls: string[]
  imageCount: number
  createdAt: string
  sender: FinderProfile
  recipient: FinderProfile
  partner: FinderProfile
}

const route = useRoute()
const router = useRouter()
const store = useVelvetStore()

const activeBox = ref<'all' | 'inbox' | 'outbox'>('all')
const mails = ref<MailItem[]>([])
const recipients = ref<FinderProfile[]>([])
const sendCost = ref(10)
const unlockCost = ref(20)
const loading = ref(false)
const showCompose = ref(false)
const sending = ref(false)
const errorMsg = ref('')

const form = reactive({
  recipientId: '',
  subject: '',
  body: '',
})

async function fetchMails() {
  loading.value = true
  try {
    const { data } = await api.get<{
      success: boolean
      mails: MailItem[]
      bonusStates?: Record<string, BonusClaimState>
      balance: number
      tariffs: { sendCost: number; unlockCost: number }
    }>('/mails', { params: { box: activeBox.value } })
    if (data.success) {
      mails.value = data.mails
      if (data.bonusStates) {
        Object.entries(data.bonusStates).forEach(([k, v]) => store.setMailBonusState(k, v))
      }
      sendCost.value = data.tariffs.sendCost
      unlockCost.value = data.tariffs.unlockCost
      store.setCredits(data.balance)
      const hasUnreadUnlocked = data.mails.some((m) => !m.isMine && !m.isRead && m.isUnlocked)
      if (hasUnreadUnlocked) {
        await api.post('/mails/mark-read').catch(() => {})
      }
      store.refreshSidebarCounts()
    }
  } finally {
    loading.value = false
  }
}

async function loadRecipients() {
  const { data } = await api.get<{ success: boolean; profiles: FinderProfile[] }>('/finder', {
    params: { limit: 40 },
  })
  if (data.success) {
    recipients.value = data.profiles
    const firstRecipient = data.profiles[0]
    if (!form.recipientId && firstRecipient) {
      form.recipientId = firstRecipient.id
    }
  }
}

async function unlockMail(mail: MailItem) {
  try {
    const { data } = await api.post<{ success: boolean; mail: MailItem; balance: number }>(
      `/mails/${mail.id}/unlock`
    )
    if (data.success) {
      const idx = mails.value.findIndex((m) => m.id === mail.id)
      if (idx !== -1) mails.value[idx] = data.mail
      store.setCredits(data.balance)
      store.refreshSidebarCounts()
    }
  } catch (err: any) {
    if (err.response?.status === 402) {
      router.push(`/upgrade/balance?success_url=${encodeURIComponent(route.fullPath)}`)
    }
  }
}

async function sendMail() {
  if (!form.recipientId || !form.subject.trim() || !form.body.trim()) return
  sending.value = true
  errorMsg.value = ''
  try {
    const { data } = await api.post<{ success: boolean; mail: MailItem; balance: number }>('/mails', {
      recipientId: form.recipientId,
      subject: form.subject,
      body: form.body,
    })
    if (data.success) {
      playMessageSentSound()
      mails.value.unshift(data.mail)
      store.setCredits(data.balance)
      form.subject = ''
      form.body = ''
      showCompose.value = false
    }
  } catch (err: any) {
    if (err.response?.status === 402) {
      router.push(`/upgrade/balance?success_url=${encodeURIComponent(route.fullPath)}`)
    } else {
      errorMsg.value = err.response?.data?.message || 'Failed to send mail'
    }
  } finally {
    sending.value = false
  }
}

function openReply(partnerId: string, prevSubject: string) {
  form.recipientId = partnerId
  form.subject = prevSubject.startsWith('Re:') ? prevSubject : `Re: ${prevSubject}`
  showCompose.value = true
}

const formatDate = (iso: string) => new Date(iso).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })

watch(activeBox, () => fetchMails())

onMounted(async () => {
  await Promise.all([fetchMails(), loadRecipients()])
  const composeId = route.query.compose ? String(route.query.compose) : ''
  if (composeId) {
    form.recipientId = composeId
    showCompose.value = true
  }
})
</script>

<template>
  <div class="vd-mails">
    <!-- Top Tabs Bar -->
    <div class="vd-card vd-mails-bar">
      <div class="vd-mails-tabs">
        <button
          v-for="b in [
            { key: 'all', label: 'All' },
            { key: 'inbox', label: 'Inbox' },
            { key: 'outbox', label: 'Outbox' },
          ]"
          :key="b.key"
          type="button"
          class="vd-tab-btn"
          :class="{ active: activeBox === b.key }"
          @click="activeBox = b.key as any"
        >
          {{ b.label }}
        </button>
      </div>

      <button type="button" class="vd-btn-orange vd-compose-btn" @click="showCompose = true">
        + Write Mail
      </button>
    </div>

    <!-- Empty State matching Reference -->
    <div v-if="!loading && mails.length === 0" class="vd-card vd-mails-empty">
      <div class="vd-mail-icon">
        <svg width="64" height="48" viewBox="0 0 64 48" fill="none">
          <rect x="2" y="2" width="60" height="44" rx="8" fill="#f3f4f6" stroke="#d5d8de" stroke-width="2" />
          <path d="M4 6l28 21L60 6" stroke="#cfd3da" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      </div>
      <h2>No mail yet</h2>
      <p>Letters you send and receive will appear here.</p>
      <RouterLink to="/finder" class="vd-btn-orange">Go to Finder</RouterLink>
    </div>

    <!-- Mails List -->
    <div v-else class="vd-mails-list">
      <div
        v-for="m in mails"
        :key="m.id"
        class="vd-card vd-mail-card"
        :class="{ 'is-official': m.isOfficial || m.partner.isSystemSender }"
        :data-testid="m.isOfficial ? 'official-mail-card' : 'user-mail-card'"
      >
        <div class="vd-mail-head">
          <component
            :is="m.isOfficial || m.partner.isSystemSender ? 'div' : 'RouterLink'"
            :to="m.isOfficial || m.partner.isSystemSender ? undefined : `/user/${m.partner.id}`"
            class="vd-mail-partner"
          >
            <img
              :src="m.partner.primaryPhotoUrl || 'https://placehold.co/80x80?text=DW'"
              :alt="m.partner.publicName"
              class="vd-mail-avatar"
            />
            <div>
              <div class="vd-mail-name">
                <span class="vd-mail-dir">{{ m.isMine ? 'To:' : 'From:' }}</span>
                <strong>
                  {{
                    m.isOfficial || m.partner.isSystemSender
                      ? m.partner.publicName
                      : `${m.partner.publicName}, ${m.partner.age}`
                  }}
                </strong>
                <span v-if="m.partner.isVerified" class="vd-verified-badge">
                  <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3">
                    <polyline points="20 6 9 17 4 12" />
                  </svg>
                </span>
                <span v-if="m.isOfficial || m.partner.isSystemSender" class="vd-official-pill">
                  OFFICIAL
                </span>
              </div>
              <div class="vd-mail-date">{{ formatDate(m.createdAt) }}</div>
            </div>
          </component>

          <span v-if="m.isOfficial || m.partner.isSystemSender" class="vd-official-note">
            Platform Notice
          </span>
          <button
            v-else-if="m.isUnlocked"
            type="button"
            class="vd-btn-outline vd-btn-sm"
            @click="openReply(m.partner.id, m.subject)"
          >
            Reply ({{ sendCost }} cr)
          </button>
          <button
            v-else
            type="button"
            class="vd-btn-orange vd-btn-sm"
            @click="unlockMail(m)"
          >
            Unlock Letter ({{ m.unlockCost }} cr)
          </button>
        </div>

        <h3 class="vd-mail-subject">{{ m.subject }}</h3>
        <p class="vd-mail-body" :class="{ 'is-locked': !m.isUnlocked }">{{ m.body }}</p>

        <OfficialActionButtons
          v-if="m.isUnlocked && m.buttons && m.buttons.length > 0"
          :buttons="m.buttons"
          :campaign-key="m.campaignKey || ''"
          :mail-id="m.id"
          :bonus-state="m.bonusState"
        />
      </div>
    </div>

    <!-- Compose Mail Modal -->
    <div v-if="showCompose" class="vd-modal-backdrop" @click.self="showCompose = false">
      <div class="vd-modal-card">
        <button type="button" class="vd-modal-close" @click="showCompose = false">×</button>
        <h3>Write a Letter</h3>

        <form class="vd-compose-form" @submit.prevent="sendMail">
          <div>
            <label>Recipient</label>
            <select v-model="form.recipientId" class="vd-input" required>
              <option v-for="r in recipients" :key="r.id" :value="r.id">
                {{ r.publicName }}, {{ r.age }} ({{ r.country }})
              </option>
            </select>
          </div>

          <div>
            <label>Subject</label>
            <input v-model="form.subject" type="text" class="vd-input" placeholder="Hello from..." required />
          </div>

          <div>
            <label>Message</label>
            <textarea
              v-model="form.body"
              rows="5"
              class="vd-input"
              placeholder="Write a thoughtful letter..."
              required
            />
          </div>

          <div v-if="errorMsg" class="text-danger small">{{ errorMsg }}</div>

          <div class="vd-compose-footer">
            <span class="text-muted small">Cost: <strong>{{ sendCost }} credits</strong></span>
            <div class="d-flex gap-2">
              <button type="button" class="vd-btn-ghost" @click="showCompose = false">Cancel</button>
              <button type="submit" class="vd-btn-orange" :disabled="sending">
                {{ sending ? 'Sending...' : `Send Mail (${sendCost} cr)` }}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  </div>
</template>

<style scoped>
.vd-mails {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.vd-mails-bar {
  padding: 14px 20px;
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.vd-mails-tabs {
  display: flex;
  gap: 20px;
}

.vd-tab-btn {
  background: none;
  border: none;
  border-bottom: 2px solid transparent;
  padding: 0 0 3px;
  font-size: 14px;
  font-weight: 600;
  color: #1c1d21;
  cursor: pointer;
}

.vd-tab-btn.active {
  color: var(--vd-orange);
  border-bottom-color: var(--vd-orange);
}

.vd-compose-btn {
  padding: 7px 14px;
  font-size: 13px;
}

.vd-mails-empty {
  min-height: 460px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  gap: 10px;
  padding: 36px;
}

.vd-mails-empty h2 {
  font-size: 20px;
  font-weight: 700;
  margin: 8px 0 0;
}

.vd-mails-empty p {
  font-size: 14px;
  color: var(--vd-muted);
  margin: 0 0 10px;
}

.vd-mails-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.vd-mail-card {
  padding: 18px 20px;
}

.vd-mail-card.is-official {
  border: 1.5px solid rgba(31, 95, 214, 0.22);
  background: linear-gradient(155deg, rgba(255, 255, 255, 0.98) 0%, rgba(244, 248, 255, 0.96) 55%, rgba(255, 245, 238, 0.96) 100%);
  box-shadow: 0 12px 30px rgba(21, 50, 92, 0.09);
}

.vd-official-pill {
  background: linear-gradient(135deg, #1f5fd6 0%, #15325c 100%);
  color: #ffffff;
  font-size: 10px;
  font-weight: 800;
  letter-spacing: 0.05em;
  padding: 2px 8px;
  border-radius: 999px;
}

.vd-official-note {
  font-size: 12px;
  font-weight: 600;
  color: var(--vd-electric-blue);
  background: rgba(31, 95, 214, 0.09);
  padding: 4px 10px;
  border-radius: 999px;
}

.vd-mail-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  margin-bottom: 10px;
}

.vd-mail-partner {
  display: flex;
  align-items: center;
  gap: 10px;
  text-decoration: none;
  color: inherit;
}

.vd-mail-avatar {
  width: 42px;
  height: 42px;
  border-radius: 50%;
  object-fit: cover;
}

.vd-mail-name {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 14px;
}

.vd-mail-dir {
  color: var(--vd-muted);
}

.vd-mail-date {
  font-size: 12px;
  color: var(--vd-muted);
}

.vd-mail-subject {
  font-size: 16px;
  font-weight: 700;
  margin: 4px 0 6px;
}

.vd-mail-body {
  font-size: 14px;
  line-height: 1.5;
  color: #363840;
  margin: 0;
  white-space: pre-wrap;
}

.vd-mail-body.is-locked {
  filter: blur(2px);
  user-select: none;
}

.vd-btn-sm {
  padding: 7px 14px;
  font-size: 13px;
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
  max-width: 520px;
  background: #ffffff;
  border-radius: 16px;
  padding: 26px;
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

.vd-compose-form {
  display: flex;
  flex-direction: column;
  gap: 14px;
  margin-top: 14px;
}

.vd-compose-form label {
  display: block;
  font-size: 13px;
  font-weight: 600;
  margin-bottom: 5px;
}

.vd-input {
  width: 100%;
  border: 1px solid #dcdfe6;
  border-radius: 10px;
  padding: 10px 12px;
  font-size: 14px;
  font-family: inherit;
}

.vd-compose-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: 4px;
}
</style>
