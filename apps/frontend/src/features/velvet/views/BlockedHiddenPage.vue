<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { api } from '@/lib/api'
import type { FinderProfile } from '../stores/velvetStore'

const hidden = ref<FinderProfile[]>([])
const blocked = ref<FinderProfile[]>([])
const loading = ref(true)

async function loadList() {
  loading.value = true
  try {
    const { data } = await api.get<{
      success: boolean
      hidden: FinderProfile[]
      blocked: FinderProfile[]
    }>('/finder/blocked-and-hidden')
    if (data.success) {
      hidden.value = data.hidden
      blocked.value = data.blocked
    }
  } finally {
    loading.value = false
  }
}

async function unhide(id: string) {
  await api.delete(`/finder/hide/${id}`)
  hidden.value = hidden.value.filter((p) => p.id !== id)
}

async function unblock(id: string) {
  await api.delete(`/interactions/block/${id}`)
  blocked.value = blocked.value.filter((p) => p.id !== id)
}

onMounted(() => loadList())
</script>

<template>
  <div class="vd-card vd-bh-page">
    <div class="vd-bh-head">
      <RouterLink to="/my-profile" class="vd-back-btn">‹</RouterLink>
      <h3>Blocked &amp; Hidden</h3>
    </div>

    <div v-if="loading" class="p-4 text-center text-muted">Loading...</div>

    <div v-else-if="hidden.length === 0 && blocked.length === 0" class="vd-bh-empty">
      <h4>No blocked or hidden profiles</h4>
      <p>Profiles you hide or block will appear here.</p>
    </div>

    <div v-else class="vd-bh-lists">
      <div v-if="blocked.length > 0">
        <h5>Blocked</h5>
        <div v-for="p in blocked" :key="p.id" class="vd-bh-row">
          <div class="d-flex align-items-center gap-2">
            <img :src="p.primaryPhotoUrl || 'https://placehold.co/64x64?text=U'" class="vd-bh-avatar" alt="User" />
            <strong>{{ p.publicName }}, {{ p.age }}</strong>
          </div>
          <button type="button" class="vd-btn-outline" @click="unblock(p.id)">Unblock</button>
        </div>
      </div>

      <div v-if="hidden.length > 0">
        <h5>Hidden</h5>
        <div v-for="p in hidden" :key="p.id" class="vd-bh-row">
          <div class="d-flex align-items-center gap-2">
            <img :src="p.primaryPhotoUrl || 'https://placehold.co/64x64?text=U'" class="vd-bh-avatar" alt="User" />
            <strong>{{ p.publicName }}, {{ p.age }}</strong>
          </div>
          <button type="button" class="vd-btn-outline" @click="unhide(p.id)">Unhide</button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.vd-bh-page {
  padding: 20px 24px 32px;
}

.vd-bh-head {
  display: flex;
  align-items: center;
  gap: 12px;
  padding-bottom: 14px;
  border-bottom: 1px solid #f0f1f4;
}

.vd-bh-head h3 {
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

.vd-bh-empty {
  padding: 60px 20px;
  text-align: center;
}

.vd-bh-empty p {
  color: var(--vd-muted);
}

.vd-bh-lists {
  display: flex;
  flex-direction: column;
  gap: 16px;
  margin-top: 16px;
}

.vd-bh-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 12px;
  border: 1px solid #ececef;
  border-radius: 10px;
  margin-top: 8px;
}

.vd-bh-avatar {
  width: 40px;
  height: 40px;
  border-radius: 50%;
  object-fit: cover;
}
</style>
