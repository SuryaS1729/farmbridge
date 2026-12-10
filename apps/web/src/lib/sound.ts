import {
  bind,
  play,
  setEnabled,
  setTheme,
  setVolume,
  unlock,
  type PlayOptions,
  type SoundName,
  type ThemeName,
} from 'cuelume'
import { useSyncExternalStore } from 'react'

/**
 * UI sounds, powered by Cuelume (synthesized live via Web Audio — zero audio files).
 * Kept to moments that carry meaning: results, panels opening/closing, segmented
 * selections, stepping through queues, warnings, and new quotes arriving. Nothing on
 * hover or noisy loops. Admins can turn sounds off or pick their preferred feel and
 * volume from the header.
 */
const ENABLED_STORAGE_KEY = 'farmbridge-sound'
const THEME_STORAGE_KEY = 'farmbridge-sound-theme'
const LEVEL_STORAGE_KEY = 'farmbridge-sound-level'

export type SoundTheme = ThemeName
export type SoundLevel = 'subtle' | 'normal'

export type SoundSettings = {
  enabled: boolean
  theme: SoundTheme
  level: SoundLevel
}

const LEVEL_VOLUME: Record<SoundLevel, number> = {
  subtle: 0.45,
  normal: 1,
}

function isSoundTheme(value: string | null): value is SoundTheme {
  return value === 'default' || value === 'mech' || value === 'bubble'
}

function isSoundLevel(value: string | null): value is SoundLevel {
  return value === 'subtle' || value === 'normal'
}

function readStorage(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function writeStorage(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key)
    else localStorage.setItem(key, value)
  } catch {
    // Storage can be unavailable (private mode); the choice still holds for this visit.
  }
}

function readInitialSettings(): SoundSettings {
  const enabled = readStorage(ENABLED_STORAGE_KEY) !== 'off'
  const rawTheme = readStorage(THEME_STORAGE_KEY)
  const rawLevel = readStorage(LEVEL_STORAGE_KEY)
  return {
    enabled,
    theme: isSoundTheme(rawTheme) ? rawTheme : 'default',
    level: isSoundLevel(rawLevel) ? rawLevel : 'normal',
  }
}

let settings: SoundSettings = readInitialSettings()
setEnabled(settings.enabled)
setTheme(settings.theme)
setVolume(LEVEL_VOLUME[settings.level])

const listeners = new Set<() => void>()

function emit() {
  listeners.forEach((listener) => listener())
}

export function setSoundEnabled(next: boolean) {
  if (settings.enabled === next) return
  settings = { ...settings, enabled: next }
  setEnabled(next)
  writeStorage(ENABLED_STORAGE_KEY, next ? null : 'off')
  if (next) {
    // Called from the click that turns sound on, so the browser lets audio start.
    void unlock().then((ok) => {
      if (ok) play('toggle', { direction: 'forward' })
    })
  }
  emit()
}

export function setSoundTheme(next: SoundTheme) {
  const wasDisabled = !settings.enabled
  settings = { ...settings, enabled: true, theme: next }
  setTheme(next)
  setEnabled(true)
  writeStorage(THEME_STORAGE_KEY, next === 'default' ? null : next)
  if (wasDisabled) writeStorage(ENABLED_STORAGE_KEY, null)
  void unlock().then((ok) => {
    if (ok) play('select', { emphasis: 'normal' })
  })
  emit()
}

export function setSoundLevel(next: SoundLevel) {
  const wasDisabled = !settings.enabled
  settings = { ...settings, enabled: true, level: next }
  setVolume(LEVEL_VOLUME[next])
  setEnabled(true)
  writeStorage(LEVEL_STORAGE_KEY, next === 'normal' ? null : next)
  if (wasDisabled) writeStorage(ENABLED_STORAGE_KEY, null)
  void unlock().then((ok) => {
    if (ok) play('tap', { emphasis: 'normal' })
  })
  emit()
}

export function useSoundSettings(): SoundSettings {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => settings,
  )
}

export function useSoundEnabled(): boolean {
  return useSoundSettings().enabled
}

/** Play a cue. Silent when sound is off or before the admin has interacted with the page. */
export function cue(name: SoundName, options?: PlayOptions) {
  play(name, options)
}

/** Bind declarative `data-cuelume-*` interactions on the document. Returns its cleanup. */
export function bindSounds() {
  return bind()
}
