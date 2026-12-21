'use client'

import { useEffect, useSyncExternalStore } from 'react'

/**
 * Focus mode: while a workout is being logged, the bottom bar and section tabs step aside so
 * a stray tap cannot leave the session. Any component can ask for it with useNavFocus(true);
 * it ends when that component unmounts.
 */
let holders = 0
const listeners = new Set<() => void>()

function emit() {
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useNavFocus(active: boolean) {
  useEffect(() => {
    if (!active) return
    holders += 1
    emit()
    return () => {
      holders -= 1
      emit()
    }
  }, [active])
}

export function useIsNavFocused() {
  return useSyncExternalStore(
    subscribe,
    () => holders > 0,
    () => false
  )
}
