<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import type { WheelRewardDefinition } from '@shared/emotes'
import { api } from '@/lib/api'
import { useVelvetStore, type InventoryEmoteItem } from '../stores/velvetStore'

const store = useVelvetStore()

const SECTOR_COUNT = 8
const RADIUS = 180
const CENTER = 200

const loading = ref(true)
const spinning = ref(false)
const pointerTicking = ref(false)
const soundEnabled = ref(true)
const errorMsg = ref('')

const sectorCount = ref(SECTOR_COUNT)
const spinCostCredits = ref(10)
const credits = ref(0)
const freeSpinsLeft = ref(0)
const isUnlimitedFree = ref(false)
const canPayExtraSpins = ref(true)
const wheelRotation = ref(0)
const spinDurationMs = ref(4200)
const revealReward = ref<WheelRewardDefinition | null>(null)

let audioCtx: AudioContext | null = null
let animRafId: number | null = null
let spinDoneTimer: ReturnType<typeof setTimeout> | null = null
let tickTimeout: ReturnType<typeof setTimeout> | null = null

interface SectorGeometry {
  index: number
  isDark: boolean
  path: string
  heartX: number
  heartY: number
  heartAngle: number
  pegX: number
  pegY: number
  innerBeadX: number
  innerBeadY: number
}

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180
  return {
    x: +(cx + r * Math.cos(rad)).toFixed(2),
    y: +(cy + r * Math.sin(rad)).toFixed(2),
  }
}

const sectors = computed<SectorGeometry[]>(() => {
  const count = Math.max(4, sectorCount.value || SECTOR_COUNT)
  const step = 360 / count
  return Array.from({ length: count }, (_, idx) => {
    const startAngle = idx * step - step / 2
    const endAngle = startAngle + step
    const p1 = polarToCartesian(CENTER, CENTER, RADIUS, startAngle)
    const p2 = polarToCartesian(CENTER, CENTER, RADIUS, endAngle)
    const mid = polarToCartesian(CENTER, CENTER, RADIUS * 0.67, idx * step)
    const peg = polarToCartesian(CENTER, CENTER, 189, startAngle)
    const bead = polarToCartesian(CENTER, CENTER, 52, startAngle)

    return {
      index: idx,
      isDark: idx % 2 === 0,
      path: `M ${CENTER} ${CENTER} L ${p1.x} ${p1.y} A ${RADIUS} ${RADIUS} 0 0 1 ${p2.x} ${p2.y} Z`,
      heartX: mid.x,
      heartY: mid.y,
      heartAngle: idx * step,
      pegX: peg.x,
      pegY: peg.y,
      innerBeadX: bead.x,
      innerBeadY: bead.y,
    }
  })
})

const hasFreeSpin = computed(() => isUnlimitedFree.value || freeSpinsLeft.value > 0)

const canSpinNow = computed(() => {
  if (spinning.value || loading.value) return false
  if (hasFreeSpin.value) return true
  return canPayExtraSpins.value
})

const primaryActionLabel = computed(() => {
  if (spinning.value) return 'Spinning...'
  if (isUnlimitedFree.value) return 'Spin Love Wheel'
  if (freeSpinsLeft.value > 0) {
    return `Free Spin (${freeSpinsLeft.value} left)`
  }
  return `Spin · ${spinCostCredits.value} Credits`
})

function playSoftTick(finalChime = false) {
  if (!soundEnabled.value) return
  try {
    const Ctor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Ctor) return
    if (!audioCtx) audioCtx = new Ctor()
    if (audioCtx.state === 'suspended') {
      void audioCtx.resume()
    }
    const now = audioCtx.currentTime
    const osc = audioCtx.createOscillator()
    const gain = audioCtx.createGain()
    osc.type = finalChime ? 'triangle' : 'sine'
    osc.frequency.setValueAtTime(finalChime ? 698 : 540, now)
    osc.frequency.exponentialRampToValueAtTime(finalChime ? 932 : 300, now + (finalChime ? 0.24 : 0.04))
    gain.gain.setValueAtTime(finalChime ? 0.08 : 0.032, now)
    gain.gain.exponentialRampToValueAtTime(0.0001, now + (finalChime ? 0.28 : 0.045))
    osc.connect(gain)
    gain.connect(audioCtx.destination)
    osc.start(now)
    osc.stop(now + (finalChime ? 0.3 : 0.05))
  } catch {
    // Ignore audio context restrictions
  }
}

function triggerPointerTick() {
  pointerTicking.value = true
  playSoftTick(false)
  if (tickTimeout) clearTimeout(tickTimeout)
  tickTimeout = setTimeout(() => {
    pointerTicking.value = false
  }, 85)
}

function cubicEaseOut(t: number): number {
  return 1 - Math.pow(1 - t, 3.6)
}

function schedulePointerTicks(startRot: number, endRot: number, durationMs: number) {
  if (animRafId !== null) cancelAnimationFrame(animRafId)
  const step = 360 / Math.max(4, sectorCount.value || SECTOR_COUNT)
  let lastBucket = Math.floor((startRot + step / 2) / step)
  const startTs = performance.now()

  const tick = (now: number) => {
    const progress = Math.min(1, (now - startTs) / durationMs)
    const currentRot = startRot + (endRot - startRot) * cubicEaseOut(progress)
    const bucket = Math.floor((currentRot + step / 2) / step)
    if (bucket !== lastBucket) {
      lastBucket = bucket
      triggerPointerTick()
    }
    if (progress < 1 && spinning.value) {
      animRafId = requestAnimationFrame(tick)
    } else {
      animRafId = null
    }
  }

  animRafId = requestAnimationFrame(tick)
}

async function loadState() {
  loading.value = true
  errorMsg.value = ''
  try {
    const { data } = await api.get<{
      success: boolean
      sectorCount: number
      spinCostCredits: number
      credits: number
      freeSpinsLeft: number
      isUnlimitedFree: boolean
      canPayExtraSpins: boolean
      inventory: InventoryEmoteItem[]
    }>('/wheel/state')

    if (data.success) {
      sectorCount.value = data.sectorCount || SECTOR_COUNT
      spinCostCredits.value = data.spinCostCredits || 10
      credits.value = data.credits
      freeSpinsLeft.value = data.freeSpinsLeft
      isUnlimitedFree.value = data.isUnlimitedFree
      canPayExtraSpins.value = data.canPayExtraSpins
      store.creditsBalance = data.credits
      store.freeSpinsLeft = data.freeSpinsLeft
      store.inventory = data.inventory
    }
  } catch (err: any) {
    errorMsg.value = err?.response?.data?.message || 'Unable to load the wheel right now.'
  } finally {
    loading.value = false
  }
}

async function handleSpin() {
  if (!canSpinNow.value) return
  errorMsg.value = ''
  revealReward.value = null
  spinning.value = true

  try {
    const { data } = await api.post<{
      success: boolean
      winningIndex: number
      reward: WheelRewardDefinition
      costCredits: number
      balance: number
      freeSpinsLeft: number
      canPayExtraSpins: boolean
      inventory: InventoryEmoteItem[]
    }>('/wheel/spin')

    if (!data.success) {
      spinning.value = false
      return
    }

    const step = 360 / Math.max(4, sectorCount.value || SECTOR_COUNT)
    const startRot = wheelRotation.value
    const targetMod = (360 - ((data.winningIndex * step) % 360)) % 360
    const jitter = (Math.random() - 0.5) * 10
    const currentMod = ((startRot % 360) + 360) % 360
    let delta = targetMod - currentMod
    if (delta <= 0) delta += 360
    const finalRot = startRot + 6 * 360 + delta + jitter

    spinDurationMs.value = 4200
    requestAnimationFrame(() => {
      wheelRotation.value = finalRot
    })
    schedulePointerTicks(startRot, finalRot, spinDurationMs.value)

    if (spinDoneTimer) clearTimeout(spinDoneTimer)
    spinDoneTimer = setTimeout(() => {
      spinning.value = false
      credits.value = data.balance
      freeSpinsLeft.value = data.freeSpinsLeft
      canPayExtraSpins.value = data.canPayExtraSpins
      store.creditsBalance = data.balance
      store.freeSpinsLeft = data.freeSpinsLeft
      store.inventory = data.inventory
      revealReward.value = data.reward
      playSoftTick(true)
    }, spinDurationMs.value + 140)
  } catch (err: any) {
    spinning.value = false
    errorMsg.value =
      err?.response?.data?.message ||
      (err?.response?.status === 402
        ? `You need ${spinCostCredits.value} credits for another spin.`
        : 'Spin could not be completed.')
  }
}

onMounted(() => {
  void loadState()
})

onBeforeUnmount(() => {
  if (animRafId !== null) cancelAnimationFrame(animRafId)
  if (spinDoneTimer) clearTimeout(spinDoneTimer)
  if (tickTimeout) clearTimeout(tickTimeout)
  if (audioCtx) void audioCtx.close().catch(() => {})
})
</script>

<template>
  <div class="vd-mystery-wheel-page">
    <div class="vd-mw-top">
      <RouterLink to="/my-profile" class="vd-mw-back">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1">
          <path d="m15 18-6-6 6-6" />
        </svg>
        <span>My Profile</span>
      </RouterLink>

      <div class="vd-mw-controls">
        <button
          type="button"
          class="vd-sound-btn"
          :title="soundEnabled ? 'Mute sound' : 'Enable sound'"
          @click="soundEnabled = !soundEnabled"
        >
          <svg
            v-if="soundEnabled"
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
          >
            <path d="M11 5 6 9H2v6h4l5 4V5Z" />
            <path d="M15.5 8.5a5 5 0 0 1 0 7" />
            <path d="M18.5 5.5a9 9 0 0 1 0 13" />
          </svg>
          <svg
            v-else
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
          >
            <path d="M11 5 6 9H2v6h4l5 4V5Z" />
            <path d="m22 9-6 6M16 9l6 6" />
          </svg>
        </button>

        <div class="vd-allowance-pill">
          <span v-if="isUnlimitedFree">Unlimited Spins</span>
          <span v-else-if="freeSpinsLeft > 0">Free spins: {{ freeSpinsLeft }}</span>
          <span v-else>{{ spinCostCredits }} Credits / spin</span>
        </div>
      </div>
    </div>

    <div class="vd-mw-stage-card">
      <header class="vd-mw-header">
        <span class="vd-mw-kicker">{{ store.siteName }}</span>
        <h1>Love Wheel</h1>
        <p>Spin the heart wheel for a romantic surprise.</p>
      </header>

      <div v-if="errorMsg" class="vd-mw-alert">{{ errorMsg }}</div>

      <div class="vd-wheel-shell">
        <div class="vd-wheel-halo" />

        <!-- Top Rose-Gold & Burgundy Heart Pointer -->
        <div class="vd-wheel-pointer" :class="{ 'is-tick': pointerTicking }">
          <svg width="36" height="46" viewBox="0 0 36 46" fill="none">
            <defs>
              <linearGradient id="vdRosePtr" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stop-color="#FCE4E8" />
                <stop offset="55%" stop-color="#DC9CA7" />
                <stop offset="100%" stop-color="#A85B68" />
              </linearGradient>
            </defs>
            <path
              d="M18 44 6 15.2C4.2 10.3 7.7 4 13 4h10c5.3 0 8.8 6.3 7 11.2L18 44Z"
              fill="#5D1330"
              stroke="url(#vdRosePtr)"
              stroke-width="2.2"
              stroke-linejoin="round"
            />
            <path
              d="M18 19.6c-1.8-1.4-4.7-3.4-4.7-5.6 0-1.5 1.1-2.6 2.5-2.6 1 0 1.8.6 2.2 1.4.4-.8 1.2-1.4 2.2-1.4 1.4 0 2.5 1.1 2.5 2.6 0 2.2-2.9 4.2-4.7 5.6Z"
              fill="url(#vdRosePtr)"
            />
          </svg>
        </div>

        <!-- Rotating Love & Hearts SVG Wheel -->
        <div class="vd-wheel-disc-wrap" :class="{ 'is-loading': loading }">
          <svg
            class="vd-wheel-svg"
            viewBox="0 0 400 400"
            :style="{
              transform: `rotate(${wheelRotation}deg)`,
              transitionDuration: spinning ? `${spinDurationMs}ms` : '0ms',
            }"
          >
            <defs>
              <radialGradient id="vdVelvetRoseGrad" cx="50%" cy="50%" r="72%">
                <stop offset="0%" stop-color="#7B193D" />
                <stop offset="100%" stop-color="#480D23" />
              </radialGradient>
              <radialGradient id="vdBlushPearlGrad" cx="50%" cy="50%" r="76%">
                <stop offset="0%" stop-color="#FFF9FA" />
                <stop offset="100%" stop-color="#FBE6EC" />
              </radialGradient>
              <linearGradient id="vdRoseGoldRim" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stop-color="#FBE5EA" />
                <stop offset="50%" stop-color="#D794A0" />
                <stop offset="100%" stop-color="#9E5664" />
              </linearGradient>
              <linearGradient id="vdBlushHeart" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stop-color="#FFE8EE" />
                <stop offset="100%" stop-color="#F3BAC7" />
              </linearGradient>
            </defs>

            <!-- Outer Brushed Rose-Gold Ring -->
            <circle cx="200" cy="200" r="196" fill="#460C22" stroke="url(#vdRoseGoldRim)" stroke-width="2.6" />
            <circle cx="200" cy="200" r="188" fill="none" stroke="rgba(251, 229, 234, 0.36)" stroke-width="1" />

            <!-- 8 Heart Mystery Sectors -->
            <g v-for="sec in sectors" :key="sec.index">
              <path
                :d="sec.path"
                :fill="sec.isDark ? 'url(#vdVelvetRoseGrad)' : 'url(#vdBlushPearlGrad)'"
                stroke="rgba(215, 148, 160, 0.55)"
                stroke-width="1.2"
              />
              <!-- Subtle Rose-Gold Rim Peg -->
              <circle :cx="sec.pegX" :cy="sec.pegY" r="2.2" fill="#F2C8D0" />
              <!-- Inner Filigree Bead -->
              <circle :cx="sec.innerBeadX" :cy="sec.innerBeadY" r="1.9" fill="#E3AAB5" />

              <!-- Heart & Love Motifs (NO text/spoilers) -->
              <g :transform="`translate(${sec.heartX}, ${sec.heartY}) rotate(${sec.heartAngle})`">
                <template v-if="sec.isDark">
                  <path
                    d="M0 9.5C-4.8 5.6-10.5.7-10.5-4.2-10.5-7.6-7.9-10-4.8-10c1.9 0 3.6 1 4.8 2.6C1.2-9 2.9-10 4.8-10c3.1 0 5.7 2.4 5.7 5.8C10.5.7 4.8 5.6 0 9.5Z"
                    fill="url(#vdBlushHeart)"
                  />
                  <path
                    d="M-6.2 -5.8c.9-.9 2-1.1 3.1-.7"
                    fill="none"
                    stroke="#FFFFFF"
                    stroke-opacity="0.7"
                    stroke-width="1.2"
                    stroke-linecap="round"
                  />
                </template>
                <template v-else>
                  <path
                    d="M0 9.2C-4.6 5.4-10 .7-10-4-10-7.2-7.6-9.5-4.6-9.5c1.8 0 3.4 1 4.6 2.5C1.2-8.5 2.8-9.5 4.6-9.5c3 0 5.4 2.3 5.4 5.5C10 .7 4.6 5.4 0 9.2Z"
                    fill="#FBE0E7"
                    stroke="#8B1E45"
                    stroke-width="1.8"
                    stroke-linejoin="round"
                  />
                  <path
                    d="M0 4.2C-2.1 2.5-4.4.4-4.4-1.7-4.4-3.1-3.3-4.1-2-4.1c.8 0 1.5.5 2 1.2.5-.7 1.2-1.2 2-1.2 1.3 0 2.4 1 2.4 2.4C4.4.4 2.1 2.5 0 4.2Z"
                    fill="#B82957"
                  />
                </template>
              </g>
            </g>

            <!-- Inner Delicate Rose-Gold Ring -->
            <circle
              cx="200"
              cy="200"
              r="52"
              fill="none"
              stroke="url(#vdRoseGoldRim)"
              stroke-width="1.6"
              stroke-opacity="0.78"
            />
          </svg>

          <!-- Center Heart Seal Orb -->
          <button
            type="button"
            class="vd-hub-trigger"
            :disabled="!canSpinNow"
            aria-label="Spin wheel"
            @click="handleSpin"
          >
            <span class="vd-hub-inner">
              <svg width="15" height="14" viewBox="0 0 24 22" fill="currentColor" aria-hidden="true">
                <path d="M12 20.6C12 20.6 1.5 13.8 1.5 6.9 1.5 3.4 4.2 1 7.4 1c2 0 3.7 1 4.6 2.6C12.9 2 14.6 1 16.6 1 19.8 1 22.5 3.4 22.5 6.9 22.5 13.8 12 20.6 12 20.6Z" />
              </svg>
              <span class="vd-hub-word">{{ spinning ? '•••' : 'Spin' }}</span>
            </span>
          </button>
        </div>
      </div>

      <div class="vd-mw-actions">
        <button
          type="button"
          data-testid="wheel-spin-btn"
          class="vd-primary-spin-btn"
          :disabled="!canSpinNow"
          @click="handleSpin"
        >
          {{ primaryActionLabel }}
        </button>

        <div class="vd-balance-line">
          <span>Balance: <strong>{{ credits }} cr</strong></span>
          <span v-if="!hasFreeSpin && !canPayExtraSpins" class="vd-low-note">
            Daily free spin resets every 24h
          </span>
        </div>
      </div>
    </div>

    <!-- Clean Mystery Reveal Modal (shown only after landing) -->
    <Transition name="vd-fade">
      <div v-if="revealReward" class="vd-reveal-backdrop" @click.self="revealReward = null">
        <div class="vd-reveal-card" data-testid="wheel-reveal-card">
          <button type="button" class="vd-reveal-close" aria-label="Close" @click="revealReward = null">
            ×
          </button>

          <div
            class="vd-reveal-emblem"
            :style="{ '--reveal-glow': revealReward.glowColor }"
            v-html="revealReward.svgMarkup"
          />

          <span class="vd-reveal-eyebrow">
            {{ revealReward.kind === 'credits' ? 'Romantic Bonus' : 'Reaction Unlocked' }}
          </span>
          <h2>{{ revealReward.name }}</h2>
          <p>
            {{
              revealReward.kind === 'credits'
                ? 'Credits have been added to your Dating Wheel balance.'
                : 'You can now send this reaction via Wave on any profile.'
            }}
          </p>

          <div class="vd-reveal-btns">
            <button
              v-if="canSpinNow"
              type="button"
              class="vd-btn-navy"
              @click="
                () => {
                  revealReward = null
                  handleSpin()
                }
              "
            >
              Spin Again
            </button>
            <RouterLink to="/finder" class="vd-btn-pearl" @click="revealReward = null">
              Explore Profiles
            </RouterLink>
          </div>
        </div>
      </div>
    </Transition>
  </div>
</template>

<style scoped>
.vd-mystery-wheel-page {
  max-width: 720px;
  margin: 0 auto;
  padding: 20px 18px 44px;
}

.vd-mw-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 18px;
}

.vd-mw-back {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 13.5px;
  font-weight: 600;
  color: #4b5563;
  text-decoration: none;
  padding: 6px 10px 6px 4px;
  border-radius: 999px;
  transition: color 0.15s, background 0.15s;
}

.vd-mw-back:hover {
  color: #6b1435;
  background: rgba(123, 25, 61, 0.06);
}

.vd-mw-controls {
  display: flex;
  align-items: center;
  gap: 10px;
}

.vd-sound-btn {
  width: 34px;
  height: 34px;
  border-radius: 50%;
  border: 1px solid #efd9df;
  background: #fffbfc;
  color: #6b1435;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: border-color 0.15s, background 0.15s;
}

.vd-sound-btn:hover {
  border-color: #d794a0;
  background: #fdf2f5;
}

.vd-allowance-pill {
  padding: 7px 14px;
  border-radius: 999px;
  background: #fffbfc;
  border: 1px solid #efd9df;
  font-size: 12.5px;
  font-weight: 600;
  color: #6b1435;
  letter-spacing: 0.01em;
}

.vd-mw-stage-card {
  background: linear-gradient(180deg, #ffffff 0%, #fff7f9 100%);
  border: 1px solid #f0dce2;
  border-radius: 26px;
  padding: 32px 24px 36px;
  box-shadow: 0 22px 54px rgba(107, 20, 53, 0.07);
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
}

.vd-mw-header {
  max-width: 360px;
  margin-bottom: 24px;
}

.vd-mw-kicker {
  display: inline-block;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.16em;
  text-transform: uppercase;
  color: #b54569;
  margin-bottom: 6px;
}

.vd-mw-header h1 {
  margin: 0;
  font-size: 29px;
  font-weight: 700;
  letter-spacing: -0.02em;
  color: #4d1027;
}

.vd-mw-header p {
  margin: 8px 0 0;
  font-size: 14px;
  color: #6b7280;
  line-height: 1.5;
}

.vd-mw-alert {
  width: 100%;
  max-width: 380px;
  margin-bottom: 16px;
  padding: 10px 14px;
  border-radius: 12px;
  background: #fdf2f4;
  border: 1px solid #f5ccd4;
  color: #9f1239;
  font-size: 13px;
  font-weight: 600;
}

.vd-wheel-shell {
  position: relative;
  width: 360px;
  max-width: 82vw;
  aspect-ratio: 1 / 1;
  display: flex;
  align-items: center;
  justify-content: center;
  margin: 8px 0 28px;
}

.vd-wheel-halo {
  position: absolute;
  inset: -14px;
  border-radius: 50%;
  background: radial-gradient(circle, rgba(216, 49, 91, 0.18) 0%, rgba(255, 255, 255, 0) 70%);
  pointer-events: none;
}

.vd-wheel-pointer {
  position: absolute;
  top: -19px;
  left: 50%;
  transform: translateX(-50%);
  transform-origin: 50% 10px;
  z-index: 6;
  filter: drop-shadow(0 6px 10px rgba(77, 16, 39, 0.28));
  transition: transform 0.08s ease-out;
}

.vd-wheel-pointer.is-tick {
  transform: translateX(-50%) rotate(-11deg);
}

.vd-wheel-disc-wrap {
  position: relative;
  width: 100%;
  height: 100%;
  border-radius: 50%;
  box-shadow:
    0 20px 44px rgba(77, 16, 39, 0.18),
    0 2px 8px rgba(77, 16, 39, 0.09);
  transition: opacity 0.2s;
}

.vd-wheel-disc-wrap.is-loading {
  opacity: 0.6;
}

.vd-wheel-svg {
  width: 100%;
  height: 100%;
  display: block;
  border-radius: 50%;
  transition-property: transform;
  transition-timing-function: cubic-bezier(0.08, 0.88, 0.14, 1);
  will-change: transform;
}

.vd-hub-trigger {
  position: absolute;
  top: 50%;
  left: 50%;
  width: 84px;
  height: 84px;
  transform: translate(-50%, -50%);
  border-radius: 50%;
  border: 2px solid #dfa2ab;
  background: linear-gradient(145deg, #7c193e 0%, #440b20 100%);
  padding: 5px;
  cursor: pointer;
  z-index: 5;
  box-shadow:
    0 10px 24px rgba(68, 11, 32, 0.4),
    inset 0 1px 1px rgba(255, 255, 255, 0.24);
  transition: transform 0.18s ease, box-shadow 0.18s ease;
}

.vd-hub-trigger:hover:not(:disabled) {
  transform: translate(-50%, -50%) scale(1.04);
  box-shadow:
    0 14px 28px rgba(68, 11, 32, 0.45),
    inset 0 1px 2px rgba(255, 255, 255, 0.32);
}

.vd-hub-trigger:disabled {
  cursor: default;
}

.vd-hub-inner {
  width: 100%;
  height: 100%;
  border-radius: 50%;
  border: 1px solid rgba(251, 229, 234, 0.38);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  color: #fce4e8;
}

.vd-hub-word {
  color: #fce4e8;
  font-size: 11.5px;
  font-weight: 700;
  letter-spacing: 0.12em;
  text-transform: uppercase;
}

.vd-mw-actions {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  width: 100%;
}

.vd-primary-spin-btn {
  min-width: 232px;
  height: 46px;
  padding: 0 28px;
  border-radius: 999px;
  border: none;
  background: linear-gradient(135deg, #8e1e48 0%, #5c122e 100%);
  color: #fffbfc;
  font-size: 14.5px;
  font-weight: 600;
  letter-spacing: 0.01em;
  cursor: pointer;
  box-shadow: 0 10px 24px rgba(107, 20, 53, 0.24);
  transition: transform 0.15s ease, opacity 0.15s ease, box-shadow 0.15s ease;
}

.vd-primary-spin-btn:hover:not(:disabled) {
  transform: translateY(-1px);
  box-shadow: 0 12px 28px rgba(107, 20, 53, 0.32);
}

.vd-primary-spin-btn:disabled {
  opacity: 0.52;
  cursor: not-allowed;
}

.vd-balance-line {
  display: flex;
  align-items: center;
  gap: 12px;
  font-size: 12.5px;
  color: #6b7280;
}

.vd-balance-line strong {
  color: #5c122e;
}

.vd-low-note {
  color: #b54569;
}

.vd-reveal-backdrop {
  position: fixed;
  inset: 0;
  background: rgba(54, 11, 28, 0.5);
  backdrop-filter: blur(6px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
  z-index: 60;
}

.vd-reveal-card {
  position: relative;
  width: 100%;
  max-width: 360px;
  background: #fffcfd;
  border: 1px solid #f2dce2;
  border-radius: 24px;
  padding: 32px 26px 26px;
  text-align: center;
  box-shadow: 0 28px 60px rgba(54, 11, 28, 0.28);
}

.vd-reveal-close {
  position: absolute;
  top: 12px;
  right: 14px;
  width: 30px;
  height: 30px;
  border-radius: 50%;
  border: none;
  background: rgba(107, 20, 53, 0.06);
  color: #4b5563;
  font-size: 18px;
  line-height: 1;
  cursor: pointer;
}

.vd-reveal-emblem {
  width: 78px;
  height: 78px;
  margin: 0 auto 14px;
  filter: drop-shadow(0 10px 20px var(--reveal-glow, rgba(184, 41, 87, 0.2)));
}

.vd-reveal-emblem :deep(svg) {
  width: 100%;
  height: 100%;
  display: block;
}

.vd-reveal-eyebrow {
  display: inline-block;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: #b54569;
  margin-bottom: 4px;
}

.vd-reveal-card h2 {
  margin: 0;
  font-size: 24px;
  font-weight: 700;
  color: #4d1027;
}

.vd-reveal-card p {
  margin: 8px 0 22px;
  font-size: 13.5px;
  color: #6b7280;
  line-height: 1.5;
}

.vd-reveal-btns {
  display: flex;
  gap: 10px;
}

.vd-btn-navy,
.vd-btn-pearl {
  flex: 1;
  height: 42px;
  border-radius: 999px;
  font-size: 13.5px;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  text-decoration: none;
  cursor: pointer;
}

.vd-btn-navy {
  border: none;
  background: #6b1435;
  color: #fffbfc;
}

.vd-btn-pearl {
  border: 1px solid #eed6dc;
  background: #fdf4f6;
  color: #6b1435;
}

.vd-fade-enter-active,
.vd-fade-leave-active {
  transition: opacity 0.22s ease;
}

.vd-fade-enter-from,
.vd-fade-leave-to {
  opacity: 0;
}
</style>
