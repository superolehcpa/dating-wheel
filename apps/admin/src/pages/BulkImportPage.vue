<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import { apiRequest } from '../composables/useApi'

interface ImportRow {
  localId: string
  publicName: string
  age: number
  gender: 'female' | 'male' | 'unspecified' | 'other'
  country: string
  cityName: string
  work: string
  bio: string
  lookingFor: string
  traits: string
  hobbies: string
  email: string
  credits?: number
  photoFile: string
  photoBase64: string
  photoUrl: string
  previewUrl: string
}

interface UploadedPhoto {
  name: string
  baseName: string
  dataUrl: string
}

const rawText = ref('')
const rows = ref<ImportRow[]>([])
const uploadedPhotos = ref<UploadedPhoto[]>([])
const parseError = ref('')
const importing = ref(false)
const progress = reactive({ done: 0, total: 0 })
const result = ref<{
  created: number
  updated: number
  skipped: number
  failed: number
  errors: { index: number; name: string; message: string }[]
} | null>(null)

const options = reactive({
  defaultGender: 'female' as 'female' | 'male' | 'unspecified' | 'other',
  defaultCountry: 'Austria',
  defaultCredits: 20,
  defaultVerified: true,
  defaultOnline: true,
  defaultSource: 'direct' as 'direct' | 'agency',
  defaultAgencyName: '',
  defaultFreeAccount: false,
  defaultRevenueSharePct: 50,
  generateAvatarIfEmpty: true,
  updateExisting: true,
})

const siteFinderUrl = `${(__APP_CONFIG__.FRONTEND_URL || '').replace(/\/+$/, '')}/finder`

const SAMPLE_CSV = `publicName,age,gender,country,cityName,work,lookingFor,traits,hobbies,bio,email
Sofia,25,female,Austria,Vienna,Art Curator,Serious relationship,"Warm,Creative,Curious","Museums,Coffee,Yoga",Love quiet mornings with espresso and modern galleries.,
Elena,28,female,Czech Republic,Prague,UX Designer,Serious relationship,"Calm,Witty,Kind","Design,Hiking,Cinema",Looking for genuine conversations and weekend trips.,
Marta,27,female,Poland,Warsaw,Architect,Friendship & Romance,"Honest,Open,Energetic","Photography,Travel,Jazz",Adore old European streets and live acoustic concerts.,
Alina,24,female,Germany,Munich,Marketing Lead,Serious relationship,"Cheerful,Loyal,Smart","Tennis,Cooking,Books",Enjoy cooking Mediterranean dinners and long walks.,
Klara,30,female,Hungary,Budapest,Florist,Serious relationship,"Gentle,Thoughtful,Artistic","Botany,Wine,Cycling",Finding beauty in small details and honest people.,
Daniel,31,male,Germany,Berlin,Product Manager,Serious relationship,"Calm,Supportive,Curious","Running,Espresso,Jazz",Happy to grab a coffee or explore a new city together.,`

function uid() {
  return Math.random().toString(36).slice(2, 10)
}

function splitCsvLine(line: string, delimiter: string): string[] {
  const out: string[] = []
  let cur = ''
  let inQuotes = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"'
        i++
      } else {
        inQuotes = !inQuotes
      }
    } else if (ch === delimiter && !inQuotes) {
      out.push(cur.trim())
      cur = ''
    } else {
      cur += ch
    }
  }
  out.push(cur.trim())
  return out
}

function normalizeGender(val: unknown): 'female' | 'male' | 'unspecified' | 'other' {
  const s = String(val || '').trim().toLowerCase()
  if (['female', 'f', 'woman', 'ж', 'жен', 'женский'].includes(s)) return 'female'
  if (['male', 'm', 'man', 'м', 'муж', 'мужской'].includes(s)) return 'male'
  if (s === 'other') return 'other'
  return options.defaultGender
}

function toImportRow(obj: Record<string, any>): ImportRow | null {
  const name = String(obj.publicName || obj.name || obj.firstName || obj.Имя || '').trim()
  if (!name) return null
  const rawAge = Number(obj.age || obj.Возраст || 26)
  const age = Number.isFinite(rawAge) && rawAge >= 18 && rawAge <= 99 ? Math.round(rawAge) : 26
  const photoFile = String(obj.photoFile || obj.photo || obj.image || '').trim()
  const photoUrl = String(obj.photoUrl || obj.avatarUrl || '').trim()
  const photoBase64 = String(obj.photoBase64 || '').trim()
  return {
    localId: uid(),
    publicName: name,
    age,
    gender: obj.gender || obj.Пол ? normalizeGender(obj.gender || obj.Пол) : options.defaultGender,
    country: String(obj.country || obj.Страна || options.defaultCountry || '').trim(),
    cityName: String(obj.cityName || obj.city || obj.Город || '').trim(),
    work: String(obj.work || obj.occupation || obj.Профессия || '').trim(),
    bio: String(obj.bio || obj.about || obj.Описание || '').trim(),
    lookingFor: String(obj.lookingFor || 'Serious relationship').trim(),
    traits: Array.isArray(obj.traits) ? obj.traits.join(', ') : String(obj.traits || '').trim(),
    hobbies: Array.isArray(obj.hobbies) ? obj.hobbies.join(', ') : String(obj.hobbies || '').trim(),
    email: String(obj.email || '').trim(),
    credits: obj.credits !== undefined && obj.credits !== '' ? Number(obj.credits) : undefined,
    photoFile,
    photoBase64,
    photoUrl,
    previewUrl: photoBase64 || photoUrl || '',
  }
}

function attachUploadedPhotosToRows(targetRows: ImportRow[]) {
  if (uploadedPhotos.value.length === 0) return targetRows
  const unused = [...uploadedPhotos.value]

  for (const row of targetRows) {
    if (row.photoBase64 || !row.photoFile) continue
    const needle = row.photoFile.toLowerCase().replace(/\.[a-z0-9]+$/, '')
    const idx = unused.findIndex(
      (p) => p.name.toLowerCase() === row.photoFile.toLowerCase() || p.baseName === needle
    )
    if (idx >= 0) {
      const [picked] = unused.splice(idx, 1)
      if (picked) {
        row.photoBase64 = picked.dataUrl
        row.previewUrl = picked.dataUrl
      }
    }
  }

  for (const row of targetRows) {
    if (row.photoBase64 || row.photoUrl || unused.length === 0) continue
    const nextPhoto = unused.shift()
    if (nextPhoto) {
      row.photoBase64 = nextPhoto.dataUrl
      row.previewUrl = nextPhoto.dataUrl
      row.photoFile = nextPhoto.name
    }
  }
  return targetRows
}

function parseInput() {
  parseError.value = ''
  result.value = null
  const txt = rawText.value.trim()
  if (!txt) {
    rows.value = []
    return
  }

  try {
    if (txt.startsWith('[') || txt.startsWith('{')) {
      const parsed = JSON.parse(txt)
      const list = Array.isArray(parsed) ? parsed : Array.isArray(parsed.profiles) ? parsed.profiles : [parsed]
      const mapped = list.map((item: any) => toImportRow(item)).filter(Boolean) as ImportRow[]
      rows.value = attachUploadedPhotosToRows(mapped)
      return
    }

    const lines = txt
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
    if (lines.length === 0) return

    const firstLine = lines[0]!
    const delimiter = firstLine.includes(';') && !firstLine.includes(',') ? ';' : ','
    const firstCells = splitCsvLine(firstLine, delimiter)
    const headerKeys = new Set([
      'publicname',
      'name',
      'firstname',
      'age',
      'gender',
      'country',
      'cityname',
      'city',
      'work',
      'bio',
      'email',
      'имя',
      'возраст',
      'город',
    ])
    const hasHeader = firstCells.some((c) => headerKeys.has(c.toLowerCase()))
    const headers = hasHeader
      ? firstCells
      : ['publicName', 'age', 'gender', 'country', 'cityName', 'work', 'bio']
    const dataLines = hasHeader ? lines.slice(1) : lines

    const mapped: ImportRow[] = []
    for (const line of dataLines) {
      const vals = splitCsvLine(line, delimiter)
      const obj: Record<string, string> = {}
      headers.forEach((h, idx) => {
        obj[h] = vals[idx] ?? ''
      })
      const r = toImportRow(obj)
      if (r) mapped.push(r)
    }
    rows.value = attachUploadedPhotosToRows(mapped)
    if (rows.value.length === 0) {
      parseError.value = 'Не удалось найти анкеты. Проверьте формат колонок.'
    }
  } catch (e: any) {
    parseError.value = e?.message || 'Ошибка разбора текста'
  }
}

async function handleTextFile(ev: Event) {
  const input = ev.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  rawText.value = await file.text()
  parseInput()
  input.value = ''
}

function compressImageToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const img = new Image()
      img.onload = () => {
        const maxDim = 900
        let { width, height } = img
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height)
          width = Math.round(width * ratio)
          height = Math.round(height * ratio)
        }
        const canvas = document.createElement('canvas')
        canvas.width = width
        canvas.height = height
        const ctx = canvas.getContext('2d')
        if (!ctx) return resolve(String(reader.result))
        ctx.drawImage(img, 0, 0, width, height)
        resolve(canvas.toDataURL('image/jpeg', 0.85))
      }
      img.onerror = reject
      img.src = String(reader.result)
    }
    reader.onerror = reject
    reader.readAsDataURL(file)
  })
}

async function handlePhotosUpload(ev: Event) {
  const input = ev.target as HTMLInputElement
  const files = Array.from(input.files || [])
  if (files.length === 0) return

  for (const file of files) {
    const dataUrl = await compressImageToDataUrl(file)
    uploadedPhotos.value.push({
      name: file.name,
      baseName: file.name.toLowerCase().replace(/\.[a-z0-9]+$/, ''),
      dataUrl,
    })
  }

  if (rows.value.length > 0) {
    rows.value = attachUploadedPhotosToRows([...rows.value])
  } else {
    createRowsFromPhotosOnly()
  }
  input.value = ''
}

function createRowsFromPhotosOnly() {
  rows.value = uploadedPhotos.value.map((photo) => {
    const parts = photo.name.replace(/\.[a-z0-9]+$/, '').split(/[_\-\s]+/)
    const cleanName = (parts[0] || 'User').replace(/^\w/, (c) => c.toUpperCase())
    const maybeAge = parts.find((p) => /^\d{2}$/.test(p))
    const ageNum = maybeAge ? Math.min(99, Math.max(18, Number(maybeAge))) : 26
    const maybeCity = parts.find((p, idx) => idx > 0 && p !== maybeAge && p.length > 2) || ''
    return {
      localId: uid(),
      publicName: cleanName,
      age: ageNum,
      gender: options.defaultGender,
      country: options.defaultCountry,
      cityName: maybeCity ? maybeCity.replace(/^\w/, (c) => c.toUpperCase()) : '',
      work: '',
      bio: '',
      lookingFor: 'Serious relationship',
      traits: '',
      hobbies: '',
      email: '',
      photoFile: photo.name,
      photoBase64: photo.dataUrl,
      photoUrl: '',
      previewUrl: photo.dataUrl,
    }
  })
}

function loadSample() {
  rawText.value = SAMPLE_CSV
  parseInput()
}

function downloadTemplate(format: 'csv' | 'json') {
  const content =
    format === 'csv'
      ? SAMPLE_CSV
      : JSON.stringify(
          [
            {
              publicName: 'Sofia',
              age: 25,
              gender: 'female',
              country: 'Austria',
              cityName: 'Vienna',
              work: 'Art Curator',
              traits: ['Warm', 'Creative'],
              hobbies: ['Museums', 'Coffee'],
              bio: 'Love quiet mornings with espresso.',
            },
          ],
          null,
          2
        )
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `velvet-profiles-template.${format}`
  a.click()
  URL.revokeObjectURL(url)
}

function removeRow(id: string) {
  rows.value = rows.value.filter((r) => r.localId !== id)
}

function clearAll() {
  rawText.value = ''
  rows.value = []
  uploadedPhotos.value = []
  result.value = null
  parseError.value = ''
}

const readyCount = computed(() => rows.value.length)

async function runBulkImport() {
  if (rows.value.length === 0 || importing.value) return
  importing.value = true
  parseError.value = ''
  result.value = null
  progress.done = 0
  progress.total = rows.value.length

  const summaryAcc = {
    created: 0,
    updated: 0,
    skipped: 0,
    failed: 0,
    errors: [] as { index: number; name: string; message: string }[],
  }

  const BATCH_SIZE = 15
  try {
    for (let i = 0; i < rows.value.length; i += BATCH_SIZE) {
      const slice = rows.value.slice(i, i + BATCH_SIZE).map((r) => ({
        publicName: r.publicName,
        age: r.age,
        gender: r.gender,
        country: r.country,
        cityName: r.cityName,
        work: r.work,
        bio: r.bio,
        lookingFor: r.lookingFor,
        traits: r.traits,
        hobbies: r.hobbies,
        email: r.email || undefined,
        credits: r.credits,
        photoBase64: r.photoBase64 || undefined,
        photoUrl: r.photoUrl || undefined,
      }))

      const res = await apiRequest<{
        success: boolean
        summary: {
          created: number
          updated: number
          skipped: number
          failed: number
          errors: { index: number; name: string; message: string }[]
        }
      }>('/admin/velvet/profiles/bulk-import', {
        method: 'POST',
        body: { profiles: slice, options },
      })

      if (res.success && res.summary) {
        summaryAcc.created += res.summary.created
        summaryAcc.updated += res.summary.updated
        summaryAcc.skipped += res.summary.skipped
        summaryAcc.failed += res.summary.failed
        summaryAcc.errors.push(
          ...res.summary.errors.map((e) => ({ ...e, index: e.index + i }))
        )
      }
      progress.done = Math.min(rows.value.length, i + slice.length)
    }
    result.value = summaryAcc
  } catch (err: any) {
    parseError.value = err?.message || 'Ошибка при импорте анкет'
  } finally {
    importing.value = false
  }
}
</script>

<template>
  <div>
    <div class="d-flex justify-content-between align-items-center mb-3 gap-2 flex-wrap">
      <div>
        <h2 class="mb-1">Массовый импорт анкет</h2>
        <div class="text-muted small">
          Загрузите список анкет из CSV / JSON или просто выберите пачку фотографий с компьютера
        </div>
      </div>
      <div class="d-flex gap-2 flex-wrap">
        <button type="button" class="btn btn-outline-primary btn-sm" @click="loadSample">
          Вставить пример (6 анкет)
        </button>
        <button type="button" class="btn btn-outline-secondary btn-sm" @click="downloadTemplate('csv')">
          Шаблон CSV
        </button>
        <button type="button" class="btn btn-outline-secondary btn-sm" @click="downloadTemplate('json')">
          Шаблон JSON
        </button>
      </div>
    </div>

    <div class="row g-3 mb-3">
      <!-- Input Box -->
      <div class="col-lg-8">
        <div class="card h-100">
          <div class="card-body d-flex flex-column gap-3">
            <div class="d-flex justify-content-between align-items-center flex-wrap gap-2">
              <strong>1. Данные анкет (CSV или JSON)</strong>
              <div class="d-flex gap-2 flex-wrap">
                <label class="btn btn-sm btn-outline-dark mb-0" style="cursor: pointer">
                  Загрузить .csv / .json
                  <input type="file" accept=".csv,.json,.txt" class="d-none" @change="handleTextFile" />
                </label>
                <label class="btn btn-sm btn-primary mb-0" style="cursor: pointer">
                  Загрузить фото пачкой ({{ uploadedPhotos.length }})
                  <input type="file" accept="image/*" multiple class="d-none" @change="handlePhotosUpload" />
                </label>
              </div>
            </div>

            <textarea
              v-model="rawText"
              rows="7"
              class="form-control font-monospace small"
              placeholder="Вставьте CSV или JSON (например: publicName,age,gender,country,cityName,bio) или просто нажмите «Загрузить фото пачкой»"
              @input="parseInput"
            />

            <div v-if="parseError" class="alert alert-danger py-2 mb-0 small">{{ parseError }}</div>
            <div v-else class="text-muted small">
              Поддерживаются разделители <code>,</code> и <code>;</code>, JSON-массивы, а также импорт одних только фото (имя файла вида <code>Anna_25_Vienna.jpg</code>).
            </div>
          </div>
        </div>
      </div>

      <!-- Default Options -->
      <div class="col-lg-4">
        <div class="card h-100">
          <div class="card-body d-flex flex-column gap-2">
            <strong>2. Настройки по умолчанию</strong>

            <div class="row g-2 mt-1">
              <div class="col-6">
                <label class="form-label small mb-1">Пол по умолч.</label>
                <select v-model="options.defaultGender" class="form-select form-select-sm" @change="parseInput">
                  <option value="female">Female</option>
                  <option value="male">Male</option>
                  <option value="other">Other</option>
                </select>
              </div>
              <div class="col-6">
                <label class="form-label small mb-1">Стартовые кредиты</label>
                <input v-model.number="options.defaultCredits" type="number" min="0" class="form-control form-control-sm" />
              </div>
              <div class="col-12">
                <label class="form-label small mb-1">Страна по умолчанию</label>
                <input v-model="options.defaultCountry" type="text" class="form-control form-control-sm" />
              </div>
              <div class="col-6">
                <label class="form-label small mb-1">Источник анкет</label>
                <select v-model="options.defaultSource" class="form-select form-select-sm">
                  <option value="direct">Напрямую</option>
                  <option value="agency">От агентства</option>
                </select>
              </div>
              <div class="col-6">
                <label class="form-label small mb-1">Доля анкеты %</label>
                <input v-model.number="options.defaultRevenueSharePct" type="number" min="0" max="100" class="form-control form-control-sm" />
              </div>
              <div v-if="options.defaultSource === 'agency'" class="col-12">
                <label class="form-label small mb-1">Название агентства</label>
                <input v-model="options.defaultAgencyName" type="text" placeholder="Venus Agency" class="form-control form-control-sm" />
              </div>
            </div>

            <div class="form-check mt-1">
              <input id="optVerified" v-model="options.defaultVerified" class="form-check-input" type="checkbox" />
              <label class="form-check-label small" for="optVerified">Сразу верифицированы (✓)</label>
            </div>
            <div class="form-check">
              <input id="optFreeAccount" v-model="options.defaultFreeAccount" class="form-check-input" type="checkbox" />
              <label class="form-check-label small" for="optFreeAccount">Бесплатный режим аккаунта (0 cr)</label>
            </div>
            <div class="form-check">
              <input id="optOnline" v-model="options.defaultOnline" class="form-check-input" type="checkbox" />
              <label class="form-check-label small" for="optOnline">Показывать статус Online</label>
            </div>
            <div class="form-check">
              <input id="optGenAvatar" v-model="options.generateAvatarIfEmpty" class="form-check-input" type="checkbox" />
              <label class="form-check-label small" for="optGenAvatar">Генерировать портрет, если нет фото</label>
            </div>
            <div class="form-check">
              <input id="optUpsert" v-model="options.updateExisting" class="form-check-input" type="checkbox" />
              <label class="form-check-label small" for="optUpsert">Обновлять при совпадении email</label>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- Import Result Alert -->
    <div v-if="result && !importing" class="alert alert-success d-flex justify-content-between align-items-center flex-wrap gap-2">
      <div>
        <strong>Импорт завершён:</strong>
        создано <strong>{{ result.created }}</strong>,
        обновлено <strong>{{ result.updated }}</strong>,
        пропущено <strong>{{ result.skipped }}</strong>,
        ошибок <strong>{{ result.failed }}</strong>.
      </div>
      <div class="d-flex gap-2">
        <router-link to="/models" class="btn btn-sm btn-dark">Открыть анкеты моделей</router-link>
        <a :href="siteFinderUrl" class="btn btn-sm btn-outline-dark">Посмотреть на сайте →</a>
      </div>
    </div>

    <!-- Preview Table -->
    <div class="card">
      <div class="card-body">
        <div class="d-flex justify-content-between align-items-center mb-3 flex-wrap gap-2">
          <strong>3. Предпросмотр ({{ readyCount }} анкет)</strong>
          <div class="d-flex gap-2 align-items-center">
            <button v-if="readyCount > 0" type="button" class="btn btn-sm btn-outline-secondary" @click="clearAll">
              Очистить
            </button>
            <button
              type="button"
              class="btn btn-primary"
              :disabled="readyCount === 0 || importing"
              @click="runBulkImport"
            >
              {{
                importing
                  ? `Импорт... ${progress.done}/${progress.total}`
                  : `Импортировать ${readyCount} анкет`
              }}
            </button>
          </div>
        </div>

        <div v-if="readyCount === 0" class="text-center text-muted py-4">
          Пока нет анкет в предпросмотре — вставьте CSV/JSON выше, нажмите «Вставить пример» или загрузите пачку фото.
        </div>

        <div v-else class="table-responsive">
          <table class="table table-sm align-middle">
            <thead>
              <tr>
                <th>Фото</th>
                <th>Имя и возраст</th>
                <th>Пол</th>
                <th>Локация</th>
                <th>Профессия / Описание</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="r in rows" :key="r.localId">
                <td style="width: 56px">
                  <img
                    v-if="r.previewUrl"
                    :src="r.previewUrl"
                    alt="preview"
                    style="width: 42px; height: 42px; object-fit: cover; border-radius: 8px"
                  />
                  <span v-else class="badge bg-light text-dark border">Auto</span>
                </td>
                <td>
                  <strong>{{ r.publicName }}</strong>, {{ r.age }}
                  <div v-if="r.email" class="small text-muted">{{ r.email }}</div>
                </td>
                <td class="small">{{ r.gender }}</td>
                <td class="small">{{ [r.cityName, r.country].filter(Boolean).join(', ') || '—' }}</td>
                <td class="small" style="max-width: 340px">
                  <div v-if="r.work" class="fw-semibold">{{ r.work }}</div>
                  <div class="text-muted text-truncate">{{ r.bio || '—' }}</div>
                </td>
                <td class="text-end">
                  <button type="button" class="btn btn-sm btn-outline-danger" @click="removeRow(r.localId)">
                    ×
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  </div>
</template>
