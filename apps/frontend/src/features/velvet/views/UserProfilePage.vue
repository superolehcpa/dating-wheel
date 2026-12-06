<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { api } from '@/lib/api'
import type { FinderProfile } from '../stores/velvetStore'

const route = useRoute()
const router = useRouter()

const profile = ref<FinderProfile | null>(null)
const loading = ref(true)
const showFullBio = ref(false)
const showMenu = ref(false)
const lightboxUrl = ref<string | null>(null)

const profileId = computed(() => String(route.params.profileId))

async function loadProfile() {
  loading.value = true
  try {
    const { data } = await api.get<{ success: boolean; profile: FinderProfile }>(
      `/finder/user/${profileId.value}`
    )
    if (data.success) profile.value = data.profile
  } finally {
    loading.value = false
  }
}

async function toggleFavorite() {
  if (!profile.value) return
  const next = !profile.value.isFavorited
  profile.value.isFavorited = next
  if (next) {
    await api.post(`/finder/favorite/${profile.value.id}`)
  } else {
    await api.delete(`/finder/favorite/${profile.value.id}`)
  }
}

async function toggleLike() {
  if (!profile.value) return
  const next = !profile.value.isLiked
  profile.value.isLiked = next
  if (next) {
    await api.post(`/interactions/like/${profile.value.id}`)
  } else {
    await api.delete(`/interactions/like/${profile.value.id}`)
  }
}

async function hideProfile() {
  if (!profile.value) return
  await api.post(`/finder/hide/${profile.value.id}`)
  showMenu.value = false
  router.push('/finder')
}

async function blockProfile() {
  if (!profile.value) return
  await api.post(`/interactions/block/${profile.value.id}`)
  showMenu.value = false
  router.push('/finder')
}

watch(profileId, () => loadProfile())
onMounted(() => loadProfile())
</script>

<template>
  <div v-if="loading" class="vd-card p-5 text-center">Loading profile...</div>

  <div v-else-if="profile" class="vd-card vd-user-card">
    <div class="vd-user-grid">
      <!-- Left Photo & Gallery Column -->
      <div class="vd-user-left">
        <div
          class="vd-main-photo-wrap"
          @click="lightboxUrl = profile.photos[0]?.full || profile.primaryPhotoUrl"
        >
          <img
            :src="profile.photos[0]?.profile || profile.primaryPhotoUrl || 'https://placehold.co/600x600?text=Profile'"
            :alt="profile.publicName"
            class="vd-main-photo"
          />
        </div>

        <button
          v-if="!profile.isSystemSender"
          type="button"
          class="vd-btn-orange vd-user-chat-btn"
          @click="router.push(`/dialogs/${profile.id}`)"
        >
          <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor">
            <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
          </svg>
          <span>Chat Now</span>
        </button>

        <div v-if="profile.photos.length > 0" class="vd-photos-block">
          <div class="vd-section-title">Photos</div>
          <div class="vd-thumbs-row">
            <div
              v-for="(ph, idx) in profile.photos.slice(0, 3)"
              :key="ph.id"
              class="vd-thumb-box"
              @click="lightboxUrl = ph.full || ph.profile"
            >
              <img :src="ph.card || ph.thumb" alt="Photo" />
              <div v-if="idx === 2 && profile.photos.length > 3" class="vd-thumb-more">
                +{{ profile.photos.length - 3 }}
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- Right Profile Metadata Column -->
      <div class="vd-user-right">
        <div class="vd-user-top-row">
          <div>
            <span v-if="profile.isOnline" class="vd-online-pill">Online</span>
            <div class="vd-user-heading">
              <span v-if="profile.isVerified" class="vd-verified-badge">
                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3">
                  <polyline points="20 6 9 17 4 12" />
                </svg>
              </span>
              <h1>
                {{
                  profile.isSystemSender
                    ? `${profile.publicName} · Official`
                    : `${profile.publicName} , ${profile.age}`
                }}
              </h1>
            </div>
            <div class="vd-user-location">
              <span>📍</span>
              <span>{{ [profile.country, profile.cityName].filter(Boolean).join(', ') || 'Location not specified' }}</span>
            </div>
          </div>

          <div class="vd-user-actions">
            <button
              type="button"
              class="vd-action-btn"
              :class="{ active: profile.isLiked }"
              @click="toggleLike"
            >
              <span>Like</span>
              <svg width="16" height="16" viewBox="0 0 24 24" :fill="profile.isLiked ? '#e86f31' : 'none'" :stroke="profile.isLiked ? '#e86f31' : 'currentColor'" stroke-width="2">
                <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
              </svg>
            </button>

            <button
              type="button"
              class="vd-action-btn"
              :class="{ active: profile.isFavorited }"
              @click="toggleFavorite"
            >
              <span>Favorite</span>
              <svg width="16" height="16" viewBox="0 0 24 24" :fill="profile.isFavorited ? '#f59e0b' : 'none'" :stroke="profile.isFavorited ? '#f59e0b' : 'currentColor'" stroke-width="2">
                <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
              </svg>
            </button>

            <div class="vd-more-wrap">
              <button type="button" class="vd-action-btn vd-dots" @click="showMenu = !showMenu">
                •••
              </button>
              <div v-if="showMenu" class="vd-dropdown-menu">
                <button type="button" @click="router.push(`/mails?compose=${profile.id}`)">
                  Send Mail
                </button>
                <button type="button" @click="hideProfile">Hide profile</button>
                <button type="button" class="text-danger" @click="blockProfile">Block user</button>
              </div>
            </div>
          </div>
        </div>

        <div v-if="profile.bio" class="vd-user-bio">
          <p>
            {{ showFullBio || profile.bio.length <= 165 ? profile.bio : profile.bio.slice(0, 165) + ' ...' }}
          </p>
          <button
            v-if="profile.bio.length > 165"
            type="button"
            class="vd-read-more"
            @click="showFullBio = !showFullBio"
          >
            {{ showFullBio ? 'Show less' : 'Read more' }}
          </button>
        </div>

        <div class="vd-meta-section">
          <div class="vd-section-title">Looking for</div>
          <div class="vd-pills-wrap">
            <span v-if="profile.lookingFor" class="vd-pill">{{ profile.lookingFor }}</span>
            <span class="vd-pill">Age: {{ profile.agePrefMin }} - {{ profile.agePrefMax }}</span>
            <span v-if="profile.personalityType" class="vd-pill">{{ profile.personalityType }}</span>
          </div>
        </div>

        <div class="vd-meta-section">
          <div class="vd-section-title">About</div>
          <div class="vd-pills-wrap">
            <span v-if="profile.country" class="vd-pill">🌐 Country: <strong>{{ profile.country }}</strong></span>
            <span v-if="profile.bodyType" class="vd-pill">🏋️ Body Type: <strong>{{ profile.bodyType }}</strong></span>
            <span v-if="profile.relationship && profile.relationship !== 'unspecified'" class="vd-pill">
              👥 Relationship: <strong class="text-capitalize">{{ profile.relationship.replace('_', ' ') }}</strong>
            </span>
            <span v-if="profile.occupation" class="vd-pill">💼 Occupation: <strong>{{ profile.occupation }}</strong></span>
            <span v-if="profile.englishLevel" class="vd-pill">🎓 English: <strong>{{ profile.englishLevel }}</strong></span>
          </div>
        </div>

        <div v-if="profile.traits.length > 0" class="vd-meta-section">
          <div class="vd-section-title">Traits</div>
          <div class="vd-pills-wrap">
            <span v-for="t in profile.traits" :key="t" class="vd-pill">{{ t }}</span>
          </div>
        </div>

        <div v-if="profile.hobbies.length > 0" class="vd-meta-section">
          <div class="vd-section-title">Hobbies</div>
          <div class="vd-pills-wrap">
            <span v-for="h in profile.hobbies" :key="h" class="vd-pill">{{ h }}</span>
          </div>
        </div>
      </div>
    </div>
  </div>

  <!-- Photo Lightbox -->
  <div v-if="lightboxUrl" class="vd-lightbox" @click.self="lightboxUrl = null">
    <button type="button" class="vd-lightbox-close" @click="lightboxUrl = null">×</button>
    <img :src="lightboxUrl" alt="Full view" />
  </div>
</template>

<style scoped>
.vd-user-card {
  padding: 24px;
}

.vd-user-grid {
  display: grid;
  grid-template-columns: 310px 1fr;
  gap: 28px;
}

@media (max-width: 780px) {
  .vd-user-grid {
    grid-template-columns: 1fr;
  }
}

.vd-user-left {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.vd-main-photo-wrap {
  aspect-ratio: 1 / 1.05;
  border-radius: 14px;
  overflow: hidden;
  background: #eee;
  cursor: pointer;
}

.vd-main-photo {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.vd-user-chat-btn {
  width: 100%;
  padding: 12px 16px;
}

.vd-photos-block {
  margin-top: 6px;
}

.vd-section-title {
  font-size: 16px;
  font-weight: 700;
  margin-bottom: 10px;
  color: #1c1d21;
}

.vd-thumbs-row {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
}

.vd-thumb-box {
  position: relative;
  aspect-ratio: 1 / 1.15;
  border-radius: 10px;
  overflow: hidden;
  cursor: pointer;
}

.vd-thumb-box img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.vd-thumb-more {
  position: absolute;
  inset: 0;
  background: rgba(0, 0, 0, 0.55);
  color: #ffffff;
  font-weight: 700;
  font-size: 17px;
  display: flex;
  align-items: center;
  justify-content: center;
}

.vd-user-right {
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.vd-user-top-row {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 16px;
  flex-wrap: wrap;
}

.vd-user-heading {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 8px 0 4px;
}

.vd-user-heading h1 {
  font-size: 24px;
  font-weight: 700;
  margin: 0;
}

.vd-user-location {
  display: flex;
  align-items: center;
  gap: 6px;
  color: #5b606b;
  font-size: 14px;
}

.vd-user-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.vd-action-btn {
  background: #ffffff;
  border: 1px solid #e4e6eb;
  border-radius: 10px;
  padding: 8px 14px;
  font-size: 13px;
  font-weight: 600;
  color: #2b2d33;
  display: inline-flex;
  align-items: center;
  gap: 7px;
  cursor: pointer;
}

.vd-action-btn.active {
  border-color: var(--vd-orange);
  background: var(--vd-orange-soft);
}

.vd-more-wrap {
  position: relative;
}

.vd-dropdown-menu {
  position: absolute;
  right: 0;
  top: 42px;
  background: #ffffff;
  border: 1px solid #e5e7eb;
  border-radius: 10px;
  box-shadow: 0 10px 28px rgba(0, 0, 0, 0.12);
  padding: 6px;
  min-width: 150px;
  z-index: 40;
  display: flex;
  flex-direction: column;
}

.vd-dropdown-menu button {
  background: none;
  border: none;
  text-align: left;
  padding: 8px 12px;
  border-radius: 6px;
  font-size: 13px;
  cursor: pointer;
}

.vd-dropdown-menu button:hover {
  background: #f3f4f6;
}

.vd-user-bio p {
  margin: 0 0 6px;
  font-size: 14px;
  line-height: 1.55;
  color: #2b2d33;
}

.vd-read-more {
  background: none;
  border: none;
  padding: 0;
  color: var(--vd-orange);
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
}

.vd-pills-wrap {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.vd-lightbox {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.85);
  z-index: 1200;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
}

.vd-lightbox img {
  max-width: 90vw;
  max-height: 90vh;
  border-radius: 12px;
}

.vd-lightbox-close {
  position: fixed;
  top: 20px;
  right: 28px;
  background: none;
  border: none;
  color: #fff;
  font-size: 36px;
  cursor: pointer;
}
</style>
