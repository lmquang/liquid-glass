import { afterEach, describe, expect, it, vi } from 'vitest'
import { alignGlassBackdrop } from '../src/glassBackdrop.js'

afterEach(() => vi.unstubAllGlobals())

function harness() {
  let frame = () => {}
  const style = { objectFit: 'cover' }
  const glass = { left: 100, top: 50, width: 200 }
  const behind = { left: 0, top: 0, width: 400, height: 600 }
  const written: Record<string, string> = {}
  const setAttribute = vi.fn((name: string, value: string) => { written[name] = value })
  const cancel = vi.fn()
  // The copy SVG carries its layout size as an attribute.
  const svg = { getBoundingClientRect: () => ({ ...glass }), getAttribute: () => '200' }
  const image = { ownerSVGElement: svg, setAttribute } as unknown as SVGImageElement
  const backdrop = { currentSrc: '', src: 'wallpaper.jpg', getBoundingClientRect: () => ({ ...behind }) }
  vi.stubGlobal('requestAnimationFrame', (callback: () => void) => { frame = callback; return 7 })
  vi.stubGlobal('cancelAnimationFrame', cancel)
  const computed = vi.fn(() => ({ objectFit: style.objectFit }))
  vi.stubGlobal('getComputedStyle', computed)
  return { image, backdrop, asImage: backdrop as unknown as HTMLImageElement, style, glass, written, setAttribute, cancel, computed, flush: () => frame() }
}

describe('glass backdrop alignment', () => {
  it('places the copy where the original sits behind the glass', () => {
    const h = harness()
    alignGlassBackdrop(h.image, h.asImage)
    expect(h.written).toEqual({ href: 'wallpaper.jpg', x: '-100', y: '-50', width: '400', height: '600', preserveAspectRatio: 'xMidYMid slice' })
  })
  it('writes only when something changed and follows moves and new sources', () => {
    const h = harness()
    alignGlassBackdrop(h.image, h.asImage)
    const writes = h.setAttribute.mock.calls.length
    h.flush()
    expect(h.setAttribute).toHaveBeenCalledTimes(writes)
    h.glass.left = 130
    h.flush()
    expect(h.written.x).toBe('-130')
    h.backdrop.currentSrc = 'wallpaper@2x.jpg'
    h.flush()
    expect(h.written.href).toBe('wallpaper@2x.jpg')
  })
  it('does not recalculate style on frames where nothing moved', () => {
    const h = harness()
    alignGlassBackdrop(h.image, h.asImage)
    const reads = h.computed.mock.calls.length
    h.flush(); h.flush()
    expect(h.computed).toHaveBeenCalledTimes(reads)
  })
  it('divides out a scale transform on the glass', () => {
    const h = harness()
    h.glass.width = 100
    alignGlassBackdrop(h.image, h.asImage)
    expect(h.written).toMatchObject({ x: '-200', y: '-100', width: '800', height: '1200' })
  })
  it.each([['contain', 'xMidYMid meet'], ['fill', 'none']])('mirrors object-fit: %s', (objectFit, expected) => {
    const h = harness()
    h.style.objectFit = objectFit
    alignGlassBackdrop(h.image, h.asImage)
    expect(h.written.preserveAspectRatio).toBe(expected)
  })
  it('stops polling when disposed', () => {
    const h = harness()
    alignGlassBackdrop(h.image, h.asImage)()
    expect(h.cancel).toHaveBeenCalledWith(7)
  })
})
