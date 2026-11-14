'use client'

import { useEffect, useId, useState, type CSSProperties } from 'react'
import { createGlassTextures, observeGlassGeometry, supportsGlassRefraction, type GlassGeometry, type GlassModel } from './core.js'
import { preloadGlassImages } from './glassImagePreload.js'

type GlassMap = GlassGeometry & { url: string; highlightUrl?: string; scale: number; model: GlassModel }

export type LiquidGlassOptions = {
  mode?: 'auto' | 'fallback'; model?: GlassModel; specular?: boolean; specularAboveTint?: boolean
}

export function useLiquidGlass<T extends HTMLElement = HTMLElement>({ mode = 'auto', model = 'rim', specular = true, specularAboveTint = false }: LiquidGlassOptions = {}) {
  const [node, ref] = useState<T | null>(null)
  const [map, setMap] = useState<GlassMap | null>(null)
  const id = `glass-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`

  useEffect(() => {
    setMap(null)
    if (!node || mode === 'fallback' || typeof ResizeObserver === 'undefined'
      || typeof CSS === 'undefined' || !supportsGlassRefraction(navigator.userAgent, CSS.supports.bind(CSS))) return
    const reduced = matchMedia('(prefers-reduced-transparency: reduce)')
    const forced = matchMedia('(forced-colors: active)')
    let stop: (() => void) | undefined
    let cancelPreload: (() => void) | undefined
    let generation = 0
    let disposed = false
    const reset = () => {
      stop?.()
      stop = undefined
      generation++
      cancelPreload?.()
      cancelPreload = undefined
      setMap(null)
      if (disposed || reduced.matches || forced.matches) return
      stop = observeGlassGeometry(node, (geometry) => {
        const current = ++generation
        cancelPreload?.()
        cancelPreload = undefined
        setMap(null)
        if (!geometry) return
        const textures = createGlassTextures(geometry, model)
        if (!textures) return
        try {
          const canvas = document.createElement('canvas')
          canvas.width = geometry.width
          canvas.height = geometry.height
          const context = canvas.getContext('2d')
          if (!context) return
          const encode = (pixels: Uint8ClampedArray) => {
            const image = context.createImageData(geometry.width, geometry.height)
            image.data.set(pixels)
            context.putImageData(image, 0, 0)
            return canvas.toDataURL()
          }
          const url = encode(textures.displacement)
          const highlightUrl = textures.highlight ? encode(textures.highlight) : undefined
          cancelPreload = preloadGlassImages(highlightUrl ? [url, highlightUrl] : [url], () => {
            if (!disposed && current === generation) setMap({ ...geometry, url, highlightUrl, scale: textures.scale, model })
          }, () => {
            if (!disposed && current === generation) setMap(null)
          })
        } catch {
          // Optional renderer: keep the CSS fallback if Canvas is unavailable.
        }
      })
    }
    reduced.addEventListener('change', reset)
    forced.addEventListener('change', reset)
    reset()
    return () => {
      disposed = true
      generation++
      stop?.()
      cancelPreload?.()
      reduced.removeEventListener('change', reset)
      forced.removeEventListener('change', reset)
    }
  }, [node, mode, model])

  const active = mode === 'auto' && map !== null && map.model === model
  const filterTint = active && specularAboveTint && !!map.highlightUrl
  const layer = (
    <span aria-hidden="true" className="liquid-glass-layer" data-refraction={active ? 'active' : 'fallback'}
      data-filter-tint={filterTint ? 'true' : undefined}
      style={active ? { '--glass-refraction': `url("#${id}")` } as CSSProperties : undefined}>
      <svg className="size-0 liquid-glass-defs" width="0" height="0" focusable="false" aria-hidden="true">
        <defs>
          <filter id={id} x="0" y="0" width={map?.width ?? 0} height={map?.height ?? 0}
            filterUnits="userSpaceOnUse" primitiveUnits="userSpaceOnUse" colorInterpolationFilters="sRGB">
            {active && <>
              <feImage href={map.url} x="0" y="0" width={map.width} height={map.height} preserveAspectRatio="none" result="rim" />
              <feDisplacementMap in="SourceGraphic" in2="rim" scale={map.scale} xChannelSelector="R" yChannelSelector="G" result="refracted" />
              {filterTint && <>
                <feFlood style={{ floodColor: 'var(--_glass-tint)' }} result="tint" />
                <feComposite in="tint" in2="refracted" operator="over" result="tinted" />
              </>}
              {specular && map.highlightUrl && <>
                <feImage href={map.highlightUrl} x="0" y="0" width={map.width} height={map.height} preserveAspectRatio="none" result="highlight" />
                <feBlend in={filterTint ? 'tinted' : 'refracted'} in2="highlight" mode="screen" />
              </>}
            </>}
          </filter>
        </defs>
      </svg>
    </span>
  )
  return { ref, className: 'liquid-glass', layer }
}
