<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { parseEmoteMessage, STARTER_WAVE_EMOTE, formatEmoteCooldown } from '@shared/emotes'
import { api } from '@/lib/api'
import { useVelvetStore, type FinderProfile } from '../stores/velvetStore'
import EmoteBadge from '../components/EmoteBadge.vue'
import OfficialActionButtons from '../components/OfficialActionButtons.vue'
import { formatOfficialCardPreview, parseOfficialChatCard } from '../utils/officialCard'
import { playMessageSentSound } from '../utils/velvetSounds'

interface DialogSummary {
  conversationId: string
  partner: FinderProfile
  lastMessage: {
    content: string
    messageType: string
    createdAt: string
    isMine: boolean
  } | null
  unread: boolean
  updatedAt: string
}

interface ThreadMessage {
  id: string
  content: string
  isMine: boolean
  createdAt: string
  images?: { variants?: { size: string; url: string }[] }[]
}

interface TariffItem {
  key: string
  label: string
  credits: number
  unit: string
}

const STICKERS = [
  { id: 'heart', emoji: '❤️', label: 'Love' },
  { id: 'rose', emoji: '🌹', label: 'Rose' },
  { id: 'kiss', emoji: '😘', label: 'Kiss' },
  { id: 'champagne', emoji: '🥂', label: 'Cheers' },
  { id: 'sparkle', emoji: '✨', label: 'Sparkle' },
  { id: 'coffee', emoji: '☕', label: 'Coffee' },
]

const EMOJIS = ['😊', '😍', '😘', '🥰', '😉', '🔥', '❤️', '🌹', '✨', '🥂', '☕', '👋']

const route = useRoute()
const router = useRouter()
const store = useVelvetStore()

const search = ref('')
const dialogs = ref<DialogSummary[]>([])
const activePartner = ref<FinderProfile | null>(null)
const messages = ref<ThreadMessage[]>([])
const tariffs = ref<TariffItem[]>([])
const messageText = ref('')
const sending = ref(false)
const showEmojis = ref(false)
const showStickers = ref(false)
const showEmotes = ref(false)
const showFullBio = ref(false)
const showInsufficientModal = ref(false)
const requiredCredits = ref(0)
const feedRef = ref<HTMLElement | null>(null)
const mediaInputRef = ref<HTMLInputElement | null>(null)
const mounted = ref(false)
const nowTick = ref(Date.now())
let cooldownTickTimer: number | null = null

const waveRemainingMs = computed(() =>
  store.getEmoteRemainingMs(STARTER_WAVE_EMOTE.key, nowTick.value)
)

const targetProfileId = computed(() => (route.params.profileId ? String(route.params.profileId) : null))

const remainingChars = computed(() => Math.max(0, 1000 - messageText.value.length))

const chatRateText = computed(() => {
  const byKey = Object.fromEntries(tariffs.value.map((t) => [t.key, t]))
  const chat = byKey.chat_message?.credits ?? 2
  const photo = byKey.chat_photo_send?.credits ?? 30
  const video = byKey.chat_video_send?.credits ?? 50
  const sticker = byKey.chat_sticker?.credits ?? 10
  return { chat, photo, video, sticker }
})

function formatTime(iso: string) {
  const d = new Date(iso)
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })
}

function parseSticker(content: string): string | null {
  const m = /^\[sticker:([a-z0-9_-]+)\]$/i.exec(content.trim())
  if (!m) return null
  return STICKERS.find((s) => s.id === m[1])?.emoji ?? '❤️'
}

function formatPreview(content?: string): string {
  if (!content) return 'Start chatting...'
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

async function loadDialogs() {
  const { data } = await api.get<{ success: boolean; dialogs: DialogSummary[] }>('/dialogs', {
    params: { search: search.value || undefined },
  })
  if (data.success) {
    dialogs.value = data.dialogs
    const firstDialog = data.dialogs[0]
    if (!targetProfileId.value && firstDialog) {
      router.replace(`/dialogs/${firstDialog.partner.id}`)
    }
  }
}

async function loadThread(profileId: string) {
  const { data } = await api.get<{
    success: boolean
    partner: FinderProfile
    messages: ThreadMessage[]
    balance: number
    tariffs: TariffItem[]
  }>(`/dialogs/${profileId}`)
  if (data.success) {
    activePartner.value = data.partner
    messages.value = data.messages
    tariffs.value = data.tariffs
    store.setCredits(data.balance)
    store.refreshSidebarCounts()
    await scrollBottom()
  }
}

async function sendPayload(payload: {
  content?: string
  kind: 'text' | 'sticker' | 'photo'
  stickerId?: string
  imageIds?: string[]
}) {
  if (!activePartner.value || sending.value) return
  sending.value = true
  try {
    const { data } = await api.post<{
      success: boolean
      message: ThreadMessage
      balance: number
    }>(`/dialogs/${activePartner.value.id}/send`, payload)
    if (data.success) {
      playMessageSentSound()
      messages.value.push(data.message)
      store.setCredits(data.balance)
      if (payload.kind === 'text') messageText.value = ''
      showEmojis.value = false
      showStickers.value = false
      await scrollBottom()
      await loadDialogs()
    }
  } catch (err: any) {
    if (err.response?.status === 402) {
      requiredCredits.value = err.response.data?.required ?? 2
      showInsufficientModal.value = true
    }
  } finally {
    sending.value = false
  }
}

async function sendText() {
  const text = messageText.value.trim()
  if (!text) return
  await sendPayload({ content: text, kind: 'text' })
}

async function sendSticker(stickerId: string) {
  await sendPayload({ kind: 'sticker', stickerId })
}

async function sendInventoryEmote(emoteKey: string) {
  if (!activePartner.value || sending.value) return
  if (store.getEmoteRemainingMs(emoteKey, Date.now()) > 0) return
  sending.value = true
  try {
    const res = await store.sendWaveEmote(activePartner.value.id, emoteKey)
    if (res.success && res.message) {
      messages.value.push({
        id: res.message.id,
        content: res.message.content,
        isMine: true,
        createdAt: res.message.createdAt,
      })
      showEmotes.value = false
      await scrollBottom()
      await loadDialogs()
    }
  } catch {
    // Cooldown error updates store.emoteCooldowns cleanly
  } finally {
    sending.value = false
  }
}

async function handlePhotoSelected(e: Event) {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file || !activePartner.value) return
  try {
    const formData = new FormData()
    formData.append('captionText', '')
    formData.append('file', file)
    const { data } = await api.post<{ success: boolean; image: { id: string } }>('/image', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    })
    if (data.success && data.image?.id) {
      await sendPayload({ kind: 'photo', content: '📷 Photo', imageIds: [data.image.id] })
    }
  } finally {
    input.value = ''
  }
}

async function toggleLike() {
  if (!activePartner.value) return
  const next = !activePartner.value.isLiked
  activePartner.value.isLiked = next
  if (next) {
    await api.post(`/interactions/like/${activePartner.value.id}`)
  } else {
    await api.delete(`/interactions/like/${activePartner.value.id}`)
  }
}

watch(targetProfileId, (id) => {
  if (id) loadThread(id)
})

watch(search, () => loadDialogs())

onMounted(async () => {
  mounted.value = true
  cooldownTickTimer = window.setInterval(() => {
    nowTick.value = Date.now()
  }, 1000)
  await loadDialogs()
  void store.loadMailBonusStates()
  if (targetProfileId.value) {
    await loadThread(targetProfileId.value)
  }
})

onBeforeUnmount(() => {
  if (cooldownTickTimer !== null) window.clearInterval(cooldownTickTimer)
})
</script>

<template>
  <div class="vd-dialogs-layout">
    <!-- Left Column: Conversations List -->
    <div class="vd-card vd-dialogs-list-col">
      <div class="vd-search-wrap">
        <div class="vd-search-box">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#8c929e" stroke-width="2">
            <circle cx="11" cy="11" r="7" />
            <line x1="21" y1="21" x2="16.65" y2="16.65" />
          </svg>
          <input v-model="search" type="text" placeholder="Search" />
        </div>
      </div>

      <div class="vd-dialogs-scroll">
        <div v-if="dialogs.length === 0" class="vd-dialogs-none">No conversations yet</div>
        <RouterLink
          v-for="d in dialogs"
          :key="d.conversationId"
          :to="`/dialogs/${d.partner.id}`"
          class="vd-dialog-row"
          :class="{ active: targetProfileId === d.partner.id }"
        >
          <div class="vd-dialog-avatar-wrap">
            <img
              :src="d.partner.primaryPhotoUrl || 'https://placehold.co/96x96?text=U'"
              :alt="d.partner.publicName"
              class="vd-dialog-avatar"
            />
            <span class="vd-online-dot vd-avatar-status" :class="d.partner.isOnline ? 'is-online' : 'is-offline'" />
          </div>
          <div class="vd-dialog-meta">
            <div class="vd-dialog-top">
              <strong>{{ d.partner.publicName }}</strong>
              <span v-if="d.lastMessage" class="vd-dialog-time">
                {{ formatTime(d.lastMessage.createdAt) }}
              </span>
            </div>
            <div class="vd-dialog-preview">
              {{ formatPreview(d.lastMessage?.content) }}
            </div>
          </div>
        </RouterLink>
      </div>
    </div>

    <!-- Center Column: Active Chat Thread -->
    <div class="vd-card vd-chat-col">
      <template v-if="activePartner">
        <!-- Chat Header -->
        <div class="vd-chat-header">
          <RouterLink :to="`/user/${activePartner.id}`" class="vd-chat-partner-link">
            <div class="vd-dialog-avatar-wrap">
              <img
                :src="activePartner.primaryPhotoUrl || 'https://placehold.co/96x96?text=U'"
                :alt="activePartner.publicName"
                class="vd-chat-header-avatar"
              />
              <span
                class="vd-online-dot vd-avatar-status"
                :class="activePartner.isOnline ? 'is-online' : 'is-offline'"
              />
            </div>
            <div>
              <div class="vd-chat-partner-name">
                <span v-if="activePartner.isVerified" class="vd-verified-badge">
                  <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3">
                    <polyline points="20 6 9 17 4 12" />
                  </svg>
                </span>
                <strong>
                  {{ activePartner.isSystemSender ? activePartner.publicName : `${activePartner.publicName}, ${activePartner.age}` }}
                </strong>
              </div>
              <div class="vd-chat-partner-loc">
                {{
                  activePartner.isSystemSender
                    ? 'Official Platform Channel'
                    : `📍 ${[activePartner.country, activePartner.cityName].filter(Boolean).join(', ')}`
                }}
              </div>
            </div>
          </RouterLink>

          <div v-if="!activePartner.isSystemSender" class="vd-chat-header-actions">
            <button
              type="button"
              class="vd-action-btn"
              :class="{ active: activePartner.isLiked }"
              @click="toggleLike"
            >
              <span>Like</span>
              <svg width="14" height="14" viewBox="0 0 24 24" :fill="activePartner.isLiked ? '#e86f31' : 'none'" :stroke="activePartner.isLiked ? '#e86f31' : 'currentColor'" stroke-width="2">
                <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
              </svg>
            </button>

            <RouterLink :to="`/mails?compose=${activePartner.id}`" class="vd-action-btn">
              <span>Mail</span>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <rect x="2" y="4" width="20" height="16" rx="2" />
                <path d="m22 7-10 7L2 7" />
              </svg>
            </RouterLink>

            <RouterLink :to="`/user/${activePartner.id}`" class="vd-action-btn" title="View profile">
              •••
            </RouterLink>
          </div>
        </div>

        <!-- Messages Feed -->
        <div ref="feedRef" class="vd-chat-feed vd-chat-doodle-bg">
          <div v-if="messages.length === 0" class="vd-chat-empty-msg">
            Say hello to {{ activePartner.publicName }}!
          </div>

          <div v-else class="vd-day-divider">Today</div>

          <div
            v-for="m in messages"
            :key="m.id"
            class="vd-msg-row"
            :class="{ 'is-mine': m.isMine }"
          >
            <img
              v-if="!m.isMine"
              :src="activePartner.primaryPhotoUrl || 'https://placehold.co/64x64?text=U'"
              :alt="activePartner.publicName"
              class="vd-msg-avatar"
            />

            <div class="vd-msg-stack" :class="{ 'is-mine': m.isMine }">
              <div v-if="parseOfficialChatCard(m.content)" class="vd-official-chat-card">
                <div class="vd-official-chat-badge">OFFICIAL · DatingWheel</div>
                <h4>{{ parseOfficialChatCard(m.content)!.subject }}</h4>
                <p>{{ parseOfficialChatCard(m.content)!.body }}</p>
                <OfficialActionButtons
                  :buttons="parseOfficialChatCard(m.content)!.buttons"
                  :campaign-key="parseOfficialChatCard(m.content)!.campaignKey"
                  compact
                />
              </div>
              <div v-else-if="parseEmoteMessage(m.content)" class="vd-emote-msg-card">
                <EmoteBadge :emote="parseEmoteMessage(m.content)!.emote" :size="68" />
                <div class="vd-em-meta">
                  <strong>{{ parseEmoteMessage(m.content)!.emote.name }}</strong>
                  <span v-if="parseEmoteMessage(m.content)!.note">{{ parseEmoteMessage(m.content)!.note }}</span>
                </div>
              </div>
              <div v-else-if="parseSticker(m.content)" class="vd-sticker-bubble">
                {{ parseSticker(m.content) }}
              </div>
              <div v-else class="vd-msg-bubble" :class="{ 'is-mine': m.isMine }">
                <img v-if="messagePhotoUrl(m)" :src="messagePhotoUrl(m)!" class="vd-msg-photo" alt="Photo" />
                <span v-if="m.content && m.content !== '📷 Photo'">{{ m.content }}</span>
              </div>
              <span class="vd-msg-time">{{ formatTime(m.createdAt) }}</span>
            </div>
          </div>
        </div>

        <!-- Composer -->
        <div v-if="activePartner.isSystemSender" class="vd-composer-wrap text-center text-muted small">
          Official DatingWheel channel · Use the action buttons inside the announcement above.
        </div>
        <div v-else class="vd-composer-wrap">
          <!-- Emoji Popover -->
          <div v-if="showEmojis" class="vd-popover">
            <button
              v-for="em in EMOJIS"
              :key="em"
              type="button"
              class="vd-emoji-btn"
              @click="messageText += em"
            >
              {{ em }}
            </button>
          </div>

          <!-- Unlocked Reactions Popover -->
          <div v-if="showEmotes" class="vd-popover vd-emotes-pop">
            <button
              type="button"
              class="vd-sticker-pick"
              :disabled="waveRemainingMs > 0"
              @click="sendInventoryEmote(STARTER_WAVE_EMOTE.key)"
            >
              <EmoteBadge :emote="STARTER_WAVE_EMOTE" :size="36" :animated="false" />
              <small>{{ waveRemainingMs > 0 ? formatEmoteCooldown(waveRemainingMs) : 'Wave · Free' }}</small>
            </button>
            <button
              v-for="item in store.inventory"
              :key="item.emoteKey"
              type="button"
              class="vd-sticker-pick"
              :disabled="store.getEmoteRemainingMs(item.emoteKey, nowTick) > 0"
              @click="sendInventoryEmote(item.emoteKey)"
            >
              <EmoteBadge :emote="item" :size="36" :animated="false" />
              <small>
                {{
                  store.getEmoteRemainingMs(item.emoteKey, nowTick) > 0
                    ? `${item.name} · ${formatEmoteCooldown(store.getEmoteRemainingMs(item.emoteKey, nowTick))}`
                    : `${item.name} (×${item.quantity})`
                }}
              </small>
            </button>
          </div>

          <!-- Stickers Popover -->
          <div v-if="showStickers" class="vd-popover">
            <button
              v-for="st in STICKERS"
              :key="st.id"
              type="button"
              class="vd-sticker-pick"
              :title="`${st.label} (10 cr)`"
              @click="sendSticker(st.id)"
            >
              <span>{{ st.emoji }}</span>
              <small>{{ chatRateText.sticker }} cr</small>
            </button>
          </div>

          <form class="vd-composer-row" @submit.prevent="sendText">
            <div class="vd-textarea-box">
              <textarea
                v-model="messageText"
                rows="1"
                maxlength="1000"
                placeholder="Type your message..."
                @keydown.enter.exact.prevent="sendText"
              />
              <span class="vd-char-count">{{ remainingChars }}</span>
            </div>
            <button
              type="submit"
              class="vd-btn-orange vd-send-btn"
              :disabled="!messageText.trim() || sending"
            >
              <span>Send</span>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
                <path d="M2 21 23 12 2 3v7l15 2-15 2v7Z" />
              </svg>
            </button>
          </form>

          <div class="vd-composer-tools">
            <button type="button" class="vd-tool-btn" @click="showEmotes = !showEmotes; showEmojis = false; showStickers = false">
              ✨ Emotes
            </button>
            <button type="button" class="vd-tool-btn" @click="showEmojis = !showEmojis; showStickers = false; showEmotes = false">
              😊 Emojis
            </button>
            <button type="button" class="vd-tool-btn" @click="showStickers = !showStickers; showEmojis = false; showEmotes = false">
              🏷️ Stickers
            </button>
            <button type="button" class="vd-tool-btn" @click="mediaInputRef?.click()">
              🖼️ Media
            </button>
            <input
              ref="mediaInputRef"
              type="file"
              accept="image/*"
              class="d-none"
              @change="handlePhotoSelected"
            />
          </div>

          <div class="vd-pricing-strip">
            <span class="vd-info-dot">i</span>
            <span>
              <strong>Chat</strong> - {{ chatRateText.chat }} cr/min •
              <strong>Photo</strong> - {{ chatRateText.photo }} cr/picture •
              <strong>Video</strong> - {{ chatRateText.video }} cr/video •
              <strong>Sticker</strong> - {{ chatRateText.sticker }} cr
            </span>
          </div>
        </div>
      </template>

      <div v-else class="vd-chat-empty-state">
        <h3>Select a conversation</h3>
        <p>Pick someone from Finder and tap <strong>Chat Now</strong> to start messaging.</p>
        <RouterLink to="/finder" class="vd-btn-orange">Go to Finder</RouterLink>
      </div>
    </div>

    <!-- Teleport Partner Summary Card into Right Sidebar Top Slot -->
    <Teleport v-if="mounted && activePartner" to="#vd-sidebar-top-slot">
      <div class="vd-card vd-partner-summary">
        <div class="vd-ps-header">
          <img
            :src="activePartner.primaryPhotoUrl || 'https://placehold.co/112x112?text=U'"
            :alt="activePartner.publicName"
            class="vd-ps-avatar"
            @click="router.push(`/user/${activePartner.id}`)"
          />
          <div>
            <span v-if="activePartner.isOnline" class="vd-online-pill">Online</span>
            <div class="vd-ps-name">
              <span v-if="activePartner.isVerified" class="vd-verified-badge">
                <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3">
                  <polyline points="20 6 9 17 4 12" />
                </svg>
              </span>
              <strong>{{ activePartner.publicName }}, {{ activePartner.age }}</strong>
            </div>
            <div class="vd-ps-loc">
              📍 {{ [activePartner.country, activePartner.cityName].filter(Boolean).join(', ') }}
            </div>
          </div>
        </div>

        <p v-if="activePartner.bio" class="vd-ps-bio">
          {{ showFullBio || activePartner.bio.length <= 135 ? activePartner.bio : activePartner.bio.slice(0, 135) + ' ...' }}
        </p>
        <button
          v-if="activePartner.bio && activePartner.bio.length > 135"
          type="button"
          class="vd-read-more"
          @click="showFullBio = !showFullBio"
        >
          {{ showFullBio ? 'Show less' : 'Read more' }}
        </button>

        <div class="vd-ps-link-row">
          <RouterLink :to="`/user/${activePartner.id}`">View full profile →</RouterLink>
        </div>
      </div>
    </Teleport>

    <!-- Insufficient Credits Modal -->
    <div v-if="showInsufficientModal" class="vd-modal-backdrop" @click.self="showInsufficientModal = false">
      <div class="vd-modal-card text-center">
        <h3>Not enough credits</h3>
        <p class="text-muted">
          This action costs <strong>{{ requiredCredits }} cr</strong>, and your balance is
          <strong>{{ store.creditsBalance }} cr</strong>.
        </p>
        <div class="d-flex gap-2 justify-content-center mt-2">
          <button type="button" class="vd-btn-ghost" @click="showInsufficientModal = false">Cancel</button>
          <RouterLink
            v-if="store.canBuyCredits"
            :to="`/upgrade/balance?success_url=${encodeURIComponent(route.fullPath)}`"
            class="vd-btn-orange"
          >
            Get Credits
          </RouterLink>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.vd-dialogs-layout {
  display: grid;
  grid-template-columns: 265px 1fr;
  gap: 16px;
  height: calc(100vh - 112px);
  min-height: 540px;
}

@media (max-width: 820px) {
  .vd-dialogs-layout {
    grid-template-columns: 1fr;
    height: auto;
  }
}

.vd-dialogs-list-col {
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.vd-search-wrap {
  padding: 14px;
  border-bottom: 1px solid #f0f1f4;
}

.vd-search-box {
  display: flex;
  align-items: center;
  gap: 8px;
  background: #f4f4f6;
  border-radius: 10px;
  padding: 8px 12px;
}

.vd-search-box input {
  border: none;
  background: transparent;
  outline: none;
  width: 100%;
  font-size: 14px;
}

.vd-dialogs-scroll {
  overflow-y: auto;
  flex: 1;
  padding: 8px;
}

.vd-dialogs-none {
  padding: 24px 12px;
  text-align: center;
  color: var(--vd-muted);
  font-size: 13px;
}

.vd-dialog-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px;
  border-radius: 10px;
  text-decoration: none;
  color: inherit;
}

.vd-dialog-row:hover {
  background: #f7f7f9;
}

.vd-dialog-row.active {
  background: #fff2ea;
}

.vd-dialog-avatar-wrap {
  position: relative;
  flex-shrink: 0;
}

.vd-dialog-avatar {
  width: 44px;
  height: 44px;
  border-radius: 50%;
  object-fit: cover;
}

.vd-avatar-status {
  position: absolute;
  right: 0;
  bottom: 1px;
  border: 2px solid #ffffff;
  width: 11px;
  height: 11px;
}

.vd-dialog-meta {
  flex: 1;
  min-width: 0;
}

.vd-dialog-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 14px;
}

.vd-dialog-time {
  font-size: 11px;
  color: #8b909a;
}

.vd-dialog-preview {
  font-size: 12px;
  color: var(--vd-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.vd-chat-col {
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.vd-chat-header {
  padding: 12px 18px;
  border-bottom: 1px solid #f0f1f4;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.vd-chat-partner-link {
  display: flex;
  align-items: center;
  gap: 12px;
  text-decoration: none;
  color: inherit;
}

.vd-chat-header-avatar {
  width: 42px;
  height: 42px;
  border-radius: 50%;
  object-fit: cover;
}

.vd-chat-partner-name {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 15px;
}

.vd-chat-partner-loc {
  font-size: 12px;
  color: var(--vd-muted);
}

.vd-chat-header-actions {
  display: flex;
  gap: 8px;
}

.vd-action-btn {
  background: #ffffff;
  border: 1px solid #e4e6eb;
  border-radius: 9px;
  padding: 6px 12px;
  font-size: 13px;
  font-weight: 600;
  color: #2b2d33;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  text-decoration: none;
  cursor: pointer;
}

.vd-action-btn.active {
  border-color: var(--vd-orange);
  background: var(--vd-orange-soft);
}

.vd-chat-feed {
  flex: 1;
  overflow-y: auto;
  padding: 18px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.vd-day-divider {
  align-self: center;
  background: rgba(255, 255, 255, 0.9);
  border: 1px solid #ececef;
  font-size: 12px;
  color: var(--vd-muted);
  padding: 3px 12px;
  border-radius: 999px;
}

.vd-chat-empty-msg {
  text-align: center;
  margin-top: 40px;
  color: var(--vd-muted);
  font-size: 14px;
}

.vd-msg-row {
  display: flex;
  align-items: flex-end;
  gap: 8px;
}

.vd-msg-row.is-mine {
  justify-content: flex-end;
}

.vd-msg-avatar {
  width: 30px;
  height: 30px;
  border-radius: 50%;
  object-fit: cover;
}

.vd-msg-stack {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  max-width: 72%;
}

.vd-msg-stack.is-mine {
  align-items: flex-end;
}

.vd-msg-bubble {
  background: #ffffff;
  border: 1px solid #ececef;
  padding: 10px 14px;
  border-radius: 14px;
  font-size: 14px;
  line-height: 1.45;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.03);
}

.vd-msg-bubble.is-mine {
  background: #fff2ea;
  border-color: #f8d4be;
}

.vd-msg-photo {
  max-width: 240px;
  border-radius: 10px;
  display: block;
  margin-bottom: 4px;
}

.vd-sticker-bubble {
  font-size: 46px;
  line-height: 1.1;
  padding: 4px;
}

.vd-emote-msg-card {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  background: rgba(255, 255, 255, 0.94);
  border: 1.5px solid rgba(37, 99, 235, 0.25);
  border-radius: 16px;
  padding: 10px 14px;
  box-shadow: 0 8px 20px rgba(21, 50, 92, 0.08);
}

.vd-em-meta {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.vd-em-meta strong {
  font-size: 13.5px;
  color: var(--vd-luminous-blue);
}

.vd-em-meta span {
  font-size: 12.5px;
  color: #334155;
}

.vd-msg-time {
  font-size: 11px;
  color: #8b909a;
  margin-top: 3px;
}

.vd-composer-wrap {
  border-top: 1px solid #f0f1f4;
  padding: 12px 16px;
  background: #ffffff;
  position: relative;
}

.vd-popover {
  position: absolute;
  bottom: 100%;
  left: 16px;
  margin-bottom: 6px;
  background: #ffffff;
  border: 1px solid #e5e7eb;
  border-radius: 12px;
  padding: 10px;
  box-shadow: 0 10px 26px rgba(0, 0, 0, 0.12);
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  z-index: 30;
}

.vd-emoji-btn {
  background: none;
  border: none;
  font-size: 22px;
  cursor: pointer;
  padding: 4px;
}

.vd-sticker-pick {
  background: #f8f8fa;
  border: 1px solid #ececef;
  border-radius: 10px;
  padding: 8px 10px;
  display: flex;
  flex-direction: column;
  align-items: center;
  cursor: pointer;
}

.vd-sticker-pick:disabled {
  opacity: 0.52;
  cursor: not-allowed;
}

.vd-sticker-pick span {
  font-size: 26px;
}

.vd-sticker-pick small {
  font-size: 10px;
  color: var(--vd-muted);
}

.vd-composer-row {
  display: flex;
  align-items: center;
  gap: 10px;
}

.vd-textarea-box {
  flex: 1;
  background: #f4f4f6;
  border-radius: 10px;
  padding: 10px 14px;
  display: flex;
  align-items: center;
  gap: 8px;
}

.vd-textarea-box textarea {
  flex: 1;
  border: none;
  background: transparent;
  outline: none;
  resize: none;
  font-size: 14px;
  font-family: inherit;
}

.vd-char-count {
  font-size: 12px;
  color: #8b909a;
}

.vd-send-btn {
  padding: 10px 18px;
}

.vd-composer-tools {
  display: flex;
  gap: 16px;
  margin-top: 8px;
}

.vd-tool-btn {
  background: none;
  border: none;
  color: #5b606b;
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  padding: 2px 4px;
}

.vd-tool-btn:hover {
  color: var(--vd-orange);
}

.vd-pricing-strip {
  margin-top: 10px;
  background: #f7f7f9;
  border-radius: 9px;
  padding: 7px 12px;
  font-size: 12px;
  color: #4b505b;
  display: flex;
  align-items: center;
  gap: 8px;
}

.vd-info-dot {
  width: 17px;
  height: 17px;
  border-radius: 50%;
  background: var(--vd-orange);
  color: #fff;
  font-size: 11px;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.vd-chat-empty-state {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  padding: 32px;
  gap: 10px;
}

/* Teleported Partner Summary */
.vd-partner-summary {
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.vd-ps-header {
  display: flex;
  align-items: center;
  gap: 12px;
}

.vd-ps-avatar {
  width: 56px;
  height: 56px;
  border-radius: 12px;
  object-fit: cover;
  cursor: pointer;
}

.vd-ps-name {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 4px 0 2px;
  font-size: 15px;
}

.vd-ps-loc {
  font-size: 12px;
  color: var(--vd-muted);
}

.vd-ps-bio {
  font-size: 13px;
  color: #363840;
  margin: 0;
  line-height: 1.45;
}

.vd-read-more {
  background: none;
  border: none;
  color: var(--vd-orange);
  font-size: 13px;
  text-align: left;
  padding: 0;
  cursor: pointer;
}

.vd-ps-link-row a {
  font-size: 12px;
  font-weight: 600;
  color: var(--vd-orange);
  text-decoration: none;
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
  max-width: 400px;
  background: #ffffff;
  border-radius: 16px;
  padding: 24px;
}

.vd-official-chat-card {
  background: linear-gradient(155deg, #ffffff 0%, #f4f8ff 60%, #fff4ec 100%);
  border: 1.5px solid rgba(31, 95, 214, 0.22);
  border-radius: 14px;
  padding: 13px 15px;
  max-width: 440px;
  box-shadow: 0 6px 18px rgba(21, 50, 92, 0.08);
}

.vd-official-chat-badge {
  display: inline-block;
  background: linear-gradient(135deg, #1f5fd6 0%, #15325c 100%);
  color: #ffffff;
  font-size: 10px;
  font-weight: 800;
  padding: 2px 8px;
  border-radius: 999px;
  margin-bottom: 6px;
}

.vd-official-chat-card h4 {
  font-size: 14.5px;
  font-weight: 700;
  margin: 0 0 5px;
  color: var(--vd-luminous-blue);
}

.vd-official-chat-card p {
  font-size: 13px;
  line-height: 1.45;
  color: #2f3b52;
  margin: 0;
  white-space: pre-wrap;
}
</style>
