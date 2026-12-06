<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { api } from '@/lib/api'
import { useVelvetStore } from '../stores/velvetStore'

interface CreditTariff {
  key: string
  label: string
  category: string
  credits: number
  unit: string
  note: string | null
}

const store = useVelvetStore()
const tariffs = ref<CreditTariff[]>([])

const chatTariffs = computed(() => tariffs.value.filter((t) => t.category === 'chats'))
const otherTariffs = computed(() => tariffs.value.filter((t) => t.category === 'other'))
const mailTariffs = computed(() => tariffs.value.filter((t) => t.category === 'mails'))

function formatPrice(t: CreditTariff) {
  if (t.credits === 0) return 'Free'
  return `${t.credits} ${t.unit}`
}

onMounted(async () => {
  const { data } = await api.get<{ success: boolean; balance: number; tariffs: CreditTariff[] }>(
    '/credits/summary'
  )
  if (data.success) {
    tariffs.value = data.tariffs
    store.setCredits(data.balance)
  }
})
</script>

<template>
  <div class="vd-card vd-pricing-page">
    <section class="vd-pricing-top">
      <div>
        <h3>Where you can spend credits:</h3>
        <div class="vd-spend-grid">
          <div class="vd-spend-item"><span>💬</span> Messages in chat</div>
          <div class="vd-spend-item"><span>🏷️</span> Reply with stickers</div>
          <div class="vd-spend-item"><span>🖼️</span> View &amp; share media</div>
          <div class="vd-spend-item"><span>✉️</span> Write an emails</div>
        </div>
      </div>

      <div>
        <h3>Your Balance:</h3>
        <div class="vd-balance-box">
          <div class="vd-balance-left">
            <span class="vd-coin-icon">{{ store.canBuyCredits ? '🪙' : '✦' }}</span>
            <template v-if="store.canBuyCredits">
              <span>Credits:</span>
              <strong class="vd-orange-text">{{ store.creditsBalance }}</strong>
            </template>
            <template v-else-if="store.me?.isFreeAccount">
              <span>Mode:</span>
              <strong class="vd-orange-text">∞ Free (0 cr)</strong>
            </template>
            <template v-else>
              <span>Earned Credits:</span>
              <strong class="vd-orange-text">{{ store.me?.earnedCredits ?? 0 }} cr</strong>
            </template>
          </div>
          <RouterLink
            v-if="store.canBuyCredits"
            to="/upgrade/balance?funnel=credits_and_pricing&success_url=%2Fmy-profile%2Fpricing"
            class="vd-btn-orange"
          >
            Get credits
          </RouterLink>
          <a
            v-else-if="store.isAdmin"
            href="/admin/earnings"
            class="vd-btn-orange"
          >
            Earnings Stats
          </a>
        </div>
        <div class="vd-what-are">
          <strong>What are credits?</strong>
          <ul>
            <li>Credits are the internal currency that you can spend for paid services on the site</li>
            <li>When you run out of credits, you need to top up your balance to continue using paid services</li>
          </ul>
        </div>
      </div>
    </section>

    <section class="vd-pricing-section">
      <h3>Pricing:</h3>
      <div class="vd-pricing-cols">
        <div class="vd-pricing-col">
          <div class="vd-col-title">Chats:</div>
          <div v-for="t in chatTariffs" :key="t.key" class="vd-price-row">
            <span>{{ t.label }}</span>
            <strong>{{ formatPrice(t) }}</strong>
          </div>

          <div class="vd-col-title mt-3">Other:</div>
          <div v-for="t in otherTariffs" :key="t.key" class="vd-price-row">
            <span>{{ t.label }}</span>
            <strong>{{ formatPrice(t) }}</strong>
          </div>
        </div>

        <div class="vd-pricing-col">
          <div class="vd-col-title">Mails:</div>
          <div v-for="t in mailTariffs" :key="t.key" class="vd-price-row">
            <span>{{ t.label }}</span>
            <strong>{{ formatPrice(t) }}</strong>
          </div>
        </div>
      </div>

      <div class="vd-footnotes">
        <div>*you'll be charged immediately after clicking on a photo</div>
        <div>**after your message receives a reply.</div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.vd-pricing-page {
  padding: 28px;
  display: flex;
  flex-direction: column;
  gap: 28px;
}

.vd-pricing-page h3 {
  font-size: 16px;
  font-weight: 700;
  margin: 0 0 14px;
}

.vd-pricing-top {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 24px;
}

@media (max-width: 780px) {
  .vd-pricing-top {
    grid-template-columns: 1fr;
  }
}

.vd-spend-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
}

.vd-spend-item {
  background: #f5f5f7;
  border-radius: 10px;
  padding: 12px 14px;
  font-size: 13px;
  font-weight: 500;
  display: flex;
  align-items: center;
  gap: 8px;
}

.vd-balance-box {
  background: #f5f5f7;
  border-radius: 12px;
  padding: 12px 16px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.vd-balance-left {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 15px;
}

.vd-orange-text {
  color: var(--vd-orange);
}

.vd-what-are {
  margin-top: 14px;
  font-size: 13px;
  color: #4b505b;
}

.vd-what-are ul {
  margin: 6px 0 0;
  padding-left: 18px;
}

.vd-pricing-cols {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 20px;
}

@media (max-width: 780px) {
  .vd-pricing-cols {
    grid-template-columns: 1fr;
  }
}

.vd-pricing-col {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.vd-col-title {
  font-size: 13px;
  color: var(--vd-muted);
  margin-bottom: 2px;
}

.vd-price-row {
  background: #f4f4f6;
  border-radius: 10px;
  padding: 11px 16px;
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 14px;
}

.vd-footnotes {
  margin-top: 16px;
  font-size: 12px;
  color: var(--vd-muted);
  display: flex;
  flex-direction: column;
  gap: 4px;
}
</style>
