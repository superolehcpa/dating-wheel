<script setup lang="ts">
import { computed } from 'vue'
import type { EmoteDefinition } from '@shared/emotes'

const props = withDefaults(
  defineProps<{
    emote: EmoteDefinition
    size?: number
    animated?: boolean
  }>(),
  {
    size: 54,
    animated: true,
  }
)

const animClass = computed(() => (props.animated ? `eff-${props.emote.effect}` : ''))
</script>

<template>
  <div
    class="vd-emote-art"
    :class="animClass"
    :style="{
      width: `${size}px`,
      height: `${size}px`,
      '--emote-glow': emote.glowColor,
    }"
    v-html="emote.svgMarkup"
  />
</template>

<style scoped>
.vd-emote-art {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  filter: drop-shadow(0 6px 14px var(--emote-glow, rgba(21, 50, 92, 0.25)));
}

.vd-emote-art :deep(svg) {
  width: 100%;
  height: 100%;
  display: block;
}

.eff-wave {
  transform-origin: 70% 80%;
  animation: vdWave 1.8s ease-in-out infinite;
}

.eff-pulse {
  animation: vdPulse 1.9s ease-in-out infinite;
}

.eff-float {
  animation: vdFloat 2.4s ease-in-out infinite;
}

.eff-bounce {
  animation: vdBounce 1.7s ease-in-out infinite;
}

.eff-shimmer,
.eff-sparkle {
  animation: vdShimmer 2.3s ease-in-out infinite;
}

@keyframes vdWave {
  0%, 100% { transform: rotate(0deg); }
  20% { transform: rotate(16deg); }
  40% { transform: rotate(-12deg); }
  60% { transform: rotate(14deg); }
  80% { transform: rotate(-6deg); }
}

@keyframes vdPulse {
  0%, 100% { transform: scale(1); }
  50% { transform: scale(1.09); }
}

@keyframes vdFloat {
  0%, 100% { transform: translateY(0px) rotate(-2deg); }
  50% { transform: translateY(-5px) rotate(3deg); }
}

@keyframes vdBounce {
  0%, 100% { transform: translateY(0) scale(1); }
  45% { transform: translateY(-6px) scale(1.06); }
}

@keyframes vdShimmer {
  0%, 100% { transform: scale(1) rotate(0deg); filter: drop-shadow(0 6px 14px var(--emote-glow)); }
  50% { transform: scale(1.08) rotate(4deg); filter: drop-shadow(0 10px 22px var(--emote-glow)); }
}
</style>
