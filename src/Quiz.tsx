import { useEffect, useMemo, useRef, useState } from 'react'
import { localizeStudy, useLocale, type StudyLanguage } from './studyLanguage'
import { COMP, KANJI, hira } from './data'
import { levelOf } from './levels'
import { fmtKun } from './Card'
import { hoverSay } from './speech'
import { hovers } from './pointer'
import { Animated } from './Strokes'

/** null: not answered ("new to me" before it, or a part, which has no readings). */
/** picked: the options chosen (each an answer kanji); options: what was offered, meaning then reading; ms: time to each answer. */
export type Result = { meaning: boolean | null; reading: boolean | null; picked: string[]; options?: string[][]; ms?: number[] }

const shuffle = <T,>(a: T[]) => a.map(x => [Math.random(), x] as const).sort((p, q) => p[0] - q[0]).map(p => p[1])
const words = (s: string) => s.toLowerCase().split(/[ ;,()]+/).filter(w => w.length > 2)
/** Everything a kanji is said to mean: an option sharing a word with these could pass for a synonym. */
const said = (c: string) => [KANJI[c].keyword, ...KANJI[c].also, ...(KANJI[c].means ?? []).map(m => m[0])]
const isOn = (r: string) => /^[ァ-ヶー]+$/.test(r)
const sound = (r: string) => hira(r.replace('.', ''))

/** Kanji that make good wrong answers for ch: sharing a part first (待 for 持), then near it in difficulty.
 * For meanings, not through the radical, which carries meaning (勤 "labor" would pass for 勉 "exertion"). */
function rivals(ch: string, meaning = false): string[] {
  const k = KANJI[ch], lv = levelOf(ch)
  const near = (c: string) => Math.abs(levelOf(c) - lv)
  const parts = k.tree.kids.filter(t => !(meaning && t.radical)).map(t => t.el)
  const shape = new Set(parts.flatMap(p => COMP[p]?.usedIn ?? []).filter(c => c !== ch && near(c) < 700 && !(meaning && sameRadical(c, ch))))
  const level = Object.keys(KANJI).filter(c => c !== ch && !shape.has(c)).sort((a, b) => near(a) - near(b)).slice(0, 60)
  return [...shuffle([...shape]), ...shuffle(level)]
}

const radical = (ch: string) => KANJI[ch].tree.kids.find(t => t.radical)?.el
const sameRadical = (a: string, b: string) => !!radical(a) && radical(a) === radical(b)

/** The right keyword and three others that cannot be mistaken for synonyms of it. */
export function meaningOptions(ch: string, language: StudyLanguage = 'en'): string[] {
  const labels = (c: string) => localizeStudy(KANJI[c].keyword, language).toLowerCase().split(';').map(s => s.trim().replace(/[.!?]+$/, ''))
  const used = new Set(labels(ch))
  const mine = new Set(said(ch).flatMap(words))
  const out = [ch]
  for (const c of rivals(ch, true)) {
    if (sameRadical(c, ch)) continue
    if (out.length === 4) break
    const choices = labels(c)
    if (choices.some(choice => used.has(choice)) || said(c).flatMap(words).some(w => mine.has(w))) continue
    out.push(c)
    for (const choice of choices) used.add(choice)
  }
  return shuffle(out)
}

/** The right reading profile and three of kanji that share none of its readings (nor each other's first one). */
export function readingOptions(ch: string): string[] {
  const mine = new Set(KANJI[ch].readings.map(r => sound(r.r)))
  const out = [ch]
  for (const c of rivals(ch)) {
    if (out.length === 4) break
    const rs = KANJI[c].readings.map(r => sound(r.r))
    if (rs.some(r => mine.has(r)) || out.some(x => sound(KANJI[x].readings[0].r) === rs[0])) continue
    out.push(c)
  }
  return shuffle(out)
}

const fmtReading = (r: string) => isOn(r) ? r : fmtKun(r)

/** How a kanji sounds: its main readings with their share of use. A mouse resting on one says it, and no more. */
export function Profile({ ch, cols }: { ch: string; cols?: boolean }) {
  const rs = KANJI[ch].readings.filter((r, i) => i === 0 || r.share >= 0.05).slice(0, 3)
  // a mouse resting on one reading says that one alone, and only it lights up
  const say = (r: string) => isOn(r) ? hira(r) : r.replace('.', '')
  return <span className={cols ? 'profile cols' : 'profile'}>{rs.map(({ r, share }) => <span key={r} className="rd" onPointerEnter={e => { if (hovers(e)) hoverSay(say(r)) }} onPointerLeave={e => { if (hovers(e)) hoverSay(null) }}>{fmtReading(r)}{rs.length > 1 && <span className="pct">{Math.round(share * 100)}%</span>}</span>)}</span>
}

/** Ask the meaning among 4, then the reading among 4; a part is asked its meaning only. */
export function Quiz({ el, onDone, unknown }: { el: string; onDone: (r: Result) => void; unknown?: string }) {
  const { t, study, language } = useLocale()
  const k = KANJI[el]
  const [meaning, setMeaning] = useState<string | null>(null)
  const [flash, setFlash] = useState<string | null>(null)  // the option just picked, shown right or wrong for a moment
  const meanings = useMemo(() => k ? meaningOptions(el, language) : [], [el, language])
  const readings = useMemo(() => k ? readingOptions(el) : [], [el])
  const stage = meaning === null ? 'meaning' : 'reading'
  const list = stage === 'meaning' ? meanings : readings
  const t0 = useRef(Date.now())
  const ms = useRef<number[]>([])
  const pick = (c: string | null) => {
    if (flash) return
    ms.current.push(Date.now() - t0.current)
    if (c !== null) {
      setFlash(c)
      setTimeout(() => { setFlash(null); go(c) }, 280)
    } else go(c)
  }
  const go = (c: string | null) => {
    if (stage === 'meaning') {
      if (c === null) return onDone({ meaning: null, reading: null, picked: [], options: [meanings], ms: ms.current })
      setMeaning(c)
      t0.current = Date.now()
    } else onDone({ meaning: meaning === el, reading: c === null ? null : c === el, picked: [meaning!, ...(c ? [c] : [])], options: [meanings, readings], ms: ms.current })
  }
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
      const i = +e.key - 1
      if (i >= 0 && i < list.length) pick(list[i])
      else if (e.key === '0' || e.key === '?') pick(null)
    }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  })
  return (
    <div className="quiz">
      <div className="prompt"><Animated key={el} el={el} /></div>
      <p className="sub">{stage === 'meaning' ? t('What does it mean?', 'Chữ kanji này có nghĩa gì?') : t('How is it read?', 'Chữ này đọc thế nào trong tiếng Nhật?')}</p>
      {/* a new question, new buttons: one kept from the meaning question (the right answer is in both) would stay
          focused, and on a phone lit as if touched: the right reading, marked before any answer */}
      <div className="choices" key={stage}>
        {list.map((c, i) => (
          <button key={c} className={'choice' + (flash && c === el ? ' right' : flash === c ? ' wrong' : '')} onClick={() => pick(c)}>
            <span className="n">{i + 1}</span>
            {stage === 'meaning' ? <span className="kw">{study(KANJI[c].keyword)}</span> : <Profile ch={c} cols />}
          </button>
        ))}
        <button className="choice unknown" onClick={() => pick(null)}>
          <span className="n">0</span>
          <span className="kw">{stage === 'meaning' ? unknown ?? t('new to me', 'Tôi chưa biết') : t('not sure', 'Tôi không chắc')}</span>
        </button>
      </div>
    </div>
  )
}

