export const GLASS_SCALE = 16
export const GLASS_PIXEL_BUDGET = 262_144
export type GlassRadii = { topLeft: number; topRight: number; bottomRight: number; bottomLeft: number }
export type GlassGeometry = { width: number; height: number; radius: number | GlassRadii }
export type GlassModel = 'rim' | 'snell' | 'snell-strong'

function createSnellProfile(band: number) {
  const thickness = 1.6 * band
  const eta = 1 / 1.5
  return Array.from({ length: 127 }, (_, index) => {
    // Explicit limits: vertical tangent at u=0, flat surface at u=1.
    if (index === 0) return { displacement: 0, horizontal: 1, z: 0 }
    if (index === 126) return { displacement: 0, horizontal: 0, z: 1 }
    const u = index / 126
    const h = (1 - (1 - u) ** 4) ** 0.25
    const slope = (thickness / band) * (1 - u) ** 3 / h ** 3
    const z = 1 / Math.hypot(slope, 1)
    const horizontal = slope * z
    // I=(0,-1), N=(horizontal,z): one air-to-glass refraction.
    const coefficient = eta * z - Math.sqrt(1 - eta ** 2 * (1 - z ** 2))
    const rayHorizontal = coefficient * horizontal
    const rayZ = -eta + coefficient * z
    const displacement = thickness * h * (-rayHorizontal) / (-rayZ)
    return { displacement, horizontal, z }
  })
}

function normalizeRadii(width: number, height: number, radius: number | GlassRadii): GlassRadii | null {
  const corners = typeof radius === 'number'
    ? { topLeft: radius, topRight: radius, bottomRight: radius, bottomLeft: radius }
    : radius
  const { topLeft, topRight, bottomRight, bottomLeft } = corners
  if (width <= 0 || height <= 0 || Object.values(corners).some(r => !Number.isFinite(r) || r < 0)) return null
  // CSS reduces every corner by the same factor when adjacent radii overlap.
  const factor = Math.min(1,
    width / (topLeft + topRight), width / (bottomLeft + bottomRight),
    height / (topLeft + bottomLeft), height / (topRight + bottomRight))
  return { topLeft: topLeft * factor, topRight: topRight * factor, bottomRight: bottomRight * factor, bottomLeft: bottomLeft * factor }
}

// One pixel per CSS px. Snell is a single-surface prototype; rim keeps its original approximation.
// `bezel` is the width of the curved rim; the offset grows with it.
export function createGlassTextures({ width, height, radius }: GlassGeometry, model: GlassModel = 'rim', bezel = 10): {
  displacement: Uint8ClampedArray; highlight: Uint8ClampedArray | null; scale: number
} | null {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1
    || width > 4096 || height > 4096 || width * height > GLASS_PIXEL_BUDGET || !(bezel > 0)) return null
  const radii = normalizeRadii(width, height, radius)
  if (!radii) return null
  const corners = [
    { r: radii.topLeft, sx: -1, sy: -1 }, { r: radii.topRight, sx: 1, sy: -1 },
    { r: radii.bottomRight, sx: 1, sy: 1 }, { r: radii.bottomLeft, sx: -1, sy: 1 },
  ].filter(c => c.r > 0).map(c => ({ ...c, cx: c.sx < 0 ? c.r : width - c.r, cy: c.sy < 0 ? c.r : height - c.r }))
  const data = new Uint8ClampedArray(width * height * 4)
  const band = Math.min(bezel, width / 2, height / 2)
  const strong = model === 'snell-strong'
  const profile = model !== 'rim' ? createSnellProfile(band) : null
  const highlight = profile ? new Uint8ClampedArray(data.length) : null
  const scale = profile ? 2 * Math.max(...profile.map(sample => sample.displacement))
    : GLASS_SCALE * band / Math.min(10, width / 2, height / 2)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const px = x + 0.5 - width / 2
      const py = y + 0.5 - height / 2
      const qx = Math.abs(px) - width / 2
      const qy = Math.abs(py) - height / 2
      let distance = Math.max(qx, qy)
      let nx = qx > qy ? Math.sign(px) : 0
      let ny = qx > qy ? 0 : Math.sign(py)
      // Large diagonal corner regions can overlap: consider every matching arc.
      for (const corner of corners) {
        const dx = (x + 0.5 - corner.cx) * corner.sx
        const dy = (y + 0.5 - corner.cy) * corner.sy
        if (dx <= 0 || dy <= 0) continue
        const length = Math.hypot(dx, dy)
        if (length - corner.r > distance) {
          distance = length - corner.r
          nx = corner.sx * dx / length
          ny = corner.sy * dy / length
        }
      }
      const depth = Math.max(0, -distance)
      let strength = distance <= 0 && depth < band ? 6 * Math.sin(Math.PI * depth / band) : 0
      let alpha = 0
      if (profile) {
        strength = 0
        if (distance <= 0 && depth < band) {
          const u = depth / band
          const position = u * (profile.length - 1)
          const index = Math.min(profile.length - 2, Math.floor(position))
          const fraction = position - index
          const a = profile[index]
          const b = profile[index + 1]
          strength = a.displacement + (b.displacement - a.displacement) * fraction
          const horizontal = a.horizontal + (b.horizontal - a.horizontal) * fraction
          const z = a.z + (b.z - a.z) * fraction
          // Artistic lighting from normalize(-1,-1,1), using the same surface normal.
          const light = Math.max(0, (-nx * horizontal - ny * horizontal + z) / (Math.sqrt(3) * Math.hypot(horizontal, z)))
          alpha = (strong ? 0.5 : 0.25) * Math.sin(Math.PI * u) * light ** 4
        }
      }
      // SVG: offset = scale * (channel / 255 - 0.5). Sample inward at the rim.
      const i = (y * width + x) * 4
      data[i] = Math.round(255 * (0.5 - nx * strength / scale))
      data[i + 1] = Math.round(255 * (0.5 - ny * strength / scale))
      data[i + 2] = 128
      data[i + 3] = 255
      if (highlight) {
        highlight[i] = highlight[i + 1] = highlight[i + 2] = 255
        highlight[i + 3] = Math.floor(255 * alpha)
      }
    }
  }
  // Strong keeps encoding unchanged and doubles only the rendered offset.
  return { displacement: data, highlight, scale: strong ? scale * 2 : scale }
}

export function createGlassMap(geometry: GlassGeometry) {
  return createGlassTextures(geometry)?.displacement ?? null
}

function circularRadius(css: string, width: number, height: number): number | null {
  const values = css.trim().split(/\s+/)
  if (values.length > 2) return null
  const resolve = (value: string, size: number) => {
    const match = /^(\d*\.?\d+(?:e[+-]?\d+)?)(px|%)?$/i.exec(value)
    if (!match || (!match[2] && Number(match[1]) !== 0)) return NaN
    return Number(match[1]) * (match[2] === '%' ? size / 100 : 1)
  }
  const x = resolve(values[0], width)
  const y = resolve(values[1] ?? values[0], height)
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null
  return Math.abs(x - y) < 1e-6 ? x : null
}

// Coalesce layout/host-style notifications; unchanged geometry never rebuilds maps.
export function observeGlassGeometry(node: HTMLElement, onChange: (geometry: GlassGeometry | null) => void) {
  let frame = 0
  let disposed = false
  let previous = ''
  const measure = () => {
    frame = 0
    if (disposed) return
    const rect = node.getBoundingClientRect()
    // The filter works in layout space. offset* ignore transforms but are whole pixels,
    // so keep the fractional rect whenever it agrees with them.
    const layoutSize = (visual: number, offset: number) => Math.abs(visual - offset) < 1 ? visual : offset
    const width = layoutSize(rect.width, node.offsetWidth)
    const height = layoutSize(rect.height, node.offsetHeight)
    const style = getComputedStyle(node)
    const values = [style.borderTopLeftRadius, style.borderTopRightRadius, style.borderBottomRightRadius, style.borderBottomLeftRadius]
      .map(value => circularRadius(value, width, height))
    const radius = values.every(value => value !== null)
      ? normalizeRadii(width, height, { topLeft: values[0]!, topRight: values[1]!, bottomRight: values[2]!, bottomLeft: values[3]! }) : null
    const geometry = radius ? { width: Math.ceil(width), height: Math.ceil(height), radius } : null
    const key = geometry ? `${geometry.width}:${geometry.height}:${Object.values(radius!).join(':')}` : 'unsupported'
    if (key !== previous) {
      previous = key
      onChange(geometry)
    }
  }
  const schedule = () => {
    if (!disposed && !frame) frame = requestAnimationFrame(measure)
  }
  const observer = new ResizeObserver(schedule)
  observer.observe(node, { box: 'border-box' })
  const mutations = typeof MutationObserver === 'undefined' ? null : new MutationObserver(schedule)
  mutations?.observe(node, { attributes: true, attributeFilter: ['class', 'style'] })
  schedule()
  return () => {
    disposed = true
    observer.disconnect()
    mutations?.disconnect()
    cancelAnimationFrame(frame)
  }
}

export function supportsGlassRefraction(userAgent: string, supports: (property: string, value: string) => boolean) {
  return /Chrome\/|Chromium\//.test(userAgent) && !/iPad|iPhone|iPod/.test(userAgent)
    && supports('backdrop-filter', 'url("#glass")')
}
