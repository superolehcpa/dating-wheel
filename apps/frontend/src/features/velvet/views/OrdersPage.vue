<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { api } from '@/lib/api'
import { useVelvetStore } from '../stores/velvetStore'

const store = useVelvetStore()

interface OrderItem {
  id: string
  packageName: string
  credits: number
  amountCents: number
  starsAmount: number | null
  currency: string
  status: string
  invoiceUrl: string | null
  createdAt: string
}

const orders = ref<OrderItem[]>([])
const loading = ref(true)

onMounted(async () => {
  try {
    const { data } = await api.get<{ success: boolean; orders: OrderItem[] }>('/credits/orders')
    if (data.success) orders.value = data.orders
  } finally {
    loading.value = false
  }
})
</script>

<template>
  <div class="vd-card vd-orders-page">
    <div class="vd-orders-head">
      <RouterLink to="/my-profile" class="vd-back-btn" aria-label="back">‹</RouterLink>
      <h3>Payments</h3>
    </div>

    <div v-if="loading" class="p-4 text-center text-muted">Loading payments...</div>

    <div v-else-if="orders.length === 0" class="vd-orders-empty">
      <div class="vd-empty-card-icon">💳</div>
      <h2>No payments yet</h2>
      <p>Your credit purchases will appear here.</p>
      <RouterLink
        v-if="store.canBuyCredits"
        to="/upgrade/balance?funnel=orders&success_url=%2Fmy-profile%2Forders"
        class="vd-btn-orange"
      >
        Buy Credits
      </RouterLink>
    </div>

    <div v-else class="vd-orders-list">
      <div v-for="o in orders" :key="o.id" class="vd-order-row">
        <div>
          <strong>{{ o.packageName }} — {{ o.credits }} credits</strong>
          <div class="vd-order-date">{{ new Date(o.createdAt).toLocaleString() }}</div>
        </div>
        <div class="vd-order-right">
          <span class="vd-order-amount">
            {{
              o.currency === 'XTR' && o.starsAmount
                ? `★ ${o.starsAmount} XTR`
                : `$${(o.amountCents / 100).toFixed(2)}`
            }}
          </span>
          <span class="vd-order-status" :class="`is-${o.status}`">{{ o.status }}</span>
          <a
            v-if="o.status === 'pending' && o.invoiceUrl"
            :href="o.invoiceUrl"
            target="_blank"
            rel="noopener noreferrer"
            class="vd-order-pay-link"
          >
            Pay ›
          </a>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.vd-orders-page {
  padding: 20px 24px 32px;
}

.vd-orders-head {
  display: flex;
  align-items: center;
  gap: 12px;
  padding-bottom: 14px;
  border-bottom: 1px solid #f0f1f4;
}

.vd-orders-head h3 {
  margin: 0;
  font-size: 18px;
  font-weight: 700;
}

.vd-back-btn {
  width: 32px;
  height: 32px;
  border-radius: 50%;
  background: #f4f4f6;
  color: #1c1d21;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  text-decoration: none;
  font-size: 20px;
}

.vd-orders-empty {
  min-height: 360px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  gap: 8px;
}

.vd-empty-card-icon {
  font-size: 46px;
}

.vd-orders-empty h2 {
  font-size: 20px;
  font-weight: 700;
  margin: 6px 0 0;
}

.vd-orders-empty p {
  font-size: 14px;
  color: var(--vd-muted);
  margin: 0 0 10px;
}

.vd-orders-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin-top: 14px;
}

.vd-order-row {
  background: #fafafa;
  border: 1px solid #ececef;
  border-radius: 10px;
  padding: 14px 16px;
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.vd-order-date {
  font-size: 12px;
  color: var(--vd-muted);
  margin-top: 2px;
}

.vd-order-right {
  display: flex;
  align-items: center;
  gap: 10px;
}

.vd-order-amount {
  font-weight: 700;
  font-size: 15px;
}

.vd-order-status {
  background: #d1fae5;
  color: #065f46;
  font-size: 12px;
  font-weight: 600;
  padding: 3px 9px;
  border-radius: 999px;
  text-transform: capitalize;
}

.vd-order-status.is-pending {
  background: #fef3c7;
  color: #92400e;
}

.vd-order-status.is-failed {
  background: #fee2e2;
  color: #991b1b;
}

.vd-order-pay-link {
  font-size: 12.5px;
  font-weight: 700;
  color: #0369a1;
  text-decoration: none;
  background: #e0f2fe;
  padding: 4px 10px;
  border-radius: 999px;
}
</style>
