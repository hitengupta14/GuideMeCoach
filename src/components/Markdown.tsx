'use client'

import { useEffect, useState, type ComponentType } from 'react'

type Renderer = ComponentType<{ children: string }>
let loaded: Renderer | null = null

/**
 * Renders Markdown from the AI coach. The Markdown library (about 35 KB compressed) loads after
 * the page, not with it (PERF-04); until then the text shows as plain paragraphs, so nothing
 * jumps or goes missing.
 */
export function Markdown({ children }: { children: string }) {
  const [Renderer, setRenderer] = useState<Renderer | null>(() => loaded)
  useEffect(() => {
    if (Renderer) return
    let live = true
    import('react-markdown')
      .then((m) => {
        loaded = m.default as Renderer
        if (live) setRenderer(() => loaded)
      })
      .catch(() => {}) // plain text stays readable if the download fails
    return () => {
      live = false
    }
  }, [Renderer])
  if (!Renderer) return <div className="whitespace-pre-wrap">{children}</div>
  return <Renderer>{children}</Renderer>
}
