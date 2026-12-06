<script setup lang="ts">
import { computed, onMounted, onUnmounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { STARTER_WAVE_EMOTE, formatEmoteCooldown, type EmoteDefinition } from '@shared/emotes'
import { api } from '@/lib/api'
import CardWaveOverlay from '../components/CardWaveOverlay.vue'
import { useVelvetStore, type FinderProfile } from '../stores/velvetStore'

const route = useRoute()
const router = useRouter()
const store = useVelvetStore()

const activeTab = computed<'all' | 'favorites'>(() =>
  route.path.includes('/favorites') ? 'favorites' : 'all'
)

interface FinderBanner {
  id: string
  title: string
  subtitle: string
  badgeText: string
  ctaText: string
  showBadge: boolean
  showTitle: boolean
  showCta: boolean
  targetUrl: string
  imageUrl: string
  sortOrder: number
}

type FeedItem =
  | { kind: 'profile'; key: string; profile: FinderProfile }
  | { kind: 'banner'; key: string; banner: FinderBanner }

const profiles = ref<FinderProfile[]>([])
const totalProfiles = ref(0)
const banners = ref<FinderBanner[]>([])
const bannerInterval = ref(10)
const countries = ref<string[]>([])
const loading = ref(false)
const loadingMore = ref(false)
const showFilters = ref(false)
const onlineOnly = ref(false)
const photoIndices = reactive<Record<string, number>>({})

const appliedFilters = reactive({
  interestedIn: 'everyone' as 'men' | 'women' | 'everyone',
  ageMin: 18,
  ageMax: 100,
  country: '',
})

const draftFilters = reactive({
  interestedIn: 'everyone' as 'men' | 'women' | 'everyone',
  ageMin: 18,
  ageMax: 100,
  country: '',
})

const sliderTrackStyle = computed(() => {
  const minPct = ((draftFilters.ageMin - 18) / (100 - 18)) * 100
  const maxPct = ((draftFilters.ageMax - 18) / (100 - 18)) * 100
  return {
    left: `${minPct}%`,
    width: `${Math.max(0, maxPct - minPct)}%`,
  }
})

function clampMinAge() {
  if (draftFilters.ageMin > draftFilters.ageMax) {
    draftFilters.ageMin = draftFilters.ageMax
  }
}

function clampMaxAge() {
  if (draftFilters.ageMax < draftFilters.ageMin) {
    draftFilters.ageMax = draftFilters.ageMin
  }
}

function currentPhotoUrl(p: FinderProfile): string {
  const idx = photoIndices[p.id] ?? 0
  if (p.photos && p.photos.length > 0) {
    const chosen = p.photos[idx % p.photos.length]
    return chosen?.card || chosen?.profile || p.primaryPhotoUrl
  }
  return p.primaryPhotoUrl || 'https://placehold.co/480x640?text=No+Photo'
}

function nextPhoto(p: FinderProfile, e: Event) {
  e.preventDefault()
  e.stopPropagation()
  if (p.photos && p.photos.length > 1) {
    photoIndices[p.id] = ((photoIndices[p.id] ?? 0) + 1) % p.photos.length
  } else {
    router.push(`/user/${p.id}`)
  }
}

async function fetchProfiles(append = false) {
  if (append) {
    if (loadingMore.value || profiles.value.length >= totalProfiles.value) return
    loadingMore.value = true
  } else {
    loading.value = true
  }
  try {
    const { data } = await api.get<{ success: boolean; profiles: FinderProfile[]; total: number }>('/finder', {
      params: {
        tab: activeTab.value,
        interestedIn: appliedFilters.interestedIn,
        ageMin: appliedFilters.ageMin,
        ageMax: appliedFilters.ageMax,
        country: appliedFilters.country || undefined,
        onlineOnly: onlineOnly.value ? 'true' : undefined,
        withPhotoOnly: activeTab.value === 'all' ? 'true' : undefined,
        limit: 48,
        offset: append ? profiles.value.length : 0,
      },
    })
    if (data.success) {
      profiles.value = append ? [...profiles.value, ...data.profiles] : data.profiles
      totalProfiles.value = data.total ?? profiles.value.length
    }
  } finally {
    loading.value = false
    loadingMore.value = false
  }
}

async function fetchCountries() {
  try {
    const { data } = await api.get<{ success: boolean; countries: string[] }>('/finder/countries')
    if (data.success) countries.value = data.countries
  } catch {
    // ignore
  }
}

async function fetchBanners() {
  try {
    const { data } = await api.get<{
      success: boolean
      banners: FinderBanner[]
      intervalProfiles: number
    }>('/finder/banners')
    if (data.success) {
      banners.value = data.banners ?? []
      bannerInterval.value = Math.max(9, data.intervalProfiles ?? 10)
    }
  } catch {
    // Non-blocking
  }
}

const feedItems = computed<FeedItem[]>(() => {
  const items: FeedItem[] = []
  const activeBanners = banners.value
  const step = Math.max(9, bannerInterval.value)
  let bannerCursor = 0

  profiles.value.forEach((profile, index) => {
    items.push({ kind: 'profile', key: `p-${profile.id}`, profile })
    if (activeTab.value === 'all' && activeBanners.length > 0 && (index + 1) % step === 0) {
      const banner = activeBanners[bannerCursor % activeBanners.length]!
      items.push({ kind: 'banner', key: `ad-${banner.id}-${bannerCursor}`, banner })
      bannerCursor++
    }
  })

  return items
})

function isExternalBannerUrl(url: string): boolean {
  return /^https?:\/\//i.test(url)
}

function trackBannerClick(bannerId: string) {
  api.post(`/finder/banners/${bannerId}/click`).catch(() => {})
}

function handleBannerClick(banner: FinderBanner, e: MouseEvent) {
  trackBannerClick(banner.id)
  if (!isExternalBannerUrl(banner.targetUrl)) {
    e.preventDefault()
    router.push(banner.targetUrl)
  }
}

function openFilters() {
  Object.assign(draftFilters, appliedFilters)
  showFilters.value = true
}

function resetFilters() {
  draftFilters.interestedIn = 'everyone'
  draftFilters.ageMin = 18
  draftFilters.ageMax = 100
  draftFilters.country = ''
  onlineOnly.value = false
}

async function applyFilters() {
  Object.assign(appliedFilters, draftFilters)
  showFilters.value = false
  await fetchProfiles()
}

function filterOnlineMembers() {
  onlineOnly.value = !onlineOnly.value
  if (activeTab.value !== 'all') {
    router.push('/finder')
  } else {
    fetchProfiles()
  }
}

async function toggleFavorite(p: FinderProfile, e: Event) {
  e.preventDefault()
  e.stopPropagation()
  const next = !p.isFavorited
  p.isFavorited = next
  try {
    if (next) {
      await api.post(`/finder/favorite/${p.id}`)
    } else {
      await api.delete(`/finder/favorite/${p.id}`)
      if (activeTab.value === 'favorites') {
        profiles.value = profiles.value.filter((item) => item.id !== p.id)
      }
    }
    store.loadDashboardStats()
  } catch {
    p.isFavorited = !next
  }
}

watch(activeTab, () => {
  if (activeTab.value === 'favorites') onlineOnly.value = false
  fetchProfiles()
})

const nowTick = ref(Date.now())
let cooldownTimer: number | null = null

const activeWaveOverlays = reactive<Record<string, { nonce: number; emote: EmoteDefinition }>>({})
const wavePickerProfileId = ref<string | null>(null)

const waveRemainingMs = computed(() =>
  store.getEmoteRemainingMs(STARTER_WAVE_EMOTE.key, nowTick.value)
)

async function triggerCardWave(p: FinderProfile, emote: EmoteDefinition = STARTER_WAVE_EMOTE) {
  if (store.getEmoteRemainingMs(emote.key, Date.now()) > 0) return
  wavePickerProfileId.value = null
  activeWaveOverlays[p.id] = { nonce: Date.now(), emote }
  try {
    await store.sendWaveEmote(p.id, emote.key)
  } catch {
    delete activeWaveOverlays[p.id]
  }
}

function toggleWavePicker(profileId: string) {
  wavePickerProfileId.value = wavePickerProfileId.value === profileId ? null : profileId
}

onMounted(() => {
  fetchProfiles()
  fetchBanners()
  fetchCountries()
  store.loadDashboardStats()
  store.loadInventory()
  cooldownTimer = window.setInterval(() => {
    nowTick.value = Date.now()
  }, 1000)
})

onUnmounted(() => {
  if (cooldownTimer !== null) window.clearInterval(cooldownTimer)
})
</script>

<template>
  <div class="vd-finder">
    <!-- Top Promo Notice & Controls Bar -->
    <div class="vd-card vd-finder-bar">
      <div class="vd-finder-tabs">
        <RouterLink to="/finder" class="vd-tab" :class="{ active: activeTab === 'all' && !onlineOnly }" @click="onlineOnly = false">
          All
        </RouterLink>
        <button
          type="button"
          class="vd-tab vd-tab-btn"
          :class="{ active: activeTab === 'all' && onlineOnly }"
          @click="filterOnlineMembers"
        >
          Online ({{ store.dashboardStats.onlineCount }})
        </button>
        <RouterLink
          to="/finder/favorites"
          class="vd-tab"
          :class="{ active: activeTab === 'favorites' }"
        >
          Favorites
        </RouterLink>
      </div>

      <button type="button" class="vd-filters-trigger" @click="openFilters">
        <span>Filters</span>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M4 6h16M7 12h10M10 18h4" stroke-linecap="round" />
        </svg>
      </button>
    </div>

    <!-- Loading / Empty -->
    <div v-if="loading" class="vd-finder-empty vd-card">Loading profiles...</div>
    <div v-else-if="profiles.length === 0" class="vd-finder-empty vd-card">
      <h3>{{ activeTab === 'favorites' ? 'No favorites yet' : 'No matches found' }}</h3>
      <p>
        {{
          activeTab === 'favorites'
            ? 'Tap the star icon on any profile card to save it to Favorites.'
            : 'Try widening your age, online or country filters.'
        }}
      </p>
      <button v-if="activeTab === 'all'" type="button" class="vd-btn-orange" @click="resetFilters(); applyFilters()">
        Reset Filters
      </button>
      <RouterLink v-else to="/finder" class="vd-btn-orange">Browse All</RouterLink>
    </div>

    <!-- 3-Column Feature Grid (First slot: "At the moment you have" Widget + Rich Profile Cards) -->
    <div v-else class="vd-finder-grid">
      <!-- First Tile: Quick Activity Hub -->
      <div v-if="activeTab === 'all'" class="vd-card vd-hub-card">
        <div class="vd-hub-title">Your Activity Hub</div>

        <div class="vd-hub-grid">
          <RouterLink to="/mails" class="vd-hub-item">
            <div class="vd-hub-icon is-gold">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
                <path d="M3 8.5 12 3l9 5.5V18a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8.5Z" fill="currentColor" fill-opacity="0.16" stroke="currentColor" stroke-width="1.8" />
                <path d="m4 9 8 5 8-5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />
              </svg>
              <span v-if="store.unreadMails > 0" class="vd-hub-badge">{{ store.unreadMails }}</span>
            </div>
            <span>Inbox</span>
          </RouterLink>

          <button type="button" class="vd-hub-item" @click="filterOnlineMembers">
            <div class="vd-hub-icon is-green">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
                <circle cx="12" cy="12" r="9" fill="currentColor" fill-opacity="0.12" stroke="currentColor" stroke-width="1.6" stroke-dasharray="3 2" />
                <circle cx="12" cy="12" r="4.5" fill="currentColor" />
              </svg>
              <span class="vd-hub-badge is-green">{{ store.dashboardStats.onlineCount }}</span>
            </div>
            <span>Live Online</span>
          </button>

          <RouterLink to="/finder/favorites" class="vd-hub-item">
            <div class="vd-hub-icon is-amber">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
                <path d="M12 20.5s-7-4.4-7-10.2A4.3 4.3 0 0 1 9.3 6c1.2 0 2.1.6 2.7 1.4.6-.8 1.5-1.4 2.7-1.4A4.3 4.3 0 0 1 19 10.3c0 5.8-7 10.2-7 10.2Z" fill="currentColor" fill-opacity="0.22" stroke="currentColor" stroke-width="1.8" />
              </svg>
              <span v-if="store.dashboardStats.favoritesCount > 0" class="vd-hub-badge">{{ store.dashboardStats.favoritesCount }}</span>
            </div>
            <span>Saved</span>
          </RouterLink>

          <button type="button" class="vd-hub-item" @click="openFilters">
            <div class="vd-hub-icon is-slate">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
                <circle cx="11" cy="11" r="7" fill="currentColor" fill-opacity="0.16" stroke="currentColor" stroke-width="1.8" />
                <path d="m16.2 16.2 4.3 4.3" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
              </svg>
            </div>
            <span>Discover</span>
          </button>

          <RouterLink to="/my-profile/orders" class="vd-hub-item">
            <div class="vd-hub-icon is-pink">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
                <path d="M5 8h14l1 12H4L5 8Z" fill="currentColor" fill-opacity="0.16" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" />
                <path d="M9 8V6a3 3 0 0 1 6 0v2" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />
              </svg>
              <span v-if="store.dashboardStats.ordersCount > 0" class="vd-hub-badge">{{ store.dashboardStats.ordersCount }}</span>
            </div>
            <span>Orders</span>
          </RouterLink>

          <RouterLink to="/my-profile/pricing" class="vd-hub-item">
            <div class="vd-hub-icon is-blue">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
                <path d="M12 3 4.5 9.5 12 21l7.5-11.5L12 3Z" fill="currentColor" fill-opacity="0.18" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" />
                <path d="M5.5 9.5h13" stroke="currentColor" stroke-width="1.6" />
              </svg>
            </div>
            <span>Rates</span>
          </RouterLink>
        </div>

        <div v-if="store.canBuyCredits" class="vd-hub-footer">
          <RouterLink to="/upgrade/balance" class="vd-hub-foot-btn">
            <span class="vd-hub-foot-val">{{ store.creditsBalance }} cr</span>
            <span class="vd-hub-foot-lbl">Wallet</span>
          </RouterLink>
          <RouterLink to="/upgrade/balance" class="vd-hub-foot-btn is-vip">
            <span class="vd-hub-vip-pill">✦ PLUS</span>
            <span class="vd-hub-foot-lbl">Boost VIP</span>
          </RouterLink>
        </div>
        <div v-else-if="store.me" class="vd-hub-footer">
          <RouterLink
            :to="store.isModel ? '/my-stats' : '/my-profile'"
            class="vd-hub-foot-btn is-status"
          >
            <span class="vd-hub-foot-val is-green">
              {{
                store.isModel
                  ? store.me.isFreeAccount
                    ? '∞ FREE'
                    : `+${store.me.earnedCredits ?? 0} cr`
                  : store.me.isFreeAccount
                    ? '∞ FREE'
                    : `${store.creditsBalance} cr`
              }}
            </span>
            <span class="vd-hub-foot-lbl">{{ store.isModel ? 'Model Stats ›' : 'My Profile ›' }}</span>
          </RouterLink>
          <RouterLink v-if="store.isAgency" to="/agency" class="vd-hub-foot-btn is-vip">
            <span class="vd-hub-vip-pill">🏢 AGENCY</span>
            <span class="vd-hub-foot-lbl">Add Models ›</span>
          </RouterLink>
          <a
            v-else-if="store.isAdmin"
            href="/admin/"
            class="vd-hub-foot-btn is-vip"
          >
            <span class="vd-hub-vip-pill">🛡️ ADMIN</span>
            <span class="vd-hub-foot-lbl">Main Panel ›</span>
          </a>
          <RouterLink v-else to="/my-stats" class="vd-hub-foot-btn is-vip">
            <span class="vd-hub-vip-pill">✦ VERIFIED</span>
            <span class="vd-hub-foot-lbl">
              {{ store.me.accountSource === 'agency' ? (store.me.agencyName || 'Agency') : 'View Analytics ›' }}
            </span>
          </RouterLink>
        </div>
      </div>

      <!-- Profile Cards + Admin Ad Banners (1 banner per 9-10+ profiles) -->
      <template v-for="item in feedItems" :key="item.key">
        <div v-if="item.kind === 'profile'" class="vd-profile-card">
          <div class="vd-card-photo-wrap" @click="router.push(`/user/${item.profile.id}`)">
            <img
              :src="currentPhotoUrl(item.profile)"
              :alt="item.profile.publicName"
              class="vd-card-photo"
            />
            <div class="vd-card-gradient" />

            <!-- Top Left Media Counters + Fav Star -->
            <div class="vd-card-top-left">
              <span v-if="item.profile.photoCount > 0" class="vd-media-pill">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M9 3 7.17 5H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-3.17L15 3H9Zm3 14a5 5 0 1 1 0-10 5 5 0 0 1 0 10Z" />
                </svg>
                {{ item.profile.photoCount }}
              </span>
              <span v-if="item.profile.videoCount > 0" class="vd-media-pill">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M17 10.5V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-3.5l5 4v-11l-5 4Z" />
                </svg>
                {{ item.profile.videoCount }}
              </span>
            </div>

            <!-- Top Right Verification Shield & Saved Heart -->
            <div class="vd-card-top-right">
              <button
                type="button"
                class="vd-fav-star"
                :class="{ active: item.profile.isFavorited }"
                aria-label="Toggle favorite"
                @click="toggleFavorite(item.profile, $event)"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" :fill="item.profile.isFavorited ? '#d8315b' : 'rgba(15, 23, 42, 0.35)'" :stroke="item.profile.isFavorited ? '#d8315b' : '#ffffff'" stroke-width="2">
                  <path d="M12 20.5s-7-4.4-7-10.2A4.3 4.3 0 0 1 9.3 6c1.2 0 2.1.6 2.7 1.4.6-.8 1.5-1.4 2.7-1.4A4.3 4.3 0 0 1 19 10.3c0 5.8-7 10.2-7 10.2Z" />
                </svg>
              </button>
              <span v-if="item.profile.isVerified" class="vd-card-verified-seal" title="Verified profile">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M12 2 14.8 8.2 21.5 9.2 16.6 13.9 17.8 20.5 12 17.3 6.2 20.5 7.4 13.9 2.5 9.2 9.2 8.2 12 2Z" />
                </svg>
              </span>
            </div>

            <!-- Next Photo Carousel Arrow -->
            <button
              type="button"
              class="vd-photo-next-btn"
              aria-label="Next photo"
              @click="nextPhoto(item.profile, $event)"
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">
                <polyline points="9 6 15 12 9 18" />
              </svg>
            </button>

            <!-- Full-card Animated Wave / Reaction Overlay -->
            <CardWaveOverlay
              v-if="activeWaveOverlays[item.profile.id]"
              :key="activeWaveOverlays[item.profile.id]!.nonce"
              :partner-name="item.profile.publicName"
              :emote="activeWaveOverlays[item.profile.id]!.emote"
              @done="delete activeWaveOverlays[item.profile.id]"
              @open-chat="router.push(`/dialogs/${item.profile.id}`)"
            />

            <!-- Overlay Bottom: Name, Age + Wave / Chat buttons -->
            <div class="vd-card-overlay-footer" @click.stop>
              <div v-if="wavePickerProfileId === item.profile.id && store.inventory.length > 0" class="vd-wave-pick-pop">
                <button
                  type="button"
                  class="vd-wave-pick-item"
                  :disabled="waveRemainingMs > 0"
                  @click="triggerCardWave(item.profile, STARTER_WAVE_EMOTE)"
                >
                  <span>👋</span>
                  <span>{{ waveRemainingMs > 0 ? formatEmoteCooldown(waveRemainingMs) : 'Wave' }}</span>
                </button>
                <button
                  v-for="inv in store.inventory"
                  :key="inv.emoteKey"
                  type="button"
                  class="vd-wave-pick-item"
                  :disabled="store.getEmoteRemainingMs(inv.emoteKey, nowTick) > 0"
                  @click="triggerCardWave(item.profile, inv)"
                >
                  <span class="vd-pick-qty">×{{ inv.quantity }}</span>
                  <span>
                    {{
                      store.getEmoteRemainingMs(inv.emoteKey, nowTick) > 0
                        ? `${inv.name} · ${formatEmoteCooldown(store.getEmoteRemainingMs(inv.emoteKey, nowTick))}`
                        : inv.name
                    }}
                  </span>
                </button>
              </div>

              <RouterLink :to="`/user/${item.profile.id}`" class="vd-card-name-row">
                <span class="vd-online-dot" :class="item.profile.isOnline ? 'is-online' : 'is-offline'" />
                <span class="vd-card-name">{{ item.profile.publicName }}, {{ item.profile.age }}</span>
              </RouterLink>

              <div class="vd-card-dual-actions">
                <div class="vd-wave-split">
                  <button
                    type="button"
                    class="vd-btn-wave"
                    :disabled="waveRemainingMs > 0"
                    :title="waveRemainingMs > 0 ? `Wave available in ${formatEmoteCooldown(waveRemainingMs)}` : 'Send a free Wave'"
                    @click="triggerCardWave(item.profile, STARTER_WAVE_EMOTE)"
                  >
                    <svg v-if="waveRemainingMs === 0" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                      <path d="M9 12V5a1.5 1.5 0 0 1 3 0v5m0-6a1.5 1.5 0 0 1 3 0v6m0-4.5a1.5 1.5 0 0 1 3 0v5.5c0 4-3 7-7 7-3.2 0-5.4-1.7-7-4.5l-1.8-3.4a1.5 1.5 0 0 1 2.6-1.5L9 14" stroke-linecap="round" stroke-linejoin="round" />
                    </svg>
                    <span>{{ waveRemainingMs > 0 ? `⏳ ${formatEmoteCooldown(waveRemainingMs)}` : 'Wave 👋' }}</span>
                  </button>
                  <button
                    v-if="store.inventory.length > 0"
                    type="button"
                    class="vd-btn-wave-more"
                    aria-label="Choose unlocked reaction"
                    @click="toggleWavePicker(item.profile.id)"
                  >
                    ▾
                  </button>
                </div>
                <button
                  type="button"
                  class="vd-btn-livechat"
                  @click="router.push(`/dialogs/${item.profile.id}`)"
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M4 6a3 3 0 0 1 3-3h10a3 3 0 0 1 3 3v7a3 3 0 0 1-3 3h-5l-4.5 3.5V16H7a3 3 0 0 1-3-3V6Z" fill="currentColor" fill-opacity="0.25" />
                    <path d="M9 10h6" stroke-linecap="round" />
                  </svg>
                  <span>Chat Now</span>
                </button>
              </div>
            </div>
          </div>
        </div>

        <!-- Ad Banner Card (1:1 visual twin of Model Card, linking to admin-configured URL) -->
        <div
          v-else
          class="vd-profile-card vd-banner-card"
          :data-testid="`ad-banner-card-${item.banner.id}`"
        >
          <a
            :href="item.banner.targetUrl"
            :target="isExternalBannerUrl(item.banner.targetUrl) ? '_blank' : undefined"
            :rel="isExternalBannerUrl(item.banner.targetUrl) ? 'noopener noreferrer' : undefined"
            class="vd-card-photo-wrap vd-banner-link"
            @click="handleBannerClick(item.banner, $event)"
          >
            <img
              :src="item.banner.imageUrl"
              :alt="item.banner.title || 'Ad banner'"
              class="vd-card-photo"
            />
            <div v-if="(item.banner.showTitle && item.banner.title) || item.banner.showCta" class="vd-card-gradient" />

            <div v-if="item.banner.showBadge && item.banner.badgeText" class="vd-card-top-left">
              <span class="vd-media-pill">{{ item.banner.badgeText }}</span>
            </div>

            <div v-if="(item.banner.showTitle && item.banner.title) || item.banner.showCta" class="vd-card-overlay-footer">
              <div v-if="item.banner.showTitle && item.banner.title" class="vd-card-name-row">
                <span class="vd-online-dot is-online" />
                <span class="vd-card-name">{{ item.banner.title }}</span>
              </div>

              <div v-if="item.banner.showCta" class="vd-banner-cta-row">
                <span class="vd-btn-livechat vd-banner-cta-btn">
                  {{ item.banner.ctaText || 'Open' }} ↗
                </span>
              </div>
            </div>
          </a>
        </div>
      </template>
    </div>

    <div
      v-if="!loading && profiles.length < totalProfiles"
      class="vd-load-more-wrap"
      data-testid="finder-load-more-wrap"
    >
      <button
        type="button"
        class="vd-btn-orange vd-load-more-btn"
        :disabled="loadingMore"
        data-testid="finder-load-more"
        @click="fetchProfiles(true)"
      >
        {{ loadingMore ? 'Loading more...' : `Show More Profiles (${totalProfiles - profiles.length} left)` }}
      </button>
    </div>

    <!-- Filters Modal -->
    <div v-if="showFilters" class="vd-modal-backdrop" @click.self="showFilters = false">
      <div class="vd-modal-card">
        <button type="button" class="vd-modal-close" aria-label="Close" @click="showFilters = false">
          ×
        </button>

        <div class="vd-filter-section">
          <div class="vd-filter-label">I’m interested in</div>
          <div class="vd-gender-row">
            <button
              v-for="opt in [
                { key: 'men', label: 'Men' },
                { key: 'women', label: 'Women' },
                { key: 'everyone', label: 'Everyone' },
              ]"
              :key="opt.key"
              type="button"
              class="vd-gender-opt"
              :class="{ active: draftFilters.interestedIn === opt.key }"
              @click="draftFilters.interestedIn = opt.key as any"
            >
              {{ opt.label }}
            </button>
          </div>
        </div>

        <div class="vd-filter-section">
          <div class="vd-age-header">
            <span class="vd-filter-label">Age</span>
            <span class="vd-age-val">{{ draftFilters.ageMin }} - {{ draftFilters.ageMax }} years</span>
          </div>

          <div class="vd-range-wrap">
            <div class="vd-range-rail" />
            <div class="vd-range-fill" :style="sliderTrackStyle" />
            <input
              v-model.number="draftFilters.ageMin"
              type="range"
              min="18"
              max="100"
              class="vd-range-input"
              @input="clampMinAge"
            />
            <input
              v-model.number="draftFilters.ageMax"
              type="range"
              min="18"
              max="100"
              class="vd-range-input"
              @input="clampMaxAge"
            />
          </div>
        </div>

        <div class="vd-filter-section">
          <label class="vd-filter-label" for="vd-country-select">Country</label>
          <select id="vd-country-select" v-model="draftFilters.country" class="vd-country-select">
            <option value="">Select country</option>
            <option v-for="c in countries" :key="c" :value="c">{{ c }}</option>
          </select>
        </div>

        <div class="vd-filter-actions">
          <button type="button" class="vd-btn-ghost vd-flex-1" @click="resetFilters">RESET</button>
          <button type="button" class="vd-btn-orange vd-flex-1" @click="applyFilters">
            SHOW MATCHES
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.vd-finder {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.vd-finder-bar {
  padding: 11px 18px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}

.vd-finder-tabs {
  display: flex;
  align-items: center;
  gap: 18px;
}

.vd-tab {
  text-decoration: none;
  font-size: 14px;
  font-weight: 600;
  color: var(--vd-luminous-blue);
  padding-bottom: 3px;
  border-bottom: 2px solid transparent;
}

.vd-tab-btn {
  background: none;
  border: none;
  border-bottom: 2px solid transparent;
  cursor: pointer;
  padding-left: 0;
  padding-right: 0;
}

.vd-tab.active {
  color: var(--vd-orange);
  border-bottom-color: var(--vd-orange);
}

.vd-filters-trigger {
  background: none;
  border: none;
  color: var(--vd-orange);
  font-size: 14px;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  gap: 7px;
  cursor: pointer;
}

/* 3-Column Feature Grid */
.vd-finder-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 14px;
}

@media (max-width: 900px) {
  .vd-finder-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .vd-news-ticker {
    display: none;
  }
}

@media (max-width: 560px) {
  .vd-finder-grid {
    grid-template-columns: 1fr;
  }
}

/* First Tile: "At the moment you have" Activity Hub */
.vd-hub-card {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  padding: 16px 14px 12px;
  min-height: 100%;
  background: rgba(255, 255, 255, 0.94);
}

.vd-hub-title {
  text-align: center;
  font-size: 18px;
  font-weight: 700;
  color: var(--vd-luminous-blue);
  line-height: 1.25;
  margin-bottom: 12px;
}

.vd-hub-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
}

.vd-hub-item {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 10px 4px;
  border-radius: 12px;
  border: 1px solid rgba(21, 50, 92, 0.08);
  background: rgba(246, 248, 253, 0.72);
  color: var(--vd-luminous-blue);
  text-decoration: none;
  font-size: 11.5px;
  font-weight: 600;
  text-align: center;
  line-height: 1.2;
  cursor: pointer;
  transition: transform 0.12s ease, border-color 0.15s ease, background 0.15s ease;
}

.vd-hub-item:hover {
  transform: translateY(-1px);
  border-color: var(--vd-electric-blue);
  background: #ffffff;
}

.vd-hub-icon {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  border-radius: 10px;
}

.vd-hub-icon.is-gold { color: #d97706; background: #fef3c7; }
.vd-hub-icon.is-green { color: #3a7d44; background: #dcfce7; }
.vd-hub-icon.is-amber { color: #e86f31; background: #ffedd5; }
.vd-hub-icon.is-slate { color: #475569; background: #f1f5f9; }
.vd-hub-icon.is-pink { color: #d8315b; background: #ffe4e6; }
.vd-hub-icon.is-blue { color: #1f5fd6; background: #dbeafe; }

.vd-hub-badge {
  position: absolute;
  top: -6px;
  right: -8px;
  background: var(--vd-pop-pink);
  color: #fff;
  font-size: 10px;
  font-weight: 700;
  padding: 1px 6px;
  border-radius: 999px;
  border: 2px solid #fff;
}

.vd-hub-badge.is-green {
  background: var(--vd-meadow-green);
}

.vd-hub-footer {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
  margin-top: 12px;
}

.vd-hub-foot-btn {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 8px 6px;
  border-radius: 12px;
  border: 1px solid rgba(21, 50, 92, 0.09);
  background: rgba(255, 242, 234, 0.72);
  text-decoration: none;
  color: var(--vd-luminous-blue);
  gap: 2px;
}

.vd-hub-foot-btn.is-vip {
  background: rgba(219, 234, 254, 0.7);
}

.vd-hub-foot-val {
  font-size: 14px;
  font-weight: 800;
  color: var(--vd-orange);
}

.vd-hub-foot-val.is-green {
  color: var(--vd-meadow-green);
}

.vd-hub-foot-btn.is-status {
  background: rgba(16, 185, 129, 0.1);
  border-color: rgba(16, 185, 129, 0.24);
}

.vd-hub-vip-pill {
  background: var(--vd-electric-blue);
  color: #fff;
  font-size: 10px;
  font-weight: 800;
  letter-spacing: 0.05em;
  padding: 2px 8px;
  border-radius: 999px;
}

.vd-hub-foot-lbl {
  font-size: 11.5px;
  font-weight: 600;
}

/* Profile Cards */
.vd-profile-card {
  display: flex;
  flex-direction: column;
}

.vd-card-photo-wrap {
  position: relative;
  display: block;
  aspect-ratio: 3 / 3.65;
  border-radius: 16px;
  overflow: hidden;
  background: #e5ecf6;
  cursor: pointer;
  box-shadow: 0 10px 26px rgba(21, 50, 92, 0.11);
  border: 1px solid rgba(255, 255, 255, 0.8);
}

.vd-card-photo {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
  transition: transform 0.28s ease;
}

.vd-card-photo-wrap:hover .vd-card-photo {
  transform: scale(1.03);
}

.vd-card-gradient {
  position: absolute;
  inset: 0;
  background: linear-gradient(180deg, rgba(11, 31, 77, 0.14) 0%, rgba(0, 0, 0, 0) 35%, rgba(9, 20, 44, 0.82) 100%);
  pointer-events: none;
}

.vd-card-top-left {
  position: absolute;
  top: 10px;
  left: 10px;
  display: flex;
  align-items: center;
  gap: 5px;
}

.vd-media-pill {
  background: rgba(16, 32, 61, 0.62);
  backdrop-filter: blur(6px);
  color: #ffffff;
  font-size: 11px;
  font-weight: 600;
  padding: 3px 7px;
  border-radius: 8px;
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.vd-card-top-right {
  position: absolute;
  top: 8px;
  right: 8px;
  display: flex;
  align-items: center;
  gap: 6px;
}

.vd-fav-star {
  background: transparent;
  border: none;
  padding: 2px;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.vd-card-verified-seal {
  width: 24px;
  height: 24px;
  border-radius: 8px;
  background: linear-gradient(135deg, #1f5fd6 0%, #15325c 100%);
  color: #ffffff;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 3px 10px rgba(31, 95, 214, 0.45);
  border: 1.5px solid rgba(255, 255, 255, 0.9);
}

.vd-photo-next-btn {
  position: absolute;
  right: 9px;
  top: 46%;
  transform: translateY(-50%);
  width: 30px;
  height: 30px;
  border-radius: 50%;
  border: 1px solid rgba(255, 255, 255, 0.35);
  background: rgba(15, 23, 42, 0.42);
  backdrop-filter: blur(6px);
  color: #ffffff;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: background 0.15s ease, transform 0.12s ease;
}

.vd-photo-next-btn:hover {
  background: rgba(15, 23, 42, 0.72);
  transform: translateY(-50%) scale(1.06);
}

.vd-card-overlay-footer {
  position: absolute;
  left: 10px;
  right: 10px;
  bottom: 10px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.vd-card-name-row {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  color: #ffffff;
  text-decoration: none;
  text-shadow: 0 2px 8px rgba(0, 0, 0, 0.6);
}

.vd-card-name {
  font-size: 19px;
  font-weight: 700;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.vd-card-dual-actions {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}

.vd-wave-split {
  display: flex;
  align-items: stretch;
  gap: 2px;
  min-width: 0;
}

.vd-btn-wave {
  flex: 1;
  min-width: 0;
}

.vd-btn-wave-more {
  border: none;
  border-radius: 10px;
  width: 26px;
  padding: 0;
  font-size: 12px;
  font-weight: 800;
  color: #ffffff;
  background: linear-gradient(135deg, #1d4ed8 0%, #0d47a1 100%);
  box-shadow: 0 4px 12px rgba(31, 95, 214, 0.4);
  cursor: pointer;
  flex-shrink: 0;
}

.vd-wave-pick-pop {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  justify-content: center;
  padding: 7px 8px;
  border-radius: 12px;
  background: rgba(15, 29, 58, 0.88);
  backdrop-filter: blur(8px);
  border: 1px solid rgba(255, 255, 255, 0.22);
}

.vd-wave-pick-item {
  border: 1px solid rgba(255, 255, 255, 0.2);
  background: rgba(255, 255, 255, 0.12);
  color: #ffffff;
  border-radius: 999px;
  padding: 4px 10px;
  font-size: 11.5px;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  cursor: pointer;
}

.vd-btn-wave:disabled {
  opacity: 0.72;
  cursor: not-allowed;
  filter: saturate(0.45);
  box-shadow: none;
}

.vd-wave-pick-item:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.vd-pick-qty {
  font-size: 10.5px;
  color: #93c5fd;
}

.vd-btn-wave,
.vd-btn-livechat {
  border: none;
  border-radius: 10px;
  padding: 8px 8px;
  font-size: 12.5px;
  font-weight: 700;
  color: #ffffff;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  cursor: pointer;
  transition: transform 0.12s ease, filter 0.15s ease;
  white-space: nowrap;
}

.vd-btn-wave {
  background: linear-gradient(135deg, #2563eb 0%, #0d47a1 100%);
  box-shadow: 0 4px 12px rgba(31, 95, 214, 0.4);
}

.vd-btn-livechat {
  background: linear-gradient(135deg, #52b737 0%, #3a8d28 100%);
  box-shadow: 0 4px 12px rgba(58, 125, 68, 0.4);
}

.vd-btn-wave:hover,
.vd-btn-livechat:hover {
  filter: brightness(1.06);
  transform: translateY(-1px);
}

.vd-banner-link {
  text-decoration: none;
  color: inherit;
}

.vd-banner-cta-row {
  display: flex;
}

.vd-banner-cta-btn {
  width: 100%;
}

.vd-load-more-wrap {
  display: flex;
  justify-content: center;
  padding: 6px 0 12px;
}

.vd-load-more-btn {
  border: none;
  cursor: pointer;
  padding: 11px 28px;
  font-size: 14px;
}

.vd-load-more-btn:disabled {
  opacity: 0.65;
  cursor: wait;
}

.vd-finder-empty {
  padding: 48px 24px;
  text-align: center;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
}

.vd-finder-empty h3 {
  margin: 0;
  font-size: 18px;
  font-weight: 700;
}

.vd-finder-empty p {
  margin: 0 0 8px;
  color: var(--vd-muted);
  font-size: 14px;
}

/* Filters Modal */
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
  max-width: 480px;
  background: #ffffff;
  border-radius: 16px;
  padding: 28px 28px 24px;
  position: relative;
  box-shadow: 0 20px 50px rgba(0, 0, 0, 0.25);
  display: flex;
  flex-direction: column;
  gap: 22px;
}

.vd-modal-close {
  position: absolute;
  top: 14px;
  right: 18px;
  background: none;
  border: none;
  font-size: 26px;
  line-height: 1;
  color: #6b7280;
  cursor: pointer;
}

.vd-filter-section {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.vd-filter-label {
  font-size: 14px;
  font-weight: 700;
  color: #1c1d21;
}

.vd-gender-row {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 10px;
}

.vd-gender-opt {
  background: #ffffff;
  border: 1px solid #e4e6eb;
  border-radius: 10px;
  padding: 11px 10px;
  font-size: 14px;
  font-weight: 500;
  color: #2b2d33;
  cursor: pointer;
}

.vd-gender-opt.active {
  background: var(--vd-orange-soft);
  border-color: var(--vd-orange);
  color: #1c1d21;
}

.vd-age-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.vd-age-val {
  font-size: 14px;
  color: #363840;
}

.vd-range-wrap {
  position: relative;
  height: 28px;
  display: flex;
  align-items: center;
}

.vd-range-rail {
  position: absolute;
  left: 0;
  right: 0;
  height: 4px;
  background: #e5e7eb;
  border-radius: 999px;
}

.vd-range-fill {
  position: absolute;
  height: 4px;
  background: var(--vd-orange);
  border-radius: 999px;
}

.vd-range-input {
  position: absolute;
  width: 100%;
  appearance: none;
  -webkit-appearance: none;
  background: transparent;
  pointer-events: none;
  margin: 0;
}

.vd-range-input::-webkit-slider-thumb {
  -webkit-appearance: none;
  pointer-events: auto;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: var(--vd-orange);
  cursor: pointer;
  border: 2px solid #ffffff;
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.25);
}

.vd-country-select {
  width: 100%;
  height: 44px;
  border: 1px solid #e4e6eb;
  border-radius: 10px;
  padding: 0 12px;
  font-size: 14px;
  color: #1c1d21;
  background: #ffffff;
}

.vd-filter-actions {
  display: flex;
  gap: 12px;
  margin-top: 4px;
}

.vd-flex-1 {
  flex: 1;
}
</style>
