<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { api } from '@/lib/api'
import { useVelvetStore } from '../stores/velvetStore'

interface BreakdownBucket {
  count: number
  earnedCredits: number
  spentCredits: number
}

interface DayPoint {
  date: string
  label: string
  earnedCredits: number
  actionsCount: number
}

interface EarningLog {
  id: string
  actionType: string
  spentCredits: number
  sharePct: number
  earnedCredits: number
  description: string
  createdAt: string
  payer: {
    id: string
    publicName: string
    primaryPhotoUrl: string
  }
}

interface ModelStatsResponse {
  success: boolean
  profile: {
    id: string
    publicName: string
    cityName: string
    country: string
    primaryPhotoUrl: string
    isVerified: boolean
    isFreeAccount: boolean
    accountSource: string
    agencyName: string
    revenueSharePct: number
    earnedCredits: number
  }
  summary: {
    earnedCredits: number
    estimatedUsd: number
    totalSpentCredits: number
    totalActions: number
    revenueSharePct: number
    likesReceived: number
    favoritesReceived: number
    activeChats: number
  }
  breakdown: {
    chats: BreakdownBucket
    camshare: BreakdownBucket
    mails: BreakdownBucket
    other: BreakdownBucket
  }
  dailySeries: DayPoint[]
  recentLogs: EarningLog[]
}

const store = useVelvetStore()
const loading = ref(true)
const stats = ref<ModelStatsResponse | null>(null)

const maxDayEarned = computed(() => {
  const vals = stats.value?.dailySeries.map((d) => d.earnedCredits) ?? [0]
  return Math.max(10, ...vals)
})

function barHeightPct(val: number): number {
  if (val <= 0) return 6
  return Math.max(12, Math.round((val / maxDayEarned.value) * 100))
}

function formatActionLabel(type: string) {
  if (type === 'camshare') return 'Cam Live'
  if (type.startsWith('chat')) return 'Live Chat'
  if (type.startsWith('mail')) return 'Mail'
  return 'Media'
}

function actionClass(type: string) {
  if (type === 'camshare') return 'is-blue'
  if (type.startsWith('chat')) return 'is-green'
  if (type.startsWith('mail')) return 'is-pink'
  return 'is-orange'
}

async function loadStats() {
  loading.value = true
  try {
    const { data } = await api.get<ModelStatsResponse>('/finder/my-stats')
    if (data.success) stats.value = data
  } finally {
    loading.value = false
  }
}

onMounted(() => loadStats())
</script>

<template>
  <div class="vd-stats-page">
    <div v-if="loading" class="vd-card vd-stats-loading">
      Loading your model statistics...
    </div>

    <template v-else-if="stats">
      <!-- Hero Banner -->
      <section class="vd-stats-hero">
        <div class="vd-hero-left">
          <div class="vd-hero-avatar-wrap">
            <img
              v-if="stats.profile.primaryPhotoUrl"
              :src="stats.profile.primaryPhotoUrl"
              :alt="stats.profile.publicName"
              class="vd-hero-avatar"
            />
            <div v-else class="vd-hero-avatar vd-avatar-fallback">
              {{ stats.profile.publicName.slice(0, 1).toUpperCase() }}
            </div>
            <span v-if="stats.profile.isVerified" class="vd-hero-shield" title="Verified Profile">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none">
                <path d="m7 12.2 3.2 3.2 6.8-6.8" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" />
              </svg>
            </span>
          </div>

          <div class="vd-hero-meta">
            <div class="vd-hero-eyebrow">PERSONAL MODEL ANALYTICS</div>
            <h1>{{ stats.profile.publicName }}</h1>
            <div class="vd-hero-pills">
              <span class="vd-pill is-verified">
                {{ stats.profile.accountSource === 'agency' ? `🏢 ${stats.profile.agencyName || 'Agency Model'}` : '✦ Direct Verified' }}
              </span>
              <span class="vd-pill is-share">Share: {{ stats.summary.revenueSharePct }}%</span>
              <span v-if="stats.profile.isFreeAccount" class="vd-pill is-free">∞ Free Mode Active</span>
              <span v-if="store.isAgency" class="vd-pill is-agency">
                <RouterLink to="/agency">Open Agency Cabinet ›</RouterLink>
              </span>
            </div>
          </div>
        </div>

        <div class="vd-hero-balance-box">
          <div class="vd-bal-label">Total Earned Credits</div>
          <div class="vd-bal-number">+{{ stats.summary.earnedCredits }} <span>cr</span></div>
          <div class="vd-bal-sub">
            Est. value ≈ ${{ stats.summary.estimatedUsd.toFixed(2) }} · From {{ stats.summary.totalActions }} paid interactions
          </div>
        </div>
      </section>

      <!-- KPI Cards -->
      <section class="vd-stats-kpis">
        <div class="vd-card vd-kpi-tile">
          <div class="vd-kpi-head">
            <span class="vd-kpi-dot is-blue" />
            <span>Cam Live Earnings</span>
          </div>
          <div class="vd-kpi-val">+{{ stats.breakdown.camshare.earnedCredits }} cr</div>
          <div class="vd-kpi-meta">{{ stats.breakdown.camshare.count }} sessions · {{ stats.breakdown.camshare.spentCredits }} cr spent by guests</div>
        </div>

        <div class="vd-card vd-kpi-tile">
          <div class="vd-kpi-head">
            <span class="vd-kpi-dot is-green" />
            <span>Live Chat Earnings</span>
          </div>
          <div class="vd-kpi-val">+{{ stats.breakdown.chats.earnedCredits }} cr</div>
          <div class="vd-kpi-meta">{{ stats.breakdown.chats.count }} paid chats · {{ stats.breakdown.chats.spentCredits }} cr spent</div>
        </div>

        <div class="vd-card vd-kpi-tile">
          <div class="vd-kpi-head">
            <span class="vd-kpi-dot is-pink" />
            <span>Mails &amp; Letters</span>
          </div>
          <div class="vd-kpi-val">+{{ stats.breakdown.mails.earnedCredits }} cr</div>
          <div class="vd-kpi-meta">{{ stats.breakdown.mails.count }} letters unlocked · {{ stats.breakdown.mails.spentCredits }} cr spent</div>
        </div>

        <div class="vd-card vd-kpi-tile">
          <div class="vd-kpi-head">
            <span class="vd-kpi-dot is-orange" />
            <span>Audience &amp; Reach</span>
          </div>
          <div class="vd-kpi-val">{{ stats.summary.likesReceived + stats.summary.favoritesReceived }} fans</div>
          <div class="vd-kpi-meta">
            {{ stats.summary.likesReceived }} likes · {{ stats.summary.favoritesReceived }} favorites · {{ stats.summary.activeChats }} active chats
          </div>
        </div>
      </section>

      <!-- 7-Day Chart + Breakdown -->
      <div class="vd-stats-grid">
        <section class="vd-card vd-chart-card">
          <div class="vd-sec-head">
            <div>
              <h2>7-Day Earnings Trend</h2>
              <p>Credits earned daily from paid guest activity</p>
            </div>
            <button type="button" class="vd-refresh-btn" @click="loadStats">Refresh</button>
          </div>

          <div class="vd-bars-wrap">
            <div v-for="d in stats.dailySeries" :key="d.date" class="vd-bar-col">
              <div class="vd-bar-val">{{ d.earnedCredits > 0 ? `+${d.earnedCredits}` : '0' }}</div>
              <div class="vd-bar-track">
                <div
                  class="vd-bar-fill"
                  :class="{ 'is-zero': d.earnedCredits === 0 }"
                  :style="{ height: `${barHeightPct(d.earnedCredits)}%` }"
                  :title="`${d.date}: +${d.earnedCredits} cr (${d.actionsCount} actions)`"
                />
              </div>
              <div class="vd-bar-lbl">{{ d.label }}</div>
            </div>
          </div>
        </section>

        <section class="vd-card vd-activity-card">
          <div class="vd-sec-head">
            <div>
              <h2>Recent Client Earnings</h2>
              <p>Live ledger of paid interactions on your profile</p>
            </div>
          </div>

          <div v-if="stats.recentLogs.length === 0" class="vd-empty-logs">
            No paid interactions recorded yet. When guests chat, unlock letters, or join your CamRoom, your share appears here automatically.
          </div>

          <div v-else class="vd-logs-list">
            <div v-for="log in stats.recentLogs" :key="log.id" class="vd-log-row">
              <div class="vd-log-left">
                <img
                  v-if="log.payer.primaryPhotoUrl"
                  :src="log.payer.primaryPhotoUrl"
                  :alt="log.payer.publicName"
                  class="vd-log-avatar"
                />
                <div v-else class="vd-log-avatar vd-avatar-fallback">
                  {{ log.payer.publicName.slice(0, 1).toUpperCase() }}
                </div>
                <div>
                  <div class="vd-log-title">
                    <strong>{{ log.payer.publicName }}</strong>
                    <span class="vd-act-pill" :class="actionClass(log.actionType)">
                      {{ formatActionLabel(log.actionType) }}
                    </span>
                  </div>
                  <div class="vd-log-sub">
                    {{ log.description }} · {{ new Date(log.createdAt).toLocaleString() }}
                  </div>
                </div>
              </div>

              <div class="vd-log-right">
                <div class="vd-log-earned">+{{ log.earnedCredits }} cr</div>
                <div class="vd-log-spent">{{ log.spentCredits }} cr × {{ log.sharePct }}%</div>
              </div>
            </div>
          </div>
        </section>
      </div>
    </template>
  </div>
</template>

<style scoped>
.vd-stats-page {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.vd-stats-loading {
  padding: 48px;
  text-align: center;
  color: var(--vd-muted);
  font-weight: 600;
}

.vd-stats-hero {
  border-radius: 22px;
  padding: 24px 26px;
  background: linear-gradient(125deg, #15325c 0%, #224b8f 54%, #ff6b35 128%);
  color: #ffffff;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20px;
  flex-wrap: wrap;
  box-shadow: 0 18px 40px rgba(21, 50, 92, 0.22);
}

.vd-hero-left {
  display: flex;
  align-items: center;
  gap: 18px;
}

.vd-hero-avatar-wrap {
  position: relative;
  width: 78px;
  height: 78px;
  flex-shrink: 0;
}

.vd-hero-avatar {
  width: 78px;
  height: 78px;
  border-radius: 22px;
  object-fit: cover;
  border: 2px solid rgba(255, 255, 255, 0.72);
  box-shadow: 0 8px 20px rgba(0, 0, 0, 0.2);
}

.vd-avatar-fallback {
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(255, 255, 255, 0.22);
  color: #ffffff;
  font-size: 26px;
  font-weight: 800;
}

.vd-hero-shield {
  position: absolute;
  right: -6px;
  bottom: -6px;
  width: 26px;
  height: 26px;
  border-radius: 9px;
  background: #2563eb;
  border: 2px solid #ffffff;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.vd-hero-eyebrow {
  font-size: 11px;
  font-weight: 800;
  letter-spacing: 0.1em;
  opacity: 0.78;
}

.vd-hero-meta h1 {
  margin: 2px 0 8px;
  font-size: 26px;
  font-weight: 800;
}

.vd-hero-pills {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

.vd-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 12px;
  font-weight: 700;
  padding: 4px 10px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.16);
  border: 1px solid rgba(255, 255, 255, 0.24);
}

.vd-pill.is-free {
  background: rgba(16, 185, 129, 0.28);
  border-color: rgba(110, 231, 183, 0.5);
}

.vd-pill.is-agency a {
  color: #ffffff;
  text-decoration: none;
}

.vd-hero-balance-box {
  background: rgba(255, 255, 255, 0.14);
  backdrop-filter: blur(12px);
  border: 1px solid rgba(255, 255, 255, 0.25);
  border-radius: 18px;
  padding: 14px 20px;
  min-width: 230px;
}

.vd-bal-label {
  font-size: 12px;
  font-weight: 600;
  opacity: 0.88;
}

.vd-bal-number {
  font-size: 32px;
  font-weight: 800;
  line-height: 1.15;
  margin: 4px 0;
}

.vd-bal-number span {
  font-size: 16px;
  font-weight: 700;
}

.vd-bal-sub {
  font-size: 12px;
  opacity: 0.86;
}

.vd-stats-kpis {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
}

@media (max-width: 960px) {
  .vd-stats-kpis {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 540px) {
  .vd-stats-kpis {
    grid-template-columns: 1fr;
  }
}

.vd-kpi-tile {
  padding: 16px 18px;
}

.vd-kpi-head {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  font-weight: 600;
  color: var(--vd-muted);
}

.vd-kpi-dot {
  width: 9px;
  height: 9px;
  border-radius: 50%;
}

.vd-kpi-dot.is-blue { background: var(--vd-electric-blue); }
.vd-kpi-dot.is-green { background: var(--vd-meadow-green); }
.vd-kpi-dot.is-pink { background: var(--vd-pop-pink); }
.vd-kpi-dot.is-orange { background: var(--vd-orange); }

.vd-kpi-val {
  font-size: 24px;
  font-weight: 800;
  color: var(--vd-luminous-blue);
  margin: 6px 0 4px;
}

.vd-kpi-meta {
  font-size: 12px;
  color: var(--vd-muted);
}

.vd-stats-grid {
  display: grid;
  grid-template-columns: 1fr 1.2fr;
  gap: 14px;
}

@media (max-width: 920px) {
  .vd-stats-grid {
    grid-template-columns: 1fr;
  }
}

.vd-chart-card,
.vd-activity-card {
  padding: 20px;
}

.vd-sec-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 16px;
}

.vd-sec-head h2 {
  font-size: 17px;
  font-weight: 700;
  margin: 0;
  color: var(--vd-luminous-blue);
}

.vd-sec-head p {
  font-size: 12.5px;
  color: var(--vd-muted);
  margin: 2px 0 0;
}

.vd-refresh-btn {
  border: 1px solid rgba(21, 50, 92, 0.14);
  background: #ffffff;
  color: var(--vd-luminous-blue);
  font-size: 12.5px;
  font-weight: 600;
  border-radius: 999px;
  padding: 6px 14px;
  cursor: pointer;
}

.vd-bars-wrap {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 10px;
  align-items: end;
  height: 210px;
  padding-top: 18px;
}

.vd-bar-col {
  display: flex;
  flex-direction: column;
  align-items: center;
  height: 100%;
  gap: 6px;
}

.vd-bar-val {
  font-size: 11px;
  font-weight: 700;
  color: var(--vd-luminous-blue);
}

.vd-bar-track {
  flex: 1;
  width: 100%;
  max-width: 34px;
  border-radius: 12px;
  background: rgba(21, 50, 92, 0.06);
  display: flex;
  align-items: flex-end;
  padding: 3px;
}

.vd-bar-fill {
  width: 100%;
  border-radius: 9px;
  background: linear-gradient(180deg, #ff6b35 0%, #d8315b 100%);
  transition: height 0.25s ease;
}

.vd-bar-fill.is-zero {
  background: rgba(21, 50, 92, 0.14);
}

.vd-bar-lbl {
  font-size: 11.5px;
  font-weight: 600;
  color: var(--vd-muted);
}

.vd-empty-logs {
  padding: 28px 16px;
  text-align: center;
  color: var(--vd-muted);
  font-size: 13.5px;
  background: rgba(246, 248, 253, 0.8);
  border-radius: 14px;
}

.vd-logs-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
  max-height: 330px;
  overflow-y: auto;
}

.vd-log-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 12px;
  border-radius: 14px;
  border: 1px solid rgba(21, 50, 92, 0.08);
  background: rgba(255, 255, 255, 0.78);
}

.vd-log-left {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.vd-log-avatar {
  width: 38px;
  height: 38px;
  border-radius: 12px;
  object-fit: cover;
  flex-shrink: 0;
}

.vd-log-title {
  display: flex;
  align-items: center;
  gap: 7px;
  font-size: 13.5px;
}

.vd-act-pill {
  font-size: 10.5px;
  font-weight: 700;
  padding: 2px 8px;
  border-radius: 999px;
  color: #ffffff;
}

.vd-act-pill.is-blue { background: var(--vd-electric-blue); }
.vd-act-pill.is-green { background: var(--vd-meadow-green); }
.vd-act-pill.is-pink { background: var(--vd-pop-pink); }
.vd-act-pill.is-orange { background: var(--vd-orange); }

.vd-log-sub {
  font-size: 11.5px;
  color: var(--vd-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 300px;
}

.vd-log-right {
  text-align: right;
  flex-shrink: 0;
}

.vd-log-earned {
  font-size: 14px;
  font-weight: 800;
  color: var(--vd-meadow-green);
}

.vd-log-spent {
  font-size: 11px;
  color: var(--vd-muted);
}
</style>
