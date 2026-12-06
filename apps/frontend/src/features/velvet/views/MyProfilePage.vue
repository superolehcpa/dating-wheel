<script setup lang="ts">
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { api } from '@/lib/api'
import { useVelvetStore } from '../stores/velvetStore'

const router = useRouter()
const store = useVelvetStore()
const infoBanner = ref('')

function handlePwaHint() {
  infoBanner.value = 'Use your browser menu → "Add to Home Screen" or "Install app".'
}
</script>

<template>
  <div class="vd-my-profile">
    <!-- Top Identity Card -->
    <div class="vd-card vd-mp-hero">
      <RouterLink
        v-if="store.me"
        :to="`/user/${store.me.id}`"
        class="vd-mp-avatar-wrap"
        title="View public profile"
      >
        <img
          v-if="store.me.primaryPhotoUrl"
          :src="store.me.primaryPhotoUrl"
          :alt="store.me.publicName"
        />
        <svg v-else width="56" height="56" viewBox="0 0 24 24" fill="#d1d5db">
          <path d="M12 12a4 4 0 1 0-4-4 4 4 0 0 0 4 4Zm0 2c-4.42 0-8 2-8 4.5V20h16v-1.5c0-2.5-3.58-4.5-8-4.5Z" />
        </svg>
      </RouterLink>

      <RouterLink to="/my-profile/edit" class="vd-btn-orange vd-edit-pill-btn">
        ✏️ Edit profile
      </RouterLink>

      <div v-if="store.me" class="vd-mp-name-row">
        <span v-if="store.me.isVerified" class="vd-verified-badge">
          <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3">
            <polyline points="20 6 9 17 4 12" />
          </svg>
        </span>
        <span v-else class="vd-unverified-x">✕</span>
        <h1>{{ store.me.publicName }}, {{ store.me.age }}</h1>
      </div>
    </div>

    <div v-if="infoBanner" class="vd-info-banner">{{ infoBanner }}</div>

    <!-- Email Card -->
    <div v-if="store.me" class="vd-card vd-mp-row-card">
      <div class="vd-mp-row-left">
        <span class="vd-green-check">✓</span>
        <div>
          <div class="vd-mp-sub">
            {{ store.me.isEmailConfirmed ? 'Email confirmed' : 'Confirmation email was sent to' }}
          </div>
          <div class="vd-mp-strong">{{ store.me.email }}</div>
        </div>
      </div>
      <a href="http://localhost:1080/" target="_blank" rel="noopener" class="vd-btn-outline-gray">
        Go to Inbox
      </a>
    </div>

    <!-- Credits / Verified / Free Mode Status Row -->
    <RouterLink
      v-if="store.canBuyCredits"
      to="/upgrade/balance?funnel=my_profile&success_url=%2Fmy-profile"
      class="vd-card vd-mp-link-row"
    >
      <div class="vd-mp-row-left">
        <span class="vd-row-icon">🪙</span>
        <span>
          Credits balance: <strong class="vd-orange-text">{{ store.creditsBalance }} cr</strong>
        </span>
      </div>
      <span class="vd-plus-circle">+</span>
    </RouterLink>

    <div v-else-if="store.me" class="vd-card vd-mp-link-row vd-mp-static-row">
      <div class="vd-mp-row-left">
        <span class="vd-row-icon">{{ store.me.isFreeAccount ? '∞' : '✦' }}</span>
        <div>
          <div>
            <template v-if="store.me.isFreeAccount">
              Account Mode: <strong class="vd-green-text">Free (0 cr)</strong>
            </template>
            <template v-else>
              Earned Credits: <strong class="vd-green-text">{{ store.me.earnedCredits ?? 0 }} cr</strong>
            </template>
          </div>
          <div class="vd-mp-sub">
            {{
              store.me.isVerified
                ? `${store.me.accountSource === 'agency' ? `Agency: ${store.me.agencyName || 'Agency'}` : 'Direct Verified'} · Revenue Share ${store.me.revenueSharePct ?? 35}% · Credit top-ups disabled`
                : 'Free Mode account · Credit top-ups disabled'
            }}
          </div>
        </div>
      </div>
      <RouterLink v-if="store.isModel" to="/my-stats" class="vd-btn-outline-gray">Model Stats ›</RouterLink>
      <RouterLink v-else-if="store.isAgency" to="/agency" class="vd-btn-outline-gray">Agency ›</RouterLink>
    </div>

    <!-- Admin-only Verification Status Row -->
    <div v-if="store.me" class="vd-card vd-mp-link-row vd-mp-static-row" data-testid="verification-status-row">
      <div class="vd-mp-row-left">
        <span v-if="store.me.isVerified" class="vd-verified-badge">
          <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3">
            <polyline points="20 6 9 17 4 12" />
          </svg>
        </span>
        <span v-else class="vd-unverified-x">✕</span>
        <div>
          <div>
            {{ store.me.isVerified ? 'Verified profile' : 'Verification status' }}
          </div>
          <div class="vd-mp-sub">
            {{
              store.me.isVerified
                ? 'Confirmed by administrator'
                : 'Granted only by administrator when adding or moderating a profile'
            }}
          </div>
        </div>
      </div>
      <span v-if="store.me.isVerified" class="vd-green-text">Verified</span>
      <span v-else class="vd-mp-sub">Admin only</span>
    </div>

    <!-- Navigation Cards Stack -->
    <button type="button" class="vd-card vd-mp-link-row" @click="handlePwaHint">
      <div class="vd-mp-row-left">
        <span class="vd-row-icon">⊞</span>
        <span>Add to Home Screen</span>
      </div>
      <span class="vd-chevron">›</span>
    </button>

    <RouterLink to="/my-profile/blocked-and-hidden" class="vd-card vd-mp-link-row">
      <div class="vd-mp-row-left">
        <span class="vd-row-icon">🚫</span>
        <span>Blocked &amp; Hidden</span>
      </div>
      <span class="vd-chevron">›</span>
    </RouterLink>

    <RouterLink to="/my-profile/orders" class="vd-card vd-mp-link-row">
      <div class="vd-mp-row-left">
        <span class="vd-row-icon">💳</span>
        <span>Payments</span>
      </div>
      <span class="vd-chevron">›</span>
    </RouterLink>

    <RouterLink to="/my-profile/pricing" class="vd-card vd-mp-link-row">
      <div class="vd-mp-row-left">
        <span class="vd-row-icon">🏷️</span>
        <span>Credits &amp; Pricing</span>
      </div>
      <span class="vd-chevron">›</span>
    </RouterLink>

    <RouterLink to="/wheel" class="vd-card vd-mp-link-row">
      <div class="vd-mp-row-left">
        <span class="vd-row-icon">♥</span>
        <span>Love Wheel</span>
      </div>
      <span class="vd-chevron">›</span>
    </RouterLink>

    <RouterLink to="/my-profile/settings" class="vd-card vd-mp-link-row">
      <div class="vd-mp-row-left">
        <span class="vd-row-icon">⚙️</span>
        <span>Settings</span>
      </div>
      <span class="vd-chevron">›</span>
    </RouterLink>

    <RouterLink
      v-if="store.isModel"
      to="/my-stats"
      class="vd-card vd-mp-link-row"
    >
      <div class="vd-mp-row-left">
        <span class="vd-row-icon">📊</span>
        <span><strong>Model Statistics &amp; Earnings</strong></span>
      </div>
      <span class="vd-chevron">›</span>
    </RouterLink>

    <RouterLink
      v-if="store.isAgency"
      to="/agency"
      class="vd-card vd-mp-link-row vd-admin-row"
    >
      <div class="vd-mp-row-left">
        <span class="vd-row-icon">🏢</span>
        <span><strong>Agency Cabinet</strong> ({{ store.me?.agencyTitle || 'Add & Manage Models' }})</span>
      </div>
      <span class="vd-orange-arrow">Open ›</span>
    </RouterLink>

    <a
      v-if="store.isAdmin"
      href="/admin/"
      class="vd-card vd-mp-link-row vd-admin-row"
    >
      <div class="vd-mp-row-left">
        <span class="vd-row-icon">🛡️</span>
        <span><strong>Admin Panel</strong> (Moderation, Credits &amp; Tariffs)</span>
      </div>
      <span class="vd-orange-arrow">Open ›</span>
    </a>
  </div>
</template>

<style scoped>
.vd-my-profile {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.vd-mp-hero {
  padding: 28px 20px 24px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
}

.vd-mp-avatar-wrap {
  width: 112px;
  height: 112px;
  border-radius: 50%;
  background: #f3f4f6;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  border: 3px solid #ffffff;
  box-shadow: 0 2px 10px rgba(0, 0, 0, 0.08);
}

.vd-mp-avatar-wrap img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.vd-edit-pill-btn {
  border-radius: 999px;
  padding: 8px 18px;
  font-size: 13px;
}

.vd-mp-name-row {
  display: flex;
  align-items: center;
  gap: 8px;
}

.vd-mp-name-row h1 {
  font-size: 20px;
  font-weight: 700;
  margin: 0;
}

.vd-unverified-x {
  width: 20px;
  height: 20px;
  border-radius: 50%;
  background: #9ca3af;
  color: #ffffff;
  font-size: 11px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.vd-info-banner {
  background: #fff2ea;
  border: 1px solid #f4a479;
  color: #9a3412;
  padding: 10px 14px;
  border-radius: 10px;
  font-size: 13px;
  font-weight: 500;
}

.vd-mp-row-card,
.vd-mp-link-row {
  padding: 16px 20px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  text-decoration: none;
  color: inherit;
  width: 100%;
  text-align: left;
  cursor: pointer;
}

.vd-mp-link-row:hover {
  background: #fcfcfd;
}

.vd-mp-row-left {
  display: flex;
  align-items: center;
  gap: 14px;
  font-size: 15px;
  font-weight: 500;
}

.vd-green-check {
  width: 24px;
  height: 24px;
  border-radius: 50%;
  background: #d1fae5;
  color: #16a34a;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-weight: 700;
  font-size: 13px;
}

.vd-mp-sub {
  font-size: 13px;
  color: var(--vd-muted);
}

.vd-mp-strong {
  font-size: 14px;
  font-weight: 600;
}

.vd-btn-outline-gray {
  border: 1px solid #d1d5db;
  border-radius: 9px;
  padding: 7px 14px;
  font-size: 13px;
  font-weight: 600;
  color: #374151;
  text-decoration: none;
}

.vd-orange-text {
  color: var(--vd-orange);
}

.vd-plus-circle {
  width: 26px;
  height: 26px;
  border-radius: 50%;
  background: var(--vd-orange);
  color: #ffffff;
  font-size: 18px;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  line-height: 1;
}

.vd-orange-arrow {
  color: var(--vd-orange);
  font-size: 14px;
  font-weight: 600;
}

.vd-green-text {
  color: #16a34a;
  font-size: 13px;
  font-weight: 600;
}

.vd-chevron {
  color: #8b909a;
  font-size: 20px;
}

.vd-row-icon {
  width: 22px;
  text-align: center;
  font-size: 16px;
}

.vd-admin-row {
  border-color: var(--vd-orange-border);
  background: #fffaf6;
}
</style>
