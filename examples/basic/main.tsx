import { StrictMode, useState, type CSSProperties } from 'react'
import { createRoot } from 'react-dom/client'
import { useLiquidGlass } from '@lmquang/liquid-glass'
import '@lmquang/liquid-glass/styles.css'
import './styles.css'

function App() {
  const [tint, setTint] = useState(80)
  const [specular, setSpecular] = useState(true)
  const [mode, setMode] = useState<'auto' | 'fallback'>('auto')
  const [count, setCount] = useState(0)
  const options = { mode, model: 'snell' as const, specular, specularAboveTint: true }
  const button = useLiquidGlass<HTMLButtonElement>(options)
  const link = useLiquidGlass<HTMLAnchorElement>(options)

  return <main style={{ '--glass-tint-override': `rgb(24 32 43 / ${tint / 100})` } as CSSProperties}>
    <header>
      <p className="caption">@lmquang/liquid-glass</p>
      <h1>Glass on a calibration grid</h1>
      <p>React hook and plain CSS. No Tailwind or component library.</p>
    </header>
    <section className="controls" aria-label="Glass controls">
      <div className="tint-control">
        <label htmlFor="tint">Tint</label>
        <input id="tint" type="range" min="0" max="100" value={tint}
          aria-valuetext={`${tint}%`} onChange={event => setTint(Number(event.target.value))} />
        <output htmlFor="tint">{tint}%</output>
      </div>
      <button type="button" aria-pressed={specular} onClick={() => setSpecular(!specular)}>
        Specular: {specular ? 'on' : 'off'}
      </button>
      <button type="button" aria-pressed={mode === 'auto'}
        onClick={() => setMode(mode === 'auto' ? 'fallback' : 'auto')}>
        Refraction: {mode === 'auto' ? 'auto' : 'CSS only'}
      </button>
    </section>
    <section className="calibration" aria-label="Calibration background">
      <div className="calibration-text" aria-hidden="true">ABCDE 01234<br />VWXYZ 56789<br />ABCDE 01234</div>
      <div className="samples">
        <button ref={button.ref} type="button" className={`${button.className} sample`}
          onClick={() => setCount(count + 1)}>
          {button.layer}<span>Click glass</span><span className="sample-detail">Count · {count}</span>
        </button>
        <a ref={link.ref} href="#notes" className={`${link.className} sample`}>
          {link.layer}<span>Usage notes</span><span className="sample-detail">Anchor ↗</span>
        </a>
        <div className="liquid-glass sample" aria-label="CSS-only surface">
          <span className="liquid-glass-layer" aria-hidden="true" />
          <span>CSS only</span><span className="sample-detail">Blur + tint</span>
        </div>
      </div>
    </section>
    <section id="notes" className="notes" tabIndex={-1}>
      <h2>What to check</h2>
      <p>Tint covers the whole surface. At 100%, it hides the backdrop but not the separate Snell highlight. Turn specular off to compare.</p>
      <p>Eligible non-iOS Chromium can use SVG refraction. Other browsers use CSS fallback; reduced transparency and forced colors use solid surfaces.</p>
      <p>Text, links and focus rings belong to the host, outside the decorative clip.</p>
    </section>
  </main>
}

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
