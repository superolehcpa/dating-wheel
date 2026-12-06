<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue'
import { api } from '@/lib/api'
import { useVelvetStore } from '../stores/velvetStore'

interface AgencyModel {
  id: string
  publicName: string
  email: string
  age: number | null
  gender: string | null
  country: string
  cityName: string
  occupation: string
  bio: string
  primaryPhotoUrl: string
  photoCount: number
  isVerified: boolean
  isFreeAccount: boolean
  revenueSharePct: number
  earnedCredits: number
  spentCredits: number
  actionsCount: number
  isOnline: boolean
  isActive: boolean
}

interface AgencyLog {
  id: string
  actionType: string
  spentCredits: number
  sharePct: number
  earnedCredits: number
  description: string
  createdAt: string
  profile: { id: string; publicName: string }
  payer: { id: string; publicName: string }
}

const store = useVelvetStore()
const loading = ref(true)
const forbidden = ref(false)
const activeTab = ref<'models' | 'add' | 'bulk' | 'earnings'>('models')
const banner = ref('')
const errorBanner = ref('')

const agencyInfo = ref<{ ownerId: string; title: string }>({ ownerId: '', title: 'Agency Cabinet' })
const kpis = ref({
  modelsCount: 0,
  verifiedCount: 0,
  onlineCount: 0,
  freeCount: 0,
  totalEarnedCredits: 0,
  totalSpentCredits: 0,
  totalActions: 0,
  chatsCount: 0,
  camCount: 0,
  mailsCount: 0,
})
const models = ref<AgencyModel[]>([])
const recentLogs = ref<AgencyLog[]>([])

const newModel = reactive({
  publicName: '',
  email: '',
  age: 24,
  gender: 'female' as 'female' | 'male' | 'unspecified',
  country: 'Ukraine',
  cityName: 'Kyiv',
  work: 'Model',
  bio: '',
  revenueSharePct: 50,
  isFreeAccount: false,
  photoBase64: '',
})
const addingModel = ref(false)

const bulkText = ref(
  'Sofia;24;female;Czechia;Prague;Fashion Model;50;Love photography, travel and cozy cafes.\nKaterina;27;female;Poland;Krakow;Artist;55;Warm conversations and weekend city walks.'
)
const bulkBusy = ref(false)

async function loadDashboard() {
  loading.value = true
  forbidden.value = false
  try {
    const { data } = await api.get<{
      success: boolean
      agency: { ownerId: string; title: string }
      kpis: typeof kpis.value
      models: AgencyModel[]
      recentLogs: AgencyLog[]
    }>('/agency/dashboard')
    if (data.success) {
      agencyInfo.value = data.agency
      kpis.value = data.kpis
      models.value = data.models
      recentLogs.value = data.recentLogs
    }
  } catch (err: unknown) {
    const status = (err as { response?: { status?: number } })?.response?.status
    if (status === 403) forbidden.value = true
  } finally {
    loading.value = false
  }
}

function onPhotoSelected(ev: Event) {
  const input = ev.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  const reader = new FileReader()
  reader.onload = () => {
    if (typeof reader.result === 'string') newModel.photoBase64 = reader.result
  }
  reader.readAsDataURL(file)
}

async function createModel() {
  if (!newModel.publicName.trim() || addingModel.value) return
  addingModel.value = true
  banner.value = ''
  errorBanner.value = ''
  try {
    const { data } = await api.post<{ success: boolean }>('/agency/models', {
      publicName: newModel.publicName.trim(),
      email: newModel.email.trim(),
      age: Number(newModel.age),
      gender: newModel.gender,
      country: newModel.country.trim(),
      cityName: newModel.cityName.trim(),
      work: newModel.work.trim(),
      bio: newModel.bio.trim(),
      revenueSharePct: Number(newModel.revenueSharePct),
      isFreeAccount: newModel.isFreeAccount,
      photoBase64: newModel.photoBase64 || undefined,
    })
    if (data.success) {
      banner.value = `Added model "${newModel.publicName.trim()}" to ${agencyInfo.value.title}!`
      newModel.publicName = ''
      newModel.email = ''
      newModel.bio = ''
      newModel.photoBase64 = ''
      activeTab.value = 'models'
      await loadDashboard()
    }
  } catch (err: unknown) {
    const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message
    errorBanner.value = msg || 'Failed to add model'
  } finally {
    addingModel.value = false
  }
}

async function submitBulk() {
  if (!bulkText.value.trim() || bulkBusy.value) return
  const lines = bulkText.value
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)

  const profiles = lines.map((line) => {
    const [publicName = 'Model', age, gender, country, cityName, work, share, bio] = line
      .split(/[;,]/)
      .map((s) => s.trim())
    return {
      publicName: publicName || 'Model',
      age: age ? Number(age) : 25,
      gender: gender === 'male' ? 'male' : 'female',
      country: country || 'Ukraine',
      cityName: cityName || 'Kyiv',
      work: work || 'Model',
      revenueSharePct: share ? Number(share) : 50,
      bio: bio || '',
    }
  })

  bulkBusy.value = true
  banner.value = ''
  errorBanner.value = ''
  try {
    const { data } = await api.post<{
      success: boolean
      summary: { created: number; updated: number; failed: number }
    }>('/agency/models/bulk', { profiles })
    if (data.success) {
      banner.value = `Bulk import completed: created ${data.summary.created}, updated ${data.summary.updated}.`
      activeTab.value = 'models'
      await loadDashboard()
    }
  } catch (err: unknown) {
    const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message
    errorBanner.value = msg || 'Bulk import failed'
  } finally {
    bulkBusy.value = false
  }
}

async function toggleModelFree(m: AgencyModel) {
  const next = !m.isFreeAccount
  await api.patch(`/agency/models/${m.id}`, { isFreeAccount: next })
  m.isFreeAccount = next
}

async function updateModelShare(m: AgencyModel, delta: number) {
  const next = Math.max(0, Math.min(100, (m.revenueSharePct ?? 50) + delta))
  await api.patch(`/agency/models/${m.id}`, { revenueSharePct: next })
  m.revenueSharePct = next
}

async function removeModel(m: AgencyModel) {
  await api.delete(`/agency/models/${m.id}`)
  await loadDashboard()
}

onMounted(() => loadDashboard())
</script>

<template>
  <div class="vd-agency-page">
    <div v-if="loading" class="vd-card vd-agency-empty">Loading agency cabinet...</div>

    <div v-else-if="forbidden || !store.isAgency" class="vd-card vd-agency-locked">
      <div class="vd-locked-icon">🏢</div>
      <h1>Agency Cabinet Required</h1>
      <p>
        This workspace only unlocks after the main administrator marks your account as an
        <strong>Agency</strong> in the Admin Panel.
      </p>
      <div class="vd-locked-actions">
        <RouterLink to="/finder" class="vd-btn-orange">Back to Finder</RouterLink>
        <RouterLink to="/my-stats" class="vd-btn-ghost">Open Personal Model Stats</RouterLink>
      </div>
    </div>

    <template v-else>
      <!-- Header Hero -->
      <section class="vd-agency-hero">
        <div>
          <div class="vd-agency-eyebrow">PARTNER AGENCY CABINET</div>
          <h1>{{ agencyInfo.title }}</h1>
          <p>Add models, configure share &amp; free/paid mode, and track real-time credits earned by your roster.</p>
        </div>

        <div class="vd-agency-actions">
          <button type="button" class="vd-btn-orange" @click="activeTab = 'add'">+ Add Model</button>
          <button type="button" class="vd-hero-sec-btn" @click="activeTab = 'bulk'">Bulk Import</button>
        </div>
      </section>

      <div v-if="banner" class="vd-banner-ok">{{ banner }}</div>
      <div v-if="errorBanner" class="vd-banner-err">{{ errorBanner }}</div>

      <!-- KPIs -->
      <section class="vd-agency-kpis">
        <div class="vd-card vd-kpi">
          <span>Agency Models</span>
          <strong>{{ kpis.modelsCount }}</strong>
          <small>{{ kpis.onlineCount }} online · {{ kpis.freeCount }} free mode</small>
        </div>
        <div class="vd-card vd-kpi">
          <span>Agency Earned Credits</span>
          <strong class="is-green">+{{ kpis.totalEarnedCredits }} cr</strong>
          <small>from {{ kpis.totalSpentCredits }} cr spent by guests</small>
        </div>
        <div class="vd-card vd-kpi">
          <span>Paid Actions</span>
          <strong>{{ kpis.totalActions }}</strong>
          <small>{{ kpis.camCount }} cam · {{ kpis.chatsCount }} chats · {{ kpis.mailsCount }} mails</small>
        </div>
      </section>

      <!-- Tabs -->
      <div class="vd-tabs">
        <button type="button" :class="{ active: activeTab === 'models' }" @click="activeTab = 'models'">
          Models ({{ models.length }})
        </button>
        <button type="button" :class="{ active: activeTab === 'add' }" @click="activeTab = 'add'">
          + Add Model
        </button>
        <button type="button" :class="{ active: activeTab === 'bulk' }" @click="activeTab = 'bulk'">
          Bulk Import
        </button>
        <button type="button" :class="{ active: activeTab === 'earnings' }" @click="activeTab = 'earnings'">
          Earnings Feed ({{ recentLogs.length }})
        </button>
      </div>

      <!-- Models Roster -->
      <section v-if="activeTab === 'models'" class="vd-card vd-panel">
        <div v-if="models.length === 0" class="vd-agency-empty">
          Your agency has no models yet. Click <strong>+ Add Model</strong> or <strong>Bulk Import</strong> to onboard your first model.
        </div>
        <div v-else class="vd-models-table-wrap">
          <table class="vd-models-table">
            <thead>
              <tr>
                <th>Model</th>
                <th>Location</th>
                <th>Mode</th>
                <th>Rev Share</th>
                <th>Earned</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="m in models" :key="m.id">
                <td>
                  <div class="vd-m-cell">
                    <img v-if="m.primaryPhotoUrl" :src="m.primaryPhotoUrl" :alt="m.publicName" />
                    <div v-else class="vd-m-ph">{{ m.publicName.slice(0, 1).toUpperCase() }}</div>
                    <div>
                      <strong>{{ m.publicName }}<span v-if="m.age">, {{ m.age }}</span></strong>
                      <div class="vd-m-sub">{{ m.email }}</div>
                    </div>
                  </div>
                </td>
                <td>{{ [m.cityName, m.country].filter(Boolean).join(', ') || '—' }}</td>
                <td>
                  <button
                    type="button"
                    class="vd-chip-btn"
                    :class="m.isFreeAccount ? 'is-free' : 'is-paid'"
                    @click="toggleModelFree(m)"
                  >
                    {{ m.isFreeAccount ? '🎁 Free (0 cr)' : '💳 Paid' }}
                  </button>
                </td>
                <td>
                  <div class="vd-share-ctrl">
                    <button type="button" @click="updateModelShare(m, -5)">-</button>
                    <strong>{{ m.revenueSharePct }}%</strong>
                    <button type="button" @click="updateModelShare(m, 5)">+</button>
                  </div>
                </td>
                <td>
                  <span class="vd-earned-badge">+{{ m.earnedCredits }} cr</span>
                </td>
                <td>
                  <div class="vd-row-acts">
                    <RouterLink :to="`/user/${m.id}`" class="vd-mini-link">View</RouterLink>
                    <button type="button" class="vd-mini-del" @click="removeModel(m)">Delete</button>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <!-- Add Single Model Form -->
      <section v-else-if="activeTab === 'add'" class="vd-card vd-panel">
        <h2>Add New Agency Model</h2>
        <form class="vd-form-grid" @submit.prevent="createModel">
          <label>
            <span>Display Name *</span>
            <input v-model="newModel.publicName" type="text" placeholder="Elena" required />
          </label>
          <label>
            <span>Email (auto-generated if blank)</span>
            <input v-model="newModel.email" type="email" placeholder="elena.agency@velvet.local" />
          </label>
          <label>
            <span>Age</span>
            <input v-model.number="newModel.age" type="number" min="18" max="90" />
          </label>
          <label>
            <span>Country</span>
            <input v-model="newModel.country" type="text" />
          </label>
          <label>
            <span>City</span>
            <input v-model="newModel.cityName" type="text" />
          </label>
          <label>
            <span>Revenue Share (%)</span>
            <input v-model.number="newModel.revenueSharePct" type="number" min="0" max="100" />
          </label>
          <label class="vd-span-2">
            <span>Bio / About</span>
            <textarea v-model="newModel.bio" rows="3" placeholder="Friendly bio visible on profile card..." />
          </label>
          <label class="vd-span-2">
            <span>Model Photo (optional — studio portrait generated automatically if skipped)</span>
            <input type="file" accept="image/*" @change="onPhotoSelected" />
          </label>
          <label class="vd-check-row vd-span-2">
            <input v-model="newModel.isFreeAccount" type="checkbox" />
            <span>Free mode (clients message this model for 0 cr)</span>
          </label>
          <div class="vd-span-2">
            <button type="submit" class="vd-btn-orange" :disabled="addingModel">
              {{ addingModel ? 'Creating Model...' : 'Create Verified Agency Model' }}
            </button>
          </div>
        </form>
      </section>

      <!-- Bulk Import Form -->
      <section v-else-if="activeTab === 'bulk'" class="vd-card vd-panel">
        <h2>Bulk Add Agency Models</h2>
        <p class="vd-help-txt">One model per line: <code>Name;Age;Gender(female/male);Country;City;Occupation;Share%;Bio</code></p>
        <textarea v-model="bulkText" class="vd-bulk-area" rows="6" />
        <div class="mt-2">
          <button type="button" class="vd-btn-orange" :disabled="bulkBusy" @click="submitBulk">
            {{ bulkBusy ? 'Importing...' : 'Import Models into Agency' }}
          </button>
        </div>
      </section>

      <!-- Agency Earnings Feed -->
      <section v-else class="vd-card vd-panel">
        <h2>Recent Agency Earnings</h2>
        <div v-if="recentLogs.length === 0" class="vd-agency-empty">No paid client activity on your agency models yet.</div>
        <div v-else class="vd-logs-stack">
          <div v-for="l in recentLogs" :key="l.id" class="vd-log-item">
            <div>
              <strong>{{ l.profile.publicName }}</strong> earned
              <span class="vd-earned-badge">+{{ l.earnedCredits }} cr</span>
              from <strong>{{ l.payer.publicName }}</strong>
              <div class="vd-m-sub">{{ l.description }} ({{ l.spentCredits }} cr × {{ l.sharePct }}%) · {{ new Date(l.createdAt).toLocaleString() }}</div>
            </div>
          </div>
        </div>
      </section>
    </template>
  </div>
</template>

<style scoped>
.vd-agency-page {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.vd-agency-locked {
  padding: 44px 24px;
  text-align: center;
  max-width: 560px;
  margin: 0 auto;
}

.vd-locked-icon {
  font-size: 40px;
  margin-bottom: 10px;
}

.vd-locked-actions {
  display: flex;
  justify-content: center;
  gap: 10px;
  margin-top: 16px;
}

.vd-agency-hero {
  border-radius: 22px;
  padding: 24px 26px;
  background: linear-gradient(130deg, #15325c 0%, #1d4ed8 60%, #ff6b35 128%);
  color: #ffffff;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
  box-shadow: 0 18px 36px rgba(21, 50, 92, 0.2);
}

.vd-agency-eyebrow {
  font-size: 11px;
  font-weight: 800;
  letter-spacing: 0.1em;
  opacity: 0.8;
}

.vd-agency-hero h1 {
  font-size: 26px;
  font-weight: 800;
  margin: 4px 0 6px;
}

.vd-agency-hero p {
  margin: 0;
  font-size: 13.5px;
  opacity: 0.9;
}

.vd-agency-actions {
  display: flex;
  gap: 10px;
}

.vd-hero-sec-btn {
  border: 1px solid rgba(255, 255, 255, 0.45);
  background: rgba(255, 255, 255, 0.16);
  color: #ffffff;
  font-weight: 700;
  font-size: 13.5px;
  padding: 10px 18px;
  border-radius: 999px;
  cursor: pointer;
}

.vd-banner-ok {
  padding: 10px 16px;
  border-radius: 12px;
  background: #ecfdf5;
  color: #065f46;
  border: 1px solid #a7f3d0;
  font-weight: 600;
  font-size: 13.5px;
}

.vd-banner-err {
  padding: 10px 16px;
  border-radius: 12px;
  background: #fef2f2;
  color: #b91c1c;
  border: 1px solid #fecaca;
  font-weight: 600;
  font-size: 13.5px;
}

.vd-agency-kpis {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
}

@media (max-width: 720px) {
  .vd-agency-kpis {
    grid-template-columns: 1fr;
  }
}

.vd-kpi {
  padding: 16px 18px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.vd-kpi span {
  font-size: 12.5px;
  color: var(--vd-muted);
  font-weight: 600;
}

.vd-kpi strong {
  font-size: 26px;
  font-weight: 800;
  color: var(--vd-luminous-blue);
}

.vd-kpi strong.is-green {
  color: var(--vd-meadow-green);
}

.vd-kpi small {
  font-size: 12px;
  color: var(--vd-muted);
}

.vd-tabs {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

.vd-tabs button {
  border: 1px solid rgba(21, 50, 92, 0.12);
  background: rgba(255, 255, 255, 0.85);
  color: var(--vd-luminous-blue);
  font-weight: 700;
  font-size: 13px;
  padding: 8px 16px;
  border-radius: 999px;
  cursor: pointer;
}

.vd-tabs button.active {
  background: var(--vd-luminous-blue);
  color: #ffffff;
  border-color: var(--vd-luminous-blue);
}

.vd-panel {
  padding: 20px;
}

.vd-panel h2 {
  font-size: 17px;
  font-weight: 700;
  margin: 0 0 12px;
  color: var(--vd-luminous-blue);
}

.vd-agency-empty {
  padding: 28px;
  text-align: center;
  color: var(--vd-muted);
}

.vd-models-table-wrap {
  overflow-x: auto;
}

.vd-models-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 13.5px;
}

.vd-models-table th,
.vd-models-table td {
  text-align: left;
  padding: 10px 8px;
  border-bottom: 1px solid rgba(21, 50, 92, 0.08);
  vertical-align: middle;
}

.vd-m-cell {
  display: flex;
  align-items: center;
  gap: 10px;
}

.vd-m-cell img,
.vd-m-ph {
  width: 38px;
  height: 38px;
  border-radius: 11px;
  object-fit: cover;
  flex-shrink: 0;
}

.vd-m-ph {
  display: flex;
  align-items: center;
  justify-content: center;
  background: #dbeafe;
  color: var(--vd-luminous-blue);
  font-weight: 800;
}

.vd-m-sub {
  font-size: 11.5px;
  color: var(--vd-muted);
}

.vd-chip-btn {
  border: none;
  border-radius: 999px;
  padding: 4px 10px;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
}

.vd-chip-btn.is-free {
  background: #d1fae5;
  color: #065f46;
}

.vd-chip-btn.is-paid {
  background: #fff2ea;
  color: var(--vd-orange-hover);
}

.vd-share-ctrl {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.vd-share-ctrl button {
  width: 24px;
  height: 24px;
  border-radius: 8px;
  border: 1px solid rgba(21, 50, 92, 0.16);
  background: #ffffff;
  font-weight: 700;
  cursor: pointer;
}

.vd-earned-badge {
  display: inline-flex;
  padding: 3px 9px;
  border-radius: 999px;
  background: rgba(58, 125, 68, 0.12);
  color: var(--vd-meadow-green);
  font-weight: 800;
  font-size: 12px;
}

.vd-row-acts {
  display: flex;
  gap: 8px;
}

.vd-mini-link {
  font-size: 12px;
  font-weight: 700;
  color: var(--vd-electric-blue);
  text-decoration: none;
}

.vd-mini-del {
  border: none;
  background: none;
  color: #dc2626;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
}

.vd-form-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

@media (max-width: 640px) {
  .vd-form-grid {
    grid-template-columns: 1fr;
  }
}

.vd-form-grid label {
  display: flex;
  flex-direction: column;
  gap: 5px;
  font-size: 12.5px;
  font-weight: 600;
}

.vd-form-grid input[type='text'],
.vd-form-grid input[type='email'],
.vd-form-grid input[type='number'],
.vd-form-grid textarea,
.vd-bulk-area {
  width: 100%;
  border: 1px solid rgba(21, 50, 92, 0.16);
  border-radius: 10px;
  padding: 9px 11px;
  font-size: 13.5px;
}

.vd-span-2 {
  grid-column: span 2;
}

@media (max-width: 640px) {
  .vd-span-2 {
    grid-column: span 1;
  }
}

.vd-check-row {
  flex-direction: row !important;
  align-items: center;
  gap: 8px !important;
}

.vd-help-txt {
  font-size: 12.5px;
  color: var(--vd-muted);
  margin: 0 0 10px;
}

.vd-logs-stack {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.vd-log-item {
  padding: 10px 12px;
  border-radius: 12px;
  border: 1px solid rgba(21, 50, 92, 0.08);
  background: rgba(255, 255, 255, 0.72);
  font-size: 13.5px;
}
</style>
