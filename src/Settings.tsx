import { MEANING, empty, type Store } from './srs'
import { read } from './past'
import { events, setEvents, track } from './track'
import { notes, setNotes } from './notes'
import { useState } from 'react'
import { applyTheme, loadTheme, type Theme } from './theme'
import { BEGINNER, BREADTH, LEVELS, T, mu, startAt, temp } from './levels'
import { applyKana, loadKana, loadPace, savePace } from './prefs'

const r10 = (x: number) => Math.max(0, Math.round(x / 10) * 10)
/** What is ahead, the meanings or the readings, where one is by ten kanji or more. */
const ahead = (s: Store) => {
  const m = mu(s, 'm'), r = mu(s, 'r')
  return Math.abs(m - r) < 10 ? '' : ` You knew ${m > r ? 'the meaning' : 'the reading'} of about ${r10(Math.max(m, r))}.`
}
/** p = 0.9 and 0.1 lie 1.28 T either side of μ. */
const fit = (s: Store) => ((s.answers?.length ?? 0) < 10
  ? `You knew about ${r10(mu(s))} kanji before.`
  : `From your answers: you knew about ${r10(mu(s))} kanji before, nearly all of the ${r10(mu(s) - 1.28 * temp(s))} easiest and few beyond the ${r10(mu(s) + 1.28 * temp(s))}th.`) + ahead(s)

export function Settings({ store, onReplace, autoSpeak, setAutoSpeak }: { store: Store; onReplace: (s: Store) => void; autoSpeak: boolean; setAutoSpeak: (on: boolean) => void }) {
  const exportIt = () => {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([JSON.stringify({ ...store, events: events(), notes: notes() })], { type: 'application/json' }))
    a.download = `kanly-progress-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
  }
  const importIt = (f?: File) => f?.text().then(t => {
    const { events: evs, notes: own, ...s } = JSON.parse(t)
    if (s?.cards && s?.log) { onReplace(read(s, evs ?? [])); if (evs) setEvents(evs); if (own) setNotes(own) }
  })
  const [theme, setTheme] = useState<Theme>(loadTheme)
  const [pace, setPace] = useState(loadPace)
  const [kana, setKana] = useState(loadKana)
  /** Another starting level, off the list or a number of one's own: logged when it is another than the one set. */
  const begin = (l: { mu: number; T: number; label?: string }) => {
    if (l.mu !== store.start?.mu) track('start', { mu: l.mu, ...(l.label && { level: l.label.split(', ')[0] }), in: 'settings' })
    onReplace(startAt(store, l))
  }
  return (
    <div className="settings">
      <label className="field">Colours
        <select value={theme} onChange={e => { const t = e.target.value as Theme; setTheme(t); applyTheme(t) }}>
          <option value="system">as the system</option>
          <option value="light">light</option>
          <option value="dark">dark</option>
        </select>
      </label>
      <label className="toggle"><input type="checkbox" checked={autoSpeak} onChange={e => setAutoSpeak(e.target.checked)} /> read each new kanji aloud (browser's Japanese voice)</label>
      <label className="toggle"><input type="checkbox" checked={kana} onChange={e => { const on = e.target.checked; setKana(on); applyKana(on); track('kana', { on }) }} /> show the reading above each word of a card (hidden, it shows under a mouse or after a tap)</label>
      {/* the middle is the speed the app came with; each end three times slower or faster (the slider is in steps of equal ratio) */}
      <label className="field">Kanji drawing speed
        <span>slow</span>
        <input type="range" min={-1} max={1} step={0.1} value={-Math.log(pace) / Math.log(3)} aria-label="how fast a kanji is drawn"
          onChange={e => { const slow = +e.target.value === 0 ? 1 : 3 ** -e.target.value; setPace(slow); savePace(slow) }} onPointerUp={() => track('pace', { slow: +pace.toFixed(2) })} />
        <span>fast</span>
      </label>
      <label className="field">Start from
        <select value={store.start && LEVELS.findIndex(l => l.mu === store.start?.mu) < 0 ? -1 : Math.max(0, LEVELS.findIndex(l => l.mu === store.start?.mu))} onChange={e => begin(LEVELS[+e.target.value])}>
          {LEVELS.map((l, i) => <option key={l.label} value={i}>{l.label}</option>)}
          {LEVELS.findIndex(l => l.mu === store.start?.mu) < 0 && store.start && <option value={-1} disabled>your own guess</option>}
        </select>
        or about
        <input className="num" type="number" min={0} max={2136} step={50} placeholder="1200"
          onKeyDown={e => { if (e.key === 'Enter') begin({ mu: +e.currentTarget.value, T }) }}
          onBlur={e => { if (e.currentTarget.value) begin({ mu: +e.currentTarget.value, T }) }} /> kanji
      </label>
      <label className="field">Next kanji
        <select value={store.tau ?? 0} onChange={e => onReplace({ ...store, tau: +e.target.value })}>
          {BREADTH.map(b => <option key={b.tau} value={b.tau}>{b.label}</option>)}
        </select>
      </label>
      <label className="field">Review by
        <span>meaning {Math.round((store.care ?? MEANING) * 100)}%</span>
        <input type="range" min={0} max={100} step={1} value={Math.round((1 - (store.care ?? MEANING)) * 100)} aria-label="how much the reading counts in when a kanji is asked again"
          onChange={e => onReplace({ ...store, care: 1 - +e.target.value / 100 })} onPointerUp={() => track('care', { meaning: store.care ?? MEANING })} />
        <span>reading {100 - Math.round((store.care ?? MEANING) * 100)}%</span>
      </label>
      {mu(store) > BEGINNER && <p>{fit(store)} Every quiz answer refines this.</p>}
      <p><a href="#kanji/seen">{Object.keys(store.cards).length} kanji and parts seen</a>, {store.log.length} reviews, {events().length} answers and clicks logged. Progress is stored in this browser only.</p>
      <div className="row">
        <button className="next" onClick={exportIt}>export progress</button>
        <label className="next">import<input type="file" accept="application/json" hidden onChange={e => importIt(e.target.files?.[0])} /></label>
        <button className="next bad" onClick={() => { if (confirm('Forget all progress?')) { onReplace(empty()); setEvents([]) } }}>reset</button>
      </div>
    </div>
  )
}
