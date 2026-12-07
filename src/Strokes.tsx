import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { WIDEST, outline } from './brush'
import { useLocale } from './studyLanguage'
import { Glyph } from './Card'
import { track } from './track'
import { loadPace } from './prefs'

/** How an element is drawn (KanjiVG): strokes in order as SVG paths in a 109 × 109 box, each the line through the
 * middle of a stroke, and t, the kind of each stroke, one character a stroke; a part taken from inside a kanji
 * carries the box around it, [x, y, side]. A stroke is shown as a brush leaves it, by its kind (brush.ts). */
type Drawing = { d: string[]; t?: string; box?: [number, number, number] }

// 850 kB gzipped, in a file of its own: asked for as the app starts (main.tsx), before the new version of everything
// else is, so that it is there by the first kanji or soon after, then kept
let all: Record<string, Drawing> | null = null
let loading: Promise<Record<string, Drawing>> | null = null
// a fetch that failed is not kept: the next card asks again
const load = () => loading ??= import('./data/strokes.json').then(m => (all = m.default as unknown as Record<string, Drawing>), e => { loading = null; throw e })
/** Ask for the drawings now. One that fails here is asked for again, and reported, by the first kanji shown. */
export const startDrawings = () => { load().catch(() => {}) }

export function useDrawing(el: string): Drawing | null | undefined {
  const [, ready] = useState(0)
  useEffect(() => { if (!all) load().then(() => ready(n => n + 1)) }, [])
  return all ? all[el] ?? null : undefined  // undefined: still loading; null: not drawn
}

const viewBox = (g: Drawing) => g.box ? g.box.join(' ') + ' ' + g.box[2] : '0 0 109 109'
// a path may open with a relative m (頃, 慣, 貫...): at the start it means the same as M
const start = (d: string) => d.match(/^[Mm]\s*(-?[\d.]+)[ ,](-?[\d.]+)/)!.slice(1).map(Number)
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches
const shapes = (g: Drawing) => g.d.map((d, i) => outline(d, g.t?.[i]))
/** A name for the shapes of one drawing on the page, to refer to them by (clip-path, use). */
const useName = () => 'k' + useId().replace(/[^a-zA-Z0-9]/g, '')

/** The element drawn stroke by stroke, fast, over a faint copy of itself; click to draw it again. What moves is a
 * wide line along the middle of each stroke, seen only through the stroke's shape. The card has it, and a question
 * about a kanji (Quiz.tsx): what is asked is the kanji as it is written, the same shape on every device. */
export function Animated({ el, className }: { el: string; className?: string }) {
  const { t } = useLocale()
  const g = useDrawing(el)
  const ref = useRef<SVGSVGElement>(null)
  const [run, setRun] = useState(0)
  const name = useName()
  useLayoutEffect(() => {
    const paths = [...ref.current?.querySelectorAll<SVGPathElement>('path.ink') ?? []]
    if (reduced()) return
    let t = 0
    const slow = loadPace()
    const anims = paths.map(p => {
      const len = p.getTotalLength()
      const ms = (50 + len * 1.4) * slow  // a stroke across the box takes about a fifth of a second, at the speed set (settings)
      // the gap is longer than the stroke and the line starts a little before it: its round end would show otherwise
      p.style.strokeDasharray = `${len} ${len + 2 * WIDEST}`
      const a = p.animate([{ strokeDashoffset: len + WIDEST }, { strokeDashoffset: 0 }], { duration: ms, delay: t, fill: 'both', easing: 'ease-in-out' })
      t += ms + 30 * slow
      return a
    })
    return () => anims.forEach(a => a.cancel())
  }, [g, run, el])
  // while the drawings are on their way the place is kept empty: a kanji is never shown in a font in place of its
  // drawing, on a card or in a question. Every kanji has a drawing; eight rare parts have none (亍 帀 亏 𢦏 冃 丽 廌 杀)
  // and are text
  if (g === undefined) return <svg className={'drawn ' + (className ?? '')} aria-hidden />
  if (!g) return <span className={className}><Glyph el={el} /></span>
  return (
    <svg ref={ref} className={'drawn ' + (className ?? '')} viewBox={viewBox(g)} onClick={() => { track('replay', { el }); setRun(run + 1) }} role="img" aria-label={t(`${el}, drawn stroke by stroke; click to replay`, `${el} được vẽ theo từng nét. Bấm để xem lại.`)}>
      <defs>{shapes(g).map((s, i) => <clipPath key={i} id={name + i}><path d={s} /></clipPath>)}</defs>
      {shapes(g).map((s, i) => <path key={'g' + i} className="ghost" d={s} />)}
      {g.d.map((d, i) => <path key={'i' + i + '-' + run} className="ink" d={d} strokeWidth={WIDEST + 2} clipPath={`url(#${name + i})`} />)}
    </svg>
  )
}

/** Stroke order as frames: each frame adds one stroke (in ink, a dot where it starts) to the ones before (grey).
 * Beside the kanji (compact) they are one column of five; with more strokes the fifth box says how many more there
 * are (+25) and a click on it shows them all, the more strokes the smaller the frames (style.css), so that 29 fit
 * where 10 do. Under the kanji (the two-column card) there is room for all of them, and all are shown. */
export function StrokeOrder({ el, compact }: { el: string; compact?: boolean }) {
  const { t } = useLocale()
  const g = useDrawing(el)
  const name = useName()
  const [all, setAll] = useState(false)
  if (!g || g.d.length < 2) return null
  const capped = !!compact && !all && g.d.length > 5
  const vb = viewBox(g)
  const [bx, by, side] = g.box ?? [0, 0, 109]
  const r = side / 109
  const frames = (
      <ol className={'frames' + (compact ? ' compact' : '') + (capped ? ' capped' : '')} aria-label={t(`stroke order, ${g.d.length} strokes`, `Thứ tự ${g.d.length} nét`)}>
        {g.d.map((d, i) => {
          const [x, y] = start(d)
          return (
            <li key={i}>
              <svg viewBox={vb} aria-label={t(`stroke ${i + 1}`, `Nét ${i + 1}`)}>
                <line className="guide" x1={bx} y1={by + side / 2} x2={bx + side} y2={by + side / 2} />
                <line className="guide" x1={bx + side / 2} y1={by} x2={bx + side / 2} y2={by + side} />
                {/* each shape is written once, in the first frame, and used by name in the frames after */}
                {i === 0 && <defs>{shapes(g).map((s, j) => <path key={j} id={name + j} d={s} />)}</defs>}
                {g.d.slice(0, i).map((_, j) => <use key={j} className="done" href={'#' + name + j} />)}
                <use className="now" href={'#' + name + i} />
                <circle className="start" cx={x} cy={y} r={4.5 * r} />
              </svg>
              <span className="n">{i + 1}</span>
            </li>
          )
        })}
        {capped && <li className="rest"><button onClick={() => { track('strokes', { el }); setAll(true) }} aria-label={t(`show the other ${g.d.length - 4} strokes`, `Xem ${g.d.length - 4} nét còn lại`)}>+{g.d.length - 4}</button></li>}
      </ol>
  )
  return compact ? frames : <section><h3 className="sec">{t('stroke order', 'Thứ tự nét')} <span className="count">{t(`${g.d.length} strokes`, `${g.d.length} nét`)}</span></h3>{frames}</section>
}
