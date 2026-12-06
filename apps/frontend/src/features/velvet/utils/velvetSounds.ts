import { ref } from 'vue'
import mailReceivedUrl from '@/assets/audio/mail-received.mp3'
import messageReceivedUrl from '@/assets/audio/message-received.mp3'
import messageSentUrl from '@/assets/audio/message-sent.mp3'

export type VelvetSoundKind = 'mail_in' | 'msg_in' | 'msg_out'

const STORAGE_KEY = 'vd_sounds_enabled'
const DEDUPE_TTL_MS = 10_000

const SOUND_META: Record<VelvetSoundKind, { url: string; volume: number }> = {
  mail_in: { url: mailReceivedUrl, volume: 0.72 },
  msg_in: { url: messageReceivedUrl, volume: 0.72 },
  msg_out: { url: messageSentUrl, volume: 0.62 },
}

function readInitialEnabled(): boolean {
  try {
    if (typeof localStorage === 'undefined') return true
    return localStorage.getItem(STORAGE_KEY) !== 'false'
  } catch {
    return true
  }
}

export const soundsEnabled = ref<boolean>(readInitialEnabled())

const audioCache: Partial<Record<VelvetSoundKind, HTMLAudioElement>> = {}
const seenKeys = new Map<string, number>()
let unlockAttached = false
let unlocked = false

function getAudio(kind: VelvetSoundKind): HTMLAudioElement | null {
  if (typeof Audio === 'undefined') return null
  if (!audioCache[kind]) {
    const audio = new Audio(SOUND_META[kind].url)
    audio.preload = 'auto'
    audio.volume = SOUND_META[kind].volume
    audioCache[kind] = audio
  }
  return audioCache[kind]!
}

function isDuplicate(key?: string): boolean {
  if (!key) return false
  const now = Date.now()
  for (const [k, ts] of seenKeys.entries()) {
    if (now - ts > DEDUPE_TTL_MS) seenKeys.delete(k)
  }
  if (seenKeys.has(key)) return true
  seenKeys.set(key, now)
  return false
}

function playKind(kind: VelvetSoundKind, dedupeKey?: string, force = false): boolean {
  if (!force && !soundsEnabled.value) return false
  if (!force && isDuplicate(`${kind}:${dedupeKey ?? ''}`)) return false

  const audio = getAudio(kind)
  if (!audio) return false

  try {
    audio.volume = SOUND_META[kind].volume
    audio.currentTime = 0
    const promise = audio.play()
    if (promise && typeof promise.catch === 'function') {
      promise.catch(() => {})
    }
    return true
  } catch {
    return false
  }
}

export function initSoundUnlock() {
  if (unlockAttached || typeof window === 'undefined') return
  unlockAttached = true

  const unlock = () => {
    if (unlocked) return
    unlocked = true
    ;(Object.keys(SOUND_META) as VelvetSoundKind[]).forEach((k) => {
      const a = getAudio(k)
      if (!a) return
      const prevVol = a.volume
      a.volume = 0
      a.play()
        .then(() => {
          a.pause()
          a.currentTime = 0
          a.volume = prevVol
        })
        .catch(() => {
          a.volume = prevVol
        })
    })
    window.removeEventListener('pointerdown', unlock, true)
    window.removeEventListener('keydown', unlock, true)
  }

  window.addEventListener('pointerdown', unlock, true)
  window.addEventListener('keydown', unlock, true)
}

export function toggleSounds(next?: boolean): boolean {
  const value = typeof next === 'boolean' ? next : !soundsEnabled.value
  soundsEnabled.value = value
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, String(value))
    }
  } catch {
    // ignore storage quota/privacy restrictions
  }
  return value
}

export function playMailReceivedSound(dedupeKey?: string, force = false): boolean {
  return playKind('mail_in', dedupeKey, force)
}

export function playMessageReceivedSound(dedupeKey?: string, force = false): boolean {
  return playKind('msg_in', dedupeKey, force)
}

export function playMessageSentSound(force = false): boolean {
  return playKind('msg_out', undefined, force)
}
