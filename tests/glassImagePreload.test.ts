import { afterEach, describe, expect, it, vi } from 'vitest'
import { preloadGlassImages } from '../src/glassImagePreload.js'

afterEach(() => vi.unstubAllGlobals())

function images() {
  const pending: { src: string; onload: (() => void) | null; onerror: (() => void) | null }[] = []
  vi.stubGlobal('Image', class {
    src = ''
    onload = null
    onerror = null
    constructor() { pending.push(this) }
  })
  return pending
}

describe('glass texture preload', () => {
  it.each([[0, 1], [1, 0]])('publishes once after both textures load in order %j', (first, second) => {
    const pending = images()
    const ready = vi.fn()
    const failed = vi.fn()
    preloadGlassImages(['displacement', 'highlight'], ready, failed)
    expect(pending.map(image => image.src)).toEqual(['displacement', 'highlight'])
    pending[first].onload!()
    expect(ready).not.toHaveBeenCalled()
    pending[second].onload!()
    expect(ready).toHaveBeenCalledOnce()
    expect(failed).not.toHaveBeenCalled()
    expect(pending.every(image => image.onload === null && image.onerror === null)).toBe(true)
  })
  it.each([0, 1])('rejects the whole batch when texture %i fails', (index) => {
    const pending = images()
    const ready = vi.fn()
    const failed = vi.fn()
    preloadGlassImages(['displacement', 'highlight'], ready, failed)
    const lateLoad = pending[1 - index].onload!
    pending[index].onerror!()
    lateLoad()
    expect(failed).toHaveBeenCalledOnce()
    expect(ready).not.toHaveBeenCalled()
    expect(pending.every(image => image.onload === null && image.onerror === null)).toBe(true)
  })
  it('cancels old callbacks without affecting a new single-texture batch', () => {
    const pending = images()
    const ready = vi.fn()
    const failed = vi.fn()
    const cancel = preloadGlassImages(['old-displacement', 'old-highlight'], ready, failed)
    const lateLoad = pending[0].onload!
    const lateError = pending[1].onerror!
    cancel()
    preloadGlassImages(['rim'], ready, failed)
    lateLoad(); lateError()
    expect(ready).not.toHaveBeenCalled()
    expect(failed).not.toHaveBeenCalled()
    pending[2].onload!()
    expect(ready).toHaveBeenCalledOnce()
    expect(pending.every(image => image.onload === null && image.onerror === null)).toBe(true)
  })
})
