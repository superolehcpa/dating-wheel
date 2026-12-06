import { defineStore } from 'pinia'
import type { EmoteDefinition } from '@shared/emotes'
import { api } from '@/lib/api'
import type { BonusClaimState } from '../utils/officialCard'
import {
  playMailReceivedSound,
  playMessageReceivedSound,
  playMessageSentSound,
} from '../utils/velvetSounds'

export interface InventoryEmoteItem extends EmoteDefinition {
  id: string
  emoteKey: string
  quantity: number
  timesUsed: number
  obtainedAt: string
}

export interface VelvetPhoto {
  id: string
  thumb: string
  card: string
  profile: string
  full: string
  isRestricted: boolean
  altText: string
}

export interface FinderProfile {
  id: string
  publicName: string
  age: number
  gender: string
  country: string
  cityName: string
  isVerified: boolean
  isSystemSender?: boolean
  accountSource?: string
  agencyName?: string
  isFreeAccount?: boolean
  revenueSharePct?: number
  earnedCredits?: number
  isOnline: boolean
  photoCount: number
  videoCount: number
  primaryPhotoUrl: string
  photos: VelvetPhoto[]
  bio: string
  lookingFor: string
  agePrefMin: number
  agePrefMax: number
  personalityType: string
  bodyType: string
  relationship: string
  occupation: string
  englishLevel: string
  otherLanguages: string[]
  traits: string[]
  hobbies: string[]
  isFavorited: boolean
  isLiked: boolean
  isBlocked: boolean
  isHidden: boolean
}

export interface OwnerVelvetProfile extends FinderProfile {
  profileKind?: 'client' | 'model'
  canPurchaseCredits?: boolean
  isAgency?: boolean
  agencyTitle?: string
  agencyOwnerId?: string | null
  credits: number
  email: string
  isEmailConfirmed: boolean
  roles: string[]
  birthday: string | null
}

export interface ChatRequestItem {
  conversationId: string
  profile: FinderProfile
  lastMessage: string
  createdAt: string
}

export interface DialogMessagePreview {
  content: string
  messageType: string
  createdAt: string
  isMine: boolean
}

export interface SidebarDialogItem {
  conversationId: string
  partner: FinderProfile
  lastMessage: DialogMessagePreview | null
  unread: boolean
  updatedAt: string
}

export interface DashboardStats {
  unreadMails: number
  onlineCount: number
  favoritesCount: number
  ordersCount: number
  credits: number
}

export const useVelvetStore = defineStore('velvet', {
  state: () => ({
    me: null as OwnerVelvetProfile | null,
    creditsBalance: 0,
    chatRequests: [] as ChatRequestItem[],
    dialogs: [] as SidebarDialogItem[],
    mailBonusStates: {} as Record<string, BonusClaimState>,
    waveTargetProfile: null as FinderProfile | null,
    inventory: [] as InventoryEmoteItem[],
    emoteCooldowns: {} as Record<string, string>,
    freeSpinsLeft: 0,
    dashboardStats: {
      unreadMails: 0,
      onlineCount: 0,
      favoritesCount: 0,
      ordersCount: 0,
      credits: 0,
    } as DashboardStats,
    unreadDialogs: 0,
    unreadMails: 0,
    hasSyncedDialogs: false,
    hasSyncedMails: false,
    lastIncomingByConvo: {} as Record<string, string>,
    loaded: false,
  }),

  getters: {
    siteName: () => __APP_CONFIG__?.SITE_NAME || 'Dating Wheel',
    isAdmin: (s) => (s.me?.roles ?? []).includes('admin'),
    isAgency: (s) => Boolean(s.me?.isAgency),
    totalInventoryCount: (s) => s.inventory.reduce((sum, i) => sum + i.quantity, 0),
    getEmoteRemainingMs: (s) => (emoteKey: string, nowMs = Date.now()) => {
      const nextIso = s.emoteCooldowns[emoteKey]
      if (!nextIso) return 0
      return Math.max(0, Date.parse(nextIso) - nowMs)
    },
    isModel: (s) =>
      Boolean(
        s.me &&
          (s.me.profileKind === 'model' ||
            (!s.me.isAgency &&
              !(s.me.roles ?? []).includes('admin') &&
              (s.me.accountSource === 'agency' || (s.me.earnedCredits ?? 0) > 0)))
      ),
    canBuyCredits: (s) => {
      if (!s.me) return false
      if (typeof s.me.canPurchaseCredits === 'boolean') return s.me.canPurchaseCredits
      return s.me.profileKind !== 'model' && !s.me.isVerified && !s.me.isFreeAccount && !s.me.isAgency
    },
  },

  actions: {
    async loadMe() {
      const { data } = await api.get<{ success: boolean; profile: OwnerVelvetProfile }>('/finder/me')
      if (data.success) {
        this.me = data.profile
        this.creditsBalance = data.profile.credits
        this.loaded = true
      }
    },

    applyDialogsSnapshot(dialogs: SidebarDialogItem[]) {
      const nextUnread = dialogs.filter((d) => d.unread).length
      if (this.hasSyncedDialogs) {
        for (const d of dialogs) {
          const msg = d.lastMessage
          if (!msg || msg.isMine) continue
          const prevTs = this.lastIncomingByConvo[d.conversationId]
          if ((!prevTs && d.unread) || (prevTs && msg.createdAt > prevTs)) {
            playMessageReceivedSound(`dlg-${d.conversationId}-${msg.createdAt}`)
            break
          }
        }
      }
      for (const d of dialogs) {
        if (d.lastMessage && !d.lastMessage.isMine) {
          this.lastIncomingByConvo[d.conversationId] = d.lastMessage.createdAt
        }
      }
      this.hasSyncedDialogs = true
      this.dialogs = dialogs
      this.unreadDialogs = nextUnread
    },

    async loadChatRequests() {
      try {
        const [{ data: reqData }, { data: dlgData }] = await Promise.all([
          api.get<{ success: boolean; requests: ChatRequestItem[] }>('/finder/chat-requests'),
          api.get<{ success: boolean; dialogs: SidebarDialogItem[] }>('/dialogs'),
        ])
        if (reqData.success) {
          this.chatRequests = reqData.requests
        }
        if (dlgData.success) {
          this.applyDialogsSnapshot(dlgData.dialogs)
        }
      } catch {
        // Non-blocking sidebar poll
      }
    },

    async loadDialogs() {
      try {
        const { data } = await api.get<{ success: boolean; dialogs: SidebarDialogItem[] }>('/dialogs')
        if (data.success) {
          this.applyDialogsSnapshot(data.dialogs)
        }
      } catch {
        // Non-blocking
      }
    },

    async loadDashboardStats() {
      try {
        const { data } = await api.get<{ success: boolean; stats: DashboardStats }>(
          '/finder/dashboard-stats'
        )
        if (data.success) {
          this.dashboardStats = data.stats
        }
      } catch {
        // Non-blocking
      }
    },

    openWaveModal(profile: FinderProfile) {
      this.waveTargetProfile = profile
    },

    closeWaveModal() {
      this.waveTargetProfile = null
    },

    async loadInventory() {
      try {
        const { data } = await api.get<{
          success: boolean
          inventory: InventoryEmoteItem[]
          cooldowns?: Record<string, string>
          freeSpinsLeft?: number
        }>('/wheel/state')
        if (data.success) {
          this.inventory = data.inventory
          this.emoteCooldowns = data.cooldowns ?? {}
          if (typeof data.freeSpinsLeft === 'number') {
            this.freeSpinsLeft = data.freeSpinsLeft
          }
        }
      } catch {
        // Non-blocking
      }
    },

    async sendWaveEmote(partnerId: string, emoteKey = 'wave_hi', note = '') {
      try {
        const { data } = await api.post<{
          success: boolean
          emote?: EmoteDefinition
          conversationId?: string
          message?: any
          inventory?: InventoryEmoteItem[]
          cooldowns?: Record<string, string>
        }>(`/wheel/wave/${partnerId}`, { emoteKey, note })
        if (data.success && data.inventory) {
          this.inventory = data.inventory
        }
        if (data.success && data.cooldowns) {
          this.emoteCooldowns = data.cooldowns
        }
        if (data.success) {
          playMessageSentSound()
          void this.loadDialogs()
        }
        return data
      } catch (err: any) {
        const errData = err?.response?.data
        if (errData?.cooldowns) {
          this.emoteCooldowns = errData.cooldowns
        } else if (err?.response?.status === 429 && errData?.nextAvailableAt) {
          this.emoteCooldowns = {
            ...this.emoteCooldowns,
            [emoteKey]: errData.nextAvailableAt,
          }
        }
        throw err
      }
    },

    async refreshSidebarCounts() {
      try {
        const [dialogsRes, mailsRes] = await Promise.all([
          api.get<{ success: boolean; dialogs: SidebarDialogItem[] }>('/dialogs'),
          api.get<{
            success: boolean
            mails: { id?: string; isMine: boolean; isRead: boolean }[]
            bonusStates?: Record<string, BonusClaimState>
          }>('/mails?box=inbox'),
        ])
        if (dialogsRes.data.success) {
          this.applyDialogsSnapshot(dialogsRes.data.dialogs)
        }
        if (mailsRes.data.success) {
          const unreadList = mailsRes.data.mails.filter((m) => !m.isMine && !m.isRead)
          const nextUnreadMails = unreadList.length
          if (this.hasSyncedMails && nextUnreadMails > this.unreadMails) {
            const latestId = unreadList[0]?.id ?? String(nextUnreadMails)
            playMailReceivedSound(`mail-${latestId}`)
          }
          this.hasSyncedMails = true
          this.unreadMails = nextUnreadMails
          if (mailsRes.data.bonusStates) {
            this.mailBonusStates = mailsRes.data.bonusStates
          }
        }
      } catch {
        // Non-blocking
      }
    },

    async loadMailBonusStates() {
      try {
        const { data } = await api.get<{
          success: boolean
          bonusStates: Record<string, BonusClaimState>
        }>('/mails/bonus-states')
        if (data.success && data.bonusStates) {
          this.mailBonusStates = data.bonusStates
        }
      } catch {
        // Non-blocking
      }
    },

    setMailBonusState(campaignKey: string, state: BonusClaimState) {
      if (!campaignKey) return
      this.mailBonusStates = {
        ...this.mailBonusStates,
        [campaignKey]: state,
      }
    },

    async acceptChatRequest(conversationId: string) {
      await api.post(`/finder/chat-requests/${conversationId}/accept`)
      await this.loadChatRequests()
    },

    async declineChatRequest(conversationId: string) {
      await api.post(`/finder/chat-requests/${conversationId}/decline`)
      await this.loadChatRequests()
    },

    setCredits(balance: number) {
      this.creditsBalance = balance
      if (this.me) this.me.credits = balance
    },
  },
})
