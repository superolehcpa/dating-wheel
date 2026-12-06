<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { apiRequest } from '../composables/useApi'

type ButtonVariant = 'telegram' | 'x' | 'bonus' | 'primary' | 'dark' | 'outline'

interface MailActionButton {
  id: string
  label: string
  url?: string
  variant: ButtonVariant
  action: 'link' | 'claim_bonus'
  bonusCredits?: number
}

interface BroadcastConfig {
  senderName: string
  welcomeEnabled: boolean
  welcomeSendToChat: boolean
  welcomeSubject: string
  welcomeBody: string
  telegramUrl: string
  telegramLabel: string
  xUrl: string
  xLabel: string
  bonusCredits: number
}

interface RecipientOption {
  id: string
  publicName: string
  profileKind: string
  email: string
  country: string
}

interface AdminMailItem {
  id: string
  subject: string
  body: string
  isOfficial?: boolean
  campaignKey?: string
  buttons?: MailActionButton[]
  isUnlocked: boolean
  isRead: boolean
  createdAt: string
  sender: { id: string; publicName: string }
  recipient: { id: string; publicName: string }
}

const activeTab = ref<'broadcast' | 'welcome' | 'logs'>('broadcast')
const loading = ref(true)
const errorMsg = ref('')
const successMsg = ref('')

const officialAvatarUrl = ref('')
const counts = ref({ all: 0, clients: 0, models: 0 })
const recipients = ref<RecipientOption[]>([])
const mails = ref<AdminMailItem[]>([])

const welcomeConfig = reactive<BroadcastConfig>({
  senderName: 'DatingWheel',
  welcomeEnabled: true,
  welcomeSendToChat: false,
  welcomeSubject: '',
  welcomeBody: '',
  telegramUrl: '',
  telegramLabel: 'Subscribe to Telegram',
  xUrl: '',
  xLabel: 'Follow on X',
  bonusCredits: 20,
})
const savingWelcome = ref(false)
const testingWelcome = ref(false)
const backfillingWelcome = ref(false)

const broadcastForm = reactive({
  target: 'clients' as 'all' | 'clients' | 'models' | 'single',
  recipientProfileId: '',
  delivery: 'both' as 'mail' | 'chat' | 'both',
  subject: '',
  body: '',
  buttons: [] as MailActionButton[],
})
const sendingBroadcast = ref(false)

const welcomePreviewButtons = computed<MailActionButton[]>(() => {
  const list: MailActionButton[] = []
  if (welcomeConfig.telegramUrl.trim()) {
    list.push({
      id: 'telegram',
      label: welcomeConfig.telegramLabel || 'Subscribe to Telegram',
      url: welcomeConfig.telegramUrl,
      variant: 'telegram',
      action: 'link',
    })
  }
  if (welcomeConfig.xUrl.trim()) {
    list.push({
      id: 'x',
      label: welcomeConfig.xLabel || 'Follow on X',
      url: welcomeConfig.xUrl,
      variant: 'x',
      action: 'link',
    })
  }
  if (welcomeConfig.bonusCredits > 0) {
    list.push({
      id: 'claim_bonus',
      label: `Claim +${welcomeConfig.bonusCredits} Bonus Credits`,
      variant: 'bonus',
      action: 'claim_bonus',
      bonusCredits: welcomeConfig.bonusCredits,
    })
  }
  return list
})

async function loadData() {
  loading.value = true
  errorMsg.value = ''
  try {
    const res = await apiRequest<{
      success: boolean
      officialSender?: { primaryPhotoUrl?: string; publicName?: string }
      config?: BroadcastConfig
      counts?: { all: number; clients: number; models: number }
      recipients?: RecipientOption[]
      mails: AdminMailItem[]
    }>('/admin/velvet/mails')

    if (res.success) {
      mails.value = res.mails
      officialAvatarUrl.value = res.officialSender?.primaryPhotoUrl || ''
      if (res.counts) counts.value = res.counts
      if (res.recipients) {
        recipients.value = res.recipients
        if (!broadcastForm.recipientProfileId && res.recipients[0]) {
          broadcastForm.recipientProfileId = res.recipients[0].id
        }
      }
      if (res.config) {
        Object.assign(welcomeConfig, res.config)
      }
    }
  } catch (err: unknown) {
    errorMsg.value = err instanceof Error ? err.message : 'Ошибка загрузки данных'
  } finally {
    loading.value = false
  }
}

function addButton(preset: 'telegram' | 'x' | 'primary' | 'dark' | 'bonus') {
  const idx = broadcastForm.buttons.length + 1
  if (preset === 'telegram') {
    broadcastForm.buttons.push({
      id: `telegram_${idx}`,
      label: welcomeConfig.telegramLabel || 'Telegram Channel',
      url: welcomeConfig.telegramUrl || 'https://t.me/DatingWheel',
      variant: 'telegram',
      action: 'link',
    })
  } else if (preset === 'x') {
    broadcastForm.buttons.push({
      id: `x_${idx}`,
      label: welcomeConfig.xLabel || 'Follow on X',
      url: welcomeConfig.xUrl || 'https://x.com/DatingWheel',
      variant: 'x',
      action: 'link',
    })
  } else if (preset === 'bonus') {
    broadcastForm.buttons.push({
      id: 'claim_bonus',
      label: 'Claim +20 Credits',
      url: '',
      variant: 'bonus',
      action: 'claim_bonus',
      bonusCredits: 20,
    })
  } else {
    broadcastForm.buttons.push({
      id: `btn_${idx}`,
      label: preset === 'dark' ? 'Подробнее' : 'Открыть',
      url: 'https://t.me/DatingWheel',
      variant: preset,
      action: 'link',
    })
  }
}

function removeButton(index: number) {
  broadcastForm.buttons.splice(index, 1)
}

function fillBroadcastWithSocialOffer() {
  broadcastForm.subject = 'Подпишись на DatingWheel и получи +20 кредитов!'
  broadcastForm.body =
    'Привет! Оставайся на связи с командой DatingWheel — важные обновления, бонусы и новые анкеты выходят в наших каналах.\n\nПодпишись на наш Telegram-канал и X, чтобы забрать +20 бонусных кредитов!'
  broadcastForm.buttons = [
    {
      id: 'telegram',
      label: welcomeConfig.telegramLabel || 'Subscribe to Telegram',
      url: welcomeConfig.telegramUrl || 'https://t.me/DatingWheel',
      variant: 'telegram',
      action: 'link',
    },
    {
      id: 'x',
      label: welcomeConfig.xLabel || 'Follow on X',
      url: welcomeConfig.xUrl || 'https://x.com/DatingWheel',
      variant: 'x',
      action: 'link',
    },
    {
      id: 'claim_bonus',
      label: `Claim +${welcomeConfig.bonusCredits || 20} Credits`,
      url: '',
      variant: 'bonus',
      action: 'claim_bonus',
      bonusCredits: welcomeConfig.bonusCredits || 20,
    },
  ]
}

async function sendBroadcast() {
  errorMsg.value = ''
  successMsg.value = ''
  if (!broadcastForm.subject.trim() || !broadcastForm.body.trim()) {
    errorMsg.value = 'Укажите тему и текст рассылки.'
    return
  }
  sendingBroadcast.value = true
  try {
    const res = await apiRequest<{
      success: boolean
      recipientCount: number
      mailCount: number
      chatCount: number
    }>('/admin/velvet/broadcasts/send', {
      method: 'POST',
      body: {
        target: broadcastForm.target,
        recipientProfileId:
          broadcastForm.target === 'single' ? broadcastForm.recipientProfileId : undefined,
        delivery: broadcastForm.delivery,
        subject: broadcastForm.subject.trim(),
        body: broadcastForm.body.trim(),
        buttons: broadcastForm.buttons,
      },
    })
    if (res.success) {
      successMsg.value = `Рассылка отправлена от ${welcomeConfig.senderName}! Получателей: ${res.recipientCount} (писем: ${res.mailCount}, в чат: ${res.chatCount}).`
      broadcastForm.subject = ''
      broadcastForm.body = ''
      broadcastForm.buttons = []
      await loadData()
    }
  } catch (err: unknown) {
    errorMsg.value = err instanceof Error ? err.message : 'Ошибка при отправке рассылки'
  } finally {
    sendingBroadcast.value = false
  }
}

async function saveWelcomeSettings() {
  errorMsg.value = ''
  successMsg.value = ''
  savingWelcome.value = true
  try {
    const res = await apiRequest<{ success: boolean; config: BroadcastConfig }>(
      '/admin/velvet/broadcast-config',
      {
        method: 'PUT',
        body: { ...welcomeConfig },
      }
    )
    if (res.success) {
      Object.assign(welcomeConfig, res.config)
      successMsg.value = 'Настройки автоматического приветственного письма сохранены.'
    }
  } catch (err: unknown) {
    errorMsg.value = err instanceof Error ? err.message : 'Не удалось сохранить настройки'
  } finally {
    savingWelcome.value = false
  }
}

async function sendTestWelcome() {
  errorMsg.value = ''
  successMsg.value = ''
  testingWelcome.value = true
  try {
    await saveWelcomeSettings()
    await apiRequest('/admin/velvet/broadcasts/welcome-test', { method: 'POST' })
    successMsg.value = `Тестовое приветственное письмо от ${welcomeConfig.senderName} отправлено на ваш аккаунт (/mails).`
    await loadData()
  } catch (err: unknown) {
    errorMsg.value = err instanceof Error ? err.message : 'Ошибка тестовой отправки'
  } finally {
    testingWelcome.value = false
  }
}

async function backfillWelcome() {
  errorMsg.value = ''
  successMsg.value = ''
  backfillingWelcome.value = true
  try {
    const res = await apiRequest<{ success: boolean; sent: number; totalClients: number }>(
      '/admin/velvet/broadcasts/welcome-backfill',
      { method: 'POST' }
    )
    if (res.success) {
      successMsg.value = `Приветственное письмо доставлено ${res.sent} из ${res.totalClients} пользователей, которые ещё не получали его.`
      await loadData()
    }
  } catch (err: unknown) {
    errorMsg.value = err instanceof Error ? err.message : 'Ошибка досылки приветствия'
  } finally {
    backfillingWelcome.value = false
  }
}

function previewBtnStyle(variant: ButtonVariant) {
  switch (variant) {
    case 'telegram':
      return 'background: linear-gradient(135deg, #27a7e7 0%, #1682c4 100%); color: #fff; border: none;'
    case 'x':
      return 'background: linear-gradient(135deg, #16181c 0%, #2b3038 100%); color: #fff; border: none;'
    case 'bonus':
      return 'background: linear-gradient(135deg, #ff6b35 0%, #f59e0b 100%); color: #fff; border: none;'
    case 'dark':
      return 'background: #15325c; color: #fff; border: none;'
    case 'outline':
      return 'background: #fff; color: #15325c; border: 1.5px solid #c7d4ea;'
    default:
      return 'background: linear-gradient(135deg, #ff6b35 0%, #ff824d 100%); color: #fff; border: none;'
  }
}

onMounted(loadData)
</script>

<template>
  <div>
    <div class="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-3">
      <div>
        <h2 class="mb-0">Рассылки и письма DatingWheel</h2>
        <div class="text-muted small">
          Официальные рассылки в Mails и Чат с кнопками, и авто-приветствие новых пользователей с бонусом
        </div>
      </div>

      <div class="d-flex align-items-center gap-2 bg-white border rounded-pill px-3 py-1">
        <img
          v-if="officialAvatarUrl"
          :src="officialAvatarUrl"
          alt="DatingWheel"
          class="rounded-circle"
          style="width: 26px; height: 26px; object-fit: cover"
        />
        <span class="fw-bold small">{{ welcomeConfig.senderName }}</span>
        <span class="badge bg-primary">OFFICIAL ✓</span>
      </div>
    </div>

    <ul class="nav nav-pills mb-3 gap-2">
      <li class="nav-item">
        <button
          type="button"
          class="nav-link"
          :class="{ active: activeTab === 'broadcast' }"
          @click="activeTab = 'broadcast'"
        >
          Новая рассылка
        </button>
      </li>
      <li class="nav-item">
        <button
          type="button"
          class="nav-link"
          :class="{ active: activeTab === 'welcome' }"
          @click="activeTab = 'welcome'"
        >
          Авто-приветствие (+{{ welcomeConfig.bonusCredits }} cr)
        </button>
      </li>
      <li class="nav-item">
        <button
          type="button"
          class="nav-link"
          :class="{ active: activeTab === 'logs' }"
          @click="activeTab = 'logs'"
        >
          Журнал писем ({{ mails.length }})
        </button>
      </li>
    </ul>

    <div v-if="errorMsg" class="alert alert-danger py-2 d-flex justify-content-between align-items-center">
      <span>{{ errorMsg }}</span>
      <button type="button" class="btn-close" @click="errorMsg = ''" />
    </div>
    <div v-if="successMsg" class="alert alert-success py-2 d-flex justify-content-between align-items-center">
      <span>{{ successMsg }}</span>
      <button type="button" class="btn-close" @click="successMsg = ''" />
    </div>

    <!-- TAB 1: New Official Broadcast -->
    <div v-if="activeTab === 'broadcast'" class="row g-3">
      <div class="col-lg-7">
        <div class="card p-3">
          <div class="d-flex justify-content-between align-items-center mb-3 flex-wrap gap-2">
            <h5 class="mb-0">Создать рассылку от {{ welcomeConfig.senderName }}</h5>
            <button
              type="button"
              class="btn btn-sm btn-outline-primary"
              @click="fillBroadcastWithSocialOffer"
            >
              Шаблон Telegram + X (+{{ welcomeConfig.bonusCredits }} cr)
            </button>
          </div>

          <form class="d-flex flex-column gap-3" @submit.prevent="sendBroadcast">
            <div class="row g-2">
              <div class="col-md-6">
                <label class="form-label small fw-semibold mb-1">Получатели</label>
                <select v-model="broadcastForm.target" class="form-select form-select-sm" data-testid="broadcast-target">
                  <option value="clients">Все пользователи / клиенты ({{ counts.clients }})</option>
                  <option value="models">Все модели ({{ counts.models }})</option>
                  <option value="all">Вообще все анкеты ({{ counts.all }})</option>
                  <option value="single">Конкретный пользователь</option>
                </select>
              </div>
              <div class="col-md-6">
                <label class="form-label small fw-semibold mb-1">Куда отправить</label>
                <select v-model="broadcastForm.delivery" class="form-select form-select-sm" data-testid="broadcast-delivery">
                  <option value="both">Везде (Письмо в Mails + Чат)</option>
                  <option value="mail">Только письмо (Mails)</option>
                  <option value="chat">Только сообщение в Чат (Messages)</option>
                </select>
              </div>
            </div>

            <div v-if="broadcastForm.target === 'single'">
              <label class="form-label small fw-semibold mb-1">Выберите получателя</label>
              <select v-model="broadcastForm.recipientProfileId" class="form-select form-select-sm">
                <option v-for="r in recipients" :key="r.id" :value="r.id">
                  {{ r.publicName }} · {{ r.profileKind }} · {{ r.email }}
                </option>
              </select>
            </div>

            <div>
              <label class="form-label small fw-semibold mb-1">Заголовок письма</label>
              <input
                v-model="broadcastForm.subject"
                type="text"
                class="form-control form-control-sm"
                placeholder="Например: Важные новости DatingWheel и бонус!"
                data-testid="broadcast-subject"
                required
              />
            </div>

            <div>
              <label class="form-label small fw-semibold mb-1">Текст сообщения</label>
              <textarea
                v-model="broadcastForm.body"
                rows="5"
                class="form-control form-control-sm"
                placeholder="Напишите текст рассылки..."
                data-testid="broadcast-body"
                required
              />
            </div>

            <!-- Buttons builder -->
            <div class="border rounded p-2 bg-light">
              <div class="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-2">
                <span class="small fw-bold">Кнопки под сообщением ({{ broadcastForm.buttons.length }}/6)</span>
                <div class="d-flex gap-1 flex-wrap">
                  <button type="button" class="btn btn-xs btn-outline-info" @click="addButton('telegram')">+ Telegram</button>
                  <button type="button" class="btn btn-xs btn-outline-dark" @click="addButton('x')">+ X</button>
                  <button type="button" class="btn btn-xs btn-outline-warning" @click="addButton('bonus')">+ Бонус cr</button>
                  <button type="button" class="btn btn-xs btn-outline-primary" @click="addButton('primary')">+ Ссылка</button>
                </div>
              </div>

              <div v-if="broadcastForm.buttons.length === 0" class="text-muted small">
                Кнопки не добавлены. Можно добавить кнопки Telegram, X, ссылку или выдачу бонусных кредитов.
              </div>

              <div v-for="(btn, idx) in broadcastForm.buttons" :key="idx" class="card p-2 mb-2">
                <div class="row g-2 align-items-center">
                  <div class="col-md-4">
                    <input v-model="btn.label" type="text" class="form-control form-control-sm" placeholder="Текст кнопки" />
                  </div>
                  <div class="col-md-3">
                    <select v-model="btn.variant" class="form-select form-select-sm">
                      <option value="telegram">Telegram голубая</option>
                      <option value="x">X чёрная</option>
                      <option value="primary">Оранжевая</option>
                      <option value="dark">Тёмно-синяя</option>
                      <option value="outline">Белая с рамкой</option>
                      <option value="bonus">Золотая бонус</option>
                    </select>
                  </div>
                  <div v-if="btn.action === 'claim_bonus'" class="col-md-3">
                    <input
                      v-model.number="btn.bonusCredits"
                      type="number"
                      min="1"
                      max="1000"
                      class="form-control form-control-sm"
                      placeholder="Кредиты"
                    />
                  </div>
                  <div v-else class="col-md-4">
                    <input v-model="btn.url" type="url" class="form-control form-control-sm" placeholder="https://..." />
                  </div>
                  <div class="col-md-1 text-end">
                    <button type="button" class="btn btn-sm btn-outline-danger" @click="removeButton(idx)">×</button>
                  </div>
                </div>
              </div>
            </div>

            <button
              type="submit"
              class="btn btn-admin-primary"
              :disabled="sendingBroadcast"
              data-testid="broadcast-submit"
            >
              {{ sendingBroadcast ? 'Отправка...' : `Отправить рассылку от ${welcomeConfig.senderName}` }}
            </button>
          </form>
        </div>
      </div>

      <!-- Live Card Preview -->
      <div class="col-lg-5">
        <div class="card p-3 border-primary-subtle">
          <div class="small text-uppercase text-muted fw-bold mb-2">Предпросмотр карточки на сайте</div>
          <div
            class="p-3 rounded-3 border"
            style="background: linear-gradient(155deg, #fff 0%, #f4f8ff 58%, #fff4ec 100%)"
          >
            <div class="d-flex align-items-center gap-2 mb-2">
              <img
                v-if="officialAvatarUrl"
                :src="officialAvatarUrl"
                alt="DW"
                class="rounded-circle"
                style="width: 36px; height: 36px; object-fit: cover"
              />
              <div>
                <div class="fw-bold small d-flex align-items-center gap-1">
                  <span>{{ welcomeConfig.senderName }}</span>
                  <span class="badge bg-primary" style="font-size: 9px">OFFICIAL ✓</span>
                </div>
                <div class="text-muted" style="font-size: 11px">только что</div>
              </div>
            </div>
            <h6 class="fw-bold mb-1">{{ broadcastForm.subject || 'Заголовок рассылки' }}</h6>
            <p class="small mb-2" style="white-space: pre-wrap; color: #2f3b52">
              {{ broadcastForm.body || 'Здесь отобразится текст вашего официального сообщения...' }}
            </p>
            <div class="d-flex flex-wrap gap-2 mt-2">
              <span
                v-for="(btn, i) in broadcastForm.buttons"
                :key="i"
                class="px-3 py-1 rounded-3 fw-semibold small"
                :style="previewBtnStyle(btn.variant)"
              >
                {{ btn.label }}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- TAB 2: Auto Welcome Settings -->
    <div v-else-if="activeTab === 'welcome'" class="row g-3">
      <div class="col-lg-7">
        <div class="card p-3">
          <div class="d-flex justify-content-between align-items-center mb-3 flex-wrap gap-2">
            <h5 class="mb-0">Первое автоматическое письмо при регистрации</h5>
            <div class="form-check form-switch mb-0">
              <input id="wcEnabled" v-model="welcomeConfig.welcomeEnabled" class="form-check-input" type="checkbox" />
              <label class="form-check-label small fw-semibold" for="wcEnabled">Авто-отправка включена</label>
            </div>
          </div>

          <div class="d-flex flex-column gap-3">
            <div class="row g-2">
              <div class="col-md-6">
                <label class="form-label small fw-semibold mb-1">Имя отправителя</label>
                <input v-model="welcomeConfig.senderName" type="text" class="form-control form-control-sm" />
              </div>
              <div class="col-md-6">
                <label class="form-label small fw-semibold mb-1">Бонус за подписку (кредиты)</label>
                <input v-model.number="welcomeConfig.bonusCredits" type="number" min="0" max="1000" class="form-control form-control-sm" />
              </div>
            </div>

            <div>
              <label class="form-label small fw-semibold mb-1">Заголовок приветственного письма</label>
              <input v-model="welcomeConfig.welcomeSubject" type="text" class="form-control form-control-sm" />
            </div>

            <div>
              <label class="form-label small fw-semibold mb-1">Текст приветственного письма</label>
              <textarea v-model="welcomeConfig.welcomeBody" rows="5" class="form-control form-control-sm" />
            </div>

            <div class="row g-2">
              <div class="col-md-6">
                <label class="form-label small fw-semibold mb-1">Ссылка на Telegram-канал</label>
                <input v-model="welcomeConfig.telegramUrl" type="url" class="form-control form-control-sm" placeholder="https://t.me/..." />
              </div>
              <div class="col-md-6">
                <label class="form-label small fw-semibold mb-1">Текст кнопки Telegram</label>
                <input v-model="welcomeConfig.telegramLabel" type="text" class="form-control form-control-sm" />
              </div>
              <div class="col-md-6">
                <label class="form-label small fw-semibold mb-1">Ссылка на X (Twitter)</label>
                <input v-model="welcomeConfig.xUrl" type="url" class="form-control form-control-sm" placeholder="https://x.com/..." />
              </div>
              <div class="col-md-6">
                <label class="form-label small fw-semibold mb-1">Текст кнопки X</label>
                <input v-model="welcomeConfig.xLabel" type="text" class="form-control form-control-sm" />
              </div>
            </div>

            <div class="form-check form-switch">
              <input id="wcChat" v-model="welcomeConfig.welcomeSendToChat" class="form-check-input" type="checkbox" />
              <label class="form-check-label small" for="wcChat">
                Также дублировать приветствие карточкой в Чат (Messages) при регистрации
              </label>
            </div>

            <div class="d-flex flex-wrap gap-2">
              <button type="button" class="btn btn-admin-primary" :disabled="savingWelcome" @click="saveWelcomeSettings">
                {{ savingWelcome ? 'Сохранение...' : 'Сохранить настройки' }}
              </button>
              <button type="button" class="btn btn-outline-primary btn-sm" :disabled="testingWelcome" @click="sendTestWelcome">
                {{ testingWelcome ? 'Отправка...' : 'Отправить тест себе' }}
              </button>
              <button type="button" class="btn btn-outline-secondary btn-sm" :disabled="backfillingWelcome" @click="backfillWelcome">
                {{ backfillingWelcome ? 'Рассылка...' : 'Дослать текущим пользователям' }}
              </button>
            </div>
          </div>
        </div>
      </div>

      <div class="col-lg-5">
        <div class="card p-3 border-primary-subtle">
          <div class="small text-uppercase text-muted fw-bold mb-2">Вид приветственного письма в Mails</div>
          <div
            class="p-3 rounded-3 border"
            style="background: linear-gradient(155deg, #fff 0%, #f4f8ff 58%, #fff4ec 100%)"
          >
            <div class="d-flex align-items-center gap-2 mb-2">
              <img
                v-if="officialAvatarUrl"
                :src="officialAvatarUrl"
                alt="DatingWheel"
                class="rounded-circle"
                style="width: 36px; height: 36px; object-fit: cover"
              />
              <div>
                <div class="fw-bold small d-flex align-items-center gap-1">
                  <span>{{ welcomeConfig.senderName }}</span>
                  <span class="badge bg-primary" style="font-size: 9px">OFFICIAL ✓</span>
                </div>
                <div class="text-muted" style="font-size: 11px">Авто-письмо при регистрации</div>
              </div>
            </div>
            <h6 class="fw-bold mb-1">{{ welcomeConfig.welcomeSubject }}</h6>
            <p class="small mb-2" style="white-space: pre-wrap; color: #2f3b52">
              {{ welcomeConfig.welcomeBody }}
            </p>
            <div class="d-flex flex-wrap gap-2 mt-2">
              <span
                v-for="b in welcomePreviewButtons"
                :key="b.id"
                class="px-3 py-1 rounded-3 fw-semibold small"
                :style="previewBtnStyle(b.variant)"
              >
                {{ b.label }}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- TAB 3: Logs -->
    <div v-else class="card">
      <div class="card-body table-responsive">
        <table class="table table-hover align-middle">
          <thead>
            <tr>
              <th>От кого</th>
              <th>Кому</th>
              <th>Тема</th>
              <th>Текст</th>
              <th>Кнопки</th>
              <th>Дата</th>
            </tr>
          </thead>
          <tbody>
            <tr v-if="loading">
              <td colspan="6" class="text-center py-4 text-muted">Загрузка писем...</td>
            </tr>
            <tr v-else-if="mails.length === 0">
              <td colspan="6" class="text-center py-4 text-muted">Писем пока нет</td>
            </tr>
            <tr v-for="m in mails" :key="m.id">
              <td>
                <span class="fw-semibold">{{ m.sender.publicName }}</span>
                <span v-if="m.isOfficial" class="badge bg-primary ms-1">OFFICIAL</span>
              </td>
              <td>{{ m.recipient.publicName }}</td>
              <td class="fw-semibold">{{ m.subject }}</td>
              <td class="small text-muted" style="max-width: 320px">{{ m.body }}</td>
              <td>
                <span v-if="m.buttons && m.buttons.length > 0" class="badge bg-info text-dark">
                  {{ m.buttons.length }} кн.
                </span>
                <span v-else class="text-muted small">—</span>
              </td>
              <td class="small text-muted">{{ new Date(m.createdAt).toLocaleString() }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  </div>
</template>
