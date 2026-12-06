<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { apiRequest } from '../composables/useApi'
import {
  type AdminProfileRow,
  downloadCsv,
  formatRuDate,
  friendlyApiError,
} from '../composables/useAdminVelvet'

type UserFilter = 'all' | 'paid' | 'free' | 'agency_owners' | 'admins'

const users = ref<AdminProfileRow[]>([])
const search = ref('')
const filterMode = ref<UserFilter>('all')
const selectedIds = ref<string[]>([])
const loading = ref(true)
const bulkBusy = ref(false)
const confirmDeleteId = ref<string | null>(null)
const actionError = ref('')
const actionSuccess = ref('')

const quickOpen = ref(false)
const quickBusy = ref(false)
const quickError = ref('')
const quickSuccess = ref('')
const quickForm = reactive({
  email: '',
  publicName: '',
  age: '',
  gender: 'male',
  country: '',
  cityName: '',
  isFreeAccount: false,
  isAgency: false,
  agencyTitle: '',
})

const creditModal = reactive({
  open: false,
  user: null as AdminProfileRow | null,
  amount: 50,
  reason: 'Admin bonus credits',
})

const agencyModal = reactive({
  open: false,
  user: null as AdminProfileRow | null,
  isAgency: false,
  agencyTitle: '',
  isFreeAccount: false,
  isVerified: false,
})

const filtered = computed(() => {
  const q = search.value.trim().toLowerCase()
  return users.value.filter((u) => {
    if (filterMode.value === 'paid' && u.isFreeAccount) return false
    if (filterMode.value === 'free' && !u.isFreeAccount) return false
    if (filterMode.value === 'agency_owners' && !u.isAgency) return false
    if (filterMode.value === 'admins' && !u.roles.includes('admin')) return false
    if (!q) return true
    return (
      u.publicName.toLowerCase().includes(q) ||
      (u.email || '').toLowerCase().includes(q) ||
      (u.cityName || '').toLowerCase().includes(q) ||
      (u.country || '').toLowerCase().includes(q) ||
      (u.agencyTitle || '').toLowerCase().includes(q)
    )
  })
})

const stats = computed(() => ({
  total: users.value.length,
  paidClients: users.value.filter((u) => !u.isFreeAccount && !u.isAgency).length,
  freeMode: users.value.filter((u) => u.isFreeAccount).length,
  agencies: users.value.filter((u) => u.isAgency).length,
}))

const allSelected = computed(
  () => filtered.value.length > 0 && filtered.value.every((u) => selectedIds.value.includes(u.id))
)

function toggleSelectAll() {
  if (allSelected.value) {
    const visible = new Set(filtered.value.map((u) => u.id))
    selectedIds.value = selectedIds.value.filter((id) => !visible.has(id))
  } else {
    const next = new Set(selectedIds.value)
    filtered.value.forEach((u) => next.add(u.id))
    selectedIds.value = Array.from(next)
  }
}

function toggleOne(id: string) {
  selectedIds.value = selectedIds.value.includes(id)
    ? selectedIds.value.filter((x) => x !== id)
    : [...selectedIds.value, id]
}

async function loadUsers() {
  loading.value = true
  try {
    const res = await apiRequest<{ success: boolean; users: AdminProfileRow[] }>('/admin/velvet/users')
    if (res.success) users.value = res.users
  } finally {
    loading.value = false
  }
}

async function createUser() {
  quickError.value = ''
  quickSuccess.value = ''
  if (!quickForm.email.trim() || !quickForm.publicName.trim()) {
    quickError.value = 'Укажите email и имя пользователя.'
    return
  }
  quickBusy.value = true
  try {
    const res = await apiRequest<{ success: boolean; profile: AdminProfileRow }>(
      '/admin/velvet/profiles/quick-create',
      {
        method: 'POST',
        body: {
          email: quickForm.email.trim(),
          publicName: quickForm.publicName.trim(),
          profileKind: 'client',
          age: quickForm.age ? Number(quickForm.age) : undefined,
          gender: quickForm.gender || undefined,
          country: quickForm.country.trim() || undefined,
          cityName: quickForm.cityName.trim() || undefined,
          isVerified: false,
          isFreeAccount: quickForm.isFreeAccount,
          isAgency: quickForm.isAgency,
          agencyTitle: quickForm.agencyTitle.trim() || undefined,
        },
      }
    )
    if (res.success) {
      users.value.unshift(res.profile)
      quickSuccess.value = `Пользователь «${res.profile.publicName}» добавлен.`
      quickForm.email = ''
      quickForm.publicName = ''
      quickForm.age = ''
      quickForm.country = ''
      quickForm.cityName = ''
      quickForm.isAgency = false
      quickForm.agencyTitle = ''
      quickForm.isFreeAccount = false
    }
  } catch (err) {
    quickError.value = friendlyApiError(err, 'Не удалось создать пользователя.')
  } finally {
    quickBusy.value = false
  }
}

async function toggleFreeMode(u: AdminProfileRow) {
  const next = !u.isFreeAccount
  await apiRequest(`/admin/velvet/profiles/${u.id}/settings`, {
    method: 'PATCH',
    body: { isFreeAccount: next },
  })
  u.isFreeAccount = next
}

async function toggleAgencyRole(u: AdminProfileRow) {
  const next = !u.isAgency
  const title = u.agencyTitle?.trim() || `${u.publicName} Agency`
  const res = await apiRequest<{ success: boolean; profile: { isAgency: boolean; agencyTitle: string } }>(
    `/admin/velvet/profiles/${u.id}/settings`,
    {
      method: 'PATCH',
      body: { isAgency: next, agencyTitle: title },
    }
  )
  if (res.success) {
    u.isAgency = res.profile.isAgency
    u.agencyTitle = res.profile.agencyTitle
  }
}

async function moveToModels(u: AdminProfileRow) {
  await apiRequest(`/admin/velvet/profiles/${u.id}/settings`, {
    method: 'PATCH',
    body: { profileKind: 'model', isVerified: true },
  })
  users.value = users.value.filter((x) => x.id !== u.id)
}

function openCreditsModal(u: AdminProfileRow) {
  creditModal.user = u
  creditModal.amount = 50
  creditModal.reason = 'Admin adjustment'
  creditModal.open = true
}

async function submitCredits() {
  if (!creditModal.user) return
  const res = await apiRequest<{ success: boolean; credits: number }>(
    `/admin/velvet/profiles/${creditModal.user.id}/credits`,
    {
      method: 'POST',
      body: { amount: Number(creditModal.amount), reason: creditModal.reason },
    }
  )
  if (res.success) {
    creditModal.user.credits = res.credits
    creditModal.open = false
  }
}

function openUserModal(u: AdminProfileRow) {
  agencyModal.user = u
  agencyModal.isAgency = Boolean(u.isAgency)
  agencyModal.agencyTitle = u.agencyTitle || `${u.publicName} Agency`
  agencyModal.isFreeAccount = u.isFreeAccount
  agencyModal.isVerified = u.isVerified
  agencyModal.open = true
}

async function saveUserModal() {
  if (!agencyModal.user) return
  const res = await apiRequest<{ success: boolean; profile: Partial<AdminProfileRow> }>(
    `/admin/velvet/profiles/${agencyModal.user.id}/settings`,
    {
      method: 'PATCH',
      body: {
        isAgency: agencyModal.isAgency,
        agencyTitle: agencyModal.agencyTitle.trim() || `${agencyModal.user.publicName} Agency`,
        isFreeAccount: agencyModal.isFreeAccount,
        isVerified: agencyModal.isVerified,
      },
    }
  )
  if (res.success) {
    Object.assign(agencyModal.user, res.profile)
    agencyModal.open = false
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
    await loadUsers()
    const count = res.deleted ?? 0
    if (count > 0) {
      actionSuccess.value = `Удалено пользователей: ${count}${res.skippedProtected ? ` (системный аккаунт защищён: ${res.skippedProtected})` : ''}.`
    } else if (res.skippedProtected) {
      actionError.value = 'Системный аккаунт me@example.org (Alex Admin) защищён от удаления.'
    }
  } catch (err) {
    actionError.value = friendlyApiError(err, 'Не удалось удалить выбранных пользователей.')
  } finally {
    bulkBusy.value = false
  }
}

async function bulkDelete() {
  await executeDelete(selectedIds.value)
}

async function handleRowDelete(u: AdminProfileRow) {
  if (confirmDeleteId.value !== u.id) {
    confirmDeleteId.value = u.id
    return
  }
  await executeDelete([u.id])
}

function handleExport() {
  downloadCsv(
    `clients_users_${new Date().toISOString().slice(0, 10)}.csv`,
    ['ID', 'Имя', 'Email', 'Город', 'Страна', 'Агентство', 'Бесплатно', 'Кредиты', 'Создан'],
    filtered.value.map((u) => [
      u.id,
      u.publicName,
      u.email,
      u.cityName,
      u.country,
      u.isAgency ? u.agencyTitle || 'Да' : 'Нет',
      u.isFreeAccount ? 'Да' : 'Нет',
      u.credits,
      formatRuDate(u.createdAt),
    ])
  )
}

onMounted(() => loadUsers())
</script>

<template>
  <div>
    <div class="d-flex justify-content-between align-items-center mb-3 gap-2 flex-wrap">
      <div>
        <h2 class="mb-0">Пользователи и клиенты ({{ filtered.length }})</h2>
        <div class="text-muted small">
          Обычные пользователи, покупатели кредитов и аккаунты с доступом к кабинету агентства (модели — в разделе «Анкеты (Модели)»)
        </div>
      </div>
      <div class="d-flex gap-2 flex-wrap">
        <button type="button" class="btn btn-sm btn-primary" @click="quickOpen = !quickOpen">
          {{ quickOpen ? 'Скрыть форму' : '+ Добавить пользователя' }}
        </button>
        <button type="button" class="btn btn-sm btn-outline-secondary" @click="handleExport">
          Экспорт CSV
        </button>
      </div>
    </div>

    <div class="row g-2 mb-3">
      <div class="col-6 col-md-3">
        <div class="card p-3">
          <div class="text-muted small">Всего пользователей</div>
          <div class="fs-4 fw-bold">{{ stats.total }}</div>
        </div>
      </div>
      <div class="col-6 col-md-3">
        <div class="card p-3">
          <div class="text-muted small">Платные клиенты</div>
          <div class="fs-4 fw-bold text-primary">{{ stats.paidClients }}</div>
        </div>
      </div>
      <div class="col-6 col-md-3">
        <div class="card p-3">
          <div class="text-muted small">Бесплатный режим</div>
          <div class="fs-4 fw-bold text-success">{{ stats.freeMode }}</div>
        </div>
      </div>
      <div class="col-6 col-md-3">
        <div class="card p-3">
          <div class="text-muted small">Владельцы агентств</div>
          <div class="fs-4 fw-bold text-warning">{{ stats.agencies }}</div>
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
      <h6 class="mb-2 fw-bold">Быстрое создание пользователя / клиента</h6>
      <form class="row g-2 align-items-end" @submit.prevent="createUser">
        <div class="col-md-3">
          <label class="form-label small mb-1">Email *</label>
          <input v-model="quickForm.email" type="email" class="form-control form-control-sm" required />
        </div>
        <div class="col-md-3">
          <label class="form-label small mb-1">Имя *</label>
          <input v-model="quickForm.publicName" type="text" class="form-control form-control-sm" required />
        </div>
        <div class="col-md-2">
          <label class="form-label small mb-1">Страна</label>
          <input v-model="quickForm.country" type="text" class="form-control form-control-sm" />
        </div>
        <div class="col-md-2">
          <label class="form-label small mb-1">Город</label>
          <input v-model="quickForm.cityName" type="text" class="form-control form-control-sm" />
        </div>
        <div class="col-md-2">
          <button type="submit" class="btn btn-sm btn-primary w-100" :disabled="quickBusy">
            {{ quickBusy ? 'Создание...' : 'Создать' }}
          </button>
        </div>
        <div class="col-12 d-flex gap-3 flex-wrap align-items-center mt-2">
          <div class="form-check form-switch mb-0">
            <input id="qFree" v-model="quickForm.isFreeAccount" class="form-check-input" type="checkbox" />
            <label class="form-check-label small" for="qFree">Бесплатный аккаунт (0 cr)</label>
          </div>
          <div class="form-check form-switch mb-0">
            <input id="qAgency" v-model="quickForm.isAgency" class="form-check-input" type="checkbox" />
            <label class="form-check-label small" for="qAgency">Сразу назначить агентством</label>
          </div>
          <input
            v-if="quickForm.isAgency"
            v-model="quickForm.agencyTitle"
            type="text"
            class="form-control form-control-sm"
            style="max-width: 220px"
            placeholder="Название агентства"
          />
        </div>
        <div v-if="quickError" class="col-12 text-danger small">{{ quickError }}</div>
        <div v-if="quickSuccess" class="col-12 text-success small">{{ quickSuccess }}</div>
      </form>
    </div>

    <div class="d-flex justify-content-between align-items-center mb-3 gap-2 flex-wrap">
      <div class="d-flex gap-2 flex-wrap">
        <select v-model="filterMode" class="form-select form-select-sm" style="width: auto">
          <option value="all">Все пользователи</option>
          <option value="paid">Платные клиенты</option>
          <option value="free">Бесплатный режим</option>
          <option value="agency_owners">Агентства (кабинет)</option>
          <option value="admins">Администраторы</option>
        </select>
        <input
          v-model="search"
          type="search"
          class="form-control form-control-sm"
          style="width: 250px"
          placeholder="Поиск: имя, email, город..."
        />
      </div>

      <div v-if="selectedIds.length > 0" class="d-flex gap-2 align-items-center">
        <span class="small fw-semibold">Выбрано: {{ selectedIds.length }}</span>
        <button type="button" class="btn btn-sm btn-outline-danger" :disabled="bulkBusy" @click="bulkDelete">
          Удалить выбранных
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
              <th>Пользователь</th>
              <th>Локация</th>
              <th>Роль / Агентство</th>
              <th>Режим</th>
              <th>Кошелёк</th>
              <th>Действия</th>
            </tr>
          </thead>
          <tbody>
            <tr v-if="loading">
              <td colspan="7" class="text-center py-4 text-muted">Загрузка пользователей...</td>
            </tr>
            <tr v-else-if="filtered.length === 0">
              <td colspan="7" class="text-center py-4 text-muted">Пользователи не найдены</td>
            </tr>
            <tr v-for="u in filtered" :key="u.id">
              <td>
                <input
                  type="checkbox"
                  class="form-check-input"
                  :checked="selectedIds.includes(u.id)"
                  @change="toggleOne(u.id)"
                />
              </td>
              <td>
                <div class="d-flex align-items-center gap-2">
                  <img
                    v-if="u.primaryPhotoUrl"
                    :src="u.primaryPhotoUrl"
                    alt=""
                    style="width: 36px; height: 36px; border-radius: 50%; object-fit: cover"
                  />
                  <div
                    v-else
                    class="d-inline-flex align-items-center justify-content-center bg-light text-muted rounded-circle"
                    style="width: 36px; height: 36px; font-size: 12px"
                  >
                    {{ (u.publicName || 'U').slice(0, 1).toUpperCase() }}
                  </div>
                  <div>
                    <div class="d-flex align-items-center gap-1 flex-wrap">
                      <strong>{{ u.publicName || 'Без имени' }}</strong>
                      <span v-if="u.roles.includes('admin')" class="badge bg-dark">ADMIN</span>
                    </div>
                    <div class="small text-muted">{{ u.email }}</div>
                  </div>
                </div>
              </td>
              <td class="small">{{ [u.cityName, u.country].filter(Boolean).join(', ') || '—' }}</td>
              <td>
                <button
                  type="button"
                  class="btn btn-sm py-0 px-2"
                  :class="u.isAgency ? 'btn-warning text-dark fw-semibold' : 'btn-outline-secondary'"
                  title="Выдать или забрать доступ к кабинету агентства"
                  @click="toggleAgencyRole(u)"
                >
                  {{ u.isAgency ? `👑 ${u.agencyTitle || 'Агентство'}` : '+ Назначить агентством' }}
                </button>
              </td>
              <td>
                <button
                  type="button"
                  class="btn btn-sm"
                  :class="u.isFreeAccount ? 'btn-success' : 'btn-outline-dark'"
                  @click="toggleFreeMode(u)"
                >
                  {{ u.isFreeAccount ? '🎁 Бесплатно' : '💳 Платно' }}
                </button>
              </td>
              <td>
                <span class="badge bg-warning text-dark">{{ u.credits }} cr</span>
              </td>
              <td>
                <div class="d-flex gap-1 flex-wrap">
                  <button type="button" class="btn btn-sm btn-outline-primary" @click="openCreditsModal(u)">
                    ± Кредиты
                  </button>
                  <button type="button" class="btn btn-sm btn-outline-secondary" @click="openUserModal(u)">
                    ⚙
                  </button>
                  <button
                    v-if="!u.roles.includes('admin') && !u.isAgency"
                    type="button"
                    class="btn btn-sm btn-outline-info"
                    title="Перенести в раздел Анкеты (Модели)"
                    @click="moveToModels(u)"
                  >
                    → Модель
                  </button>
                  <button
                    v-if="u.email !== 'me@example.org'"
                    type="button"
                    class="btn btn-sm"
                    :class="confirmDeleteId === u.id ? 'btn-danger' : 'btn-outline-danger'"
                    :disabled="bulkBusy"
                    title="Удалить пользователя"
                    @click="handleRowDelete(u)"
                  >
                    {{ confirmDeleteId === u.id ? 'Удалить?' : '🗑' }}
                  </button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <!-- User Settings Modal -->
    <div v-if="agencyModal.open && agencyModal.user" class="modal d-block" style="background: rgba(0, 0, 0, 0.5)">
      <div class="modal-dialog modal-dialog-centered">
        <div class="modal-content">
          <div class="modal-header">
            <h5 class="modal-title">Настройки пользователя — {{ agencyModal.user.publicName }}</h5>
            <button type="button" class="btn-close" @click="agencyModal.open = false" />
          </div>
          <form @submit.prevent="saveUserModal">
            <div class="modal-body d-flex flex-column gap-3">
              <div class="form-check form-switch">
                <input id="uFree" v-model="agencyModal.isFreeAccount" class="form-check-input" type="checkbox" />
                <label class="form-check-label fw-semibold" for="uFree">Бесплатный режим (все действия по 0 cr)</label>
              </div>
              <div class="p-2 rounded border bg-light">
                <div class="form-check form-switch">
                  <input id="uAg" v-model="agencyModal.isAgency" class="form-check-input" type="checkbox" />
                  <label class="form-check-label fw-semibold" for="uAg">
                    Выдать доступ агентства (/agency — добавление моделей)
                  </label>
                </div>
                <div v-if="agencyModal.isAgency" class="mt-2">
                  <label class="form-label small mb-1">Название агентства</label>
                  <input v-model="agencyModal.agencyTitle" type="text" class="form-control form-control-sm" />
                </div>
              </div>
            </div>
            <div class="modal-footer">
              <button type="button" class="btn btn-secondary" @click="agencyModal.open = false">Отмена</button>
              <button type="submit" class="btn btn-primary">Сохранить</button>
            </div>
          </form>
        </div>
      </div>
    </div>

    <!-- Adjust Credits Modal -->
    <div v-if="creditModal.open && creditModal.user" class="modal d-block" style="background: rgba(0, 0, 0, 0.5)">
      <div class="modal-dialog modal-dialog-centered">
        <div class="modal-content">
          <div class="modal-header">
            <h5 class="modal-title">Кредиты — {{ creditModal.user.publicName }}</h5>
            <button type="button" class="btn-close" @click="creditModal.open = false" />
          </div>
          <form @submit.prevent="submitCredits">
            <div class="modal-body d-flex flex-column gap-3">
              <div>Текущий баланс: <strong>{{ creditModal.user.credits }} cr</strong></div>
              <div>
                <label class="form-label">Сумма (+ начислить, - списать)</label>
                <input v-model.number="creditModal.amount" type="number" class="form-control" required />
              </div>
              <div>
                <label class="form-label">Причина</label>
                <input v-model="creditModal.reason" type="text" class="form-control" required />
              </div>
            </div>
            <div class="modal-footer">
              <button type="button" class="btn btn-secondary" @click="creditModal.open = false">Отмена</button>
              <button type="submit" class="btn btn-primary">Применить</button>
            </div>
          </form>
        </div>
      </div>
    </div>
  </div>
</template>
