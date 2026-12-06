<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { STARTER_WAVE_EMOTE, formatEmoteCooldown, type EmoteDefinition } from '@shared/emotes'
import { useVelvetStore } from '../stores/velvetStore'
import EmoteBadge from './EmoteBadge.vue'

const router = useRouter()
const store = useVelvetStore()

const note = ref('')
const sendingKey = ref<string | null>(null)
const sentBanner = ref<{ emote: EmoteDefinition; partnerName: string } | null>(null)
const errorText = ref('')
const nowTick = ref(Date.now())
let tickTimer: number | null = null

const waveRemainingMs = computed(() =>
  store.getEmoteRemainingMs(STARTER_WAVE_EMOTE.key, nowTick.value)
)

onMounted(() => {
  void store.loadInventory()
  tickTimer = window.setInterval(() => {
    nowTick.value = Date.now()
  }, 1000)
})

onBeforeUnmount(() => {
  if (tickTimer !== null) window.clearInterval(tickTimer)
})

watch(
  () => store.waveTargetProfile,
  (target) => {
    if (target) {
      sentBanner.value = null
      errorText.value = ''
      void store.loadInventory()
    }
  }
)

async function handleSend(emoteKey: string) {
  if (!store.waveTargetProfile || sendingKey.value) return
  sendingKey.value = emoteKey
  errorText.value = ''
  try {
    const res = await store.sendWaveEmote(store.waveTargetProfile.id, emoteKey, note.value.trim())
    if (res.success && res.emote) {
      sentBanner.value = {
        emote: res.emote,
        partnerName: store.waveTargetProfile.publicName,
      }
      note.value = ''
    }
  } catch (err: unknown) {
    const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message
    errorText.value = msg || 'Failed to send wave.'
  } finally {
    sendingKey.value = null
  }
}

function goChat() {
  if (!store.waveTargetProfile) return
  const pid = store.waveTargetProfile.id
  store.closeWaveModal()
  router.push(`/dialogs/${pid}`)
}
</script>

<template>
  <div v-if="store.waveTargetProfile" class="vd-wave-backdrop" @click.self="store.closeWaveModal()">
    <div class="vd-wave-modal">
      <button type="button" class="vd-wave-close" aria-label="Close" @click="store.closeWaveModal()">×</button>

      <!-- Partner Header -->
      <div class="vd-wave-head">
        <img
          :src="store.waveTargetProfile.primaryPhotoUrl || 'https://placehold.co/96x96?text=U'"
          :alt="store.waveTargetProfile.publicName"
          class="vd-wave-avatar"
        />
        <div>
          <div class="vd-wave-eyebrow">SEND A REACTION</div>
          <h3>{{ store.waveTargetProfile.publicName }}, {{ store.waveTargetProfile.age }}</h3>
          <div class="vd-wave-loc">
            {{ [store.waveTargetProfile.cityName, store.waveTargetProfile.country].filter(Boolean).join(', ') }}
          </div>
        </div>
      </div>

      <!-- Sent Celebration State -->
      <div v-if="sentBanner" class="vd-sent-box">
        <EmoteBadge :emote="sentBanner.emote" :size="82" />
        <h4>Sent «{{ sentBanner.emote.name }}» to {{ sentBanner.partnerName }}!</h4>
        <p>Delivered directly to their chat feed.</p>
        <div class="vd-sent-actions">
          <button type="button" class="vd-btn-orange" @click="goChat">Open Chat ›</button>
          <button type="button" class="vd-btn-ghost" @click="sentBanner = null">Send Another</button>
        </div>
      </div>

      <template v-else>
        <div v-if="errorText" class="vd-wave-err">{{ errorText }}</div>

        <input
          v-model="note"
          type="text"
          maxlength="160"
          class="vd-wave-note-input"
          placeholder="Optional short hello note (e.g. Love your smile!)..."
        />

        <!-- Starter Wave (6-hour cooldown) -->
        <button
          type="button"
          class="vd-primary-wave-btn"
          :disabled="Boolean(sendingKey) || waveRemainingMs > 0"
          @click="handleSend(STARTER_WAVE_EMOTE.key)"
        >
          <EmoteBadge :emote="STARTER_WAVE_EMOTE" :size="40" />
          <div class="vd-pw-text">
            <strong>
              {{
                sendingKey === 'wave_hi'
                  ? 'Waving...'
                  : waveRemainingMs > 0
                    ? `Wave · ${formatEmoteCooldown(waveRemainingMs)}`
                    : 'Wave & Say Hello!'
              }}
            </strong>
            <span>
              {{
                waveRemainingMs > 0
                  ? `Next wave available in ${formatEmoteCooldown(waveRemainingMs)}`
                  : 'Free wave · Once every 6 hours'
              }}
            </span>
          </div>
          <span class="vd-pw-arrow">{{ waveRemainingMs > 0 ? '⏳' : 'Send ›' }}</span>
        </button>

        <!-- Unlocked Reactions -->
        <div v-if="store.inventory.length > 0" class="vd-inv-sec">
          <div class="vd-inv-head">
            <span>Unlocked Reactions (6h cooldown each)</span>
          </div>

          <div class="vd-inv-grid">
            <button
              v-for="item in store.inventory"
              :key="item.emoteKey"
              type="button"
              class="vd-inv-card"
              :disabled="Boolean(sendingKey) || store.getEmoteRemainingMs(item.emoteKey, nowTick) > 0"
              @click="handleSend(item.emoteKey)"
            >
              <span class="vd-inv-qty">×{{ item.quantity }}</span>
              <EmoteBadge :emote="item" :size="46" />
              <div class="vd-inv-name">{{ item.name }}</div>
              <span
                v-if="store.getEmoteRemainingMs(item.emoteKey, nowTick) > 0"
                class="vd-cd-pill"
              >
                ⏳ {{ formatEmoteCooldown(store.getEmoteRemainingMs(item.emoteKey, nowTick)) }}
              </span>
            </button>
          </div>
        </div>
      </template>
    </div>
  </div>
</template>

<style scoped>
.vd-wave-backdrop {
  position: fixed;
  inset: 0;
  background: rgba(15, 28, 52, 0.58);
  backdrop-filter: blur(8px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 18px;
  z-index: 120;
}

.vd-wave-modal {
  position: relative;
  width: 100%;
  max-width: 490px;
  background: rgba(255, 255, 255, 0.96);
  border-radius: 24px;
  padding: 24px;
  box-shadow: 0 28px 64px rgba(15, 28, 52, 0.34);
  border: 1px solid rgba(255, 255, 255, 0.9);
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.vd-wave-close {
  position: absolute;
  top: 14px;
  right: 16px;
  width: 32px;
  height: 32px;
  border-radius: 50%;
  border: none;
  background: rgba(21, 50, 92, 0.08);
  color: var(--vd-luminous-blue);
  font-size: 20px;
  cursor: pointer;
}

.vd-wave-head {
  display: flex;
  align-items: center;
  gap: 14px;
}

.vd-wave-avatar {
  width: 62px;
  height: 62px;
  border-radius: 18px;
  object-fit: cover;
  border: 2px solid #fff;
  box-shadow: 0 6px 16px rgba(21, 50, 92, 0.16);
}

.vd-wave-eyebrow {
  font-size: 10.5px;
  font-weight: 800;
  letter-spacing: 0.08em;
  color: var(--vd-electric-blue);
}

.vd-wave-head h3 {
  margin: 2px 0;
  font-size: 20px;
  font-weight: 800;
  color: var(--vd-luminous-blue);
}

.vd-wave-loc {
  font-size: 12.5px;
  color: var(--vd-muted);
}

.vd-wave-err {
  background: #fef2f2;
  color: #b91c1c;
  padding: 9px 12px;
  border-radius: 10px;
  font-size: 13px;
  font-weight: 600;
}

.vd-wave-note-input {
  width: 100%;
  border: 1px solid rgba(21, 50, 92, 0.15);
  border-radius: 12px;
  padding: 10px 13px;
  font-size: 13.5px;
  background: #ffffff;
}

.vd-primary-wave-btn {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 16px;
  border-radius: 16px;
  border: none;
  background: linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%);
  color: #ffffff;
  text-align: left;
  cursor: pointer;
  box-shadow: 0 10px 22px rgba(37, 99, 235, 0.28);
  transition: transform 0.14s ease, filter 0.15s ease;
}

.vd-primary-wave-btn:hover {
  transform: translateY(-1px);
  filter: brightness(1.06);
}

.vd-pw-text {
  flex: 1;
  display: flex;
  flex-direction: column;
}

.vd-pw-text strong {
  font-size: 15px;
}

.vd-pw-text span {
  font-size: 11.5px;
  opacity: 0.88;
}

.vd-pw-arrow {
  font-weight: 800;
  font-size: 14px;
}

.vd-inv-sec {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.vd-inv-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 13px;
  font-weight: 700;
  color: var(--vd-luminous-blue);
}

.vd-wheel-link {
  border: none;
  background: none;
  color: var(--vd-orange);
  font-size: 12.5px;
  font-weight: 800;
  cursor: pointer;
}

.vd-inv-empty {
  padding: 16px;
  border-radius: 16px;
  background: rgba(246, 248, 253, 0.9);
  border: 1px dashed rgba(37, 99, 235, 0.28);
  text-align: center;
}

.vd-inv-empty p {
  margin: 0 0 10px;
  font-size: 13px;
  color: var(--vd-muted);
}

.vd-btn-wheel-cta {
  border: none;
  background: linear-gradient(135deg, #ff6b35 0%, #d8315b 100%);
  color: #ffffff;
  font-size: 13px;
  font-weight: 800;
  padding: 10px 18px;
  border-radius: 999px;
  cursor: pointer;
}

.vd-inv-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
  max-height: 220px;
  overflow-y: auto;
}

.vd-inv-card {
  position: relative;
  border: 1px solid rgba(21, 50, 92, 0.1);
  border-radius: 14px;
  background: #ffffff;
  padding: 12px 8px 10px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  cursor: pointer;
  transition: transform 0.14s ease, border-color 0.15s ease, box-shadow 0.15s ease;
}

.vd-inv-card:hover {
  transform: translateY(-2px);
  border-color: var(--vd-orange);
  box-shadow: 0 8px 18px rgba(255, 107, 53, 0.14);
}

.vd-inv-qty {
  position: absolute;
  top: 6px;
  right: 7px;
  font-size: 10.5px;
  font-weight: 800;
  background: var(--vd-luminous-blue);
  color: #fff;
  padding: 1px 6px;
  border-radius: 999px;
}

.vd-inv-card:disabled {
  opacity: 0.6;
  cursor: not-allowed;
  transform: none;
}

.vd-primary-wave-btn:disabled {
  opacity: 0.65;
  cursor: not-allowed;
}

.vd-cd-pill {
  font-size: 10.5px;
  font-weight: 700;
  color: #64748b;
  background: #f1f5f9;
  padding: 2px 7px;
  border-radius: 999px;
}

.vd-inv-name {
  font-size: 11.5px;
  font-weight: 700;
  color: var(--vd-luminous-blue);
  text-align: center;
  line-height: 1.2;
}

.vd-rarity-pill {
  font-size: 9.5px;
  font-weight: 800;
  text-transform: uppercase;
  padding: 1px 6px;
  border-radius: 999px;
}

.vd-rarity-pill.is-common { background: #e2e8f0; color: #334155; }
.vd-rarity-pill.is-rare { background: #dbeafe; color: #1d4ed8; }
.vd-rarity-pill.is-epic { background: #fce7f3; color: #be185d; }
.vd-rarity-pill.is-legendary { background: #fef3c7; color: #b45309; }

.vd-sent-box {
  padding: 20px 10px 8px;
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  gap: 8px;
}

.vd-sent-box h4 {
  margin: 6px 0 0;
  font-size: 19px;
  font-weight: 800;
  color: var(--vd-luminous-blue);
}

.vd-sent-box p {
  margin: 0;
  font-size: 13px;
  color: var(--vd-muted);
}

.vd-sent-actions {
  display: flex;
  gap: 10px;
  margin-top: 8px;
}
</style>
