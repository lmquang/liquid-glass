import { StrictMode, useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { supportsGlassRefraction } from '../src/core.js'
import { useLiquidGlass, type LiquidGlassOptions } from '../src/index.js'
import '../src/styles.css'
import './ios.css'

type Size = { width: number; height: number }
type Point = { x: number; y: number }
type Shape = Size & { radius: number }

const lensShape: Shape = { width: 300, height: 120, radius: 60 }
const barShape: Shape = { width: 300, height: 72, radius: 36 }

// Straight lines and large type make the bending easy to see.
function paintWallpaper({ width, height }: Size) {
  const ratio = 2
  const canvas = document.createElement('canvas')
  canvas.width = width * ratio
  canvas.height = height * ratio
  const context = canvas.getContext('2d')!
  context.scale(ratio, ratio)
  const sky = context.createLinearGradient(0, 0, width, height)
  sky.addColorStop(0, '#ff7a7a')
  sky.addColorStop(0.5, '#ffd166')
  sky.addColorStop(1, '#4d8dff')
  context.fillStyle = sky
  context.fillRect(0, 0, width, height)
  context.strokeStyle = 'rgb(255 255 255 / 0.8)'
  context.lineWidth = 2
  context.beginPath()
  for (let x = 0; x <= width; x += 24) { context.moveTo(x, 0); context.lineTo(x, height) }
  for (let y = 0; y <= height; y += 24) { context.moveTo(0, y); context.lineTo(width, y) }
  context.stroke()
  context.fillStyle = '#14213d'
  context.font = '800 34px system-ui, sans-serif'
  for (let y = 44, row = 0; y < height; y += 64, row++) context.fillText('LIQUID GLASS 0123456789', 12 - (row % 3) * 40, y)
  return canvas.toDataURL()
}

// The stage starts at the page origin, so pointer client coordinates are stage coordinates.
function useDrag(initial: Point, shape: Size, stage: Size) {
  const [position, setPosition] = useState(initial)
  const grab = useRef<Point | null>(null)
  const clamp = ({ x, y }: Point) => ({
    x: Math.max(0, Math.min(stage.width - shape.width, x)),
    y: Math.max(0, Math.min(stage.height - shape.height, y)),
  })
  const release = () => { grab.current = null }
  const handlers = {
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      event.currentTarget.setPointerCapture(event.pointerId)
      const current = clamp(position)
      grab.current = { x: event.clientX - current.x, y: event.clientY - current.y }
    },
    onPointerMove: (event: PointerEvent<HTMLElement>) => {
      if (grab.current) setPosition(clamp({ x: event.clientX - grab.current.x, y: event.clientY - grab.current.y }))
    },
    onPointerUp: release,
    onPointerCancel: release,
  }
  return { position: clamp(position), setPosition, handlers }
}

const place = ({ x, y }: Point, { width, height, radius }: Shape): CSSProperties =>
  ({ left: x, top: y, width, height, borderRadius: radius })

type SurfaceProps = { options: LiquidGlassOptions; drag: ReturnType<typeof useDrag>; shape: Shape; children: ReactNode }

function Surface({ options, drag, shape, children }: SurfaceProps) {
  const glass = useLiquidGlass<HTMLDivElement>(options)
  return <div ref={glass.ref} className={`${glass.className} lens`} style={place(drag.position, shape)} {...drag.handlers}>
    {glass.layer}<span className="label">{children}</span>
  </div>
}

function Screen({ stage, auto, options }: { stage: Size; auto: boolean; options: LiquidGlassOptions }) {
  const left = (stage.width - lensShape.width) / 2
  const lens = useDrag({ x: left, y: stage.height * 0.12 }, lensShape, stage)
  const bar = useDrag({ x: left, y: stage.height * 0.46 }, barShape, stage)
  const plain = useDrag({ x: left, y: stage.height * 0.68 }, barShape, stage)
  const source = useMemo(() => paintWallpaper(stage), [stage])
  const [wallpaper, setWallpaper] = useState<HTMLImageElement | null>(null)

  const { setPosition } = lens
  useEffect(() => {
    if (!auto) return
    let frame = requestAnimationFrame(function tick(time) {
      setPosition({
        x: (stage.width - lensShape.width) * (0.5 + 0.5 * Math.sin(time / 700)),
        y: (stage.height - lensShape.height) * (0.5 + 0.5 * Math.sin(time / 1900)),
      })
      frame = requestAnimationFrame(tick)
    })
    return () => cancelAnimationFrame(frame)
  }, [auto, stage, setPosition])

  return <>
    <img ref={setWallpaper} className="wallpaper" src={source} alt="" draggable={false} />
    <Surface options={options} drag={plain} shape={barShape}>No backdrop: blur only</Surface>
    <Surface options={{ ...options, backdrop: wallpaper }} drag={bar} shape={barShape}>With backdrop</Surface>
    <Surface options={{ ...options, backdrop: wallpaper }} drag={lens} shape={lensShape}>With backdrop</Surface>
  </>
}

function App() {
  const [element, setElement] = useState<HTMLDivElement | null>(null)
  const [stage, setStage] = useState<Size | null>(null)
  const [auto, setAuto] = useState(() => new URLSearchParams(location.search).has('auto'))
  const [bezel, setBezel] = useState(20)
  const [strong, setStrong] = useState(false)
  const [specular, setSpecular] = useState(true)
  useEffect(() => {
    if (!element) return
    const observer = new ResizeObserver(() => setStage({ width: element.clientWidth, height: element.clientHeight }))
    observer.observe(element)
    return () => observer.disconnect()
  }, [element])
  const native = supportsGlassRefraction(navigator.userAgent, CSS.supports.bind(CSS))
  const [fps, setFps] = useState(0)
  useEffect(() => {
    setFps(0)
    if (!auto) return
    let frames = 0
    let since = performance.now()
    let frame = requestAnimationFrame(function tick(now) {
      frames++
      if (now - since >= 1000) {
        setFps(Math.round(frames * 1000 / (now - since)))
        frames = 0
        since = now
      }
      frame = requestAnimationFrame(tick)
    })
    return () => cancelAnimationFrame(frame)
  }, [auto])

  return <main className="screen">
    <div className="stage" ref={setElement}>
      {stage && <Screen stage={stage} auto={auto} options={{ model: strong ? 'snell-strong' : 'snell', bezel, specular }} />}
    </div>
    <div className="panel">
      <p>Drag any glass. This browser {native ? 'refracts the real backdrop' : 'refracts a copy of the backdrop image'}.</p>
      {[10, 20, 30].map(size => <button key={size} type="button" aria-pressed={bezel === size} onClick={() => setBezel(size)}>Bezel {size}px</button>)}
      <button type="button" aria-pressed={strong} onClick={() => setStrong(!strong)}>Strong bend</button>
      <button type="button" aria-pressed={specular} onClick={() => setSpecular(!specular)}>Highlight</button>
      <button type="button" aria-pressed={auto} onClick={() => setAuto(!auto)}>Auto move{fps > 0 && ` · ${fps} fps`}</button>
    </div>
  </main>
}

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
