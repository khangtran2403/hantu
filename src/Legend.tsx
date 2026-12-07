import { useLocale } from './studyLanguage'

/*
The marks of a tile, with their names. A tile's edge says what it is, a kanji (solid) or a part (dashed), until it
has a card and is dark, near the page's ground; then its colour says how it stands, being learned (grey) or known (green). The graph and the kanji tab
draw their tiles so, and this is the legend of both.

On the kanji tab each mark is a switch: off, the tiles drawn with that mark are left out. So "kanji" and "part" are
the ones not seen yet, and with both off what is left is what has a card.
*/
export const MARKS = ['kanji', 'part', 'known', 'learning'] as const
export type Mark = typeof MARKS[number]
const CLS: Record<Mark, string> = { kanji: 'k', part: 'p', known: 'k known', learning: 'k learning' }

export function Legend({ on, flip }: { on?: Record<Mark, boolean>; flip?: (m: Mark) => void }) {
  const { t } = useLocale()
  const vietnamese: Record<Mark, string> = { kanji: 'kanji', part: 'thành phần', known: 'đã biết', learning: 'đang học' }
  const mark = (m: Mark) => <><svg width="14" height="14"><rect x="1" y="1" width="12" height="12" rx="3" className={CLS[m]} /></svg>{t(m, vietnamese[m])}</>
  return (
    <span className="tile-key sub small">
      {MARKS.map(m => on && flip
        ? <button key={m} role="switch" aria-checked={on[m]} onClick={() => flip(m)}>{mark(m)}</button>
        : <span key={m}>{mark(m)}</span>)}
    </span>
  )
}
