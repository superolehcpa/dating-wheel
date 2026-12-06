<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import QRCode from 'qrcode'
import { api } from '@/lib/api'
import { detectMobile } from '@/lib/mobile-detect'
import { useVelvetStore } from '../stores/velvetStore'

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
}

interface ActiveInvoice {
  orderId: string
  invoiceUrl: string
  credits: number
}

const route = useRoute()
const router = useRouter()
const store = useVelvetStore()

const packages = ref<CreditPackage[]>([])
const selectedId = ref<string>('')
const purchasing = ref(false)
const purchasedBanner = ref('')
const errorBanner = ref('')
const serverCanPurchase = ref<boolean | null>(null)
const tgEnabled = ref<boolean>(true)
const tgBotUsername = ref<string | null>(null)
const activeInvoice = ref<ActiveInvoice | null>(null)
const invoiceQrUrl = ref('')

let pollTimer: number | null = null

const canPurchase = computed(() => serverCanPurchase.value ?? store.canBuyCredits)
const selectedPkg = computed(
  () => packages.value.find((p) => p.id === selectedId.value) ?? packages.value[0] ?? null
)

function goBack() {
  const target = route.query.success_url ? String(route.query.success_url) : '/finder'
  router.push(target.startsWith('/') ? target : '/finder')
}

function stopPolling() {
  if (pollTimer !== null) {
    window.clearInterval(pollTimer)
    pollTimer = null
  }
}

function cancelInvoice() {
  stopPolling()
  activeInvoice.value = null
  invoiceQrUrl.value = ''
}

// An invoice is for one package, so picking another one drops it
watch(selectedId, () => cancelInvoice())

async function checkOrderStatus() {
  const inv = activeInvoice.value
  if (!inv) return
  try {
    const { data } = await api.get<{
      success: boolean
      balance: number
      order: { id: string; status: string; credits: number; starsAmount: number | null }
    }>(`/credits/orders/${inv.orderId}`)

    if (data.success && data.order.status === 'paid') {
      stopPolling()
      store.setCredits(data.balance)
      purchasedBanner.value = `Telegram Stars payment confirmed! +${inv.credits} credits added (balance: ${data.balance} cr).`
      activeInvoice.value = null
    } else if (data.success && data.order.status === 'failed') {
      stopPolling()
      errorBanner.value = 'This Telegram Stars invoice expired or failed. Please create a new one.'
      activeInvoice.value = null
    }
  } catch {
    // Keep polling silently on transient network blip
  }
}

async function loadPackages() {
  const { data } = await api.get<{
    success: boolean
    balance: number
    canPurchaseCredits?: boolean
    packages: CreditPackage[]
    telegramStars?: { enabled: boolean; botUsername: string | null; lastError: string | null }
  }>('/credits/summary')
  if (data.success) {
    if (typeof data.canPurchaseCredits === 'boolean') {
      serverCanPurchase.value = data.canPurchaseCredits
    }
    packages.value = data.packages
    const firstPackage = data.packages[0]
    if (firstPackage && !selectedId.value) {
      selectedId.value = firstPackage.id
    }
    if (data.telegramStars) {
      tgEnabled.value = data.telegramStars.enabled
      tgBotUsername.value = data.telegramStars.botUsername
    }
    store.setCredits(data.balance)
  }
}

async function startTelegramStarsCheckout() {
  if (!canPurchase.value || !selectedPkg.value || purchasing.value) return

  const tgWebApp = (
    window as unknown as {
      Telegram?: { WebApp?: { openInvoice?: (url: string, cb?: (s: string) => void) => void } }
    }
  ).Telegram?.WebApp
  const onInvoiceClosed = (status: string) => {
    if (status === 'paid') void checkOrderStatus()
  }

  // Pressing Pay again while an invoice is waiting opens that invoice again instead of creating
  // another order
  if (activeInvoice.value) {
    if (tgWebApp?.openInvoice) tgWebApp.openInvoice(activeInvoice.value.invoiceUrl, onInvoiceClosed)
    else window.open(activeInvoice.value.invoiceUrl, '_blank', 'noopener,noreferrer')
    return
  }

  purchasing.value = true
  errorBanner.value = ''
  purchasedBanner.value = ''
  cancelInvoice()

  // The invoice opens in Telegram. Its tab is opened now, while the click still counts as a user
  // gesture for popup blockers, and pointed at the invoice once it exists.
  const invoiceTab = tgWebApp?.openInvoice ? null : window.open('', '_blank')
  if (invoiceTab) invoiceTab.opener = null

  try {
    const { data } = await api.post<{
      success: boolean
      orderId: string
      invoiceUrl: string
      starsAmount: number
      credits: number
      packageName: string
      botUsername: string | null
    }>('/credits/telegram/invoice', {
      packageId: selectedPkg.value.id,
    })

    if (data.success) {
      activeInvoice.value = {
        orderId: data.orderId,
        invoiceUrl: data.invoiceUrl,
        credits: data.credits,
      }
      pollTimer = window.setInterval(() => {
        void checkOrderStatus()
      }, 2000)

      if (tgWebApp?.openInvoice) {
        tgWebApp.openInvoice(data.invoiceUrl, onInvoiceClosed)
      } else {
        if (invoiceTab) invoiceTab.location.href = data.invoiceUrl
        // On a computer there is also a QR code, for paying from the phone
        if (!detectMobile()) {
          invoiceQrUrl.value = await QRCode.toDataURL(data.invoiceUrl, {
            width: 256,
            margin: 1,
            color: { dark: '#132344', light: '#ffffff' },
          }).catch(() => '')
        }
      }
    } else {
      invoiceTab?.close()
    }
  } catch (err: unknown) {
    invoiceTab?.close()
    const resp = (err as { response?: { data?: { message?: string; code?: string } } })?.response
      ?.data
    errorBanner.value =
      resp?.message || 'Unable to create Telegram Stars invoice right now.'
  } finally {
    purchasing.value = false
  }
}

onMounted(() => loadPackages())
onUnmounted(() => stopPolling())
</script>

<template>
  <div class="vd-card vd-upgrade-card">
    <button type="button" class="vd-close-btn" aria-label="Close" @click="goBack">×</button>

    <h1>
      {{ canPurchase ? 'Top up credits' : 'Credit purchases are disabled for this account' }}
    </h1>

    <div v-if="!canPurchase" class="vd-disabled-box">
      <div class="vd-disabled-badge">
        {{ store.me?.isFreeAccount ? '∞ FREE MODE ACCOUNT' : '✦ VERIFIED AGENCY / DIRECT ACCOUNT' }}
      </div>
      <p v-if="store.me?.isVerified">
        Verified profiles (<strong>{{
          store.me.accountSource === 'agency' ? store.me.agencyName || 'Agency' : 'Direct'
        }}</strong
        >) do not purchase credits — they earn <strong>{{ store.me.revenueSharePct ?? 35 }}%</strong> revenue
        share from paid users (currently earned: <strong>{{ store.me.earnedCredits ?? 0 }} cr</strong>).
      </p>
      <p v-else>
        Free-mode accounts can use chats, Waves &amp; Emotes, and mails at <strong>0 cr</strong> without
        purchasing credits.
      </p>
      <div class="vd-disabled-actions">
        <button type="button" class="vd-btn-orange vd-get-btn" @click="goBack">
          Back to Finder
        </button>
        <a v-if="store.isAdmin" href="/admin/earnings" class="vd-admin-stats-link">
          Open Admin Earnings ›
        </a>
      </div>
    </div>

    <template v-else>
      <div v-if="purchasedBanner" class="vd-success-banner" data-testid="tg-paid-banner">
        {{ purchasedBanner }}
      </div>
      <div v-if="errorBanner" class="vd-error-banner" data-testid="tg-error-banner">
        {{ errorBanner }}
      </div>

      <div v-if="!tgEnabled && !errorBanner" class="vd-setup-notice">
        Telegram Bot Token is not configured yet in <code>.env</code> (`TELEGRAM_BOT_TOKEN`). Add a token
        from <strong>@BotFather</strong> to issue live Telegram Stars invoices.
      </div>

      <div class="vd-packages-grid">
        <button
          v-for="pkg in packages"
          :key="pkg.id"
          type="button"
          class="vd-pkg-tile"
          :class="{ active: selectedPkg?.id === pkg.id }"
          :aria-pressed="selectedPkg?.id === pkg.id"
          @click="selectedId = pkg.id"
        >
          <span class="vd-pkg-name">{{ pkg.name }}</span>
          <span class="vd-pkg-stars"><span class="vd-star-icon">★</span>{{ pkg.starsPrice }}</span>
          <span class="vd-pkg-credits">{{ pkg.credits }} credits</span>
          <span
            v-if="pkg.discountPercent"
            class="vd-pkg-off"
            >-{{ pkg.discountPercent }}% OFF</span
          >
        </button>
      </div>

      <div v-if="selectedPkg" class="vd-perks">
        <h2>With {{ selectedPkg.credits }} credits you can</h2>

        <div class="vd-perk-list">
          <div class="vd-perk-row">
            <span class="vd-perk-icon">💬</span>
            <span>Send messages to anyone</span>
          </div>
          <div class="vd-perk-row">
            <span class="vd-perk-icon">🖼️</span>
            <span>Send photo in chat</span>
          </div>
          <div class="vd-perk-row">
            <span class="vd-perk-icon">🔓</span>
            <span>Open private content</span>
          </div>
        </div>
      </div>

      <div class="vd-pay-methods">
        <div class="vd-section-label">Payment method</div>
        <div class="vd-method-grid">
          <button
            type="button"
            class="vd-method-tile"
            data-testid="pay-method-card"
            disabled
          >
            <span class="vd-soon-badge">Soon</span>
            <span class="vd-method-icon">💳</span>
            <span>Bank card</span>
          </button>
          <button
            type="button"
            class="vd-method-tile"
            data-testid="pay-method-crypto"
            disabled
          >
            <span class="vd-soon-badge">Soon</span>
            <span class="vd-method-icon">🪙</span>
            <span>Crypto</span>
          </button>
          <button
            type="button"
            class="vd-method-tile active"
            data-testid="pay-method-stars"
            aria-pressed="true"
          >
            <span class="vd-method-check">✓</span>
            <span class="vd-method-icon">⭐</span>
            <span>Telegram Stars</span>
          </button>
        </div>
        <div
          class="vd-wallet-hint"
          data-testid="wallet-pay-hint"
        >
          <span>Buy Stars in a couple of taps with</span>
          <span class="vd-wallet-badges">
            <span class="vd-wallet-badge is-apple">Apple Pay</span>
            <span class="vd-wallet-badge is-google">Google Pay</span>
          </span>
        </div>
      </div>

      <button
        type="button"
        data-testid="tg-stars-pay-btn"
        class="vd-tg-main-btn"
        :disabled="!selectedPkg || purchasing || !tgEnabled"
        @click="startTelegramStarsCheckout"
      >
        {{
          !tgEnabled
            ? 'Telegram Bot Token Required (.env)'
            : purchasing
              ? 'Creating Telegram Invoice...'
              : selectedPkg
                ? `Pay ★ ${selectedPkg.starsPrice} with Telegram Stars`
                : 'Pay with Telegram Stars'
        }}
      </button>
      <div
        v-if="activeInvoice && invoiceQrUrl"
        class="vd-tg-qr-card"
        data-testid="tg-invoice-qr"
      >
        <img
          :src="invoiceQrUrl"
          alt="QR code for the Telegram Stars payment"
          class="vd-tg-qr-img"
        />
        <div class="vd-tg-qr-text">
          <strong>Or pay from your phone</strong>
          <span>Scan the code with your camera</span>
        </div>
      </div>
      <div
        v-if="activeInvoice"
        class="vd-tg-waiting"
        role="status"
        data-testid="tg-waiting"
      >
        <span class="vd-poll-dot" />
        <span>Waiting for payment in Telegram...</span>
        <button
          type="button"
          class="vd-inv-cancel"
          @click="cancelInvoice"
        >
          Cancel
        </button>
      </div>
      <div
        v-else
        class="vd-demo-note"
        data-testid="tg-demo-note"
      >
        Real Telegram Stars (XTR) invoice<template v-if="tgBotUsername">
          from @{{ tgBotUsername }}</template
        >
        — credits unlock immediately after confirmation in Telegram.
      </div>
    </template>
  </div>
</template>

<style scoped>
.vd-upgrade-card {
  max-width: 980px;
  margin: 0 auto;
  padding: 40px 28px 44px;
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
}

.vd-close-btn {
  position: absolute;
  top: 18px;
  right: 22px;
  background: none;
  border: none;
  font-size: 28px;
  color: #6b7280;
  cursor: pointer;
}

.vd-upgrade-card h1 {
  font-size: 22px;
  font-weight: 700;
  margin: 0 0 24px;
}

.vd-success-banner {
  background: #ecfdf5;
  color: #065f46;
  border: 1px solid #a7f3d0;
  padding: 12px 18px;
  border-radius: 12px;
  font-size: 14px;
  font-weight: 600;
  margin-bottom: 18px;
  max-width: 520px;
  width: 100%;
}

.vd-setup-notice {
  background: #fffbeb;
  color: #92400e;
  border: 1px solid #fde68a;
  padding: 12px 18px;
  border-radius: 12px;
  font-size: 13px;
  margin-bottom: 20px;
  max-width: 520px;
  width: 100%;
  line-height: 1.5;
}

.vd-tg-qr-card {
  display: flex;
  align-items: center;
  gap: 14px;
  margin-top: 14px;
  padding: 10px 18px 10px 10px;
  border: 1px solid #e2e4ea;
  border-radius: 14px;
  background: #ffffff;
  text-align: left;
}

.vd-tg-qr-img {
  width: 128px;
  height: 128px;
  flex-shrink: 0;
}

.vd-tg-qr-text {
  display: flex;
  flex-direction: column;
  gap: 2px;
  font-size: 12.5px;
  color: #4b5563;
}

.vd-tg-qr-text strong {
  font-size: 14px;
  color: #132344;
}

.vd-tg-waiting {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 10px;
  font-size: 12.5px;
  color: #4b5563;
}

.vd-inv-cancel {
  background: none;
  border: none;
  font-size: 12.5px;
  font-weight: 600;
  color: #6b7280;
  cursor: pointer;
}

.vd-poll-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #229ed9;
  animation: vdPulseDot 1.3s infinite ease-in-out;
}

@keyframes vdPulseDot {
  0%, 100% {
    opacity: 0.4;
    transform: scale(0.9);
  }
  50% {
    opacity: 1;
    transform: scale(1.2);
  }
}

.vd-packages-grid {
  width: 100%;
  max-width: 480px;
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(96px, 1fr));
  gap: 10px;
  margin-bottom: 22px;
}

.vd-pkg-tile {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 0 0 10px;
  border: 1px solid #e2e4ea;
  border-radius: 14px;
  overflow: hidden;
  background: #ffffff;
  font: inherit;
  color: #132344;
  cursor: pointer;
  transition:
    border-color 0.15s ease,
    box-shadow 0.15s ease;
}

.vd-pkg-tile.active {
  border-color: #229ed9;
  background: #f0f9ff;
  box-shadow:
    0 0 0 1px #229ed9,
    0 6px 18px rgba(34, 158, 217, 0.14);
}

.vd-pkg-name {
  align-self: stretch;
  padding: 5px 4px;
  background: #f1f2f5;
  color: #4b505b;
  font-size: 12px;
  font-weight: 600;
}

.vd-pkg-tile.active .vd-pkg-name {
  background: linear-gradient(135deg, #229ed9 0%, #1574b5 100%);
  color: #ffffff;
}

.vd-pkg-stars {
  display: flex;
  align-items: center;
  gap: 3px;
  margin-top: 10px;
  font-size: 22px;
  font-weight: 800;
  line-height: 1;
}

.vd-star-icon {
  color: #f59e0b;
  font-size: 17px;
}

.vd-pkg-credits {
  margin-top: 6px;
  font-size: 13px;
  font-weight: 700;
  color: #363840;
}

.vd-pkg-off {
  margin-top: 6px;
  padding: 2px 8px;
  border-radius: 999px;
  background: #fef3c7;
  color: #92400e;
  font-size: 11px;
  font-weight: 700;
}

.vd-perks {
  width: 100%;
  max-width: 480px;
}

.vd-perks h2 {
  font-size: 15px;
  font-weight: 700;
  margin: 0 0 10px;
}

.vd-perk-list {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
  margin-bottom: 22px;
}

.vd-perk-row {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  font-size: 12.5px;
  line-height: 1.3;
  color: #363840;
}

.vd-perk-icon {
  width: 32px;
  height: 32px;
  border-radius: 50%;
  background: #eff6ff;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 15px;
}

.vd-pay-methods {
  width: 100%;
  max-width: 480px;
  margin-bottom: 18px;
}

.vd-section-label {
  margin-bottom: 12px;
  font-size: 11.5px;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: #6b7280;
}

.vd-method-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
}

.vd-method-tile {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 5px;
  min-height: 64px;
  padding: 10px 6px;
  border: 1px solid #e2e4ea;
  border-radius: 12px;
  background: #ffffff;
  font: inherit;
  font-size: 12.5px;
  font-weight: 600;
  line-height: 1.2;
  color: #132344;
}

.vd-method-tile.active {
  border-color: #229ed9;
  background: #f0f9ff;
  box-shadow: 0 0 0 1px #229ed9;
}

.vd-method-tile:disabled {
  background: #f8fafc;
  color: #94a3b8;
  cursor: not-allowed;
}

.vd-method-tile:disabled .vd-method-icon {
  filter: grayscale(1);
  opacity: 0.6;
}

.vd-method-icon {
  font-size: 18px;
  line-height: 1;
}

.vd-soon-badge,
.vd-method-check {
  position: absolute;
  top: -8px;
  right: 6px;
  border-radius: 999px;
  font-size: 9.5px;
  font-weight: 800;
  line-height: 16px;
  color: #ffffff;
}

.vd-soon-badge {
  padding: 0 6px;
  background: #94a3b8;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.vd-method-check {
  width: 16px;
  background: #229ed9;
}

.vd-wallet-hint {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 10px;
  font-size: 12.5px;
  color: #4b5563;
}

.vd-wallet-badges {
  display: inline-flex;
  gap: 6px;
}

.vd-wallet-badge {
  display: inline-flex;
  align-items: center;
  height: 22px;
  padding: 0 8px;
  border-radius: 6px;
  font-size: 11.5px;
  font-weight: 600;
  white-space: nowrap;
}

.vd-wallet-badge.is-apple {
  background: #000000;
  color: #ffffff;
}

.vd-wallet-badge.is-google {
  background: #ffffff;
  color: #3c4043;
  border: 1px solid #dadce0;
}

@media (max-width: 480px) {
  .vd-upgrade-card {
    padding: 28px 16px 30px;
  }
}

.vd-tg-main-btn {
  width: 100%;
  max-width: 340px;
  padding: 13px 22px;
  font-size: 15.5px;
  font-weight: 700;
  border: none;
  border-radius: 999px;
  color: #ffffff;
  background: linear-gradient(135deg, #2aabee 0%, #1574b5 100%);
  box-shadow: 0 10px 24px rgba(21, 116, 181, 0.25);
  cursor: pointer;
}

.vd-tg-main-btn:disabled {
  opacity: 0.58;
  cursor: not-allowed;
}

.vd-get-btn {
  width: 100%;
  max-width: 320px;
  padding: 13px 20px;
  font-size: 16px;
}

.vd-demo-note {
  font-size: 12px;
  color: var(--vd-muted);
  margin-top: 10px;
}

.vd-error-banner {
  background: #fef2f2;
  color: #b91c1c;
  border: 1px solid #fecaca;
  padding: 10px 18px;
  border-radius: 10px;
  font-size: 14px;
  font-weight: 600;
  margin-bottom: 18px;
  max-width: 520px;
  width: 100%;
}

.vd-disabled-box {
  max-width: 560px;
  background: #f8fafc;
  border: 1px solid #dbe3ef;
  border-radius: 16px;
  padding: 24px 26px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 14px;
}

.vd-disabled-badge {
  display: inline-flex;
  align-items: center;
  padding: 5px 12px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 800;
  background: rgba(37, 99, 235, 0.1);
  color: var(--vd-luminous-blue);
}

.vd-disabled-box p {
  margin: 0;
  font-size: 14.5px;
  line-height: 1.5;
  color: #334155;
}

.vd-disabled-actions {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  justify-content: center;
  margin-top: 4px;
}

.vd-admin-stats-link {
  color: var(--vd-luminous-blue);
  font-size: 14px;
  font-weight: 700;
  text-decoration: none;
  padding: 10px 16px;
  border-radius: 999px;
  border: 1px solid rgba(21, 50, 92, 0.15);
  background: #ffffff;
}
</style>
