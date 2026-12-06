<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { apiRequest } from '../composables/useApi'

interface MemberRow {
  id: string
  email: string
  publicName: string
  age: number | null
  gender: string | null
  country: string
  cityName: string
  occupation: string
  isActive: boolean
  isVerified: boolean
  isAgency?: boolean
  agencyTitle?: string
  accountSource: 'direct' | 'agency'
  agencyName: string
  isFreeAccount: boolean
  revenueSharePct: number
  earnedCredits: number
  credits: number
  photoCount: number
  primaryPhotoUrl?: string
  lastSeenAt?: string | null
  createdAt: string
}

type PhotoFilter = 'all' | 'with_photo' | 'no_photo' | 'verified' | 'agency' | 'agency_owners' | 'free'

const members = ref<MemberRow[]>([])
const search = ref('')
const photoFilter = ref<PhotoFilter>('all')
const selectedIds = ref<string[]>([])
const loading = ref(true)
const bulkBusy = ref(false)

const settingsModal = reactive({
  open: false,
  member: null as MemberRow | null,
  isVerified: false,
  isAgency: false,
  agencyTitle: '',
  accountSource: 'direct' as 'direct' | 'agency',
  agencyName: '',
  isFreeAccount: false,
  revenueSharePct: 50,
})

const creditModal = reactive({
  open: false,
  member: null as MemberRow | null,
  amount: 50,
  reason: 'Admin adjustment',
})

const quickAddOpen = ref(false)
const quickAddBusy = ref(false)
const quickAddError = ref('')
const quickAddSuccess = ref('')
const quickAdd = reactive({
  email: '',
  publicName: '',
  age: '',
  gender: '',
  country: '',
  cityName: '',
  isVerified: false,
  isAgency: false,
  isFreeAccount: false,
})

const filtered = computed(() => {
  const q = search.value.trim().toLowerCase()
  return members.value.filter((m) => {
    if (photoFilter.value === 'with_photo' && m.photoCount === 0) return false
    if (photoFilter.value === 'no_photo' && m.photoCount > 0) return false
    if (photoFilter.value === 'verified' && !m.isVerified) return false
    if (photoFilter.value === 'agency' && m.accountSource !== 'agency') return false
    if (photoFilter.value === 'agency_owners' && !m.isAgency) return false
    if (photoFilter.value === 'free' && !m.isFreeAccount) return false
    if (!q) return true
    return (
      m.publicName.toLowerCase().includes(q) ||
      (m.email || '').toLowerCase().includes(q) ||
      (m.country || '').toLowerCase().includes(q) ||
      (m.cityName || '').toLowerCase().includes(q)
    )
  })
})

const allFilteredSelected = computed(
  () =>
    filtered.value.length > 0 &&
    filtered.value.every((m) => selectedIds.value.includes(m.id))
)

const stats = computed(() => {
  const dayAgo = Date.now() - 86_400_000
  return {
    total: members.value.length,
    verified: members.value.filter((m) => m.isVerified).length,
    agencies: members.value.filter((m) => m.isAgency).length,
    onlineToday: members.value.filter(
      (m) => m.lastSeenAt && new Date(m.lastSeenAt).getTime() > dayAgo
    ).length,
  }
})

function toggleSelectAll() {
  if (allFilteredSelected.value) {
    const visible = new Set(filtered.value.map((m) => m.id))
    selectedIds.value = selectedIds.value.filter((id) => !visible.has(id))
  } else {
    const next = new Set(selectedIds.value)
    filtered.value.forEach((m) => next.add(m.id))
    selectedIds.value = Array.from(next)
  }
}

function toggleOne(id: string) {
  if (selectedIds.value.includes(id)) {
    selectedIds.value = selectedIds.value.filter((x) => x !== id)
  } else {
    selectedIds.value = [...selectedIds.value, id]
  }
}

async function loadMembers() {
  loading.value = true
  try {
    const res = await apiRequest<{ success: boolean; profiles: MemberRow[] }>('/admin/velvet/profiles')
    if (res.success) members.value = res.profiles
  } finally {
    loading.value = false
  }
}

async function toggleVerified(m: MemberRow) {
  const next = !m.isVerified
  await apiRequest(`/admin/velvet/profiles/${m.id}/verify`, {
    method: 'PATCH',
    body: { isVerified: next },
  })
  m.isVerified = next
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
    members.value.forEach((m) => {
      if (set.has(m.id)) m.isVerified = isVerified
    })
    selectedIds.value = []
  } finally {
    bulkBusy.value = false
  }
}

async function bulkDelete() {
  if (selectedIds.value.length === 0 || bulkBusy.value) return
  if (!confirm(`Удалить ${selectedIds.value.length} анкет(ы)? Действие необратимо.`)) return
  bulkBusy.value = true
  try {
    await apiRequest('/admin/velvet/profiles/bulk-delete', {
      method: 'POST',
      body: { ids: selectedIds.value },
    })
    selectedIds.value = []
    await loadMembers()
  } finally {
    bulkBusy.value = false
  }
}

function openCreditsModal(m: MemberRow) {
  creditModal.member = m
  creditModal.amount = 50
  creditModal.reason = 'Admin adjustment'
  creditModal.open = true
}

async function submitCredits() {
  if (!creditModal.member) return
  const res = await apiRequest<{ success: boolean; credits: number }>(
    `/admin/velvet/profiles/${creditModal.member.id}/credits`,
    {
      method: 'POST',
      body: { amount: Number(creditModal.amount), reason: creditModal.reason },
    }
  )
  if (res.success) {
    creditModal.member.credits = res.credits
    creditModal.open = false
  }
}

async function toggleFreeMode(m: MemberRow) {
  const next = !m.isFreeAccount
  await apiRequest(`/admin/velvet/profiles/${m.id}/settings`, {
    method: 'PATCH',
    body: { isFreeAccount: next },
  })
  m.isFreeAccount = next
}

async function toggleAgencyRole(m: MemberRow) {
  const next = !m.isAgency
  const title = m.agencyTitle?.trim() || `${m.publicName} Agency`
  const res = await apiRequest<{
    success: boolean
    profile: { isAgency: boolean; agencyTitle: string }
  }>(`/admin/velvet/profiles/${m.id}/settings`, {
    method: 'PATCH',
    body: { isAgency: next, agencyTitle: title },
  })
  if (res.success) {
    m.isAgency = res.profile.isAgency
    m.agencyTitle = res.profile.agencyTitle
  }
}

function openSettingsModal(m: MemberRow) {
  settingsModal.member = m
  settingsModal.isVerified = m.isVerified
  settingsModal.isAgency = Boolean(m.isAgency)
  settingsModal.agencyTitle = m.agencyTitle || `${m.publicName} Agency`
  settingsModal.accountSource = m.accountSource || 'direct'
  settingsModal.agencyName = m.agencyName || ''
  settingsModal.isFreeAccount = m.isFreeAccount
  settingsModal.revenueSharePct = m.revenueSharePct ?? 50
  settingsModal.open = true
}

async function submitSettings() {
  if (!settingsModal.member) return
  const res = await apiRequest<{
    success: boolean
    profile: {
      isVerified: boolean
      isAgency: boolean
      agencyTitle: string
      accountSource: 'direct' | 'agency'
      agencyName: string
      isFreeAccount: boolean
      revenueSharePct: number
    }
  }>(`/admin/velvet/profiles/${settingsModal.member.id}/settings`, {
    method: 'PATCH',
    body: {
      isVerified: settingsModal.isVerified,
      isAgency: settingsModal.isAgency,
      agencyTitle: settingsModal.agencyTitle.trim() || `${settingsModal.member.publicName} Agency`,
      accountSource: settingsModal.accountSource,
      agencyName: settingsModal.accountSource === 'agency' ? settingsModal.agencyName || 'Venus Agency' : '',
      isFreeAccount: settingsModal.isFreeAccount,
      revenueSharePct: Number(settingsModal.revenueSharePct),
    },
  })
  if (res.success) {
    Object.assign(settingsModal.member, res.profile)
    settingsModal.open = false
  }
}

function friendlyApiError(err: unknown, fallback: string) {
  const raw = err instanceof Error ? err.message : ''
  const body = raw.replace(/^\d{3}:\s*/, '')
  try {
    const parsed = JSON.parse(body)
    if (parsed?.message) return String(parsed.message)
  } catch {
    if (body) return body
  }
  return fallback
}

function resetQuickAdd() {
  quickAdd.email = ''
  quickAdd.publicName = ''
  quickAdd.age = ''
  quickAdd.gender = ''
  quickAdd.country = ''
  quickAdd.cityName = ''
  quickAdd.isVerified = false
  quickAdd.isAgency = false
  quickAdd.isFreeAccount = false
}

async function addQuickUser() {
  quickAddError.value = ''
  quickAddSuccess.value = ''
  if (!quickAdd.email.trim() || !quickAdd.publicName.trim()) {
    quickAddError.value = 'Заполните email и публичное имя.'
    return
  }
  quickAddBusy.value = true
  try {
    const res = await apiRequest<{ success: boolean; profile: MemberRow }>(
      '/admin/velvet/profiles/quick-create',
      {
        method: 'POST',
        body: {
          email: quickAdd.email.trim(),
          publicName: quickAdd.publicName.trim(),
          age: quickAdd.age ? Number(quickAdd.age) : undefined,
          gender: quickAdd.gender || undefined,
          country: quickAdd.country.trim() || undefined,
          cityName: quickAdd.cityName.trim() || undefined,
          isVerified: quickAdd.isVerified,
          isAgency: quickAdd.isAgency,
          isFreeAccount: quickAdd.isFreeAccount,
        },
      }
    )
    if (res.success) {
      members.value.unshift(res.profile)
      quickAddSuccess.value = `Пользователь «${res.profile.publicName}» создан.`
      resetQuickAdd()
    }
  } catch (err: any) {
    quickAddError.value = friendlyApiError(err, 'Не удалось создать пользователя.')
  } finally {
    quickAddBusy.value = false
  }
}

function exportToCSV() {
  const headers = [
    'ID', 'Email', 'Имя', 'Возраст', 'Пол', 'Город', 'Страна',
    'Верифицирован', 'Агентство', 'Бесплатный', 'Кредиты', 'Заработано', 'Фото', 'Создан',
  ]
  const rows = filtered.value.map((m) => [
    m.id,
    m.email,
    m.publicName,
    m.age ?? '',
    m.gender ?? '',
    m.cityName,
    m.country,
    m.isVerified ? 'Да' : 'Нет',
    m.isAgency ? 'Да' : 'Нет',
    m.isFreeAccount ? 'Да' : 'Нет',
    m.credits,
    m.earnedCredits,
    m.photoCount,
    new Date(m.createdAt).toLocaleDateString('ru-RU'),
  ])
  const csv = [headers, ...rows]
    .map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
    .join('\n')
  const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8;' })
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = `users_export_${new Date().toISOString().slice(0, 10)}.csv`
  link.click()
  URL.revokeObjectURL(link.href)
}

function formatDate(value: string) {
  return new Date(value).toLocaleDateString('ru-RU')
}

onMounted(() => loadMembers())
</script>

<template>
  <div>
    <div class="d-flex justify-content-between align-items-start flex-wrap gap-3 mb-4">
      <div>
        <h2 class="mb-1">Пользователи</h2>
        <p class="text-muted mb-0">
          Добавляйте пользователей, выдавайте верификацию, агентства и кредиты в одном месте.
        </p>
      </div>
      <div class="d-flex gap-2 flex-wrap">
        <button type="button" class="btn btn-admin-primary" @click="quickAddOpen = !quickAddOpen">
          {{ quickAddOpen ? 'Свернуть форму' : '+ Добавить пользователя' }}
        </button>
        <router-link to="/import" class="btn btn-admin-secondary">
          Массовый импорт
        </router-link>
      </div>
    </div>

    <div v-if="quickAddOpen" class="admin-card mb-4">
      <div class="card-header">
        <h5 class="mb-1">Новый пользователь</h5>
        <p class="text-muted small mb-0">
          Минимум — email и публичное имя. Остальное можно заполнить позже в настройках анкеты.
        </p>
      </div>
      <div class="card-body">
        <form class="row g-3" @submit.prevent="addQuickUser">
          <div class="col-md-6">
            <label class="form-label" for="qaEmail">Email</label>
            <input
              id="qaEmail"
              v-model="quickAdd.email"
              type="email"
              class="form-control form-admin-control"
              placeholder="user@example.com"
              required
            />
          </div>
          <div class="col-md-6">
            <label class="form-label" for="qaName">Публичное имя</label>
            <input
              id="qaName"
              v-model="quickAdd.publicName"
              type="text"
              class="form-control form-admin-control"
              placeholder="Например, Aurora"
              required
            />
          </div>
          <div class="col-md-3 col-6">
            <label class="form-label" for="qaAge">Возраст</label>
            <input
              id="qaAge"
              v-model="quickAdd.age"
              type="number"
              min="18"
              max="99"
              class="form-control form-admin-control"
              placeholder="18–99"
            />
          </div>
          <div class="col-md-3 col-6">
            <label class="form-label" for="qaGender">Пол</label>
            <select id="qaGender" v-model="quickAdd.gender" class="form-select form-admin-control">
              <option value="">Не указан</option>
              <option value="female">Женский</option>
              <option value="male">Мужской</option>
              <option value="other">Другой</option>
            </select>
          </div>
          <div class="col-md-3">
            <label class="form-label" for="qaCountry">Страна</label>
            <input
              id="qaCountry"
              v-model="quickAdd.country"
              type="text"
              class="form-control form-admin-control"
              placeholder="Необязательно"
            />
          </div>
          <div class="col-md-3">
            <label class="form-label" for="qaCity">Город</label>
            <input
              id="qaCity"
              v-model="quickAdd.cityName"
              type="text"
              class="form-control form-admin-control"
              placeholder="Необязательно"
            />
          </div>

          <div class="col-12">
            <div class="d-flex flex-wrap gap-4">
              <div class="form-check form-switch">
                <input id="qaVerified" v-model="quickAdd.isVerified" class="form-check-input" type="checkbox" />
                <label class="form-check-label" for="qaVerified">Верифицировать сразу</label>
              </div>
              <div class="form-check form-switch">
                <input id="qaAgency" v-model="quickAdd.isAgency" class="form-check-input" type="checkbox" />
                <label class="form-check-label" for="qaAgency">Агентство (доступ в кабинет)</label>
              </div>
              <div class="form-check form-switch">
                <input id="qaFree" v-model="quickAdd.isFreeAccount" class="form-check-input" type="checkbox" />
                <label class="form-check-label" for="qaFree">Бесплатный аккаунт</label>
              </div>
            </div>
          </div>

          <div v-if="quickAddError" class="col-12">
            <div class="alert alert-danger py-2 mb-0">{{ quickAddError }}</div>
          </div>
          <div v-if="quickAddSuccess" class="col-12">
            <div class="alert alert-success py-2 mb-0">{{ quickAddSuccess }}</div>
          </div>

          <div class="col-12 d-flex gap-2">
            <button type="submit" class="btn btn-admin-primary" :disabled="quickAddBusy">
              {{ quickAddBusy ? 'Создаётся…' : 'Создать пользователя' }}
            </button>
            <button type="button" class="btn btn-outline-secondary" :disabled="quickAddBusy" @click="resetQuickAdd">
              Очистить
            </button>
          </div>
        </form>
      </div>
    </div>

    <div class="row g-3 mb-4">
      <div class="col-md-3 col-6">
        <div class="admin-card h-100">
          <div class="card-body text-center">
            <div class="text-muted small mb-1">Всего пользователей</div>
            <div class="fw-bold fs-3 text-primary">{{ stats.total }}</div>
          </div>
        </div>
      </div>
      <div class="col-md-3 col-6">
        <div class="admin-card h-100">
          <div class="card-body text-center">
            <div class="text-muted small mb-1">Верифицированные</div>
            <div class="fw-bold fs-3 text-success">{{ stats.verified }}</div>
          </div>
        </div>
      </div>
      <div class="col-md-3 col-6">
        <div class="admin-card h-100">
          <div class="card-body text-center">
            <div class="text-muted small mb-1">Агентства</div>
            <div class="fw-bold fs-3 text-purple">{{ stats.agencies }}</div>
          </div>
        </div>
      </div>
      <div class="col-md-3 col-6">
        <div class="admin-card h-100">
          <div class="card-body text-center">
            <div class="text-muted small mb-1">Онлайн за сутки</div>
            <div class="fw-bold fs-3 text-warning">{{ stats.onlineToday }}</div>
          </div>
        </div>
      </div>
    </div>

    <div class="admin-card">
      <div class="card-header d-flex justify-content-between align-items-center flex-wrap gap-3">
        <div>
          <h5 class="mb-0">Список пользователей</h5>
          <p class="text-muted small mb-0 mt-1">
            Показано {{ filtered.length }} из {{ members.length }}
          </p>
        </div>
        <div class="d-flex gap-2 flex-wrap align-items-center">
          <input
            v-model="search"
            type="search"
            class="form-control form-admin-control"
            style="width: 240px"
            placeholder="Поиск: имя, email, город…"
          />
          <select v-model="photoFilter" class="form-select form-admin-control" style="width: auto">
            <option value="all">Все анкеты</option>
            <option value="with_photo">С фото</option>
            <option value="no_photo">Без фото</option>
            <option value="verified">Верифицированные</option>
            <option value="agency">Модели агентств</option>
            <option value="agency_owners">Владельцы агентств</option>
            <option value="free">Бесплатные</option>
          </select>
          <button type="button" class="btn btn-admin-secondary" @click="exportToCSV">
            Экспорт CSV
          </button>
        </div>
      </div>

      <div
        v-if="selectedIds.length > 0"
        class="d-flex justify-content-between align-items-center flex-wrap gap-2 px-4 py-2 border-bottom bg-light"
      >
        <div class="small fw-semibold">Выбрано: {{ selectedIds.length }}</div>
        <div class="d-flex gap-2 flex-wrap">
          <button type="button" class="btn btn-sm btn-admin-primary" :disabled="bulkBusy" @click="bulkVerify(true)">
            Верифицировать
          </button>
          <button type="button" class="btn btn-sm btn-outline-secondary" :disabled="bulkBusy" @click="bulkVerify(false)">
            Снять верификацию
          </button>
          <button type="button" class="btn btn-sm btn-outline-danger" :disabled="bulkBusy" @click="bulkDelete">
            Удалить выбранные
          </button>
        </div>
      </div>

      <div class="card-body p-0">
        <div class="table-responsive">
          <table class="table table-admin mb-0">
            <thead>
              <tr>
                <th style="width: 48px" class="ps-3">
                  <input
                    type="checkbox"
                    class="form-check-input"
                    :checked="allFilteredSelected"
                    @change="toggleSelectAll"
                  />
                </th>
                <th>Пользователь</th>
                <th>Статус</th>
                <th>Источник</th>
                <th>Кредиты</th>
                <th>Фото</th>
                <th>Создан</th>
                <th class="text-end pe-3">Действия</th>
              </tr>
            </thead>
            <tbody>
              <tr v-if="loading">
                <td colspan="8" class="text-center py-5 text-muted">
                  <span class="spinner-border spinner-border-sm me-2" role="status" aria-hidden="true"></span>
                  Загрузка анкет…
                </td>
              </tr>
              <tr v-for="m in filtered" :key="m.id">
                <td class="ps-3">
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
                      :alt="m.publicName"
                      class="rounded-circle"
                      style="width: 40px; height: 40px; object-fit: cover"
                    />
                    <div
                      v-else
                      class="d-inline-flex align-items-center justify-content-center bg-light text-muted rounded-circle"
                      style="width: 40px; height: 40px"
                    >
                      {{ m.publicName.charAt(0).toUpperCase() }}
                    </div>
                    <div>
                      <div class="fw-semibold">
                        {{ m.publicName }}
                        <span v-if="m.age" class="text-muted fw-normal">, {{ m.age }}</span>
                      </div>
                      <div class="small text-muted">{{ m.email || '—' }}</div>
                      <div v-if="m.cityName || m.country" class="small text-muted">
                        {{ [m.cityName, m.country].filter(Boolean).join(', ') }}
                      </div>
                    </div>
                  </div>
                </td>
                <td>
                  <div class="d-flex flex-wrap gap-1">
                    <span v-if="m.isVerified" class="status-badge status-verified">Верифицирован</span>
                    <span v-if="m.isAgency" class="status-badge status-agency">
                      {{ m.agencyTitle || 'Агентство' }}
                    </span>
                    <button
                      type="button"
                      class="status-badge border-0"
                      :class="m.isFreeAccount ? 'status-free' : 'status-paid'"
                      :title="m.isFreeAccount ? 'Переключить на платный режим' : 'Включить бесплатный режим'"
                      @click="toggleFreeMode(m)"
                    >
                      {{ m.isFreeAccount ? 'Бесплатный' : 'Платный' }}
                    </button>
                    <span v-if="!m.isActive" class="status-badge status-inactive">Не активен</span>
                  </div>
                </td>
                <td>
                  <div v-if="m.accountSource === 'agency'">
                    <div class="small fw-semibold text-primary">{{ m.agencyName || 'Агентство' }}</div>
                    <div class="small text-muted">{{ m.revenueSharePct }}% отчислений</div>
                  </div>
                  <div v-else class="small text-muted">Напрямую</div>
                </td>
                <td>
                  <div class="fw-semibold">{{ m.credits }} cr</div>
                  <div v-if="m.earnedCredits" class="small text-success">+{{ m.earnedCredits }} cr доход</div>
                </td>
                <td class="fw-semibold">{{ m.photoCount }}</td>
                <td class="small text-muted">{{ formatDate(m.createdAt) }}</td>
                <td class="text-end pe-3">
                  <div class="d-flex justify-content-end gap-1 flex-wrap">
                    <button
                      type="button"
                      class="btn btn-sm"
                      :class="m.isVerified ? 'btn-success' : 'btn-outline-secondary'"
                      @click="toggleVerified(m)"
                    >
                      {{ m.isVerified ? 'Верифицирован' : 'Верифицировать' }}
                    </button>
                    <button
                      type="button"
                      class="btn btn-sm"
                      :class="m.isAgency ? 'btn-warning text-dark' : 'btn-outline-secondary'"
                      @click="toggleAgencyRole(m)"
                    >
                      {{ m.isAgency ? 'Агентство' : '+ Агентство' }}
                    </button>
                    <button type="button" class="btn btn-sm btn-outline-primary" @click="openCreditsModal(m)">
                      Кредиты
                    </button>
                    <button type="button" class="btn btn-sm btn-outline-secondary" @click="openSettingsModal(m)">
                      Настройки
                    </button>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <div v-if="!loading && filtered.length === 0" class="text-center py-5">
          <h5 class="text-muted">Пользователи не найдены</h5>
          <p class="text-muted mb-3">Измените фильтры или добавьте новую анкету.</p>
          <button type="button" class="btn btn-admin-primary" @click="quickAddOpen = true">
            + Добавить пользователя
          </button>
        </div>
      </div>
    </div>

    <div v-if="settingsModal.open && settingsModal.member" class="modal d-block" style="background: rgba(13, 33, 66, 0.5)">
      <div class="modal-dialog modal-dialog-centered">
        <div class="modal-content">
          <div class="modal-header">
            <h5 class="modal-title">Настройки анкеты — {{ settingsModal.member.publicName }}</h5>
            <button type="button" class="btn-close" @click="settingsModal.open = false" />
          </div>
          <form @submit.prevent="submitSettings">
            <div class="modal-body d-flex flex-column gap-3">
              <div class="form-check form-switch">
                <input id="setVerif" v-model="settingsModal.isVerified" class="form-check-input" type="checkbox" />
                <label class="form-check-label fw-semibold" for="setVerif">
                  Верифицированная анкета (начисляется заработок)
                </label>
              </div>
              <div class="form-check form-switch">
                <input id="setFree" v-model="settingsModal.isFreeAccount" class="form-check-input" type="checkbox" />
                <label class="form-check-label fw-semibold" for="setFree">
                  Бесплатный режим на аккаунте (всё по 0 cr)
                </label>
              </div>
              <div class="p-3 rounded border bg-light">
                <div class="form-check form-switch">
                  <input id="setAgencyRole" v-model="settingsModal.isAgency" class="form-check-input" type="checkbox" />
                  <label class="form-check-label fw-semibold" for="setAgencyRole">
                    Это агентство (открывает кабинет для добавления моделей)
                  </label>
                </div>
                <div v-if="settingsModal.isAgency" class="mt-2">
                  <label class="form-label small mb-1" for="setAgencyTitle">Название кабинета агентства</label>
                  <input
                    id="setAgencyTitle"
                    v-model="settingsModal.agencyTitle"
                    type="text"
                    placeholder="Aurora Agency"
                    class="form-control form-admin-control"
                  />
                </div>
              </div>
              <div>
                <label class="form-label" for="setSource">Тип источника анкеты</label>
                <select id="setSource" v-model="settingsModal.accountSource" class="form-select form-admin-control">
                  <option value="direct">Напрямую (Direct)</option>
                  <option value="agency">От агентства (Agency)</option>
                </select>
              </div>
              <div v-if="settingsModal.accountSource === 'agency'">
                <label class="form-label" for="setAgencyName">Название агентства</label>
                <input
                  id="setAgencyName"
                  v-model="settingsModal.agencyName"
                  type="text"
                  placeholder="Venus Agency"
                  class="form-control form-admin-control"
                />
              </div>
              <div>
                <label class="form-label" for="setShare">Заработок с анкеты (% от потраченных кредитов)</label>
                <input
                  id="setShare"
                  v-model.number="settingsModal.revenueSharePct"
                  type="number"
                  min="0"
                  max="100"
                  class="form-control form-admin-control"
                />
              </div>
            </div>
            <div class="modal-footer">
              <button type="button" class="btn btn-outline-secondary" @click="settingsModal.open = false">Отмена</button>
              <button type="submit" class="btn btn-admin-primary">Сохранить</button>
            </div>
          </form>
        </div>
      </div>
    </div>

    <div v-if="creditModal.open && creditModal.member" class="modal d-block" style="background: rgba(13, 33, 66, 0.5)">
      <div class="modal-dialog modal-dialog-centered">
        <div class="modal-content">
          <div class="modal-header">
            <h5 class="modal-title">Кредиты — {{ creditModal.member.publicName }}</h5>
            <button type="button" class="btn-close" @click="creditModal.open = false" />
          </div>
          <form @submit.prevent="submitCredits">
            <div class="modal-body d-flex flex-column gap-3">
              <div>Текущий баланс: <strong>{{ creditModal.member.credits }} cr</strong></div>
              <div>
                <label class="form-label" for="creditAmount">Сумма (+ начислить, − списать)</label>
                <input
                  id="creditAmount"
                  v-model.number="creditModal.amount"
                  type="number"
                  class="form-control form-admin-control"
                  required
                />
              </div>
              <div>
                <label class="form-label" for="creditReason">Причина</label>
                <input
                  id="creditReason"
                  v-model="creditModal.reason"
                  type="text"
                  class="form-control form-admin-control"
                  required
                />
              </div>
            </div>
            <div class="modal-footer">
              <button type="button" class="btn btn-outline-secondary" @click="creditModal.open = false">Отмена</button>
              <button type="submit" class="btn btn-admin-primary">Применить</button>
            </div>
          </form>
        </div>
      </div>
    </div>
  </div>
</template>
