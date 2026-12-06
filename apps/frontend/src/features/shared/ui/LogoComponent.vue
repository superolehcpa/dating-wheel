<script lang="ts" setup>
import { computed } from 'vue'

const brandParts = computed(() => {
  const name = (__APP_CONFIG__?.SITE_NAME || 'Dating Wheel').trim().toUpperCase()
  const spaceIdx = name.indexOf(' ')
  if (spaceIdx > 0) {
    return { left: name.slice(0, spaceIdx).trim(), right: name.slice(spaceIdx + 1).trim() }
  }
  const idx = name.indexOf('WHEEL')
  if (idx > 0) {
    return { left: name.slice(0, idx).trim(), right: name.slice(idx).trim() }
  }
  const mid = Math.ceil(name.length / 2)
  return { left: name.slice(0, mid), right: name.slice(mid) }
})
</script>

<template>
  <div class="vd-auth-logo animate__animated animate__fadeIn">
    <span>{{ brandParts.left }}</span>
    <svg class="vd-auth-heart" viewBox="0 0 28 24" width="24" height="21" aria-hidden="true">
      <path
        d="M14 22.5C14 22.5 2 14.8 2 7.2C2 3.5 4.9 1 8.2 1C10.5 1 12.6 2.2 14 4.1C15.4 2.2 17.5 1 19.8 1C23.1 1 26 3.5 26 7.2C26 14.8 14 22.5 14 22.5Z"
        fill="#d8315b"
      />
      <path
        d="M14 4.1C15.4 2.2 17.5 1 19.8 1C23.1 1 26 3.5 26 7.2C26 14.8 14 22.5 14 22.5V4.1Z"
        fill="#b52348"
      />
    </svg>
    <span>{{ brandParts.right }}</span>
  </div>
</template>

<style scoped>
.vd-auth-logo {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  font-family: Georgia, 'Times New Roman', serif;
  font-size: 24px;
  letter-spacing: 0.08em;
  color: #1c1d21;
  width: 100%;
  white-space: nowrap;
}

.vd-auth-heart {
  flex-shrink: 0;
}
</style>
