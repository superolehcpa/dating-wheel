<script setup lang="ts">
import { computed, ref } from 'vue'
import { api } from '@/lib/api'
import { useVelvetStore } from '../stores/velvetStore'
import type { BonusClaimState, MailActionButton } from '../utils/officialCard'

const props = withDefaults(
  defineProps<{
    buttons: MailActionButton[]
    campaignKey?: string
    mailId?: string
    bonusState?: BonusClaimState | null
    compact?: boolean
  }>(),
  {
    campaignKey: '',
    mailId: undefined,
    bonusState: null,
    compact: false,
  }
)

const store = useVelvetStore()
const claiming = ref(false)
const feedback = ref('')
const feedbackError = ref(false)

const effectiveState = computed<BonusClaimState>(() => {
  if (props.campaignKey && store.mailBonusStates[props.campaignKey]) {
    return store.mailBonusStates[props.campaignKey]!
  }
  return props.bonusState ?? { clickedKeys: [], claimed: false, claimedCredits: 0 }
})

const requiredLinkIds = computed(() =>
  props.buttons.filter((b) => b.action === 'link' && Boolean(b.url?.trim())).map((b) => b.id)
)

const clickedCount = computed(() =>
  requiredLinkIds.value.filter((id) => effectiveState.value.clickedKeys.includes(id)).length
)

const readyToClaim = computed(
  () =>
    !effectiveState.value.claimed &&
    (requiredLinkIds.value.length === 0 || clickedCount.value >= requiredLinkIds.value.length)
)

function isClicked(buttonId: string): boolean {
  return effectiveState.value.clickedKeys.includes(buttonId)
}

async function handleLinkClick(btn: MailActionButton) {
  if (!props.campaignKey) return
  feedback.value = ''
  feedbackError.value = false
  // Optimistically record click locally so button immediately shows checkmark
  const nextKeys = Array.from(new Set([...effectiveState.value.clickedKeys, btn.id]))
  store.setMailBonusState(props.campaignKey, {
    ...effectiveState.value,
    clickedKeys: nextKeys,
  })
  try {
    const { data } = await api.post<{ success: boolean; bonusState: BonusClaimState }>('/mails/social-click', {
      campaignKey: props.campaignKey,
      buttonId: btn.id,
      mailId: props.mailId,
    })
    if (data.success && data.bonusState) {
      store.setMailBonusState(props.campaignKey, data.bonusState)
    }
  } catch {
    // non-blocking
  }
}

async function handleClaimBonus(btn: MailActionButton) {
  if (!props.campaignKey || claiming.value || effectiveState.value.claimed) return
  claiming.value = true
  feedback.value = ''
  feedbackError.value = false
  try {
    const { data } = await api.post<{
      success: boolean
      alreadyClaimed?: boolean
      balance?: number
      bonusCredits?: number
      bonusState?: BonusClaimState
    }>('/mails/claim-bonus', {
      campaignKey: props.campaignKey,
      mailId: props.mailId,
    })
    if (data.success) {
      if (typeof data.balance === 'number') {
        store.setCredits(data.balance)
      }
      if (data.bonusState) {
        store.setMailBonusState(props.campaignKey, data.bonusState)
      }
      feedbackError.value = false
      feedback.value = data.alreadyClaimed
        ? `Bonus +${data.bonusCredits ?? btn.bonusCredits ?? 20} cr was already credited!`
        : `+${data.bonusCredits ?? btn.bonusCredits ?? 20} bonus credits added to your wallet!`
    }
  } catch (err: any) {
    feedbackError.value = true
    feedback.value =
      err.response?.data?.message || 'Open Telegram and X links first, then click Claim.'
  } finally {
    claiming.value = false
  }
}
</script>

<template>
  <div v-if="buttons.length > 0" class="vd-official-actions" :class="{ 'is-compact': compact }">
    <div class="vd-official-btn-grid">
      <template v-for="btn in buttons" :key="btn.id">
        <!-- Link Button -->
        <a
          v-if="btn.action === 'link'"
          :href="btn.url || '#'"
          target="_blank"
          rel="noopener noreferrer"
          class="vd-action-pill"
          :class="[`is-${btn.variant}`, { 'is-done': isClicked(btn.id) }]"
          :data-testid="`official-btn-${btn.id}`"
          @click="handleLinkClick(btn)"
        >
          <!-- Telegram SVG -->
          <svg v-if="btn.variant === 'telegram'" width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
            <path d="M21.9 4.6 18.6 19.8c-.2 1.1-.9 1.4-1.8.9l-5-3.7-2.4 2.3c-.3.3-.5.5-1 .5l.4-5.1L18 6.4c.4-.4-.1-.6-.6-.2L6 13.4l-4.9-1.5c-1.1-.3-1.1-1.1.2-1.6l19-7.3c.9-.3 1.7.2 1.6 1.6Z" />
          </svg>
          <!-- X (Twitter) SVG -->
          <svg v-else-if="btn.variant === 'x'" width="15" height="15" viewBox="0 0 24 24" fill="currentColor">
            <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231 5.45-6.231Zm-1.161 17.52h1.833L7.084 4.126H5.117L17.083 19.77Z" />
          </svg>
          <!-- Generic Link SVG -->
          <svg v-else width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
            <path d="M14 5h5v5M19 5l-9 9M10 7H6a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h9a2 2 0 0 0 2-2v-4" stroke-linecap="round" stroke-linejoin="round" />
          </svg>

          <span>{{ btn.label }}</span>
          <span v-if="isClicked(btn.id)" class="vd-pill-check">✓</span>
        </a>

        <!-- Claim Bonus Button -->
        <button
          v-else
          type="button"
          class="vd-action-pill is-bonus"
          :class="{ 'is-claimed': effectiveState.claimed, 'is-ready': readyToClaim }"
          :disabled="claiming || effectiveState.claimed"
          :data-testid="`official-btn-${btn.id}`"
          @click="handleClaimBonus(btn)"
        >
          <span>{{ effectiveState.claimed ? '✓' : '🎁' }}</span>
          <span v-if="effectiveState.claimed">
            +{{ effectiveState.claimedCredits || btn.bonusCredits || 20 }} Credits Claimed
          </span>
          <span v-else-if="claiming">Adding Credits...</span>
          <span v-else>{{ btn.label }}</span>
          <span
            v-if="!effectiveState.claimed && requiredLinkIds.length > 0"
            class="vd-pill-step"
          >
            {{ clickedCount }}/{{ requiredLinkIds.length }}
          </span>
        </button>
      </template>
    </div>

    <div
      v-if="feedback"
      class="vd-official-feedback"
      :class="feedbackError ? 'is-err' : 'is-ok'"
      data-testid="official-bonus-feedback"
    >
      {{ feedback }}
    </div>
  </div>
</template>

<style scoped>
.vd-official-actions {
  margin-top: 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.vd-official-btn-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 9px;
}

.vd-official-actions.is-compact .vd-official-btn-grid {
  gap: 6px;
}

.vd-action-pill {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 9px 15px;
  border-radius: 11px;
  font-size: 13.5px;
  font-weight: 700;
  text-decoration: none;
  border: none;
  cursor: pointer;
  transition: transform 0.12s ease, filter 0.14s ease, box-shadow 0.14s ease;
}

.vd-official-actions.is-compact .vd-action-pill {
  padding: 6px 11px;
  font-size: 12px;
  border-radius: 9px;
  gap: 6px;
}

.vd-action-pill:hover:not(:disabled) {
  transform: translateY(-1px);
  filter: brightness(1.04);
}

.vd-action-pill.is-telegram {
  background: linear-gradient(135deg, #27a7e7 0%, #1682c4 100%);
  color: #ffffff;
  box-shadow: 0 4px 12px rgba(34, 158, 217, 0.28);
}

.vd-action-pill.is-x {
  background: linear-gradient(135deg, #16181c 0%, #2b3038 100%);
  color: #ffffff;
  box-shadow: 0 4px 12px rgba(15, 20, 25, 0.24);
}

.vd-action-pill.is-primary {
  background: linear-gradient(135deg, #ff6b35 0%, #ff824d 100%);
  color: #ffffff;
  box-shadow: 0 4px 12px rgba(255, 107, 53, 0.28);
}

.vd-action-pill.is-dark {
  background: linear-gradient(135deg, #15325c 0%, #244b85 100%);
  color: #ffffff;
  box-shadow: 0 4px 12px rgba(21, 50, 92, 0.24);
}

.vd-action-pill.is-outline {
  background: #ffffff;
  color: var(--vd-luminous-blue);
  border: 1.5px solid rgba(21, 50, 92, 0.18);
}

.vd-action-pill.is-bonus {
  background: linear-gradient(135deg, #ff6b35 0%, #f59e0b 100%);
  color: #ffffff;
  box-shadow: 0 5px 14px rgba(255, 107, 53, 0.3);
}

.vd-action-pill.is-bonus.is-claimed {
  background: linear-gradient(135deg, #2f7d44 0%, #3a9653 100%);
  box-shadow: none;
  cursor: default;
  opacity: 0.96;
}

.vd-pill-check {
  background: rgba(255, 255, 255, 0.24);
  border-radius: 999px;
  padding: 1px 6px;
  font-size: 11px;
}

.vd-pill-step {
  background: rgba(255, 255, 255, 0.26);
  border-radius: 999px;
  padding: 1px 7px;
  font-size: 11px;
}

.vd-official-feedback {
  font-size: 12.5px;
  font-weight: 600;
  padding: 7px 10px;
  border-radius: 8px;
}

.vd-official-feedback.is-ok {
  background: #ecfdf3;
  color: #166534;
  border: 1px solid #bbf7d0;
}

.vd-official-feedback.is-err {
  background: #fff7ed;
  color: #9a3412;
  border: 1px solid #fed7aa;
}
</style>
