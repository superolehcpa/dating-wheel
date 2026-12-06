<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue'
import { apiRequest } from '../composables/useApi'
import KpiCard from '../components/KpiCard.vue'

interface CreditPackage {
  id: string
  slug: string
  name: string
  credits: number
  priceCents: number
  starsPrice: number
  originalPriceCents: number | null
  discountPercent: number | null
  badge: string | null
  isActive: boolean
  sortOrder: number
}

interface CreditTariff {
  key: string
  label: string
  category: string
  credits: number
  unit: string
  note: string | null
}

interface CreditOrder {
  id: string
  packageName: string
  credits: number
  amountCents: number
  starsAmount: number | null
  currency: string
  status: string
  telegramPaymentChargeId: string | null
  createdAt: string
  profile: { id: string; publicName: string; user: { email: string } }
}

interface TelegramStarsInfo {
  configured: boolean
  mode: 'webhook' | 'polling' | 'unconfigured'
  botUsername: string | null
  lastError: string | null
}

interface CreditTx {
  id: string
  amount: number
  balanceAfter: number
  type: string
  description: string
  createdAt: string
  profile: { id: string; publicName: string }
}

const loading = ref(true)
const telegramStars = ref<TelegramStarsInfo>({
  configured: false,
  mode: 'unconfigured',
  botUsername: null,
  lastError: null,
})
const kpis = ref({
  totalRevenueCents: 0,
  totalStarsRevenue: 0,
  totalCreditsSold: 0,
  totalOrders: 0,
  circulatingCredits: 0,
})
const packages = ref<CreditPackage[]>([])
const tariffs = ref<CreditTariff[]>([])
const orders = ref<CreditOrder[]>([])
const transactions = ref<CreditTx[]>([])
const toastMsg = ref('')

const newPkg = reactive({
  name: '',
  credits: 50,
  starsPrice: 50,
  priceDollars: 4.99,
  discountPercent: 50,
})

function notify(msg: string) {
  toastMsg.value = msg
  window.setTimeout(() => (toastMsg.value = ''), 3000)
}

async function loadOverview() {
  loading.value = true
  try {
    const res = await apiRequest<{
      success: boolean
      telegramStars?: TelegramStarsInfo
      kpis: typeof kpis.value
      packages: CreditPackage[]
      tariffs: CreditTariff[]
      orders: CreditOrder[]
      transactions: CreditTx[]
    }>('/admin/velvet/credits/overview')
    if (res.success) {
      if (res.telegramStars) telegramStars.value = res.telegramStars
      kpis.value = res.kpis
      packages.value = res.packages
      tariffs.value = res.tariffs
      orders.value = res.orders
      transactions.value = res.transactions
    }
  } finally {
    loading.value = false
  }
}

async function savePackage(pkg: CreditPackage) {
  await apiRequest(`/admin/velvet/packages/${pkg.id}`, {
    method: 'PUT',
    body: pkg,
  })
  notify(`Saved package "${pkg.name}"`)
}

async function createPackage() {
  if (!newPkg.name.trim()) return
  await apiRequest('/admin/velvet/packages', {
    method: 'POST',
    body: {
      name: newPkg.name.trim(),
      credits: Number(newPkg.credits),
      starsPrice: Math.max(1, Number(newPkg.starsPrice)),
      priceCents: Math.round(Number(newPkg.priceDollars) * 100),
      discountPercent: Number(newPkg.discountPercent),
      isActive: true,
      sortOrder: packages.value.length + 1,
    },
  })
  newPkg.name = ''
  notify('Created new credit package')
  await loadOverview()
}

async function saveTariff(t: CreditTariff) {
  await apiRequest(`/admin/velvet/tariffs/${t.key}`, {
    method: 'PUT',
    body: {
      label: t.label,
      credits: Number(t.credits),
      unit: t.unit,
      note: t.note,
    },
  })
  notify(`Updated tariff "${t.label}"`)
}

onMounted(() => loadOverview())
</script>

<template>
  <div>
    <div class="d-flex justify-content-between align-items-center mb-4">
      <h2 class="mb-0">Credits &amp; Tariffs</h2>
      <span v-if="toastMsg" class="badge bg-success fs-6">{{ toastMsg }}</span>
    </div>

    <div
      class="alert mb-4 d-flex justify-content-between align-items-center flex-wrap gap-2"
      :class="telegramStars.configured && !telegramStars.lastError ? 'alert-info' : 'alert-warning'"
    >
      <div>
        <strong>Telegram Stars (XTR): </strong>
        <template v-if="telegramStars.configured">
          Бот <strong>@{{ telegramStars.botUsername || 'connected' }}</strong> подключён (режим:
          <code>{{ telegramStars.mode === 'webhook' ? 'Webhook' : 'Long Polling' }}</code
          >).
          <div v-if="telegramStars.lastError" class="small text-danger mt-1">
            Ошибка API: {{ telegramStars.lastError }}
          </div>
        </template>
        <template v-else>
          Токен бота не задан. Добавьте <code>TELEGRAM_BOT_TOKEN=...</code> от <strong>@BotFather</strong> в
          файл <code>.env</code> и перезапустите сервер.
        </template>
      </div>
      <span class="badge" :class="telegramStars.configured ? 'bg-success' : 'bg-secondary'">
        {{ telegramStars.configured ? 'ACTIVE' : 'NOT CONFIGURED' }}
      </span>
    </div>

    <div class="row g-3 mb-4">
      <div class="col-6 col-xl-3">
        <KpiCard title="Stars Revenue (XTR)" :value="`★ ${kpis.totalStarsRevenue}`" />
      </div>
      <div class="col-6 col-xl-3">
        <KpiCard title="Credits Sold" :value="kpis.totalCreditsSold" />
      </div>
      <div class="col-6 col-xl-3">
        <KpiCard title="Paid Orders" :value="kpis.totalOrders" />
      </div>
      <div class="col-6 col-xl-3">
        <KpiCard title="Circulating Credits" :value="kpis.circulatingCredits" />
      </div>
    </div>

    <!-- Packages -->
    <div class="card mb-4">
      <div class="card-header fw-semibold">Credit Packages (shown on /upgrade/balance)</div>
      <div class="card-body table-responsive">
        <table class="table table-sm align-middle">
          <thead>
            <tr>
              <th>Name</th>
              <th>Credits</th>
              <th>Stars (XTR)</th>
              <th>Ref USD (cents)</th>
              <th>Discount %</th>
              <th>Active</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="pkg in packages" :key="pkg.id">
              <td><input v-model="pkg.name" class="form-control form-control-sm" /></td>
              <td><input v-model.number="pkg.credits" type="number" class="form-control form-control-sm" style="width: 85px" /></td>
              <td><input v-model.number="pkg.starsPrice" type="number" min="1" class="form-control form-control-sm" style="width: 90px" /></td>
              <td><input v-model.number="pkg.priceCents" type="number" class="form-control form-control-sm" style="width: 95px" /></td>
              <td><input v-model.number="pkg.discountPercent" type="number" class="form-control form-control-sm" style="width: 75px" /></td>
              <td><input v-model="pkg.isActive" type="checkbox" class="form-check-input" /></td>
              <td>
                <button type="button" class="btn btn-sm btn-primary" @click="savePackage(pkg)">Save</button>
              </td>
            </tr>
          </tbody>
        </table>

        <form class="row g-2 align-items-end mt-2" @submit.prevent="createPackage">
          <div class="col-md-3">
            <label class="form-label small mb-1">New Package Name</label>
            <input v-model="newPkg.name" class="form-control form-control-sm" placeholder="Gold" required />
          </div>
          <div class="col-md-2">
            <label class="form-label small mb-1">Credits</label>
            <input v-model.number="newPkg.credits" type="number" class="form-control form-control-sm" required />
          </div>
          <div class="col-md-2">
            <label class="form-label small mb-1">Stars (XTR)</label>
            <input v-model.number="newPkg.starsPrice" type="number" min="1" class="form-control form-control-sm" required />
          </div>
          <div class="col-md-2">
            <label class="form-label small mb-1">Discount %</label>
            <input v-model.number="newPkg.discountPercent" type="number" class="form-control form-control-sm" />
          </div>
          <div class="col-md-3">
            <button type="submit" class="btn btn-sm btn-outline-primary">+ Add Package</button>
          </div>
        </form>
      </div>
    </div>

    <!-- Tariffs -->
    <div class="card mb-4">
      <div class="card-header fw-semibold">Pricing Tariffs (live on /my-profile/pricing &amp; chat)</div>
      <div class="card-body table-responsive">
        <table class="table table-sm align-middle">
          <thead>
            <tr>
              <th>Category</th>
              <th>Label</th>
              <th>Credits Cost</th>
              <th>Unit</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="t in tariffs" :key="t.key">
              <td class="text-uppercase small text-muted">{{ t.category }}</td>
              <td><input v-model="t.label" class="form-control form-control-sm" /></td>
              <td><input v-model.number="t.credits" type="number" min="0" class="form-control form-control-sm" style="width: 90px" /></td>
              <td><input v-model="t.unit" class="form-control form-control-sm" style="width: 90px" /></td>
              <td>
                <button type="button" class="btn btn-sm btn-primary" @click="saveTariff(t)">Save</button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <!-- Recent Orders & Ledger -->
    <div class="row g-3">
      <div class="col-lg-6">
        <div class="card">
          <div class="card-header fw-semibold">Recent Orders</div>
          <div class="card-body table-responsive">
            <table class="table table-sm">
              <thead>
                <tr>
                  <th>User</th>
                  <th>Package</th>
                  <th>Amount</th>
                  <th>Date</th>
                </tr>
              </thead>
              <tbody>
                <tr v-if="orders.length === 0">
                  <td colspan="4" class="text-center text-muted py-3">No orders yet</td>
                </tr>
                <tr v-for="o in orders" :key="o.id">
                  <td>{{ o.profile.publicName }} ({{ o.profile.user.email }})</td>
                  <td>{{ o.packageName }} ({{ o.credits }} cr)</td>
                  <td>
                    <span v-if="o.currency === 'XTR' && o.starsAmount">★ {{ o.starsAmount }} XTR</span>
                    <span v-else>${{ (o.amountCents / 100).toFixed(2) }}</span>
                    <span
                      class="badge ms-1"
                      :class="o.status === 'paid' ? 'bg-success' : o.status === 'pending' ? 'bg-warning text-dark' : 'bg-danger'"
                    >
                      {{ o.status }}
                    </span>
                  </td>
                  <td class="small text-muted">{{ new Date(o.createdAt).toLocaleString() }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <div class="col-lg-6">
        <div class="card">
          <div class="card-header fw-semibold">Credit Transactions</div>
          <div class="card-body table-responsive">
            <table class="table table-sm">
              <thead>
                <tr>
                  <th>Member</th>
                  <th>Delta</th>
                  <th>Balance</th>
                  <th>Reason</th>
                </tr>
              </thead>
              <tbody>
                <tr v-if="transactions.length === 0">
                  <td colspan="4" class="text-center text-muted py-3">No transactions yet</td>
                </tr>
                <tr v-for="tx in transactions" :key="tx.id">
                  <td>{{ tx.profile.publicName }}</td>
                  <td :class="tx.amount >= 0 ? 'text-success fw-semibold' : 'text-danger fw-semibold'">
                    {{ tx.amount >= 0 ? `+${tx.amount}` : tx.amount }}
                  </td>
                  <td>{{ tx.balanceAfter }}</td>
                  <td class="small">{{ tx.description }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
