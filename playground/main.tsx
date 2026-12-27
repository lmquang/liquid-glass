import { StrictMode, useEffect, useState, type CSSProperties, type ElementType, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { supportsGlassRefraction } from '../src/core.js'
import { useLiquidGlass, type GlassModel, type LiquidGlassOptions } from '../src/index.js'
import '../src/styles.css'
import './styles.css'

type GlassProps = {
  options: LiquidGlassOptions; name: string; as?: 'button' | 'a' | 'div'
  className?: string; style?: CSSProperties; href?: string; onClick?: () => void; children?: ReactNode
}

function Glass({ options, name, as = 'button', className = '', children, ...props }: GlassProps) {
  const glass = useLiquidGlass<HTMLElement>(options)
  const Tag: ElementType = as
  return <Tag {...props} ref={glass.ref} className={`${glass.className} surface ${className}`} data-name={name}>
    {glass.layer}{children ?? name}
  </Tag>
}

type StoryProps = { options: LiquidGlassOptions }

function Basics({ options }: StoryProps) {
  const [clicks, setClicks] = useState(0)
  return <>
    <Glass options={options} name="Button" onClick={() => setClicks(clicks + 1)}>Button · {clicks}</Glass>
    <Glass options={options} name="Link" as="a" href="#link">Link</Glass>
    <Glass options={options} name="Toolbar" as="div" className="toolbar">
      <button type="button">Back</button><button type="button">Share</button><button type="button">More</button>
    </Glass>
    <div className="liquid-glass surface" data-name="CSS only">
      <span className="liquid-glass-layer" aria-hidden="true" />CSS only
    </div>
  </>
}

function Models({ options }: StoryProps) {
  return <>{(['rim', 'snell', 'snell-strong'] as const).map(model =>
    <Glass key={model} options={{ ...options, model }} name={model} className="wide" />)}</>
}

function Shapes({ options }: StoryProps) {
  return <>
    <Glass options={options} name="Capsule" className="wide" />
    <Glass options={options} name="Rounded 24px" className="card" />
    <Glass options={options} name="Circle" className="circle" />
    <Glass options={options} name="Bottom corners" className="card bottom" />
    <Glass options={options} name="Square" className="card square" />
    <Glass options={options} name="Large 480×320" className="large" />
    <Glass options={options} name="50% radius (expect fallback)" className="wide ellipse" />
    <Glass options={options} name="720×400, over budget (expect fallback)" className="oversized" />
  </>
}

function Popover({ options }: StoryProps) {
  const [run, setRun] = useState(0)
  return <>
    <button type="button" className="plain" onClick={() => setRun(run + 1)}>Replay zoom</button>
    <div key={run} className="popover">
      <Glass options={options} name="Inside zooming popover" />
    </div>
  </>
}

function Padding({ options }: StoryProps) {
  const [wide, setWide] = useState(false)
  return <>
    <button type="button" className="plain" aria-pressed={wide} onClick={() => setWide(!wide)}>
      Ancestor padding: {wide ? 'wide' : 'narrow'}
    </button>
    <div className={wide ? 'padding-wide' : undefined}>
      <Glass options={options} name="Padding from ancestor" />
    </div>
  </>
}

function Resize({ options }: StoryProps) {
  const [width, setWidth] = useState(240)
  const [running, setRunning] = useState(false)
  useEffect(() => {
    if (!running) return
    let step = 0
    let frame = requestAnimationFrame(function tick() {
      step++
      setWidth(200 + step * 4)
      if (step < 60) frame = requestAnimationFrame(tick)
      else setRunning(false)
    })
    return () => cancelAnimationFrame(frame)
  }, [running])
  return <>
    <div className="toolrow plain">
      <label>Width <input type="range" min="160" max="480" value={width} onChange={event => setWidth(Number(event.target.value))} /></label>
      <output>{width}px</output>
      <button type="button" disabled={running} onClick={() => setRunning(true)}>Animate 60 frames</button>
    </div>
    <Glass options={options} name="Resizing" style={{ width }} />
  </>
}

const stories = [
  { id: 'basics', title: 'Button, link, toolbar', Component: Basics, expect: 'Clicks and focus rings work. CSS only never refracts.' },
  { id: 'models', title: 'Models', Component: Models, expect: 'rim has no highlight. snell-strong bends twice as far as snell.' },
  { id: 'shapes', title: 'Shapes and limits', Component: Shapes, expect: 'Only the two surfaces marked "expect fallback" stay in fallback.' },
  { id: 'popover', title: 'Zooming popover', Component: Popover, expect: 'Map size equals host size after the zoom.' },
  { id: 'padding', title: 'Ancestor padding', Component: Padding, expect: 'Map size follows the host when you toggle.' },
  { id: 'resize', title: 'Resize', Component: Resize, expect: 'Map follows the width. "Turned off" above 0 is a known issue.' },
]

type Reading = { name: string; state: string; host: string; map: string; mismatch: boolean; offset: string; turnedOff: number; images: string[] }

// Reads the rendered DOM only, so the library needs no debug hooks.
function Inspector({ stage }: { stage: HTMLElement | null }) {
  const [readings, setReadings] = useState<Reading[]>([])
  useEffect(() => {
    if (!stage) return
    const turnedOff = new Map<Node, number>()
    const observer = new MutationObserver(records => {
      for (const { target, oldValue } of records) if (oldValue === 'active') turnedOff.set(target, (turnedOff.get(target) ?? 0) + 1)
    })
    observer.observe(stage, { subtree: true, attributeFilter: ['data-refraction'], attributeOldValue: true })
    const read = () => setReadings(Array.from(stage.querySelectorAll<HTMLElement>('.liquid-glass'), host => {
      const layer = host.querySelector<HTMLElement>(':scope > .liquid-glass-layer')!
      const images = Array.from(layer.querySelectorAll('feImage'))
      const [map] = images
      const scale = layer.querySelector('feDisplacementMap')?.getAttribute('scale')
      const width = Number(map?.getAttribute('width'))
      const height = Number(map?.getAttribute('height'))
      return {
        name: host.dataset.name ?? '',
        state: layer.dataset.refraction ?? 'css only',
        host: `${host.offsetWidth}×${host.offsetHeight}`,
        map: map ? `${width}×${height}` : '—',
        // Maps round fractional sizes up, so 1px of difference is expected.
        mismatch: !!map && (Math.abs(width - host.offsetWidth) > 1 || Math.abs(height - host.offsetHeight) > 1),
        offset: scale ? `${(Number(scale) / 2).toFixed(1)}px` : '—',
        turnedOff: turnedOff.get(layer) ?? 0,
        images: images.map(image => image.getAttribute('href')!),
      }
    }))
    read()
    const timer = setInterval(read, 250)
    return () => { clearInterval(timer); observer.disconnect() }
  }, [stage])

  return <aside aria-label="Inspector">
    <h2>Inspector</h2>
    {readings.map((reading, index) => <section key={index} className={reading.mismatch ? 'reading mismatch' : 'reading'}>
      <h3>{reading.name}</h3>
      <dl>
        <dt>State</dt><dd>{reading.state}</dd>
        <dt>Host</dt><dd>{reading.host}</dd>
        <dt>Map</dt><dd>{reading.map}{reading.mismatch && ' size mismatch'}</dd>
        <dt>Max offset</dt><dd>{reading.offset}</dd>
        <dt>Turned off</dt><dd>{reading.turnedOff}</dd>
      </dl>
      {reading.images.length > 0 && <div className="maps">
        {reading.images.map((src, i) => <img key={i} src={src} alt={i === 0 ? 'Displacement map' : 'Highlight map'} />)}
      </div>}
    </section>)}
  </aside>
}

const defaults = { story: 'basics', model: 'snell', bezel: '20', mode: 'auto', specular: 'on', above: 'off', tone: 'light', tint: '20', blur: '1', backdrop: 'grid' }

function App() {
  // Controls live in the URL so a reload after editing src/ keeps the same view.
  const [state, setState] = useState(() => ({ ...defaults, ...Object.fromEntries(new URLSearchParams(location.search)) }))
  useEffect(() => history.replaceState(null, '', `?${new URLSearchParams(state)}`), [state])
  const set = (key: keyof typeof defaults, value: string) => setState(previous => ({ ...previous, [key]: value }))
  const [stage, setStage] = useState<HTMLElement | null>(null)
  const story = stories.find(item => item.id === state.story) ?? stories[0]
  const options: LiquidGlassOptions = {
    model: state.model as GlassModel,
    bezel: Number(state.bezel),
    mode: state.mode === 'fallback' ? 'fallback' : 'auto',
    specular: state.specular === 'on',
    specularAboveTint: state.above === 'on',
  }
  const select = (label: string, key: keyof typeof defaults, values: string[]) => <label>{label}
    <select value={state[key]} onChange={event => set(key, event.target.value)}>
      {values.map(value => <option key={value}>{value}</option>)}
    </select>
  </label>
  const range = (label: string, key: 'tint' | 'blur' | 'bezel', max: number, unit: string, min = 0) => <label>{label}
    <input type="range" min={min} max={max} value={state[key]} onChange={event => set(key, event.target.value)} />
    <output>{state[key]}{unit}</output>
  </label>
  const stageStyle = {
    '--glass-tint-override': `rgb(${state.tone === 'light' ? '255 255 255' : '24 32 43'} / ${Number(state.tint) / 100})`,
    '--glass-blur': `${state.blur}px`,
  } as CSSProperties

  return <div className="app">
    <nav aria-label="Stories">
      <h1>Liquid glass</h1>
      {stories.map(item => <button key={item.id} type="button" aria-current={item === story ? 'page' : undefined}
        onClick={() => set('story', item.id)}>{item.title}</button>)}
      <a href="/ios.html">iPhone demo →</a>
      <p>Emulate reduced transparency and forced colors in DevTools → Rendering.</p>
    </nav>
    <main>
      <div className="controls">
        {select('Model', 'model', ['rim', 'snell', 'snell-strong'])}
        {range('Bezel', 'bezel', 40, 'px', 4)}
        {select('Mode', 'mode', ['auto', 'fallback'])}
        {select('Specular', 'specular', ['on', 'off'])}
        {select('Above tint', 'above', ['on', 'off'])}
        {select('Tint tone', 'tone', ['light', 'dark'])}
        {range('Tint', 'tint', 100, '%')}
        {range('Fallback blur', 'blur', 12, 'px')}
        {select('Backdrop', 'backdrop', ['grid', 'stripes', 'text', 'color'])}
      </div>
      {!supportsGlassRefraction(navigator.userAgent, CSS.supports.bind(CSS))
        && <p className="notice">This browser gets the CSS fallback. Use desktop Chromium to check refraction.</p>}
      {matchMedia('(prefers-reduced-transparency: reduce)').matches
        && <p className="notice">Reduce transparency is on, so surfaces are solid.</p>}
      <p><strong>Expect:</strong> {story.expect}</p>
      <section key={story.id} ref={setStage} className={`stage ${state.backdrop} ${state.tone}`} style={stageStyle}>
        {state.backdrop === 'text' && <div className="backdrop-text" aria-hidden="true">{'ABCDE 01234 VWXYZ 56789 '.repeat(60)}</div>}
        <story.Component options={options} />
      </section>
    </main>
    <Inspector stage={stage} />
  </div>
}

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
