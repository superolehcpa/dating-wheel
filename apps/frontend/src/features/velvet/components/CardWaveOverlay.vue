<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import lottie, { type AnimationItem } from 'lottie-web'
import type { EmoteDefinition } from '@shared/emotes'
import waveHandJson from '@/assets/animations/wave-hand.json'
import EmoteBadge from './EmoteBadge.vue'

const props = defineProps<{
  partnerName: string
  emote: EmoteDefinition
}>()

const emit = defineEmits<{
  (e: 'done'): void
  (e: 'open-chat'): void
}>()

const lottieHost = ref<HTMLElement | null>(null)
let anim: AnimationItem | null = null
let finishTimer: number | null = null

onMounted(() => {
  if (props.emote.key === 'wave_hi' && lottieHost.value) {
    // Deep-clone animation JSON per instance because lottie-web mutates animationData in place
    const cloned = JSON.parse(JSON.stringify(waveHandJson))
    anim = lottie.loadAnimation({
      container: lottieHost.value,
      renderer: 'svg',
      loop: false,
      autoplay: true,
      animationData: cloned,
    })
    anim.setSpeed(1.1)
    anim.addEventListener('complete', () => emit('done'))
  }

  finishTimer = window.setTimeout(() => {
    emit('done')
  }, 2900)
})

onBeforeUnmount(() => {
  if (finishTimer !== null) window.clearTimeout(finishTimer)
  if (anim) {
    anim.destroy()
    anim = null
  }
})
</script>

<template>
  <div
    class="vd-card-wave-overlay"
    data-testid="card-wave-overlay"
    @click.stop="emit('done')"
  >
    <div class="vd-wave-ripple" />

    <div
      v-if="emote.key === 'wave_hi'"
      ref="lottieHost"
      class="vd-wave-lottie-stage"
      data-testid="card-wave-lottie"
    />
    <div v-else class="vd-wave-emote-stage">
      <EmoteBadge :emote="emote" :size="134" />
    </div>

    <div class="vd-wave-caption-bar" @click.stop>
      <span class="vd-wave-sent-label">
        {{ emote.name }} sent to {{ partnerName }}!
      </span>
      <button type="button" class="vd-wave-chat-pill" @click.stop="emit('open-chat')">
        Chat ›
      </button>
    </div>
  </div>
</template>

<style scoped>
.vd-card-wave-overlay {
  position: absolute;
  inset: 0;
  z-index: 22;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 16px 12px 14px;
  background: radial-gradient(
    circle at 50% 44%,
    rgba(23, 52, 107, 0.72) 0%,
    rgba(11, 24, 52, 0.86) 100%
  );
  backdrop-filter: blur(5px);
  animation: vdOverlayIn 0.24s cubic-bezier(0.16, 1, 0.3, 1);
  overflow: hidden;
}

.vd-wave-ripple {
  position: absolute;
  width: 140px;
  height: 140px;
  border-radius: 50%;
  border: 2px solid rgba(147, 197, 253, 0.55);
  animation: vdWaveRipple 1.5s ease-out infinite;
  pointer-events: none;
}

.vd-wave-lottie-stage {
  position: relative;
  z-index: 2;
  width: 88%;
  max-width: 240px;
  aspect-ratio: 1 / 1;
  filter: drop-shadow(0 12px 28px rgba(37, 99, 235, 0.45));
  animation: vdStickerPop 0.38s cubic-bezier(0.22, 1.25, 0.36, 1);
}

.vd-wave-lottie-stage :deep(svg) {
  width: 100% !important;
  height: 100% !important;
  display: block;
}

.vd-wave-emote-stage {
  position: relative;
  z-index: 2;
  animation: vdStickerPop 0.38s cubic-bezier(0.22, 1.25, 0.36, 1);
}

.vd-wave-caption-bar {
  position: absolute;
  left: 10px;
  right: 10px;
  bottom: 10px;
  z-index: 3;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 7px 10px 7px 12px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.14);
  border: 1px solid rgba(255, 255, 255, 0.26);
  backdrop-filter: blur(8px);
}

.vd-wave-sent-label {
  color: #ffffff;
  font-size: 12px;
  font-weight: 700;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.vd-wave-chat-pill {
  border: none;
  border-radius: 999px;
  background: #ffffff;
  color: #15325c;
  font-size: 11.5px;
  font-weight: 800;
  padding: 4px 10px;
  cursor: pointer;
  flex-shrink: 0;
}

@keyframes vdOverlayIn {
  from {
    opacity: 0;
    transform: scale(0.96);
  }
  to {
    opacity: 1;
    transform: scale(1);
  }
}

@keyframes vdStickerPop {
  from {
    opacity: 0;
    transform: scale(0.45) rotate(-8deg);
  }
  to {
    opacity: 1;
    transform: scale(1) rotate(0deg);
  }
}

@keyframes vdWaveRipple {
  0% {
    transform: scale(0.6);
    opacity: 0.7;
  }
  100% {
    transform: scale(2.3);
    opacity: 0;
  }
}
</style>
