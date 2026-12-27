import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { useLiquidGlass, type GlassModel, type LiquidGlassOptions } from '../src/index.js'

function Sample(options: LiquidGlassOptions = {}) {
  const button = useLiquidGlass<HTMLButtonElement>(options)
  const link = useLiquidGlass<HTMLAnchorElement>()
  return <>
    <button ref={button.ref} disabled aria-label="Refresh" className={button.className}>
      {button.layer}Refresh
    </button>
    <a ref={link.ref} href="#notes" className={link.className}>{link.layer}Notes</a>
  </>
}

describe('liquid glass React entry', () => {
  it.each<GlassModel>(['rim', 'snell', 'snell-strong'])('renders SSR fallback with native host semantics (%s)', (model) => {
    const html = renderToStaticMarkup(<Sample model={model} />)
    expect(html).toContain('disabled=""')
    expect(html).toContain('aria-label="Refresh"')
    expect(html).toContain('class="liquid-glass"')
    expect(html).not.toContain('relative isolate')
    expect(html.match(/data-refraction="fallback"/g)).toHaveLength(2)
    expect(html).toMatch(/<a[^>]*href="#notes"[^>]*><span aria-hidden="true"/)
    expect(html).toContain('class="size-0 liquid-glass-defs" width="0" height="0"')
    expect(html).not.toContain('<feImage')
    expect(html).not.toContain('tabindex')
  })
  it.each([true, false])('keeps CSS tint until SVG is ready with specular=%s', (specular) => {
    for (const mode of ['auto', 'fallback'] as const) {
      const html = renderToStaticMarkup(<Sample mode={mode} model="snell" specular={specular} specularAboveTint />)
      expect(html.match(/data-refraction="fallback"/g)).toHaveLength(2)
      expect(html).not.toContain('<feFlood')
      expect(html).not.toContain('<feBlend')
      expect(html).not.toContain('data-filter-tint="true"')
      expect(html).not.toContain('--glass-refraction')
    }
  })
  it('renders no backdrop copy during SSR', () => {
    const html = renderToStaticMarkup(<Sample backdrop={{} as HTMLImageElement} />)
    expect(html.match(/data-refraction="fallback"/g)).toHaveLength(2)
    expect(html).not.toContain('liquid-glass-copy')
    expect(html).not.toContain('data-backdrop-copy')
  })
  it('uses separate filter IDs per instance', () => {
    const html = renderToStaticMarkup(<><Sample mode="fallback" /><Sample /></>)
    const ids = [...html.matchAll(/<filter id="([^"]+)"/g)].map(match => match[1])
    expect(ids).toHaveLength(4)
    expect(new Set(ids).size).toBe(4)
  })
})
