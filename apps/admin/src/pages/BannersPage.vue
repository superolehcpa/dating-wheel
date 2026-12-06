<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { apiRequest } from '../composables/useApi'
import { formatRuDate, friendlyApiError } from '../composables/useAdminVelvet'

interface AdBanner {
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
  isActive: boolean
  sortOrder: number
  clicksCount: number
  createdAt: string
}

const loading = ref(true)
const saving = ref(false)
const savingSettings = ref(false)
const reordering = ref(false)
const banners = ref<AdBanner[]>([])
const activeModelsCount = ref(0)
const intervalProfiles = ref(10)
const editingId = ref<string | null>(null)
const dragId = ref<string | null>(null)
const confirmDeleteId = ref<string | null>(null)
const errorMsg = ref('')
const successMsg = ref('')
const fileInputRef = ref<HTMLInputElement | null>(null)

const form = reactive({
  title: '',
  subtitle: '',
  badgeText: 'Ad',
  ctaText: 'Open',
  showBadge: true,
  showTitle: true,
  showCta: true,
  targetUrl: '',
  imageUrl: '',
  imageBase64: '',
  previewUrl: '',
  isActive: true,
})

const activeCount = computed(() => banners.value.filter((b) => b.isActive).length)

const previewImage = computed(
  () => form.previewUrl || form.imageUrl.trim() || ''
)

function notifySuccess(msg: string) {
  errorMsg.value = ''
  successMsg.value = msg
  window.setTimeout(() => {
    if (successMsg.value === msg) successMsg.value = ''
  }, 3500)
}

function resetForm() {
  editingId.value = null
  form.title = ''
  form.subtitle = ''
  form.badgeText = 'Ad'
  form.ctaText = 'Open'
  form.showBadge = true
  form.showTitle = true
  form.showCta = true
  form.targetUrl = ''
  form.imageUrl = ''
  form.imageBase64 = ''
  form.previewUrl = ''
  form.isActive = true
  if (fileInputRef.value) fileInputRef.value.value = ''
}

async function loadBanners() {
  loading.value = true
  try {
    const res = await apiRequest<{
      success: boolean
      banners: AdBanner[]
      settings: { intervalProfiles: number }
      activeModelsCount: number
    }>('/admin/velvet/banners')
    if (res.success) {
      banners.value = res.banners
      intervalProfiles.value = Math.max(9, res.settings?.intervalProfiles ?? 10)
      activeModelsCount.value = res.activeModelsCount ?? 0
    }
  } catch (err) {
    errorMsg.value = friendlyApiError(err, 'Не удалось загрузить баннеры')
  } finally {
    loading.value = false
  }
}

function onFileSelected(e: Event) {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  if (!file.type.startsWith('image/')) {
    errorMsg.value = 'Выберите файл изображения (JPG, PNG, WebP).'
    return
  }
  const reader = new FileReader()
  reader.onload = () => {
    const dataUrl = String(reader.result || '')
    form.imageBase64 = dataUrl
    form.previewUrl = dataUrl
  }
  reader.readAsDataURL(file)
}

function startEdit(banner: AdBanner) {
  editingId.value = banner.id
  form.title = banner.title
  form.subtitle = banner.subtitle
  form.badgeText = banner.badgeText
  form.ctaText = banner.ctaText
  form.showBadge = banner.showBadge ?? true
  form.showTitle = banner.showTitle ?? true
  form.showCta = banner.showCta ?? true
  form.targetUrl = banner.targetUrl
  form.imageUrl = banner.imageUrl
  form.imageBase64 = ''
  form.previewUrl = banner.imageUrl
  form.isActive = banner.isActive
  errorMsg.value = ''
}

async function saveBanner() {
  errorMsg.value = ''
  if (form.showTitle && !form.title.trim()) {
    errorMsg.value = 'Введите заголовок карточки или выключите «Показывать заголовок».'
    return
  }
  if (!form.targetUrl.trim()) {
    errorMsg.value = 'Укажите ссылку, куда должен вести баннер.'
    return
  }
  if (!editingId.value && !form.imageBase64 && !form.imageUrl.trim()) {
    errorMsg.value = 'Подгрузите картинку баннера или укажите URL изображения.'
    return
  }

  saving.value = true
  try {
    const payload = {
      title: form.title.trim(),
      subtitle: form.subtitle.trim(),
      badgeText: form.badgeText.trim() || 'Ad',
      ctaText: form.ctaText.trim() || 'Open',
      showBadge: form.showBadge,
      showTitle: form.showTitle,
      showCta: form.showCta,
      targetUrl: form.targetUrl.trim(),
      ...(form.imageBase64 ? { imageBase64: form.imageBase64 } : {}),
      ...(!form.imageBase64 && form.imageUrl.trim() ? { imageUrl: form.imageUrl.trim() } : {}),
      isActive: form.isActive,
    }

    if (editingId.value) {
      const res = await apiRequest<{ success: boolean; banner: AdBanner }>(
        `/admin/velvet/banners/${editingId.value}`,
        { method: 'PUT', body: payload }
      )
      if (res.success) {
        const idx = banners.value.findIndex((b) => b.id === res.banner.id)
        if (idx >= 0) banners.value[idx] = res.banner
        resetForm()
        notifySuccess('Баннер обновлён.')
      }
    } else {
      const res = await apiRequest<{ success: boolean; banner: AdBanner }>(
        '/admin/velvet/banners',
        { method: 'POST', body: payload }
      )
      if (res.success) {
        banners.value.push(res.banner)
        resetForm()
        notifySuccess('Баннер загружен и добавлен в очередь показа.')
      }
    }
  } catch (err) {
    errorMsg.value = friendlyApiError(err, 'Не удалось сохранить баннер.')
  } finally {
    saving.value = false
  }
}

async function saveSettings(preset?: number) {
  if (preset !== undefined) intervalProfiles.value = preset
  if (intervalProfiles.value < 9) intervalProfiles.value = 9
  savingSettings.value = true
  errorMsg.value = ''
  try {
    const res = await apiRequest<{ success: boolean; settings: { intervalProfiles: number } }>(
      '/admin/velvet/banners/settings',
      {
        method: 'PUT',
        body: { intervalProfiles: Number(intervalProfiles.value) },
      }
    )
    if (res.success) {
      intervalProfiles.value = res.settings.intervalProfiles
      notifySuccess(`Частота сохранена: 1 баннер каждые ${intervalProfiles.value} анкет.`)
    }
  } catch (err) {
    errorMsg.value = friendlyApiError(err, 'Не удалось сохранить частоту показа.')
  } finally {
    savingSettings.value = false
  }
}

async function toggleActive(banner: AdBanner) {
  const next = !banner.isActive
  banner.isActive = next
  try {
    await apiRequest(`/admin/velvet/banners/${banner.id}`, {
      method: 'PUT',
      body: { isActive: next },
    })
    notifySuccess(next ? 'Баннер включён.' : 'Баннер поставлен на паузу.')
  } catch (err) {
    banner.isActive = !next
    errorMsg.value = friendlyApiError(err, 'Не удалось изменить статус баннера.')
  }
}

async function persistOrder(nextList: AdBanner[]) {
  banners.value = nextList.map((b, idx) => ({ ...b, sortOrder: idx }))
  reordering.value = true
  try {
    const res = await apiRequest<{ success: boolean; banners: AdBanner[] }>(
      '/admin/velvet/banners/reorder',
      {
        method: 'PATCH',
        body: { ids: banners.value.map((b) => b.id) },
      }
    )
    if (res.success) {
      banners.value = res.banners
      notifySuccess('Порядок показа баннеров сохранён.')
    }
  } catch (err) {
    errorMsg.value = friendlyApiError(err, 'Не удалось сохранить новый порядок.')
    await loadBanners()
  } finally {
    reordering.value = false
  }
}

async function moveBanner(index: number, delta: -1 | 1) {
  const target = index + delta
  if (target < 0 || target >= banners.value.length) return
  const next = [...banners.value]
  const [moved] = next.splice(index, 1)
  if (!moved) return
  next.splice(target, 0, moved)
  await persistOrder(next)
}

function onDragStart(id: string) {
  dragId.value = id
}

async function onDropOnRow(targetId: string) {
  const sourceId = dragId.value
  dragId.value = null
  if (!sourceId || sourceId === targetId) return
  const fromIdx = banners.value.findIndex((b) => b.id === sourceId)
  const toIdx = banners.value.findIndex((b) => b.id === targetId)
  if (fromIdx < 0 || toIdx < 0) return
  const next = [...banners.value]
  const [moved] = next.splice(fromIdx, 1)
  if (!moved) return
  next.splice(toIdx, 0, moved)
  await persistOrder(next)
}

async function deleteBanner(id: string) {
  if (confirmDeleteId.value !== id) {
    confirmDeleteId.value = id
    return
  }
  confirmDeleteId.value = null
  try {
    await apiRequest(`/admin/velvet/banners/${id}`, { method: 'DELETE' })
    banners.value = banners.value.filter((b) => b.id !== id)
    if (editingId.value === id) resetForm()
    notifySuccess('Баннер удалён.')
  } catch (err) {
    errorMsg.value = friendlyApiError(err, 'Не удалось удалить баннер.')
  }
}

onMounted(loadBanners)
</script>

<template>
  <div class="container-fluid px-0">
    <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
      <div>
        <h2 class="mb-1">Баннеры и реклама</h2>
        <p class="text-muted small mb-0">
          Карточки баннеров выглядят один в один с карточками моделей в ленте Finder, ведут на вашу ссылку и идут в заданном порядке.
        </p>
      </div>
      <div class="d-flex align-items-center gap-2">
        <span class="badge bg-light text-dark border px-3 py-2">
          Активных моделей: <strong>{{ activeModelsCount }}</strong>
        </span>
        <span class="badge bg-primary-subtle text-primary border border-primary-subtle px-3 py-2">
          Активных баннеров: <strong>{{ activeCount }}</strong>
        </span>
      </div>
    </div>

    <div v-if="errorMsg" class="alert alert-danger py-2" data-testid="banner-error">{{ errorMsg }}</div>
    <div v-if="successMsg" class="alert alert-success py-2" data-testid="banner-success">{{ successMsg }}</div>

    <!-- Frequency Settings Card -->
    <div class="card shadow-sm mb-4">
      <div class="card-body d-flex flex-wrap align-items-center justify-content-between gap-3">
        <div>
          <h6 class="mb-1 fw-bold">Частота показа в ленте анкет</h6>
          <div class="text-muted small">
            Ограничение: <strong>не чаще 1 баннера на 9–10 анкет</strong> (минимум 9 анкет между баннерами).
          </div>
        </div>
        <div class="d-flex flex-wrap align-items-center gap-2">
          <div class="d-flex align-items-center gap-1" role="group">
            <button
              type="button"
              class="freq-pill"
              :class="{ 'is-active': intervalProfiles === 9 }"
              :disabled="savingSettings"
              @click="saveSettings(9)"
            >
              1 на 9 анкет
            </button>
            <button
              type="button"
              class="freq-pill"
              :class="{ 'is-active': intervalProfiles === 10 }"
              :disabled="savingSettings"
              @click="saveSettings(10)"
            >
              1 на 10 анкет
            </button>
          </div>
          <div class="input-group input-group-sm" style="width: 195px">
            <span class="input-group-text">Каждые</span>
            <input
              v-model.number="intervalProfiles"
              type="number"
              min="9"
              max="100"
              class="form-control"
              data-testid="banner-interval-input"
            />
            <button
              type="button"
              class="btn btn-dark"
              :disabled="savingSettings"
              data-testid="banner-interval-save"
              @click="saveSettings()"
            >
              Ок
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- Upload / Editor + Live Preview 1:1 with Finder Model Card -->
    <div class="row g-4 mb-4">
      <div class="col-lg-8">
        <div class="card shadow-sm h-100">
          <div class="card-header bg-white d-flex justify-content-between align-items-center">
            <h5 class="mb-0">{{ editingId ? 'Редактировать баннер' : 'Подгрузить новый баннер' }}</h5>
            <button v-if="editingId" type="button" class="btn btn-sm btn-outline-secondary" @click="resetForm">
              Отменить редактирование
            </button>
          </div>
          <div class="card-body">
            <div class="row g-3">
              <div class="col-md-6">
                <label class="form-label fw-semibold small">Загрузить картинку (формат как фото модели)</label>
                <input
                  ref="fileInputRef"
                  type="file"
                  accept="image/*"
                  class="form-control"
                  data-testid="banner-file-input"
                  @change="onFileSelected"
                />
                <div class="form-text">Автоматически кадрируется 3:3.65 (900×1095) как карточка модели.</div>
              </div>
              <div class="col-md-6">
                <label class="form-label fw-semibold small">Или URL изображения (если без загрузки)</label>
                <input
                  v-model="form.imageUrl"
                  type="text"
                  class="form-control"
                  placeholder="https://... или /user-content/..."
                  data-testid="banner-image-url-input"
                />
              </div>

              <div class="col-12">
                <label class="form-label fw-semibold small">Ссылка при клике (куда ведёт) *</label>
                <input
                  v-model="form.targetUrl"
                  type="text"
                  class="form-control"
                  maxlength="500"
                  placeholder="https://example.com или /wheel"
                  data-testid="banner-url-input"
                />
              </div>

              <div class="col-md-4">
                <div class="d-flex justify-content-between align-items-center mb-1">
                  <label class="form-label fw-semibold small mb-0">Заголовок</label>
                  <div class="form-check form-switch mb-0">
                    <input
                      id="banner-show-title-chk"
                      v-model="form.showTitle"
                      class="form-check-input"
                      type="checkbox"
                      data-testid="banner-show-title"
                    />
                    <label class="form-check-label small" for="banner-show-title-chk">
                      {{ form.showTitle ? 'Вкл' : 'Выкл' }}
                    </label>
                  </div>
                </div>
                <input
                  v-model="form.title"
                  type="text"
                  class="form-control"
                  maxlength="80"
                  :disabled="!form.showTitle"
                  placeholder="Например: VIP Club"
                  data-testid="banner-title-input"
                />
              </div>

              <div class="col-md-4">
                <div class="d-flex justify-content-between align-items-center mb-1">
                  <label class="form-label fw-semibold small mb-0">Кнопка снизу</label>
                  <div class="form-check form-switch mb-0">
                    <input
                      id="banner-show-cta-chk"
                      v-model="form.showCta"
                      class="form-check-input"
                      type="checkbox"
                      data-testid="banner-show-cta"
                    />
                    <label class="form-check-label small" for="banner-show-cta-chk">
                      {{ form.showCta ? 'Вкл' : 'Выкл' }}
                    </label>
                  </div>
                </div>
                <input
                  v-model="form.ctaText"
                  type="text"
                  class="form-control"
                  maxlength="40"
                  :disabled="!form.showCta"
                  placeholder="Open"
                  data-testid="banner-cta-input"
                />
              </div>

              <div class="col-md-4">
                <div class="d-flex justify-content-between align-items-center mb-1">
                  <label class="form-label fw-semibold small mb-0">Метка Ad</label>
                  <div class="form-check form-switch mb-0">
                    <input
                      id="banner-show-badge-chk"
                      v-model="form.showBadge"
                      class="form-check-input"
                      type="checkbox"
                      data-testid="banner-show-badge"
                    />
                    <label class="form-check-label small" for="banner-show-badge-chk">
                      {{ form.showBadge ? 'Вкл' : 'Выкл' }}
                    </label>
                  </div>
                </div>
                <input
                  v-model="form.badgeText"
                  type="text"
                  class="form-control"
                  maxlength="32"
                  :disabled="!form.showBadge"
                  placeholder="Ad"
                  data-testid="banner-badge-input"
                />
              </div>

              <div class="col-12">
                <div class="form-check form-switch">
                  <input id="banner-active-chk" v-model="form.isActive" class="form-check-input" type="checkbox" />
                  <label class="form-check-label fw-semibold small" for="banner-active-chk">Показывать баннер в ленте</label>
                </div>
              </div>
            </div>

            <div class="mt-4 d-flex gap-2">
              <button
                type="button"
                class="btn btn-primary px-4"
                :disabled="saving"
                data-testid="banner-submit-btn"
                @click="saveBanner"
              >
                {{ saving ? 'Сохранение...' : editingId ? 'Сохранить изменения' : 'Добавить баннер' }}
              </button>
              <button v-if="editingId" type="button" class="btn btn-outline-secondary" @click="resetForm">
                Сбросить
              </button>
            </div>
          </div>
        </div>
      </div>

      <!-- 1:1 Live Preview matching FinderPage model card -->
      <div class="col-lg-4">
        <div class="card shadow-sm h-100">
          <div class="card-header bg-white">
            <h6 class="mb-0 fw-bold">Предпросмотр (1 в 1 с карточкой модели)</h6>
          </div>
          <div class="card-body d-flex justify-content-center align-items-center bg-light">
            <div class="ad-preview-card-wrap">
              <img
                v-if="previewImage"
                :src="previewImage"
                alt="Предпросмотр баннера"
                class="ad-preview-photo"
              />
              <div v-else class="ad-preview-placeholder">
                Выберите картинку баннера
              </div>
              <div v-if="form.showTitle || form.showCta" class="ad-preview-gradient" />

              <div v-if="form.showBadge && form.badgeText.trim()" class="ad-preview-top-left">
                <span class="ad-preview-pill">{{ form.badgeText.trim() }}</span>
              </div>

              <div v-if="form.showTitle || form.showCta" class="ad-preview-footer">
                <div v-if="form.showTitle" class="ad-preview-name-row">
                  <span class="ad-preview-dot" />
                  <span class="ad-preview-name">{{ form.title.trim() || 'Заголовок баннера' }}</span>
                </div>
                <div v-if="form.showCta" class="ad-preview-cta">
                  {{ form.ctaText.trim() || 'Open' }} ↗
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- Banner Queue / Ordering Table -->
    <div class="card shadow-sm">
      <div class="card-header bg-white d-flex justify-content-between align-items-center">
        <div>
          <h5 class="mb-0">Очередь и порядок баннеров</h5>
          <div class="text-muted small">
            Перетаскивайте строки мышкой или используйте кнопки ↑ ↓ для изменения порядка показа.
          </div>
        </div>
        <span v-if="reordering" class="badge bg-warning text-dark">Сохраняю порядок...</span>
      </div>

      <div v-if="loading" class="p-4 text-center text-muted">Загрузка...</div>
      <div v-else-if="banners.length === 0" class="p-4 text-center text-muted">
        Баннеров пока нет. Подгрузите первый баннер в форме выше.
      </div>
      <div v-else class="table-responsive">
        <table class="table table-hover align-middle mb-0" data-testid="banners-table">
          <thead class="table-light">
            <tr>
              <th style="width: 110px">Порядок</th>
              <th style="width: 78px">Превью</th>
              <th>Заголовок / Ссылка</th>
              <th>Кнопка / Метка</th>
              <th>Клики</th>
              <th>Статус</th>
              <th style="width: 240px">Действия</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="(b, idx) in banners"
              :key="b.id"
              draggable="true"
              :data-testid="`banner-row-${b.id}`"
              :class="{ 'table-active': dragId === b.id }"
              style="cursor: grab"
              @dragstart="onDragStart(b.id)"
              @dragover.prevent
              @drop="onDropOnRow(b.id)"
            >
              <td>
                <div class="d-flex align-items-center gap-1">
                  <span class="badge bg-secondary me-1" data-testid="banner-order-num">#{{ idx + 1 }}</span>
                  <button
                    type="button"
                    class="order-btn"
                    :disabled="idx === 0 || reordering"
                    title="Поднять выше"
                    data-testid="banner-move-up"
                    @click="moveBanner(idx, -1)"
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    class="order-btn"
                    :disabled="idx === banners.length - 1 || reordering"
                    title="Опустить ниже"
                    data-testid="banner-move-down"
                    @click="moveBanner(idx, 1)"
                  >
                    ↓
                  </button>
                </div>
              </td>
              <td>
                <img :src="b.imageUrl" :alt="b.title" class="ad-table-thumb" />
              </td>
              <td>
                <div class="fw-bold">
                  <template v-if="b.showTitle && b.title">{{ b.title }}</template>
                  <span v-else class="text-muted fw-normal">Без заголовка</span>
                </div>
                <a :href="b.targetUrl" target="_blank" rel="noopener noreferrer" class="small text-decoration-none">
                  {{ b.targetUrl }}
                </a>
                <div class="text-muted" style="font-size: 11px">Добавлен {{ formatRuDate(b.createdAt) }}</div>
              </td>
              <td>
                <div class="d-flex flex-wrap gap-1">
                  <span v-if="b.showCta" class="badge bg-success-subtle text-success">{{ b.ctaText }}</span>
                  <span v-else class="badge bg-light text-muted border">Без кнопки</span>
                  <span v-if="b.showBadge && b.badgeText" class="badge bg-dark-subtle text-dark">{{ b.badgeText }}</span>
                  <span v-else class="badge bg-light text-muted border">Без метки</span>
                </div>
              </td>
              <td>
                <strong>{{ b.clicksCount }}</strong>
              </td>
              <td>
                <button
                  type="button"
                  class="btn btn-sm"
                  :class="b.isActive ? 'btn-success' : 'btn-outline-secondary'"
                  @click="toggleActive(b)"
                >
                  {{ b.isActive ? 'Активен' : 'Пауза' }}
                </button>
              </td>
              <td>
                <div class="d-flex gap-2">
                  <button
                    type="button"
                    class="btn btn-sm btn-outline-primary"
                    data-testid="banner-edit-btn"
                    @click="startEdit(b)"
                  >
                    Изменить
                  </button>
                  <button
                    type="button"
                    class="btn btn-sm"
                    :class="confirmDeleteId === b.id ? 'btn-danger' : 'btn-outline-danger'"
                    data-testid="banner-delete-btn"
                    @click="deleteBanner(b.id)"
                  >
                    {{ confirmDeleteId === b.id ? 'Точно удалить?' : 'Удалить' }}
                  </button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  </div>
</template>

<style scoped>
.ad-preview-card-wrap {
  position: relative;
  width: 240px;
  aspect-ratio: 3 / 3.65;
  border-radius: 16px;
  overflow: hidden;
  background: #e5ecf6;
  box-shadow: 0 10px 26px rgba(21, 50, 92, 0.14);
  border: 1px solid rgba(255, 255, 255, 0.85);
}

.ad-preview-photo {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.ad-preview-placeholder {
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #64748b;
  font-size: 13px;
  font-weight: 600;
  text-align: center;
  padding: 16px;
}

.ad-preview-gradient {
  position: absolute;
  inset: 0;
  background: linear-gradient(180deg, rgba(11, 31, 77, 0.14) 0%, rgba(0, 0, 0, 0) 35%, rgba(9, 20, 44, 0.82) 100%);
  pointer-events: none;
}

.ad-preview-top-left {
  position: absolute;
  top: 10px;
  left: 10px;
}

.ad-preview-pill {
  background: rgba(16, 32, 61, 0.62);
  color: #ffffff;
  font-size: 11px;
  font-weight: 600;
  padding: 3px 8px;
  border-radius: 8px;
}

.ad-preview-footer {
  position: absolute;
  left: 10px;
  right: 10px;
  bottom: 10px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.ad-preview-name-row {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  color: #ffffff;
  text-shadow: 0 2px 8px rgba(0, 0, 0, 0.6);
}

.ad-preview-dot {
  width: 9px;
  height: 9px;
  border-radius: 50%;
  background: #22c55e;
  box-shadow: 0 0 0 2px rgba(255, 255, 255, 0.75);
  flex-shrink: 0;
}

.ad-preview-name {
  font-size: 18px;
  font-weight: 700;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.ad-preview-cta {
  border-radius: 10px;
  padding: 8px 10px;
  font-size: 12.5px;
  font-weight: 700;
  color: #ffffff;
  text-align: center;
  background: linear-gradient(135deg, #52b737 0%, #3a8d28 100%);
  box-shadow: 0 4px 12px rgba(58, 125, 68, 0.4);
}

.ad-table-thumb {
  width: 54px;
  height: 66px;
  object-fit: cover;
  border-radius: 10px;
  border: 1px solid #e5e7eb;
}

.freq-pill {
  border: 1px solid #cbd5e1;
  background: #ffffff;
  color: #334155;
  border-radius: 8px;
  padding: 5px 11px;
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.15s ease;
}

.freq-pill.is-active {
  background: #ff6b35;
  border-color: #ff6b35;
  color: #ffffff;
}

.order-btn {
  width: 28px;
  height: 28px;
  border-radius: 7px;
  border: 1px solid #cbd5e1;
  background: #ffffff;
  color: #1e293b;
  font-size: 13px;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
}

.order-btn:hover:not(:disabled) {
  background: #f1f5f9;
  border-color: #94a3b8;
}

.order-btn:disabled {
  opacity: 0.35;
  background: #f8fafc;
  cursor: not-allowed;
}
</style>
