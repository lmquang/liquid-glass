// Keeps an SVG copy of the backdrop image lined up with the original, for browsers that
// cannot filter the real backdrop. Polled each frame: scrolling, dragging and ancestor
// transforms move the glass without firing any event on it.
export function alignGlassBackdrop(image: SVGImageElement, backdrop: HTMLImageElement) {
  const svg = image.ownerSVGElement!
  let frame = 0
  let previous = ''
  const align = () => {
    const origin = svg.getBoundingClientRect()
    const target = backdrop.getBoundingClientRect()
    // Client rects include transforms; divide them out to get the SVG's own pixels.
    const unit = origin.width / Number(svg.getAttribute('width')) || 1
    const source = backdrop.currentSrc || backdrop.src
    const box = {
      x: (target.left - origin.left) / unit, y: (target.top - origin.top) / unit,
      width: target.width / unit, height: target.height / unit,
    }
    const key = `${source} ${Object.values(box).join()}`
    // Style is read only after a change: reading it every frame forces a recalculation.
    if (key !== previous) {
      previous = key
      const fit = getComputedStyle(backdrop).objectFit
      const preserveAspectRatio = fit === 'cover' ? 'xMidYMid slice' : fit === 'contain' ? 'xMidYMid meet' : 'none'
      for (const [name, value] of Object.entries({ href: source, ...box, preserveAspectRatio })) {
        image.setAttribute(name, String(value))
      }
    }
    frame = requestAnimationFrame(align)
  }
  align()
  return () => cancelAnimationFrame(frame)
}
