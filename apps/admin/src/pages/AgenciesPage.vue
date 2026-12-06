<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { apiRequest } from '../composables/useApi'
import { type AgencyCardRow, friendlyApiError } from '../composables/useAdminVelvet'

interface CandidateUser {
  userId: string
  profileId: string
  publicName: string
  email: string
}

const agencies = ref<AgencyCardRow[]>([])
const candidates = ref<CandidateUser[]>([])
const loading = ref(true)
const expandedIds = ref<Record<string, boolean>>({})

const createOpen = ref(false)
const createBusy = ref(false)
const createErr = ref('')
const createOk = ref('')
const createForm = reactive({
  mode: 'promote' as 'promote' | 'new',
  userId: '',
  email: '',
  publicName: '',
  agencyTitle: '',
})

const totals = computed(() => ({
  agencies: agencies.value.length,
  models: agencies.value.reduce((s, a) => s + a.modelsCount, 0),
  earned: agencies.value.reduce((s, a) => s + a.totalEarnedCredits, 0),
}))

function toggleExpand(userId: string) {
  expandedIds.value[userId] = !expandedIds.value[userId]
}

async function loadAgencies() {
  loading.value = true
  try {
    const res = await apiRequest<{
      success: boolean
      agencies: AgencyCardRow[]
      candidates: CandidateUser[]
    }>('/admin/velvet/agencies')
    if (res.success) {
      agencies.value = res.agencies
      candidates.value = res.candidates
    }
  } finally {
    loading.value = false
  }
}

async function submitAgency() {
  createErr.value = ''
  createOk.value = ''
  if (!createForm.agencyTitle.trim()) {
    createErr.value = 'Укажите название агентства.'
    return
  }
  createBusy.value = true
  try {
    const body =
      createForm.mode === 'promote'
        ? { userId: createForm.userId, agencyTitle: createForm.agencyTitle.trim() }
        : {
            email: createForm.email.trim(),
            publicName: createForm.publicName.trim(),
            agencyTitle: createForm.agencyTitle.trim(),
          }
    const res = await apiRequest<{ success: boolean }>('/admin/velvet/agencies', {
      method: 'POST',
      body,
    })
    if (res.success) {
      createOk.value = `Агентство «${createForm.agencyTitle.trim()}» активировано!`
      createForm.userId = ''
      createForm.email = ''
      createForm.publicName = ''
      createForm.agencyTitle = ''
      await loadAgencies()
    }
  } catch (err) {
    createErr.value = friendlyApiError(err, 'Не удалось назначить агентство.')
  } finally {
    createBusy.value = false
  }
}

async function revokeAgency(ag: AgencyCardRow) {
  await apiRequest(`/admin/velvet/agencies/${ag.userId}`, {
    method: 'PATCH',
    body: { isAgency: false },
  })
  await loadAgencies()
}

onMounted(() => loadAgencies())
</script>

<template>
  <div>
    <div class="d-flex justify-content-between align-items-center mb-3 gap-2 flex-wrap">
      <div>
        <h2 class="mb-0">Агентства ({{ agencies.length }})</h2>
        <div class="text-muted small">
          Партнёрские агентства и владельцы кабинетов добавления моделей (/agency), с разбивкой по их моделям и заработку
        </div>
      </div>

      <button type="button" class="btn btn-sm btn-primary" @click="createOpen = !createOpen">
        {{ createOpen ? 'Скрыть форму' : '+ Назначить / создать агентство' }}
      </button>
    </div>

    <div class="row g-2 mb-3">
      <div class="col-4">
        <div class="card p-3">
          <div class="text-muted small">Активных агентств</div>
          <div class="fs-4 fw-bold text-primary">{{ totals.agencies }}</div>
        </div>
      </div>
      <div class="col-4">
        <div class="card p-3">
          <div class="text-muted small">Моделей у агентств</div>
          <div class="fs-4 fw-bold">{{ totals.models }}</div>
        </div>
      </div>
      <div class="col-4">
        <div class="card p-3">
          <div class="text-muted small">Общий доход агентств</div>
          <div class="fs-4 fw-bold text-success">+{{ totals.earned }} cr</div>
        </div>
      </div>
    </div>

    <div v-if="createOpen" class="card mb-3 p-3 bg-light border-primary-subtle">
      <div class="d-flex gap-2 mb-3">
        <button
          type="button"
          class="btn btn-sm"
          :class="createForm.mode === 'promote' ? 'btn-primary' : 'btn-outline-secondary'"
          @click="createForm.mode = 'promote'"
        >
          Выбрать пользователя
        </button>
        <button
          type="button"
          class="btn btn-sm"
          :class="createForm.mode === 'new' ? 'btn-primary' : 'btn-outline-secondary'"
          @click="createForm.mode = 'new'"
        >
          Создать нового владельца
        </button>
      </div>

      <form class="row g-2 align-items-end" @submit.prevent="submitAgency">
        <template v-if="createForm.mode === 'promote'">
          <div class="col-md-5">
            <label class="form-label small mb-1">Пользователь *</label>
            <select v-model="createForm.userId" class="form-select form-select-sm" required>
              <option value="">Выберите пользователя...</option>
              <option v-for="c in candidates" :key="c.userId" :value="c.userId">
                {{ c.publicName || 'Без имени' }} ({{ c.email }})
              </option>
            </select>
          </div>
        </template>
        <template v-else>
          <div class="col-md-3">
            <label class="form-label small mb-1">Email *</label>
            <input v-model="createForm.email" type="email" class="form-control form-control-sm" required />
          </div>
          <div class="col-md-2">
            <label class="form-label small mb-1">Имя владельца *</label>
            <input v-model="createForm.publicName" type="text" class="form-control form-control-sm" required />
          </div>
        </template>

        <div class="col-md-4">
          <label class="form-label small mb-1">Название агентства *</label>
          <input v-model="createForm.agencyTitle" type="text" placeholder="Aurora Models Agency" class="form-control form-control-sm" required />
        </div>

        <div class="col-md-3">
          <button type="submit" class="btn btn-sm btn-primary w-100" :disabled="createBusy">
            {{ createBusy ? 'Сохранение...' : 'Открыть кабинет агентства' }}
          </button>
        </div>

        <div v-if="createErr" class="col-12 text-danger small">{{ createErr }}</div>
        <div v-if="createOk" class="col-12 text-success small">{{ createOk }}</div>
      </form>
    </div>

    <div v-if="loading" class="card p-5 text-center text-muted">Загрузка агентств...</div>

    <div v-else-if="agencies.length === 0" class="card p-5 text-center text-muted">
      Пока нет активных агентств. Назначьте агентство выше или в разделе «Пользователи».
    </div>

    <div v-else class="d-flex flex-column gap-3">
      <div v-for="ag in agencies" :key="ag.userId" class="card">
        <div class="card-body d-flex justify-content-between align-items-center flex-wrap gap-3">
          <div>
            <div class="d-flex align-items-center gap-2 flex-wrap">
              <h5 class="mb-0 fw-bold">🏢 {{ ag.agencyTitle }}</h5>
              <span class="badge bg-primary">Кабинет активен</span>
            </div>
            <div class="small text-muted mt-1">
              Владелец: <strong>{{ ag.ownerName }}</strong> · {{ ag.email }}
            </div>
          </div>

          <div class="d-flex align-items-center gap-3 flex-wrap">
            <div class="text-center px-2">
              <div class="small text-muted">Моделей</div>
              <div class="fw-bold">{{ ag.modelsCount }}</div>
            </div>
            <div class="text-center px-2">
              <div class="small text-muted">Онлайн</div>
              <div class="fw-bold text-primary">{{ ag.onlineCount }}</div>
            </div>
            <div class="text-center px-2">
              <div class="small text-muted">Доход</div>
              <div class="fw-bold text-success">+{{ ag.totalEarnedCredits }} cr</div>
            </div>
            <button type="button" class="btn btn-sm btn-outline-primary" @click="toggleExpand(ag.userId)">
              {{ expandedIds[ag.userId] ? 'Скрыть моделей ▲' : `Модели (${ag.modelsCount}) ▼` }}
            </button>
            <button type="button" class="btn btn-sm btn-outline-danger" @click="revokeAgency(ag)">
              Отключить
            </button>
          </div>
        </div>

        <div v-if="expandedIds[ag.userId]" class="border-top bg-light p-3">
          <div v-if="ag.models.length === 0" class="small text-muted">
            У этого агентства ещё нет добавленных моделей.
          </div>
          <div v-else class="table-responsive">
            <table class="table table-sm table-borderless align-middle mb-0">
              <thead>
                <tr class="text-muted small">
                  <th>Модель</th>
                  <th>Город</th>
                  <th>Режим</th>
                  <th>Доля %</th>
                  <th>Заработано</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="m in ag.models" :key="m.id">
                  <td>
                    <strong>{{ m.publicName }}</strong>
                    <span class="text-muted small ms-1">({{ m.email }})</span>
                  </td>
                  <td class="small">{{ [m.cityName, m.country].filter(Boolean).join(', ') || '—' }}</td>
                  <td>
                    <span class="badge" :class="m.isFreeAccount ? 'bg-success' : 'bg-secondary'">
                      {{ m.isFreeAccount ? 'Бесплатно' : 'Платно' }}
                    </span>
                  </td>
                  <td class="small">{{ m.revenueSharePct }}%</td>
                  <td><strong class="text-success">+{{ m.earnedCredits }} cr</strong></td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
