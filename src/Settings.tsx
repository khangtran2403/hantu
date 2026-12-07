import { MEANING, empty, type Store } from './srs'
import { read } from './past'
import { events, setEvents, track } from './track'
import { notes, setNotes } from './notes'
import { useEffect, useRef, useState } from 'react'
import { applyTheme, loadTheme, type Theme } from './theme'
import { BREADTH, LEVELS, T, known, startAt } from './levels'
import { applyKana, loadKana, loadPace, savePace } from './prefs'
import { useLocale } from './studyLanguage'

const r10 = (x: number) => Math.max(0, Math.round(x / 10) * 10)
/** The level now: how many kanji are known, each card by its chance of recall and the rest by the chance it was known
 * before the first card (known, in levels.ts); by meaning and by reading where the two are ten kanji or more apart. */
const level = (s: Store, t: ReturnType<typeof useLocale>['t']) => {
  const { meaning: m, reading: r } = known(s)
  return Math.abs(m - r) < 10 ? t(`about ${r10((m + r) / 2)} kanji`, `khoảng ${r10((m + r) / 2)} kanji`) : t(`about ${r10(m)} kanji by meaning, ${r10(r)} by reading`, `biết nghĩa khoảng ${r10(m)} chữ, biết cách đọc khoảng ${r10(r)} chữ`)
}

/** A thing on or off, drawn as the kinds of question are on the learn tab. */
const Switch = ({ on, flip, label }: { on: boolean; flip: (on: boolean) => void; label: string }) =>
  <button className="sw" role="switch" aria-checked={on} aria-label={label} onClick={() => flip(!on)} />

/** A window to set the level in: the official lists as a table, from the fewest kanji to the most, the one set marked,
 * and under them a number of one's own. A click on a row, or Enter on a number, sets it and closes the window; Escape
 * or a click outside closes it with nothing changed. */
function Levels({ set, close, begin }: { set: number; close: () => void; begin: (l: { mu: number; T: number; label?: string }) => void }) {
  const { t } = useLocale()
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { ref.current?.showModal() }, [])
  const take = (l: { mu: number; T: number; label?: string }) => { begin(l); close() }
  return (
    <dialog className="levels" ref={ref} onClose={close} onClick={e => { if (e.target === ref.current) close() }}>
      <h3>{t('Set your level', 'Chọn trình độ')}</h3>
      <p className="said">{t('About how many kanji you know already. Your answers adjust it from there.', 'Ước lượng số kanji bạn đã biết. Trình độ sẽ được điều chỉnh theo câu trả lời của bạn.')}</p>
      <table>
        <tbody>
          {LEVELS.map((l, i) => { const [name, n] = l.label.split(', '); return (
            <tr key={l.label} className={i === set ? 'on' : ''} onClick={() => take(l)}>
              <td><button>{i === 0 ? t(name, 'Mới bắt đầu') : name}</button></td><td>{n ?? t('none yet', 'chưa biết chữ nào')}</td><td>{i === set && t('set', 'đang chọn')}</td>
            </tr>
          ) })}
          <tr>
            <td>{t('your own number', 'Số chữ tùy chọn')}</td>
            <td><input className="num" type="number" min={0} max={2136} step={50} placeholder="1200" aria-label={t('About how many kanji you know', 'Bạn biết khoảng bao nhiêu kanji')}
              onKeyDown={e => { if (e.key === 'Enter' && e.currentTarget.value) take({ mu: +e.currentTarget.value, T }) }} /> kanji</td><td />
          </tr>
        </tbody>
      </table>
      <button className="lk" onClick={close}>{t('cancel', 'hủy')}</button>
    </dialog>
  )
}

/** One grid: what is set, in a column of grey labels that end where the controls begin; the controls, all starting on
 * one line and the dropdowns and sliders of one width; and after a control, in grey, what it is set to in words.
 * Three groups with space between: how the app looks and sounds, what is asked, and the progress kept. */
export function Settings({ store, onReplace, autoSpeak, setAutoSpeak }: { store: Store; onReplace: (s: Store) => void; autoSpeak: boolean; setAutoSpeak: (on: boolean) => void }) {
  const { t } = useLocale()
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
  const care = store.care ?? MEANING
  const listed = LEVELS.findIndex(l => l.mu === store.start?.mu)
  // the level is shown as it is now, with what it was set to; the table to set it from opens in a window of its own
  const [pick, setPick] = useState(false)
  // the slider's middle is the speed the app came with; each end three times slower or faster, in steps of equal ratio
  const at = -Math.log(pace) / Math.log(3)
  return (
    <div className="settings">
      <span className="l">{t('Colours', 'Giao diện')}</span>
      <span className="c">
        <select value={theme} aria-label={t('Colours', 'Giao diện')} onChange={e => { const t = e.target.value as Theme; setTheme(t); applyTheme(t) }}>
          <option value="system">{t('as the system', 'Theo hệ thống')}</option>
          <option value="light">{t('light', 'Sáng')}</option>
          <option value="dark">{t('dark', 'Tối')}</option>
        </select>
      </span>
      <span className="l">{t('Drawing speed', 'Tốc độ viết')}</span>
      <span className="c">
        <input type="range" min={-1} max={1} step={0.1} value={at} aria-label={t('How fast a kanji is drawn', 'Tốc độ viết kanji')}
          onChange={e => { const slow = +e.target.value === 0 ? 1 : 3 ** -e.target.value; setPace(slow); savePace(slow) }} onPointerUp={() => track('pace', { slow: +pace.toFixed(2) })} />
        <span className="said">{Math.abs(at) < 0.05 ? t('normal', 'bình thường') : `${(pace < 1 ? 1 / pace : pace).toFixed(1)}× ${pace < 1 ? t('faster', 'nhanh hơn') : t('slower', 'chậm hơn')}`}</span>
      </span>
      <span className="l">{t('Word readings', 'Cách đọc từ vựng')}</span>
      <span className="c">
        <Switch on={kana} label={t('The reading above each word of a card', 'Hiện cách đọc phía trên từng từ trên thẻ')} flip={on => { setKana(on); applyKana(on); track('kana', { on }) }} />
        <span className="said">{kana ? t('shown above each word', 'hiện phía trên từng từ') : t('hidden until the word is hovered or tapped', 'hiện khi trỏ hoặc chạm vào từ')}</span>
      </span>
      <span className="l">{t('Read aloud', 'Đọc thành tiếng')}</span>
      <span className="c">
        <Switch on={autoSpeak} label={t('Read each new kanji aloud', 'Đọc thành tiếng mỗi kanji mới')} flip={setAutoSpeak} />
        <span className="said">{autoSpeak ? t('each new kanji', 'với mỗi kanji mới') : t('only when clicked', 'chỉ khi bấm')}</span>
      </span>

      <span className="l gap">{t('Your level', 'Trình độ của bạn')}</span>
      <span className="c gap">
        {/* one run of text, so that the three stand on one line whatever their sizes */}
        <span className="run">{level(store, t)}{store.start && <span className="said" >{t('set to', 'đã chọn')} {listed === 0 ? t('beginner', 'Mới bắt đầu') : listed > 0 ? LEVELS[listed].label.split(', ')[0] : `${r10(store.start.mu)} kanji`}</span>}<button className="lk" onClick={() => setPick(true)}>{t('change', 'thay đổi')}</button></span>
        {pick && <Levels set={store.start ? listed : 0}close={() => setPick(false)} begin={begin} />}
      </span>
      <span className="l">{t('Next kanji', 'Kanji tiếp theo')}</span>
      <span className="c">
        <select value={store.tau ?? 0} aria-label={t('Which kanji comes next', 'Cách chọn kanji tiếp theo')} onChange={e => onReplace({ ...store, tau: +e.target.value })}>
          {BREADTH.map((b, i) => <option key={b.tau} value={b.tau}>{t(b.label, ['Ưu tiên chữ hữu ích nhất', 'Đa dạng hơn một chút, chậm hơn 3%', 'Đa dạng, chậm hơn 10%', 'Rất đa dạng, chậm hơn 25%'][i])}</option>)}
        </select>
      </span>
      <span className="l">{t('Review by', 'Ưu tiên khi ôn tập')}</span>
      <span className="c">
        <input type="range" min={0} max={100} step={1} value={Math.round((1 - care) * 100)} aria-label={t('How much the reading counts when reviewing kanji', 'Mức ưu tiên cách đọc khi ôn kanji')}
          onChange={e => onReplace({ ...store, care: 1 - +e.target.value / 100 })} onPointerUp={() => track('care', { meaning: care })} />
        <span className="said">{t('meaning', 'nghĩa')} {Math.round(care * 100)}%, {t('reading', 'cách đọc')} {100 - Math.round(care * 100)}%</span>
      </span>

      <span className="l gap">{t('Progress', 'Tiến độ')}</span>
      <span className="c gap"><span><a href="#kanji/seen">{t(`${Object.keys(store.cards).length} kanji and parts seen`, `${Object.keys(store.cards).length} kanji và thành phần đã gặp`)}</a><span className="said">{t(`, ${store.log.length} reviews, ${events().length} answers and clicks`, `, ${store.log.length} lượt ôn, ${events().length} lượt trả lời hoặc bấm`)}</span></span></span>
      <span className="l">{t('Saved', 'Nơi lưu')}</span>
      <span className="c">
        <span className="said">{t('on this device only, in this browser', 'chỉ trong trình duyệt trên thiết bị này')}</span>
      </span>
      <span className="l" />
      <span className="c acts">
        <button onClick={exportIt}>{t('export', 'xuất dữ liệu')}</button>
        <label>{t('import', 'nhập dữ liệu')}<input type="file" accept="application/json" hidden onChange={e => importIt(e.target.files?.[0])} /></label>
        <button className="bad" onClick={() => { if (confirm(t('Forget all progress?', 'Xóa toàn bộ tiến độ học?'))) { onReplace(empty()); setEvents([]) } }}>{t('reset', 'đặt lại')}</button>
      </span>
    </div>
  )
}
