'use client'

import { useEffect, useState, type ComponentType } from 'react'
import type { DialogProps } from './DialogFrame'

let Frame: ComponentType<DialogProps> | null = null

/**
 * A dialog that traps focus, closes on Escape and returns focus to what opened it.
 * Actions go in `footer`; the first focusable element gets focus when it opens.
 *
 * The dialog code (Headless UI, about 25 KB compressed) loads the first time any dialog opens,
 * not with every page (PERF-04). Once loaded it stays, so closing still animates.
 */
export function Dialog(props: DialogProps) {
  const [Loaded, setLoaded] = useState(() => Frame)
  useEffect(() => {
    if (Loaded || !props.open) return
    let live = true
    import('./DialogFrame').then((m) => {
      Frame = m.default
      if (live) setLoaded(() => m.default)
    })
    return () => {
      live = false
    }
  }, [Loaded, props.open])
  return Loaded ? <Loaded {...props} /> : null
}

export type { DialogProps }
