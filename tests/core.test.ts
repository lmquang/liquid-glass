import { createHash } from 'node:crypto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createGlassMap, createGlassTextures, GLASS_PIXEL_BUDGET, GLASS_SCALE, observeGlassGeometry, supportsGlassRefraction } from '../src/core.js'

afterEach(() => vi.unstubAllGlobals())

const corners = (topLeft: number, topRight: number, bottomRight: number, bottomLeft: number) => ({ topLeft, topRight, bottomRight, bottomLeft })
const offset = (data: Uint8ClampedArray, width: number, x: number, y: number, channel: number) => GLASS_SCALE * (data[(y * width + x) * 4 + channel] / 255 - 0.5)

describe('thin rim displacement map', () => {
  it('preserves the original byte output and default texture contract', () => {
    // SHA-256 captured from the original renderer before adding the Snell model.
    const baselines = [
      { geometry: { width: 100, height: 60, radius: 12 }, sha256: 'e2a8fbcfa52cb41ec213c5ca51ff38c3ea27a7d61891b810f9274c473f2fba59' },
      { geometry: { width: 100, height: 60, radius: corners(0, 0, 12, 12) }, sha256: '168dcb15c497e5337433c2c156d3e01e98d907b6a90d364657962c4396315eec' },
      { geometry: { width: 100, height: 100, radius: corners(80, 0, 80, 0) }, sha256: '3841a779a7939c619aeac40c330f8429672013ded06188c7cccdc021ed3b6b24' },
      { geometry: { width: 1, height: 1, radius: 99 }, sha256: '79dfad351f79ef0e65a11fff0a9ed44bf628f9390ff06b92ee4ee5e2477616ea' },
    ]
    for (const { geometry, sha256 } of baselines) {
      const map = createGlassMap(geometry)!
      expect(createHash('sha256').update(map).digest('hex')).toBe(sha256)
      expect(createGlassTextures(geometry)).toEqual({ displacement: map, highlight: null, scale: GLASS_SCALE })
      expect(createGlassTextures(geometry, 'rim')).toEqual(createGlassTextures(geometry))
    }
  })
  it('keeps the center neutral and samples inward at opposite edges and corners', () => {
    const width = 100
    const data = createGlassMap({ width, height: 60, radius: 12 })!
    const sample = (x: number, y: number, channel: number) => offset(data, width, x, y, channel)
    expect(Math.abs(sample(50, 30, 0))).toBeLessThanOrEqual(GLASS_SCALE / 510)
    expect(sample(4, 30, 0)).toBeCloseTo(6 * Math.sin(Math.PI * 4.5 / 10), 1)
    expect(sample(95, 30, 0)).toBeLessThan(-5)
    expect(sample(50, 4, 1)).toBeGreaterThan(5)
    expect(sample(50, 55, 1)).toBeLessThan(-5)
    expect(sample(6, 6, 0)).toBeGreaterThan(0)
    expect(sample(6, 6, 1)).toBeGreaterThan(0)
    expect(data).toHaveLength(100 * 60 * 4)
    expect(data[3]).toBe(255)
    expect(data).toEqual(createGlassMap({ width, height: 60, radius: corners(12, 12, 12, 12) }))
  })
  it('keeps top corners square while refracting rounded bottom corners', () => {
    const data = createGlassMap({ width: 100, height: 60, radius: corners(0, 0, 12, 12) })!
    expect(offset(data, 100, 3, 3, 1)).toBeGreaterThan(5)
    expect(Math.abs(offset(data, 100, 3, 56, 1))).toBeLessThanOrEqual(GLASS_SCALE / 510)
    expect(offset(data, 100, 6, 53, 0)).toBeGreaterThan(3)
    expect(offset(data, 100, 6, 53, 1)).toBeLessThan(-3)
    expect(offset(data, 100, 93, 53, 0)).toBeLessThan(-3)
    expect(offset(data, 100, 93, 53, 1)).toBeLessThan(-3)
  })
  it('handles corners past the midpoint and overlapping diagonal corner regions', () => {
    const data = createGlassMap({ width: 100, height: 100, radius: corners(80, 0, 80, 0) })!
    expect(offset(data, 100, 55, 10, 0)).toBeGreaterThan(1)
    expect(offset(data, 100, 55, 10, 1)).toBeGreaterThan(4)
    const expected = 6 * Math.sin(Math.PI * (80 - Math.hypot(55.5, 55.5)) / 10) / Math.SQRT2
    expect(offset(data, 100, 24, 24, 0)).toBeCloseTo(expected, 1)
    expect(offset(data, 100, 75, 75, 0)).toBeCloseTo(-expected, 1)
    expect(offset(data, 100, 75, 75, 1)).toBeCloseTo(-expected, 1)
  })
  it('normalizes all corners by one CSS overlap factor', () => {
    const data = createGlassMap({ width: 100, height: 60, radius: corners(100, 100, 20, 20) })
    expect(data).not.toBeNull()
    expect(data).toEqual(createGlassMap({ width: 100, height: 60, radius: corners(50, 50, 10, 10) }))
    expect(createGlassMap({ width: 100, height: 60, radius: 100 }))
      .toEqual(createGlassMap({ width: 100, height: 60, radius: 30 }))
  })
  it('normalizes oversized pixel radii into a capsule for every model', () => {
    for (const model of ['rim', 'snell', 'snell-strong'] as const) {
      const capsule = createGlassTextures({ width: 320, height: 44, radius: 9999 }, model)!
      expect(capsule).toEqual(createGlassTextures({ width: 320, height: 44, radius: 22 }, model))
      const center = (22 * 320 + 160) * 4
      expect(Array.from(capsule.displacement.slice(center, center + 4))).toEqual([128, 128, 128, 255])
      expect(capsule.highlight?.[center + 3] ?? 0).toBe(0)
    }
  })
  it('rejects hidden, invalid and oversized surfaces before allocation', () => {
    for (const [width, height, radius] of [[0, 10, 2], [1.5, 10, 2], [10, 10, NaN], [10, 10, -1], [4097, 1, 0], [GLASS_PIXEL_BUDGET + 1, 1, 0]]) {
      expect(createGlassMap({ width, height, radius })).toBeNull()
    }
    expect(createGlassMap({ width: 10, height: 10, radius: corners(0, NaN, 0, 0) })).toBeNull()
    expect(createGlassMap({ width: 10, height: 10, radius: corners(0, 0, -1, 0) })).toBeNull()
    expect(createGlassMap({ width: 1, height: 1, radius: 99 })).toHaveLength(4)
  })
  it('gates conservatively, independent of CSS syntax support alone', () => {
    expect(supportsGlassRefraction('Chrome/130', () => true)).toBe(true)
    expect(supportsGlassRefraction('iPhone Chrome/130', () => true)).toBe(false)
    expect(supportsGlassRefraction('Safari/605', () => true)).toBe(false)
    expect(supportsGlassRefraction('Chrome/130', () => false)).toBe(false)
  })
})

describe('Snell textures', () => {
  it('doubles rendered displacement and highlight only for the strong preset', () => {
    for (const geometry of [{ width: 100, height: 60, radius: 12 }, { width: 1, height: 1, radius: 0 }]) {
      const base = createGlassTextures(geometry, 'snell')!
      const strong = createGlassTextures(geometry, 'snell-strong')!
      expect(strong.displacement).toEqual(base.displacement)
      expect(strong.scale).toBe(base.scale * 2)
      expect(Number.isFinite(strong.scale)).toBe(true)
      for (let i = 3; i < strong.highlight!.length; i += 4) {
        expect(strong.highlight![i]).toBeGreaterThanOrEqual(base.highlight![i] * 2)
        expect(strong.highlight![i]).toBeLessThanOrEqual(base.highlight![i] * 2 + 1)
        expect(strong.highlight![i]).toBeLessThanOrEqual(127)
      }
      for (const [x, y] of [[0, 0], [Math.floor(geometry.width / 2), Math.floor(geometry.height / 2)]]) {
        const i = (y * geometry.width + x) * 4
        expect(Array.from(strong.displacement.slice(i, i + 4))).toEqual([128, 128, 128, 255])
        expect(strong.highlight![i + 3]).toBe(0)
      }
    }
    const geometry = { width: 100, height: 60, radius: 12 }
    const base = createGlassTextures(geometry, 'snell')!
    const strong = createGlassTextures(geometry, 'snell-strong')!
    const edge = (30 * 100) * 4
    expect(strong.scale * (strong.displacement[edge] / 255 - 0.5)).toBeCloseTo(2 * 8.084326394655239, 0)
    expect(strong.highlight![(6 * 100 + 6) * 4 + 3]).toBeGreaterThan(base.highlight![(6 * 100 + 6) * 4 + 3])
    expect(createGlassTextures({ width: 513, height: 512, radius: 12 }, 'snell-strong')).toBeNull()
    expect(createGlassTextures({ width: 0, height: 60, radius: 12 }, 'snell-strong')).toBeNull()
  })
  it('refracts inward symmetrically using the returned SVG scale and keeps neutral regions', () => {
    const width = 100
    const geometry = { width, height: 60, radius: 12 }
    const { displacement, scale } = createGlassTextures(geometry, 'snell')!
    const sample = (x: number, y: number, channel: number) => scale * (displacement[(y * width + x) * 4 + channel] / 255 - 0.5)
    const tolerance = scale / 510
    // Worked ray/plane intersections: thickness=16, n_air/n_glass=2/3.
    // Allow half a channel step plus 0.01px for the interpolated profile.
    expect(Math.abs(sample(0, 30, 0) - 8.084326394655239)).toBeLessThanOrEqual(tolerance + 0.01)
    expect(Math.abs(sample(4, 30, 0) - 1.4762443868854933)).toBeLessThanOrEqual(tolerance + 0.01)
    expect(Math.abs(sample(0, 30, 0) + sample(99, 30, 0))).toBeLessThanOrEqual(tolerance)
    expect(Math.abs(sample(50, 0, 1) + sample(50, 59, 1))).toBeLessThanOrEqual(tolerance)
    expect(sample(6, 6, 0)).toBeGreaterThan(0)
    expect(sample(6, 6, 1)).toBeGreaterThan(0)
    expect(Math.abs(sample(6, 6, 0) + sample(93, 6, 0))).toBeLessThanOrEqual(tolerance)
    for (const [x, y] of [[50, 30], [0, 0]]) {
      expect(Array.from(displacement.slice((y * width + x) * 4, (y * width + x) * 4 + 4))).toEqual([128, 128, 128, 255])
    }
    expect(displacement).not.toEqual(createGlassMap(geometry))
    expect(scale).toBeGreaterThan(16)
    expect(scale).toBeLessThan(17)
  })
  it('keeps endpoint and tiny surfaces finite, scales thickness down and avoids channel saturation', () => {
    const standard = createGlassTextures({ width: 100, height: 60, radius: 12 }, 'snell')!
    for (const geometry of [
      { width: 1, height: 1, radius: 99 },
      { width: 1, height: 9, radius: 0 },
      { width: 2, height: 2, radius: 0 },
      { width: 3, height: 5, radius: 99 },
      { width: 40, height: 40, radius: 1 + Math.SQRT1_2 },
      { width: 100, height: 60, radius: 12 },
    ]) {
      const { displacement, highlight, scale } = createGlassTextures(geometry, 'snell')!
      expect(Number.isFinite(scale)).toBe(true)
      expect(scale).toBeGreaterThan(0)
      expect(scale).toBeCloseTo(standard.scale * Math.min(10, geometry.width / 2, geometry.height / 2) / 10, 12)
      expect(displacement.every((value, index) => index % 4 < 2 ? value > 0 && value < 255 : value === (index % 4 === 2 ? 128 : 255))).toBe(true)
      expect(highlight!.every((value, index) => index % 4 === 3 ? value <= 63 : value === 255)).toBe(true)
    }
    // u=1 at the center of a 1px surface; u=0 at this circular boundary.
    for (const geometry of [{ width: 1, height: 1, radius: 0 }, { width: 40, height: 40, radius: 1 + Math.SQRT1_2 }]) {
      const { displacement, highlight } = createGlassTextures(geometry, 'snell')!
      expect(Array.from(displacement.slice(0, 4))).toEqual([128, 128, 128, 255])
      expect(highlight![3]).toBe(0)
    }
  })
  it('rejects invalid geometry and maps beyond the pixel budget', () => {
    for (const geometry of [
      { width: 0, height: 10, radius: 0 },
      { width: 10, height: -1, radius: 0 },
      { width: 1.5, height: 10, radius: 0 },
      { width: NaN, height: 10, radius: 0 },
      { width: 10, height: Infinity, radius: 0 },
      { width: 4097, height: 1, radius: 0 },
      { width: 513, height: 512, radius: 0 },
      { width: 10, height: 10, radius: -1 },
      { width: 10, height: 10, radius: corners(0, Infinity, 0, 0) },
    ]) expect(createGlassTextures(geometry, 'snell')).toBeNull()
  })
  it('widens the rim and bends proportionally further with a larger bezel', () => {
    const geometry = { width: 100, height: 60, radius: 12 }
    const base = createGlassTextures(geometry, 'snell')!
    const wide = createGlassTextures(geometry, 'snell', 20)!
    expect(createGlassTextures(geometry, 'snell', 10)).toEqual(base)
    expect(wide.scale).toBeCloseTo(base.scale * 2, 12)
    // 15px deep is flat glass with a 10px bezel and still curved with a 20px one.
    const deep = (30 * 100 + 15) * 4
    expect(base.displacement[deep]).toBe(128)
    expect(wide.displacement[deep]).toBeGreaterThan(128)
    // The bezel never exceeds half of the shorter side.
    expect(createGlassTextures(geometry, 'snell', 999)).toEqual(createGlassTextures(geometry, 'snell', 30))
    for (const bezel of [0, -1, NaN]) expect(createGlassTextures(geometry, 'snell', bezel)).toBeNull()
    expect(createGlassTextures(geometry, 'rim', 20)!.scale).toBe(GLASS_SCALE * 2)
  })
  it('adds a bounded white highlight facing upper-left, transparent inside and outside', () => {
    const { highlight } = createGlassTextures({ width: 100, height: 60, radius: 12 }, 'snell')!
    expect(highlight).toBeInstanceOf(Uint8ClampedArray)
    expect(highlight).toHaveLength(100 * 60 * 4)
    const alpha = (x: number, y: number) => highlight![(y * 100 + x) * 4 + 3]
    expect(alpha(4, 30)).toBeGreaterThan(alpha(95, 30))
    expect(alpha(50, 4)).toBeGreaterThan(alpha(50, 55))
    expect(alpha(6, 6)).toBeGreaterThan(alpha(93, 53))
    expect(alpha(50, 30)).toBe(0)
    expect(alpha(0, 0)).toBe(0)
    for (let i = 0; i < highlight!.length; i += 4) {
      expect(Array.from(highlight!.slice(i, i + 3))).toEqual([255, 255, 255])
      expect(highlight![i + 3]).toBeLessThanOrEqual(Math.floor(255 * 0.25))
    }
  })
})

function geometryHarness() {
  let resize = () => {}
  let mutate = () => {}
  let frame = () => {}
  let width = 100
  let scale = 1
  const resizeObserve = vi.fn()
  const resizeDisconnect = vi.fn()
  const mutationDisconnect = vi.fn()
  const mutationObserve = vi.fn()
  const raf = vi.fn((callback: () => void) => { frame = callback; return 1 })
  const cancel = vi.fn()
  const style = { borderTopLeftRadius: '6px', borderTopRightRadius: '6px', borderBottomRightRadius: '6px', borderBottomLeftRadius: '6px' }
  vi.stubGlobal('ResizeObserver', class {
    constructor(callback: () => void) { resize = callback }
    observe = resizeObserve
    disconnect = resizeDisconnect
  })
  vi.stubGlobal('MutationObserver', class {
    constructor(callback: () => void) { mutate = callback }
    observe = mutationObserve
    disconnect = mutationDisconnect
  })
  vi.stubGlobal('requestAnimationFrame', raf)
  vi.stubGlobal('cancelAnimationFrame', cancel)
  vi.stubGlobal('getComputedStyle', () => style)
  // offset* report layout size; the client rect also includes transforms.
  const node = {
    getBoundingClientRect: () => ({ width: width * scale, height: 40 * scale }),
    get offsetWidth() { return Math.round(width) },
    offsetHeight: 40,
  } as HTMLElement
  const changed = vi.fn()
  return { node, changed, style, raf, cancel, resizeObserve, resizeDisconnect, mutationDisconnect, mutationObserve,
    resize: () => resize(), mutate: () => mutate(), flush: () => frame(), setWidth: (value: number) => { width = value },
    setScale: (value: number) => { scale = value } }
}

describe('geometry lifecycle', () => {
  it('coalesces host mutations and resizes, skips unchanged geometry and cleans up', () => {
    const h = geometryHarness()
    const dispose = observeGlassGeometry(h.node, h.changed)
    expect(h.mutationObserve).toHaveBeenCalledWith(h.node, { attributes: true, attributeFilter: ['class', 'style'] })
    h.resize(); h.mutate(); h.flush()
    expect(h.raf).toHaveBeenCalledTimes(1)
    expect(h.changed).toHaveBeenLastCalledWith({ width: 100, height: 40, radius: corners(6, 6, 6, 6) })
    h.mutate(); h.flush()
    expect(h.changed).toHaveBeenCalledTimes(1)
    h.style.borderBottomRightRadius = '12px'
    h.style.borderBottomLeftRadius = '12px'
    h.mutate(); h.mutate(); h.resize(); h.flush()
    expect(h.changed).toHaveBeenLastCalledWith({ width: 100, height: 40, radius: corners(6, 6, 12, 12) })
    h.setWidth(120)
    h.resize(); h.flush()
    expect(h.changed).toHaveBeenCalledTimes(3)
    h.mutate()
    const scheduled = h.raf.mock.calls.length
    dispose()
    h.flush(); h.resize(); h.mutate()
    expect(h.resizeDisconnect).toHaveBeenCalledOnce()
    expect(h.mutationDisconnect).toHaveBeenCalledOnce()
    expect(h.cancel).toHaveBeenCalledWith(1)
    expect(h.raf).toHaveBeenCalledTimes(scheduled)
    expect(h.changed).toHaveBeenCalledTimes(3)
  })
  it('resolves px/% by axis and invalidates unsupported corners at unchanged dimensions', () => {
    const h = geometryHarness()
    h.style.borderTopLeftRadius = '10% 25%'
    h.style.borderTopRightRadius = '8px 8px'
    h.style.borderBottomRightRadius = '0px 0px'
    const dispose = observeGlassGeometry(h.node, h.changed)
    h.flush()
    expect(h.changed).toHaveBeenLastCalledWith({ width: 100, height: 40, radius: corners(10, 8, 0, 6) })
    h.style.borderBottomRightRadius = '0px 12px'
    h.mutate(); h.flush()
    expect(h.changed).toHaveBeenLastCalledWith(null)
    h.style.borderBottomRightRadius = '0px'
    h.style.borderTopLeftRadius = '50%'
    h.mutate(); h.flush()
    expect(h.changed).toHaveBeenCalledTimes(2)
    h.style.borderTopLeftRadius = 'calc(10% + 2px)'
    h.mutate(); h.flush()
    expect(h.changed).toHaveBeenCalledTimes(2)
    h.style.borderTopLeftRadius = '4px'
    h.mutate(); h.flush()
    expect(h.changed).toHaveBeenLastCalledWith({ width: 100, height: 40, radius: corners(4, 8, 0, 6) })
    expect(h.changed).toHaveBeenCalledTimes(3)
    dispose()
  })
  it('sizes maps from the layout box, not the transformed one', () => {
    const h = geometryHarness()
    h.setScale(0.8)
    const dispose = observeGlassGeometry(h.node, h.changed)
    h.flush()
    expect(h.changed).toHaveBeenLastCalledWith({ width: 100, height: 40, radius: corners(6, 6, 6, 6) })
    // Untransformed fractional sizes still round up, so the map covers the whole box.
    h.setScale(1)
    h.setWidth(100.4)
    h.resize(); h.flush()
    expect(h.changed).toHaveBeenLastCalledWith({ width: 101, height: 40, radius: corners(6, 6, 6, 6) })
    dispose()
  })
  it('observes the border box so padding-only changes refresh the map', () => {
    const h = geometryHarness()
    const dispose = observeGlassGeometry(h.node, h.changed)
    expect(h.resizeObserve).toHaveBeenCalledWith(h.node, { box: 'border-box' })
    dispose()
  })
  it('retains resize updates when MutationObserver is unavailable', () => {
    const h = geometryHarness()
    vi.stubGlobal('MutationObserver', undefined)
    const dispose = observeGlassGeometry(h.node, h.changed)
    h.flush()
    h.setWidth(120)
    h.resize(); h.flush()
    expect(h.changed).toHaveBeenCalledTimes(2)
    dispose()
    expect(h.resizeDisconnect).toHaveBeenCalledOnce()
  })
})
