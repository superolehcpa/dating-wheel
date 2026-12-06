<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { apiRequest } from '../composables/useApi'

interface VerifiedEarningsRow {
  id: string
  publicName: string
  email: string
  primaryPhotoUrl: string
  accountSource: 'direct' | 'agency'
  agencyName: string
  isFreeAccount: boolean
  revenueSharePct: number
  earnedCredits: number
  spentCredits: number
  actionsCount: number
  chatsCount: number
  mailsCount: number
  camCount: number
}

interface EarningLogRow {
  id: string
  actionType: string
  spentCredits: number
  sharePct: number
  earnedCredits: number
  sourceType: string
  agencyName: string
  description: string
  createdAt: string
  profile: { id: string; publicName: string; accountSource: string; agencyName: string }
  payer: { id: string; publicName: string }
}

const loading = ref(true)
const sourceFilter = ref<'all' | 'agency' | 'direct'>('all')
const kpis = ref({
  totalVerified: 0,
  totalEarnedCredits: 0,
  totalSpentCredits: 0,
  agencyEarnedCredits: 0,
  directEarnedCredits: 0,
  agencyCount: 0,
  directCount: 0,
  freeAccountsCount: 0,
  totalActions: 0,
})
const profiles = ref<VerifiedEarningsRow[]>([])
const recentLogs = ref<EarningLogRow[]>([])

function formatUsdFromCredits(cr: number) {
  return `$${(cr * 0.1).toFixed(2)}`
}

async function loadEarnings() {
  loading.value = true
  try {
    const res = await apiRequest<{
      success: boolean
      kpis: typeof kpis.value
      profiles: VerifiedEarningsRow[]
      recentLogs: EarningLogRow[]
    }>(`/admin/velvet/earnings?source=${sourceFilter.value}`)
    if (res.success) {
      kpis.value = res.kpis
      profiles.value = res.profiles
      recentLogs.value = res.recentLogs
    }
  } finally {
    loading.value = false
  }
}

async function toggleFreeMode(p: VerifiedEarningsRow) {
  const next = !p.isFreeAccount
  await apiRequest(`/admin/velvet/profiles/${p.id}/settings`, {
    method: 'PATCH',
    body: { isFreeAccount: next },
  })
  p.isFreeAccount = next
  await loadEarnings()
}

async function updateSharePct(p: VerifiedEarningsRow, rawVal: string) {
  const pct = Math.max(0, Math.min(100, Number(rawVal) || 0))
  await apiRequest(`/admin/velvet/profiles/${p.id}/settings`, {
    method: 'PATCH',
    body: { revenueSharePct: pct },
  })
  p.revenueSharePct = pct
}

async function switchSource(p: VerifiedEarningsRow, source: 'direct' | 'agency') {
  const agencyName = source === 'agency' ? p.agencyName || 'Venus Agency' : ''
  await apiRequest(`/admin/velvet/profiles/${p.id}/settings`, {
    method: 'PATCH',
    body: { accountSource: source, agencyName },
  })
  p.accountSource = source
  p.agencyName = agencyName
  await loadEarnings()
}

onMounted(() => loadEarnings())
</script>

<template>
  <div>
    <div class="d-flex justify-content-between align-items-center mb-3 gap-2 flex-wrap">
      <div>
        <h2 class="mb-1">Статистика верифицированных анкет и заработка</h2>
        <div class="text-muted small">
          Учёт дохода моделей: от агентства и напрямую, переключение платного и бесплатного режимов
        </div>
      </div>

      <div class="btn-group">
        <button
          type="button"
          class="btn btn-sm"
          :class="sourceFilter === 'all' ? 'btn-primary' : 'btn-outline-primary'"
          @click="sourceFilter = 'all'; loadEarnings()"
        >
          Все вериф.
        </button>
        <button
          type="button"
          class="btn btn-sm"
          :class="sourceFilter === 'agency' ? 'btn-primary' : 'btn-outline-primary'"
          @click="sourceFilter = 'agency'; loadEarnings()"
        >
          От агентства
        </button>
        <button
          type="button"
          class="btn btn-sm"
          :class="sourceFilter === 'direct' ? 'btn-primary' : 'btn-outline-primary'"
          @click="sourceFilter = 'direct'; loadEarnings()"
        >
          Напрямую
        </button>
      </div>
    </div>

    <!-- KPI Cards -->
    <div class="row g-3 mb-4">
      <div class="col-md-3">
        <div class="card kpi-card h-100">
          <div class="card-body">
            <div class="text-muted small">Всего заработок анкет</div>
            <div class="kpi-value text-success">{{ kpis.totalEarnedCredits }} cr</div>
            <div class="small text-muted">≈ {{ formatUsdFromCredits(kpis.totalEarnedCredits) }} (из {{ kpis.totalSpentCredits }} cr оборота)</div>
          </div>
        </div>
      </div>
      <div class="col-md-3">
        <div class="card kpi-card h-100">
          <div class="card-body">
            <div class="text-muted small">От агентства ({{ kpis.agencyCount }})</div>
            <div class="kpi-value text-primary">{{ kpis.agencyEarnedCredits }} cr</div>
            <div class="small text-muted">≈ {{ formatUsdFromCredits(kpis.agencyEarnedCredits) }}</div>
          </div>
        </div>
      </div>
      <div class="col-md-3">
        <div class="card kpi-card h-100">
          <div class="card-body">
            <div class="text-muted small">Напрямую ({{ kpis.directCount }})</div>
            <div class="kpi-value text-warning">{{ kpis.directEarnedCredits }} cr</div>
            <div class="small text-muted">≈ {{ formatUsdFromCredits(kpis.directEarnedCredits) }}</div>
          </div>
        </div>
      </div>
      <div class="col-md-3">
        <div class="card kpi-card h-100">
          <div class="card-body">
            <div class="text-muted small">Бесплатных аккаунтов / Событий</div>
            <div class="kpi-value">{{ kpis.freeAccountsCount }} / {{ kpis.totalActions }}</div>
            <div class="small text-muted">Вериф. анкет: {{ kpis.totalVerified }}</div>
          </div>
        </div>
      </div>
    </div>

    <!-- Verified Profiles Earnings Table -->
    <div class="card mb-4">
      <div class="card-body table-responsive">
        <h5 class="mb-3">Доход по каждой верифицированной анкете</h5>
        <table class="table table-hover align-middle">
          <thead>
            <tr>
              <th>Анкета</th>
              <th>Источник</th>
              <th>Тариф аккаунта</th>
              <th>Ставка %</th>
              <th>Активность (Чаты / Письма / Cam)</th>
              <th>Оборот (потрачено)</th>
              <th>Заработок анкеты</th>
            </tr>
          </thead>
          <tbody>
            <tr v-if="loading">
              <td colspan="7" class="text-center py-4 text-muted">Загрузка статистики...</td>
            </tr>
            <tr v-else-if="profiles.length === 0">
              <td colspan="7" class="text-center py-4 text-muted">Нет верифицированных анкет в этом фильтре</td>
            </tr>
            <tr v-for="p in profiles" :key="p.id">
              <td>
                <div class="d-flex align-items-center gap-2">
                  <img
                    v-if="p.primaryPhotoUrl"
                    :src="p.primaryPhotoUrl"
                    alt=""
                    style="width: 36px; height: 36px; border-radius: 50%; object-fit: cover"
                  />
                  <div>
                    <strong>{{ p.publicName }}</strong>
                    <div class="small text-muted">{{ p.email }}</div>
                  </div>
                </div>
              </td>
              <td>
                <div class="d-flex align-items-center gap-1">
                  <select
                    :value="p.accountSource"
                    class="form-select form-select-sm"
                    style="width: 122px"
                    @change="switchSource(p, ($event.target as HTMLSelectElement).value as any)"
                  >
                    <option value="direct">Напрямую</option>
                    <option value="agency">Агентство</option>
                  </select>
                </div>
                <div v-if="p.accountSource === 'agency'" class="small text-primary mt-1">
                  {{ p.agencyName || 'Agency' }}
                </div>
              </td>
              <td>
                <button
                  type="button"
                  class="btn btn-sm"
                  :class="p.isFreeAccount ? 'btn-success' : 'btn-outline-dark'"
                  @click="toggleFreeMode(p)"
                >
                  {{ p.isFreeAccount ? 'Бесплатно (0 cr)' : 'Платно (по тарифам)' }}
                </button>
              </td>
              <td style="width: 100px">
                <div class="input-group input-group-sm">
                  <input
                    :value="p.revenueSharePct"
                    type="number"
                    min="0"
                    max="100"
                    class="form-control"
                    @change="updateSharePct(p, ($event.target as HTMLInputElement).value)"
                  />
                  <span class="input-group-text">%</span>
                </div>
              </td>
              <td class="small">
                {{ p.chatsCount }} / {{ p.mailsCount }} / {{ p.camCount }}
              </td>
              <td class="small fw-semibold">{{ p.spentCredits }} cr</td>
              <td>
                <span class="badge bg-success fs-6">{{ p.earnedCredits }} cr</span>
                <div class="small text-muted">≈ {{ formatUsdFromCredits(p.earnedCredits) }}</div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <!-- Recent Earning Transactions -->
    <div class="card">
      <div class="card-body table-responsive">
        <h5 class="mb-3">История начислений по анкетам</h5>
        <table class="table table-sm align-middle">
          <thead>
            <tr>
              <th>Дата</th>
              <th>Вериф. анкета</th>
              <th>Источник</th>
              <th>Клиент</th>
              <th>Действие</th>
              <th>Списано</th>
              <th>Заработок анкеты</th>
            </tr>
          </thead>
          <tbody>
            <tr v-if="recentLogs.length === 0">
              <td colspan="7" class="text-center text-muted py-3">Пока нет платных списаний по верифицированным анкетам</td>
            </tr>
            <tr v-for="log in recentLogs" :key="log.id">
              <td class="small text-muted">{{ new Date(log.createdAt).toLocaleString() }}</td>
              <td class="fw-semibold">{{ log.profile.publicName }}</td>
              <td class="small">
                <span class="badge" :class="log.sourceType === 'agency' ? 'bg-primary' : 'bg-secondary'">
                  {{ log.sourceType === 'agency' ? log.agencyName || 'Agency' : 'Direct' }}
                </span>
              </td>
              <td class="small">{{ log.payer.publicName }}</td>
              <td class="small">
                <code>{{ log.actionType }}</code> · {{ log.description }}
              </td>
              <td class="small">{{ log.spentCredits }} cr</td>
              <td class="fw-bold text-success">+{{ log.earnedCredits }} cr ({{ log.sharePct }}%)</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  </div>
</template>
