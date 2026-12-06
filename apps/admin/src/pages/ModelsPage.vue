<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { apiRequest } from '../composables/useApi'
import {
  type AdminProfileRow,
  type AgencyOption,
  downloadCsv,
  formatRuDate,
  friendlyApiError,
} from '../composables/useAdminVelvet'

type ModelFilter = 'all' | 'verified' | 'direct' | 'agency' | 'free' | 'with_photo' | 'no_photo'

const models = ref<AdminProfileRow[]>([])
const agencies = ref<AgencyOption[]>([])
const search = ref('')
const filterMode = ref<ModelFilter>('all')
const agencyFilter = ref<string>('all')
const selectedIds = ref<string[]>([])
const loading = ref(true)
const bulkBusy = ref(false)
const assignAgencyTarget = ref<string>('')
const confirmDeleteId = ref<string | null>(null)
const actionError = ref('')
const actionSuccess = ref('')

const quickOpen = ref(false)
const quickBusy = ref(false)
const quickError = ref('')
const quickSuccess = ref('')
const quickForm = reactive({
  publicName: '',
  email: '',
  age: '25',
  gender: 'female',
  country: 'Ukraine',
  cityName: 'Kyiv',
  accountSource: 'direct' as 'direct' | 'agency',
  agencyOwnerId: '',
  revenueSharePct: 50,
  isFreeAccount: false,
  isVerified: true,
})

const settingsModal = reactive({
  open: false,
  model: null as AdminProfileRow | null,
  isVerified: true,
  accountSource: 'direct' as 'direct' | 'agency',
  agencyOwnerId: '' as string,
  agencyName: '',
  isFreeAccount: false,
  revenueSharePct: 50,
})

const filtered = computed(() => {
  const q = search.value.trim().toLowerCase()
  return models.value.filter((m) => {
    if (filterMode.value === 'verified' && !m.isVerified) return false
    if (filterMode.value === 'direct' && m.accountSource !== 'direct') return false
    if (filterMode.value === 'agency' && m.accountSource !== 'agency') return false
    if (filterMode.value === 'free' && !m.isFreeAccount) return false
    if (filterMode.value === 'with_photo' && m.photoCount === 0) return false
    if (filterMode.value === 'no_photo' && m.photoCount > 0) return false
    if (agencyFilter.value !== 'all') {
      const opt = agencies.value.find((a) => a.userId === agencyFilter.value)
      const matchesOwner = m.agencyOwnerId === agencyFilter.value
      const matchesTitle = opt && m.accountSource === 'agency' && m.agencyName === opt.agencyTitle
      if (!matchesOwner && !matchesTitle) return false
    }
    if (!q) return true
    return (
      m.publicName.toLowerCase().includes(q) ||
      (m.email || '').toLowerCase().includes(q) ||
      (m.cityName || '').toLowerCase().includes(q) ||
      (m.agencyName || '').toLowerCase().includes(q)
    )
  })
})

const stats = computed(() => ({
  total: models.value.length,
  direct: models.value.filter((m) => m.accountSource !== 'agency').length,
  agency: models.value.filter((m) => m.accountSource === 'agency').length,
  earned: models.value.reduce((s, m) => s + (m.earnedCredits || 0), 0),
}))

const allSelected = computed(
  () => filtered.value.length > 0 && filtered.value.every((m) => selectedIds.value.includes(m.id))
)

function toggleSelectAll() {
  if (allSelected.value) {
    const visible = new Set(filtered.value.map((m) => m.id))
    selectedIds.value = selectedIds.value.filter((id) => !visible.has(id))
  } else {
    const next = new Set(selectedIds.value)
    filtered.value.forEach((m) => next.add(m.id))
    selectedIds.value = Array.from(next)
  }
}

function toggleOne(id: string) {
  selectedIds.value = selectedIds.value.includes(id)
    ? selectedIds.value.filter((x) => x !== id)
    : [...selectedIds.value, id]
}

async function loadModels() {
  loading.value = true
  try {
    const res = await apiRequest<{
      success: boolean
      models: AdminProfileRow[]
      agencies: AgencyOption[]
    }>('/admin/velvet/models')
    if (res.success) {
      models.value = res.models
      agencies.value = res.agencies
    }
  } finally {
    loading.value = false
  }
}

async function toggleVerified(m: AdminProfileRow) {
  const next = !m.isVerified
  await apiRequest(`/admin/velvet/profiles/${m.id}/verify`, {
    method: 'PATCH',
    body: { isVerified: next },
  })
  m.isVerified = next
}

async function toggleFreeMode(m: AdminProfileRow) {
  const next = !m.isFreeAccount
  await apiRequest(`/admin/velvet/profiles/${m.id}/settings`, {
    method: 'PATCH',
    body: { isFreeAccount: next },
  })
  m.isFreeAccount = next
}

function openSettingsModal(m: AdminProfileRow) {
  settingsModal.model = m
  settingsModal.isVerified = m.isVerified
  settingsModal.accountSource = m.accountSource || 'direct'
  settingsModal.agencyOwnerId = m.agencyOwnerId || ''
  settingsModal.agencyName = m.agencyName || ''
  settingsModal.isFreeAccount = m.isFreeAccount
  settingsModal.revenueSharePct = m.revenueSharePct ?? 50
  settingsModal.open = true
}

async function submitSettings() {
  if (!settingsModal.model) return
  const selectedAg = agencies.value.find((a) => a.userId === settingsModal.agencyOwnerId)
  const resolvedName =
    settingsModal.accountSource === 'agency'
      ? selectedAg?.agencyTitle || settingsModal.agencyName.trim() || 'Partner Agency'
      : ''

  const res = await apiRequest<{ success: boolean; profile: Partial<AdminProfileRow> }>(
    `/admin/velvet/profiles/${settingsModal.model.id}/settings`,
    {
      method: 'PATCH',
      body: {
        isVerified: settingsModal.isVerified,
        accountSource: settingsModal.accountSource,
        agencyOwnerId: settingsModal.accountSource === 'agency' ? (settingsModal.agencyOwnerId || null) : null,
        agencyName: resolvedName,
        isFreeAccount: settingsModal.isFreeAccount,
        revenueSharePct: Number(settingsModal.revenueSharePct),
      },
    }
  )
  if (res.success) {
    Object.assign(settingsModal.model, res.profile)
    settingsModal.open = false
  }
}

async function createModel() {
  quickError.value = ''
  quickSuccess.value = ''
  if (!quickForm.publicName.trim()) {
    quickError.value = 'Укажите имя анкеты.'
    return
  }
  const email =
    quickForm.email.trim() ||
    `${quickForm.publicName.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'model'}-${Date.now().toString(36)}@velvet.local`
  const ag = agencies.value.find((a) => a.userId === quickForm.agencyOwnerId)

  quickBusy.value = true
  try {
    const res = await apiRequest<{ success: boolean; profile: AdminProfileRow }>(
      '/admin/velvet/profiles/quick-create',
      {
        method: 'POST',
        body: {
          email,
          publicName: quickForm.publicName.trim(),
          profileKind: 'model',
          age: quickForm.age ? Number(quickForm.age) : 25,
          gender: quickForm.gender,
          country: quickForm.country.trim(),
          cityName: quickForm.cityName.trim(),
          isVerified: quickForm.isVerified,
          accountSource: quickForm.accountSource,
          agencyOwnerId: quickForm.accountSource === 'agency' ? (quickForm.agencyOwnerId || null) : null,
          agencyName: quickForm.accountSource === 'agency' ? (ag?.agencyTitle || 'Partner Agency') : '',
          revenueSharePct: Number(quickForm.revenueSharePct),
          isFreeAccount: quickForm.isFreeAccount,
        },
      }
    )
    if (res.success) {
      models.value.unshift(res.profile)
      quickSuccess.value = `Анкета модели «${res.profile.publicName}» добавлена.`
      quickForm.publicName = ''
      quickForm.email = ''
    }
  } catch (err) {
    quickError.value = friendlyApiError(err, 'Не удалось добавить модель.')
  } finally {
    quickBusy.value = false
  }
}

async function bulkVerify(isVerified: boolean) {
  if (selectedIds.value.length === 0 || bulkBusy.value) return
  bulkBusy.value = true
  try {
    await apiRequest('/admin/velvet/profiles/bulk-verify', {
      method: 'PATCH',
      body: { ids: selectedIds.value, isVerified },
    })
    const set = new Set(selectedIds.value)
    models.value.forEach((m) => {
      if (set.has(m.id)) m.isVerified = isVerified
    })
    selectedIds.value = []
  } finally {
    bulkBusy.value = false
  }
}

async function bulkAssignAgency() {
  if (selectedIds.value.length === 0 || !assignAgencyTarget.value || bulkBusy.value) return
  bulkBusy.value = true
  try {
    const isDirect = assignAgencyTarget.value === '__direct__'
    await apiRequest('/admin/velvet/profiles/bulk-assign-agency', {
      method: 'PATCH',
      body: {
        ids: selectedIds.value,
        accountSource: isDirect ? 'direct' : 'agency',
        agencyOwnerId: isDirect ? null : assignAgencyTarget.value,
      },
    })
    selectedIds.value = []
    assignAgencyTarget.value = ''
    await loadModels()
  } finally {
    bulkBusy.value = false
  }
}

async function executeDelete(ids: string[]) {
  if (ids.length === 0 || bulkBusy.value) return
  bulkBusy.value = true
  actionError.value = ''
  actionSuccess.value = ''
  try {
    const res = await apiRequest<{ success: boolean; deleted?: number; skippedProtected?: number }>(
      '/admin/velvet/profiles/bulk-delete',
      {
        method: 'POST',
        body: { ids },
      }
    )
    selectedIds.value = selectedIds.value.filter((id) => !ids.includes(id))
    confirmDeleteId.value = null
    await loadModels()
    const count = res.deleted ?? 0
    if (count > 0) {
      actionSuccess.value = `Удалено анкет: ${count}${res.skippedProtected ? ` (системный аккаунт защищён: ${res.skippedProtected})` : ''}.`
    } else if (res.skippedProtected) {
      actionError.value = 'Системный аккаунт me@example.org защищён от удаления.'
    }
  } catch (err) {
    actionError.value = friendlyApiError(err, 'Не удалось удалить выбранные анкеты.')
  } finally {
    bulkBusy.value = false
  }
}

async function bulkDelete() {
  await executeDelete(selectedIds.value)
}

async function handleRowDelete(m: AdminProfileRow) {
  if (confirmDeleteId.value !== m.id) {
    confirmDeleteId.value = m.id
    return
  }
  await executeDelete([m.id])
}

async function moveToClients(m: AdminProfileRow) {
  await apiRequest(`/admin/velvet/profiles/${m.id}/settings`, {
    method: 'PATCH',
    body: { profileKind: 'client', accountSource: 'direct', agencyOwnerId: null, agencyName: '' },
  })
  models.value = models.value.filter((x) => x.id !== m.id)
}

function handleExport() {
  downloadCsv(
    `models_catalog_${new Date().toISOString().slice(0, 10)}.csv`,
    ['ID', 'Модель', 'Возраст', 'Город', 'Страна', 'Источник', 'Агентство', 'Доля%', 'Заработано cr', 'Бесплатная', 'Создана'],
    filtered.value.map((m) => [
      m.id,
      m.publicName,
      m.age ?? '',
      m.cityName,
      m.country,
      m.accountSource,
      m.agencyName || 'Напрямую',
      m.revenueSharePct,
      m.earnedCredits,
      m.isFreeAccount ? 'Да' : 'Нет',
      formatRuDate(m.createdAt),
    ])
  )
}

onMounted(() => loadModels())
</script>

<template>
  <div>
    <div class="d-flex justify-content-between align-items-center mb-3 gap-2 flex-wrap">
      <div>
        <h2 class="mb-0">Анкеты (Модели) ({{ filtered.length }})</h2>
        <div class="text-muted small">
          Витрина моделей на сайте: прямые и от агентств, управление верификацией, бесплатным режимом и долей заработка
        </div>
      </div>

      <div class="d-flex gap-2 flex-wrap">
        <button type="button" class="btn btn-sm btn-primary" @click="quickOpen = !quickOpen">
          {{ quickOpen ? 'Скрыть форму' : '+ Добавить модель' }}
        </button>
        <router-link to="/import" class="btn btn-sm btn-outline-primary">
          Массовый импорт
        </router-link>
        <button type="button" class="btn btn-sm btn-outline-secondary" @click="handleExport">
          Экспорт CSV
        </button>
      </div>
    </div>

    <div class="row g-2 mb-3">
      <div class="col-6 col-md-3">
        <div class="card p-3">
          <div class="text-muted small">Всего анкет (моделей)</div>
          <div class="fs-4 fw-bold">{{ stats.total }}</div>
        </div>
      </div>
      <div class="col-6 col-md-3">
        <div class="card p-3">
          <div class="text-muted small">Прямые модели</div>
          <div class="fs-4 fw-bold text-primary">{{ stats.direct }}</div>
        </div>
      </div>
      <div class="col-6 col-md-3">
        <div class="card p-3">
          <div class="text-muted small">Модели агентств</div>
          <div class="fs-4 fw-bold text-info">{{ stats.agency }}</div>
        </div>
      </div>
      <div class="col-6 col-md-3">
        <div class="card p-3">
          <div class="text-muted small">Суммарный заработок</div>
          <div class="fs-4 fw-bold text-success">+{{ stats.earned }} cr</div>
        </div>
      </div>
    </div>

    <div v-if="actionError" class="alert alert-danger py-2 d-flex justify-content-between align-items-center">
      <span>{{ actionError }}</span>
      <button type="button" class="btn-close" @click="actionError = ''" />
    </div>
    <div v-if="actionSuccess" class="alert alert-success py-2 d-flex justify-content-between align-items-center">
      <span>{{ actionSuccess }}</span>
      <button type="button" class="btn-close" @click="actionSuccess = ''" />
    </div>

    <div v-if="quickOpen" class="card mb-3 p-3 bg-light border-primary-subtle">
      <h6 class="mb-2 fw-bold">Добавить новую анкету модели</h6>
      <form class="row g-2 align-items-end" @submit.prevent="createModel">
        <div class="col-md-2">
          <label class="form-label small mb-1">Имя *</label>
          <input v-model="quickForm.publicName" type="text" class="form-control form-control-sm" required />
        </div>
        <div class="col-md-2">
          <label class="form-label small mb-1">Возраст</label>
          <input v-model="quickForm.age" type="number" min="18" max="90" class="form-control form-control-sm" />
        </div>
        <div class="col-md-2">
          <label class="form-label small mb-1">Город</label>
          <input v-model="quickForm.cityName" type="text" class="form-control form-control-sm" />
        </div>
        <div class="col-md-2">
          <label class="form-label small mb-1">Источник</label>
          <select v-model="quickForm.accountSource" class="form-select form-select-sm">
            <option value="direct">Напрямую</option>
            <option value="agency">От агентства</option>
          </select>
        </div>
        <div v-if="quickForm.accountSource === 'agency'" class="col-md-2">
          <label class="form-label small mb-1">Агентство</label>
          <select v-model="quickForm.agencyOwnerId" class="form-select form-select-sm">
            <option value="">Выберите...</option>
            <option v-for="a in agencies" :key="a.userId" :value="a.userId">
              {{ a.agencyTitle }}
            </option>
          </select>
        </div>
        <div class="col-md-2">
          <button type="submit" class="btn btn-sm btn-primary w-100" :disabled="quickBusy">
            {{ quickBusy ? 'Создание...' : 'Добавить модель' }}
          </button>
        </div>
        <div class="col-12 d-flex gap-3 flex-wrap align-items-center mt-2">
          <input
            v-model="quickForm.email"
            type="email"
            class="form-control form-control-sm"
            style="max-width: 240px"
            placeholder="Email (авто если пусто)"
          />
          <div class="d-flex align-items-center gap-1 small">
            <span>Доля %:</span>
            <input v-model.number="quickForm.revenueSharePct" type="number" min="0" max="100" class="form-control form-control-sm" style="width: 72px" />
          </div>
          <div class="form-check form-switch mb-0">
            <input id="qmFree" v-model="quickForm.isFreeAccount" class="form-check-input" type="checkbox" />
            <label class="form-check-label small" for="qmFree">Бесплатная (0 cr)</label>
          </div>
          <div class="form-check form-switch mb-0">
            <input id="qmVerified" v-model="quickForm.isVerified" class="form-check-input" type="checkbox" />
            <label class="form-check-label small" for="qmVerified">Верифицирована</label>
          </div>
        </div>
        <div v-if="quickError" class="col-12 text-danger small">{{ quickError }}</div>
        <div v-if="quickSuccess" class="col-12 text-success small">{{ quickSuccess }}</div>
      </form>
    </div>

    <div class="d-flex justify-content-between align-items-center mb-3 gap-2 flex-wrap">
      <div class="d-flex gap-2 flex-wrap">
        <select v-model="filterMode" class="form-select form-select-sm" style="width: auto">
          <option value="all">Все модели</option>
          <option value="direct">Прямые (Direct)</option>
          <option value="agency">От агентства</option>
          <option value="verified">Верифицированные</option>
          <option value="free">Бесплатный режим</option>
          <option value="with_photo">С фото</option>
          <option value="no_photo">Без фото</option>
        </select>
        <select v-model="agencyFilter" class="form-select form-select-sm" style="width: auto">
          <option value="all">Все агентства</option>
          <option v-for="a in agencies" :key="a.userId" :value="a.userId">
            🏢 {{ a.agencyTitle }}
          </option>
        </select>
        <input
          v-model="search"
          type="search"
          class="form-control form-control-sm"
          style="width: 240px"
          placeholder="Поиск модели или агентства..."
        />
      </div>
    </div>

    <div
      v-if="selectedIds.length > 0"
      class="alert alert-light border d-flex justify-content-between align-items-center flex-wrap gap-2 py-2 mb-3"
    >
      <div class="small fw-semibold">Выбрано моделей: {{ selectedIds.length }}</div>
      <div class="d-flex gap-2 flex-wrap align-items-center">
        <button type="button" class="btn btn-sm btn-primary" :disabled="bulkBusy" @click="bulkVerify(true)">
          ✓ Верифицировать
        </button>
        <select v-model="assignAgencyTarget" class="form-select form-select-sm" style="width: auto">
          <option value="">Назначить в агентство...</option>
          <option value="__direct__">👤 Сделать прямой (Напрямую)</option>
          <option v-for="a in agencies" :key="a.userId" :value="a.userId">
            🏢 {{ a.agencyTitle }}
          </option>
        </select>
        <button
          type="button"
          class="btn btn-sm btn-outline-primary"
          :disabled="!assignAgencyTarget || bulkBusy"
          @click="bulkAssignAgency"
        >
          Применить
        </button>
        <button type="button" class="btn btn-sm btn-outline-danger" :disabled="bulkBusy" @click="bulkDelete">
          Удалить
        </button>
      </div>
    </div>

    <div class="card">
      <div class="card-body table-responsive">
        <table class="table table-hover align-middle">
          <thead>
            <tr>
              <th style="width: 36px">
                <input type="checkbox" class="form-check-input" :checked="allSelected" @change="toggleSelectAll" />
              </th>
              <th>Модель</th>
              <th>Локация</th>
              <th>Верификация / Источник</th>
              <th>Режим</th>
              <th>Заработок</th>
              <th>Действия</th>
            </tr>
          </thead>
          <tbody>
            <tr v-if="loading">
              <td colspan="7" class="text-center py-4 text-muted">Загрузка анкет моделей...</td>
            </tr>
            <tr v-else-if="filtered.length === 0">
              <td colspan="7" class="text-center py-4 text-muted">Модели не найдены</td>
            </tr>
            <tr v-for="m in filtered" :key="m.id">
              <td>
                <input
                  type="checkbox"
                  class="form-check-input"
                  :checked="selectedIds.includes(m.id)"
                  @change="toggleOne(m.id)"
                />
              </td>
              <td>
                <div class="d-flex align-items-center gap-2">
                  <img
                    v-if="m.primaryPhotoUrl"
                    :src="m.primaryPhotoUrl"
                    alt=""
                    style="width: 40px; height: 40px; border-radius: 12px; object-fit: cover"
                  />
                  <div
                    v-else
                    class="d-inline-flex align-items-center justify-content-center bg-light text-muted rounded"
                    style="width: 40px; height: 40px; font-size: 12px"
                  >
                    —
                  </div>
                  <div>
                    <strong>{{ m.publicName }}</strong>
                    <span v-if="m.age" class="text-muted">, {{ m.age }}</span>
                    <div class="small text-muted">{{ m.email }}</div>
                  </div>
                </div>
              </td>
              <td class="small">{{ [m.cityName, m.country].filter(Boolean).join(', ') || '—' }}</td>
              <td>
                <div class="d-flex flex-column gap-1 align-items-start">
                  <button
                    type="button"
                    class="btn btn-sm py-0 px-2"
                    :class="m.isVerified ? 'btn-primary' : 'btn-outline-secondary'"
                    @click="toggleVerified(m)"
                  >
                    {{ m.isVerified ? '✓ Verified' : 'Не верифицирована' }}
                  </button>
                  <button
                    type="button"
                    class="btn btn-link btn-sm p-0 text-decoration-none"
                    @click="openSettingsModal(m)"
                  >
                    {{ m.accountSource === 'agency' ? `🏢 ${m.agencyName || 'Агентство'}` : '👤 Напрямую' }} · {{ m.revenueSharePct }}%
                  </button>
                </div>
              </td>
              <td>
                <button
                  type="button"
                  class="btn btn-sm"
                  :class="m.isFreeAccount ? 'btn-success' : 'btn-outline-dark'"
                  @click="toggleFreeMode(m)"
                >
                  {{ m.isFreeAccount ? '🎁 Бесплатно' : '💳 Платно' }}
                </button>
              </td>
              <td>
                <span class="badge bg-success fs-6">+{{ m.earnedCredits }} cr</span>
              </td>
              <td>
                <div class="d-flex gap-1 flex-wrap">
                  <button type="button" class="btn btn-sm btn-outline-secondary" @click="openSettingsModal(m)">
                    ⚙ Настройки
                  </button>
                  <button
                    type="button"
                    class="btn btn-sm btn-outline-secondary"
                    title="Перенести обратно в Пользователи (Клиенты)"
                    @click="moveToClients(m)"
                  >
                    → Клиент
                  </button>
                  <button
                    v-if="m.email !== 'me@example.org'"
                    type="button"
                    class="btn btn-sm"
                    :class="confirmDeleteId === m.id ? 'btn-danger' : 'btn-outline-danger'"
                    :disabled="bulkBusy"
                    title="Удалить анкету"
                    @click="handleRowDelete(m)"
                  >
                    {{ confirmDeleteId === m.id ? 'Удалить?' : '🗑' }}
                  </button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <!-- Model Settings Modal -->
    <div v-if="settingsModal.open && settingsModal.model" class="modal d-block" style="background: rgba(0, 0, 0, 0.5)">
      <div class="modal-dialog modal-dialog-centered">
        <div class="modal-content">
          <div class="modal-header">
            <h5 class="modal-title">Настройки модели — {{ settingsModal.model.publicName }}</h5>
            <button type="button" class="btn-close" @click="settingsModal.open = false" />
          </div>
          <form @submit.prevent="submitSettings">
            <div class="modal-body d-flex flex-column gap-3">
              <div class="form-check form-switch">
                <input id="mVer" v-model="settingsModal.isVerified" class="form-check-input" type="checkbox" />
                <label class="form-check-label fw-semibold" for="mVer">Верифицированная модель (начисляется заработок)</label>
              </div>
              <div class="form-check form-switch">
                <input id="mFree" v-model="settingsModal.isFreeAccount" class="form-check-input" type="checkbox" />
                <label class="form-check-label fw-semibold" for="mFree">Бесплатный режим (все чаты/Cam Live 0 cr)</label>
              </div>
              <div>
                <label class="form-label">Принадлежность модели</label>
                <select v-model="settingsModal.accountSource" class="form-select">
                  <option value="direct">Напрямую (Direct)</option>
                  <option value="agency">От агентства (Agency)</option>
                </select>
              </div>
              <div v-if="settingsModal.accountSource === 'agency'" class="d-flex flex-column gap-2">
                <div>
                  <label class="form-label small mb-1">Привязать к кабинету агентства</label>
                  <select v-model="settingsModal.agencyOwnerId" class="form-select">
                    <option value="">Без привязки к владельцу (только название)</option>
                    <option v-for="a in agencies" :key="a.userId" :value="a.userId">
                      {{ a.agencyTitle }} ({{ a.ownerName }})
                    </option>
                  </select>
                </div>
                <div v-if="!settingsModal.agencyOwnerId">
                  <label class="form-label small mb-1">Название агентства</label>
                  <input v-model="settingsModal.agencyName" type="text" placeholder="Aurora Agency" class="form-control" />
                </div>
              </div>
              <div>
                <label class="form-label">Процент заработка модели (%)</label>
                <input v-model.number="settingsModal.revenueSharePct" type="number" min="0" max="100" class="form-control" />
              </div>
            </div>
            <div class="modal-footer">
              <button type="button" class="btn btn-secondary" @click="settingsModal.open = false">Отмена</button>
              <button type="submit" class="btn btn-primary">Сохранить</button>
            </div>
          </form>
        </div>
      </div>
    </div>
  </div>
</template>
