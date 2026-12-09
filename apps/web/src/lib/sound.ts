import { play, setEnabled, unlock, type SoundName } from 'cuelume'
import { useSyncExternalStore } from 'react'

/**
 * UI sounds, kept to moments that carry meaning: a result (toast), a dialog
 * opening or being dismissed, and new quotes arriving. Nothing on hover, typing
 * or plain navigation. Admins can switch them off from the header.
 */
const STORAGE_KEY = 'farmbridge-sound'

function readEnabled(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) !== 'off'
  } catch {
    return true
  }
}

let enabled = readEnabled()
setEnabled(enabled)

const listeners = new Set<() => void>()

export function setSoundEnabled(next: boolean) {
  enabled = next
  setEnabled(next)
  try {
    if (next) localStorage.removeItem(STORAGE_KEY)
    else localStorage.setItem(STORAGE_KEY, 'off')
  } catch {
    // Storage can be unavailable (private mode); the choice still holds for this visit.
  }
  if (next) {
    // Called from the click that turns sound on, so the browser lets audio start.
    void unlock().then((ok) => {
      if (ok) play('toggle')
    })
  }
  listeners.forEach((listener) => listener())
}

export function useSoundEnabled() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => enabled,
  )
}

/** Play a cue. Silent when sound is off or before the admin has interacted with the page. */
export function cue(name: SoundName, options?: Parameters<typeof play>[1]) {
  play(name, options)
}
