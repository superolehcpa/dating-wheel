<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { parseEmoteMessage } from '@shared/emotes'
import { api } from '@/lib/api'
import { useVelvetStore, type FinderProfile } from '../stores/velvetStore'
import EmoteBadge from './EmoteBadge.vue'
import OfficialActionButtons from './OfficialActionButtons.vue'
import { formatOfficialCardPreview, parseOfficialChatCard } from '../utils/officialCard'
import { playMessageSentSound, soundsEnabled, toggleSounds } from '../utils/velvetSounds'

interface ThreadMessage {
  id: string
  content: string
  isMine: boolean
  createdAt: string
  images?: { variants?: { size: string; url: string }[] }[]
}

const STICKER_EMOJIS: Record<string, string> = {
  heart: '❤️',
  rose: '🌹',
  kiss: '😘',
  champagne: '🥂',
  sparkle: '✨',
  coffee: '☕',
}

const COLLAPSE_STORAGE_KEY = 'vd_sidebar_chat_minimized'

const router = useRouter()
const store = useVelvetStore()

const minimized = ref(localStorage.getItem(COLLAPSE_STORAGE_KEY) === 'true')
const search = ref('')
const activePartner = ref<FinderProfile | null>(null)
const messages = ref<ThreadMessage[]>([])
const loadingThread = ref(false)
const draftText = ref('')
const sending = ref(false)
const sendError = ref('')
const requiredCredits = ref<number | null>(null)
const feedRef = ref<HTMLElement | null>(null)

let threadPollTimer: number | null = null

const filteredDialogs = computed(() => {
  const q = search.value.trim().toLowerCase()
  if (!q) return store.dialogs
  return store.dialogs.filter((d) => d.partner.publicName.toLowerCase().includes(q))
})

function toggleMinimized() {
  minimized.value = !minimized.value
  localStorage.setItem(COLLAPSE_STORAGE_KEY, String(minimized.value))
}

function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })
}

function parseSticker(content: string): string | null {
  const m = /^\[sticker:([a-z0-9_-]+)\]$/i.exec(content.trim())
  if (!m) return null
  return STICKER_EMOJIS[m[1]!] ?? '❤️'
}

function formatPreview(content?: string): string {
  if (!content) return 'Open chat...'
  const officialPreview = formatOfficialCardPreview(content)
  if (officialPreview) return officialPreview
  const emote = parseEmoteMessage(content)
  if (emote) return emote.note ? `✨ ${emote.emote.name}: ${emote.note}` : `✨ ${emote.emote.name}`
  const sticker = parseSticker(content)
  if (sticker) return `${sticker} Sticker`
  return content
}

function messagePhotoUrl(m: ThreadMessage): string | null {
  const variants = m.images?.[0]?.variants
  if (!variants) return null
  return (
    variants.find((v) => v.size === 'profile')?.url ??
    variants.find((v) => v.size === 'card')?.url ??
    variants[0]?.url ??
    null
  )
}

async function scrollBottom() {
  await nextTick()
  if (feedRef.value) {
    feedRef.value.scrollTop = feedRef.value.scrollHeight
  }
}

async function loadThread(profileId: string, silent = false) {
  if (!silent) loadingThread.value = true
  try {
    const { data } = await api.get<{
      success: boolean
      partner: FinderProfile
      messages: ThreadMessage[]
      balance: number
    }>(`/dialogs/${profileId}`)
    if (data.success) {
      const prevLen = messages.value.length
      activePartner.value = data.partner
      messages.value = data.messages
      store.setCredits(data.balance)
      if (!silent || data.messages.length !== prevLen) {
        await scrollBottom()
      }
      if (!silent) void store.loadDialogs()
    }
  } finally {
    loadingThread.value = false
  }
}

async function openDialog(profileId: string) {
  sendError.value = ''
  requiredCredits.value = null
  if (minimized.value) toggleMinimized()
  await loadThread(profileId)
}

function closeThread() {
  activePartner.value = null
  messages.value = []
  sendError.value = ''
  requiredCredits.value = null
}

async function sendText() {
  const content = draftText.value.trim()
  if (!activePartner.value || !content || sending.value) return
  sending.value = true
  sendError.value = ''
  requiredCredits.value = null
  try {
    const { data } = await api.post<{
      success: boolean
      message: ThreadMessage
      balance: number
    }>(`/dialogs/${activePartner.value.id}/send`, { content, kind: 'text' })
    if (data.success) {
      playMessageSentSound()
      messages.value.push(data.message)
      store.setCredits(data.balance)
      draftText.value = ''
      await scrollBottom()
      void store.loadDialogs()
    }
  } catch (err: any) {
    if (err.response?.status === 402) {
      requiredCredits.value = err.response.data?.required ?? 2
      sendError.value = `Need ${requiredCredits.value} cr to send a message.`
    } else {
      sendError.value = err.response?.data?.message || 'Could not send message'
    }
  } finally {
    sending.value = false
  }
}

watch(activePartner, (partner) => {
  if (threadPollTimer !== null) {
    window.clearInterval(threadPollTimer)
    threadPollTimer = null
  }
  if (partner) {
    threadPollTimer = window.setInterval(() => {
      if (activePartner.value) void loadThread(activePartner.value.id, true)
    }, 8000)
  }
})

onMounted(() => {
  void store.loadDialogs()
})

onUnmounted(() => {
  if (threadPollTimer !== null) window.clearInterval(threadPollTimer)
})
</script>

<template>
  <div class="vd-card vd-chat-dock" data-testid="sidebar-chat-dock">
    <!-- Widget Header -->
    <div class="vd-chat-dock-head">
      <div class="vd-chat-dock-title-row">
        <span class="vd-chat-dock-icon">💬</span>
        <span class="vd-chat-dock-title">Messages</span>
        <span v-if="store.unreadDialogs > 0" class="vd-chat-dock-badge">{{ store.unreadDialogs }}</span>
      </div>

      <div class="vd-chat-dock-controls">
        <button
          type="button"
          class="vd-chat-dock-min-btn"
          :title="soundsEnabled ? 'Mute notification sounds' : 'Unmute notification sounds'"
          data-testid="sidebar-sound-toggle"
          @click="toggleSounds()"
        >
          {{ soundsEnabled ? '🔊' : '🔇' }}
        </button>
        <RouterLink
          :to="activePartner ? `/dialogs/${activePartner.id}` : '/dialogs'"
          class="vd-chat-dock-full-link"
          title="Open full chat"
        >
          Full ›
        </RouterLink>
        <button
          type="button"
          class="vd-chat-dock-min-btn"
          :title="minimized ? 'Expand messages' : 'Minimize messages'"
          @click="toggleMinimized"
        >
          {{ minimized ? '▢' : '▁' }}
        </button>
      </div>
    </div>

    <template v-if="!minimized">
      <!-- Thread Mode -->
      <div v-if="activePartner" class="vd-mini-thread" data-testid="sidebar-mini-thread">
        <div class="vd-mini-thread-top">
          <button type="button" class="vd-mini-back" title="Back to conversations" @click="closeThread">
            ←
          </button>
          <RouterLink :to="`/user/${activePartner.id}`" class="vd-mini-partner-link">
            <span class="vd-mini-avatar-wrap">
              <img
                :src="activePartner.primaryPhotoUrl || 'https://placehold.co/64x64?text=U'"
                :alt="activePartner.publicName"
              />
              <span class="vd-online-dot vd-mini-dot" :class="activePartner.isOnline ? 'is-online' : 'is-offline'" />
            </span>
            <span class="vd-mini-partner-name">
              {{
                activePartner.isSystemSender
                  ? `${activePartner.publicName} · Official`
                  : `${activePartner.publicName}, ${activePartner.age}`
              }}
            </span>
          </RouterLink>
          <RouterLink :to="`/dialogs/${activePartner.id}`" class="vd-mini-expand" title="Open full conversation">
            ⤢
          </RouterLink>
        </div>

        <div ref="feedRef" class="vd-mini-feed vd-chat-doodle-bg">
          <div v-if="loadingThread" class="vd-mini-status">Loading chat...</div>
          <div v-else-if="messages.length === 0" class="vd-mini-status">
            Say hello to {{ activePartner.publicName }}!
          </div>

          <div
            v-for="m in messages"
            :key="m.id"
            class="vd-mini-msg-row"
            :class="{ 'is-mine': m.isMine }"
          >
            <div class="vd-mini-msg-stack" :class="{ 'is-mine': m.isMine }">
              <div v-if="parseOfficialChatCard(m.content)" class="vd-mini-official-card">
                <div class="vd-mini-official-badge">OFFICIAL · DatingWheel</div>
                <strong>{{ parseOfficialChatCard(m.content)!.subject }}</strong>
                <p>{{ parseOfficialChatCard(m.content)!.body }}</p>
                <OfficialActionButtons
                  :buttons="parseOfficialChatCard(m.content)!.buttons"
                  :campaign-key="parseOfficialChatCard(m.content)!.campaignKey"
                  compact
                />
              </div>
              <div v-else-if="parseEmoteMessage(m.content)" class="vd-mini-emote-card">
                <EmoteBadge :emote="parseEmoteMessage(m.content)!.emote" :size="44" />
                <div class="vd-mini-emote-meta">
                  <strong>{{ parseEmoteMessage(m.content)!.emote.name }}</strong>
                  <span v-if="parseEmoteMessage(m.content)!.note">{{ parseEmoteMessage(m.content)!.note }}</span>
                </div>
              </div>
              <div v-else-if="parseSticker(m.content)" class="vd-mini-sticker">
                {{ parseSticker(m.content) }}
              </div>
              <div v-else class="vd-mini-bubble" :class="{ 'is-mine': m.isMine }">
                <img v-if="messagePhotoUrl(m)" :src="messagePhotoUrl(m)!" class="vd-mini-photo" alt="Photo" />
                <span v-if="m.content && m.content !== '📷 Photo'">{{ m.content }}</span>
              </div>
              <span class="vd-mini-time">{{ formatTime(m.createdAt) }}</span>
            </div>
          </div>
        </div>

        <div v-if="sendError" class="vd-mini-err">
          <span>{{ sendError }}</span>
          <RouterLink v-if="requiredCredits && store.canBuyCredits" to="/upgrade/balance" class="vd-mini-topup">
            Top up
          </RouterLink>
        </div>

        <div v-if="activePartner.isSystemSender" class="vd-mini-official-footer">
          Official DatingWheel channel
        </div>
        <form v-else class="vd-mini-composer" @submit.prevent="sendText">
          <input
            v-model="draftText"
            type="text"
            maxlength="1000"
            placeholder="Write a message..."
            data-testid="sidebar-chat-input"
          />
          <button
            type="submit"
            class="vd-btn-orange vd-mini-send-btn"
            :disabled="sending || !draftText.trim()"
            data-testid="sidebar-chat-send"
          >
            Send
          </button>
        </form>
      </div>

      <!-- Conversations List Mode -->
      <div v-else class="vd-chat-list-wrap" data-testid="sidebar-chat-list">
        <div class="vd-chat-search-box">
          <input
            v-model="search"
            type="search"
            placeholder="Search messages..."
            data-testid="sidebar-chat-search"
          />
        </div>

        <div class="vd-chat-list-scroll">
          <div v-if="filteredDialogs.length === 0" class="vd-chat-empty">
            <p class="vd-chat-empty-title">
              {{ store.dialogs.length === 0 ? 'No messages yet' : 'No matching chats' }}
            </p>
            <p class="vd-chat-empty-sub">
              Click <strong>Chat Now</strong> on any profile card to start chatting here.
            </p>
            <RouterLink to="/dialogs" class="vd-btn-outline vd-chat-empty-btn">
              Open Messages
            </RouterLink>
          </div>

          <button
            v-for="d in filteredDialogs"
            :key="d.conversationId"
            type="button"
            class="vd-chat-item"
            :class="{ 'is-unread': d.unread }"
            @click="openDialog(d.partner.id)"
          >
            <div class="vd-chat-item-avatar">
              <img
                :src="d.partner.primaryPhotoUrl || 'https://placehold.co/96x96?text=U'"
                :alt="d.partner.publicName"
              />
              <span class="vd-online-dot vd-chat-item-dot" :class="d.partner.isOnline ? 'is-online' : 'is-offline'" />
            </div>

            <div class="vd-chat-item-body">
              <div class="vd-chat-item-top">
                <span class="vd-chat-item-name">
                  <strong>{{ d.partner.publicName }}</strong>
                  <span v-if="d.partner.isVerified" class="vd-chat-vmark" title="Verified profile">✓</span>
                </span>
                <span v-if="d.lastMessage" class="vd-chat-item-time">
                  {{ formatTime(d.lastMessage.createdAt) }}
                </span>
              </div>
              <div class="vd-chat-item-preview">
                <span v-if="d.lastMessage?.isMine" class="vd-chat-you">You: </span>
                <span>{{ formatPreview(d.lastMessage?.content) }}</span>
              </div>
            </div>

            <span v-if="d.unread" class="vd-chat-unread-dot" aria-label="Unread" />
          </button>
        </div>
      </div>
    </template>
  </div>
</template>

<style scoped>
.vd-chat-dock {
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.vd-chat-dock-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 11px 14px;
  border-bottom: 1px solid rgba(21, 50, 92, 0.08);
  background: linear-gradient(90deg, rgba(255, 241, 234, 0.72) 0%, rgba(255, 255, 255, 0.9) 100%);
}

.vd-chat-dock-title-row {
  display: inline-flex;
  align-items: center;
  gap: 7px;
}

.vd-chat-dock-icon {
  font-size: 15px;
  line-height: 1;
}

.vd-chat-dock-title {
  font-size: 14px;
  font-weight: 700;
  color: var(--vd-luminous-blue);
}

.vd-chat-dock-badge {
  background: var(--vd-orange);
  color: #ffffff;
  font-size: 11px;
  font-weight: 700;
  padding: 1px 7px;
  border-radius: 999px;
}

.vd-chat-dock-controls {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

.vd-chat-dock-full-link {
  font-size: 12px;
  font-weight: 600;
  color: var(--vd-electric-blue);
  text-decoration: none;
}

.vd-chat-dock-full-link:hover {
  text-decoration: underline;
}

.vd-chat-dock-min-btn {
  background: rgba(21, 50, 92, 0.06);
  border: none;
  border-radius: 6px;
  width: 24px;
  height: 24px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--vd-muted);
  font-size: 12px;
  cursor: pointer;
}

.vd-chat-dock-min-btn:hover {
  background: rgba(21, 50, 92, 0.12);
  color: var(--vd-luminous-blue);
}

.vd-chat-list-wrap {
  display: flex;
  flex-direction: column;
}

.vd-chat-search-box {
  padding: 10px 12px 6px;
}

.vd-chat-search-box input {
  width: 100%;
  border: 1px solid rgba(21, 50, 92, 0.1);
  background: #f5f7fb;
  border-radius: 9px;
  padding: 7px 11px;
  font-size: 13px;
  color: var(--vd-text);
  outline: none;
}

.vd-chat-search-box input:focus {
  border-color: var(--vd-orange);
  background: #ffffff;
}

.vd-chat-list-scroll {
  max-height: calc(100vh - 230px);
  overflow-y: auto;
  padding: 4px 8px 10px;
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.vd-chat-item {
  width: 100%;
  border: none;
  background: transparent;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 9px;
  border-radius: 11px;
  text-align: left;
  cursor: pointer;
  transition: background 0.12s ease;
}

.vd-chat-item:hover {
  background: rgba(21, 50, 92, 0.05);
}

.vd-chat-item.is-unread {
  background: rgba(255, 107, 53, 0.08);
}

.vd-chat-item-avatar {
  position: relative;
  width: 42px;
  height: 42px;
  flex-shrink: 0;
}

.vd-chat-item-avatar img {
  width: 42px;
  height: 42px;
  border-radius: 50%;
  object-fit: cover;
}

.vd-chat-item-dot {
  position: absolute;
  bottom: 0;
  right: 0;
  border: 2px solid #ffffff;
  width: 11px;
  height: 11px;
}

.vd-chat-item-body {
  flex: 1;
  min-width: 0;
}

.vd-chat-item-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}

.vd-chat-item-name {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 13px;
  color: var(--vd-luminous-blue);
  min-width: 0;
}

.vd-chat-item-name strong {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.vd-chat-vmark {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 14px;
  height: 14px;
  border-radius: 50%;
  background: var(--vd-electric-blue);
  color: #ffffff;
  font-size: 9px;
  font-weight: 800;
  flex-shrink: 0;
}

.vd-chat-item-time {
  font-size: 11px;
  color: var(--vd-muted);
  flex-shrink: 0;
}

.vd-chat-item-preview {
  font-size: 12px;
  color: var(--vd-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  margin-top: 2px;
}

.vd-chat-you {
  color: var(--vd-luminous-blue);
  font-weight: 600;
}

.vd-chat-unread-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--vd-orange);
  flex-shrink: 0;
}

.vd-chat-empty {
  padding: 26px 14px;
  text-align: center;
}

.vd-chat-empty-title {
  margin: 0 0 6px;
  font-size: 15px;
  font-weight: 700;
  color: var(--vd-luminous-blue);
}

.vd-chat-empty-sub {
  margin: 0 0 14px;
  font-size: 12.5px;
  line-height: 1.45;
  color: var(--vd-muted);
}

.vd-chat-empty-btn {
  padding: 7px 14px;
  font-size: 12.5px;
}

/* Inline Thread */
.vd-mini-thread {
  display: flex;
  flex-direction: column;
  height: 410px;
}

.vd-mini-thread-top {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 10px;
  border-bottom: 1px solid rgba(21, 50, 92, 0.08);
  background: #ffffff;
}

.vd-mini-back,
.vd-mini-expand {
  width: 26px;
  height: 26px;
  border-radius: 7px;
  border: none;
  background: rgba(21, 50, 92, 0.06);
  color: var(--vd-luminous-blue);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 14px;
  font-weight: 700;
  cursor: pointer;
  text-decoration: none;
  flex-shrink: 0;
}

.vd-mini-partner-link {
  flex: 1;
  min-width: 0;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  text-decoration: none;
  color: var(--vd-luminous-blue);
}

.vd-mini-avatar-wrap {
  position: relative;
  width: 30px;
  height: 30px;
  flex-shrink: 0;
}

.vd-mini-avatar-wrap img {
  width: 30px;
  height: 30px;
  border-radius: 50%;
  object-fit: cover;
}

.vd-mini-dot {
  position: absolute;
  bottom: -1px;
  right: -1px;
  border: 2px solid #ffffff;
  width: 9px;
  height: 9px;
}

.vd-mini-partner-name {
  font-size: 13px;
  font-weight: 700;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.vd-mini-feed {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 10px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.vd-mini-status {
  margin: auto;
  font-size: 12.5px;
  color: var(--vd-muted);
  text-align: center;
}

.vd-mini-msg-row {
  display: flex;
}

.vd-mini-msg-row.is-mine {
  justify-content: flex-end;
}

.vd-mini-msg-stack {
  max-width: 84%;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
}

.vd-mini-msg-stack.is-mine {
  align-items: flex-end;
}

.vd-mini-bubble {
  background: #ffffff;
  color: var(--vd-text);
  border: 1px solid rgba(21, 50, 92, 0.08);
  border-radius: 12px 12px 12px 4px;
  padding: 7px 10px;
  font-size: 12.5px;
  line-height: 1.38;
  word-break: break-word;
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.vd-mini-bubble.is-mine {
  background: #ffece2;
  border-color: rgba(255, 107, 53, 0.28);
  border-radius: 12px 12px 4px 12px;
}

.vd-mini-photo {
  max-width: 170px;
  border-radius: 8px;
  display: block;
}

.vd-mini-sticker {
  font-size: 32px;
  line-height: 1.1;
}

.vd-mini-emote-card {
  display: flex;
  align-items: center;
  gap: 7px;
  background: #ffffff;
  border: 1px solid rgba(21, 50, 92, 0.1);
  border-radius: 11px;
  padding: 5px 8px;
}

.vd-mini-emote-meta {
  display: flex;
  flex-direction: column;
  font-size: 11.5px;
}

.vd-mini-time {
  font-size: 10px;
  color: var(--vd-muted);
}

.vd-mini-err {
  padding: 5px 10px;
  background: #fff2f0;
  color: #b42318;
  font-size: 11.5px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}

.vd-mini-topup {
  color: var(--vd-orange);
  font-weight: 700;
  text-decoration: underline;
}

.vd-mini-composer {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 8px 10px;
  border-top: 1px solid rgba(21, 50, 92, 0.08);
  background: #ffffff;
}

.vd-mini-composer input {
  flex: 1;
  min-width: 0;
  border: 1px solid rgba(21, 50, 92, 0.14);
  border-radius: 9px;
  padding: 7px 10px;
  font-size: 12.5px;
  outline: none;
}

.vd-mini-composer input:focus {
  border-color: var(--vd-orange);
}

.vd-mini-send-btn {
  padding: 7px 12px;
  font-size: 12.5px;
  border-radius: 9px;
}

.vd-mini-official-card {
  background: linear-gradient(155deg, #ffffff 0%, #f4f8ff 60%, #fff4ec 100%);
  border: 1px solid rgba(31, 95, 214, 0.22);
  border-radius: 12px;
  padding: 9px 11px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.vd-mini-official-badge {
  align-self: flex-start;
  background: linear-gradient(135deg, #1f5fd6 0%, #15325c 100%);
  color: #ffffff;
  font-size: 9px;
  font-weight: 800;
  padding: 1px 7px;
  border-radius: 999px;
}

.vd-mini-official-card strong {
  font-size: 12.5px;
  color: var(--vd-luminous-blue);
}

.vd-mini-official-card p {
  margin: 0;
  font-size: 11.5px;
  line-height: 1.38;
  color: #2f3b52;
  white-space: pre-wrap;
}

.vd-mini-official-footer {
  padding: 8px 10px;
  text-align: center;
  font-size: 11.5px;
  color: var(--vd-muted);
  border-top: 1px solid rgba(21, 50, 92, 0.08);
  background: #ffffff;
}
</style>
