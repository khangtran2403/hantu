import { useEffect, useState } from 'react'
import './data/faces.css'
import FACES from './data/faces.json'
import { useLocale } from './studyLanguage'
import { hideTip, showTip } from './Card'
import { hovers, tapped } from './pointer'

/** The element in the typefaces of a book, a screen, a schoolbook, a sign, a marker and a brush, small, left of its meaning: the
 * same kanji is not the same shape everywhere (令, 心, 入, 糸). A mouse over one, or a tap, shows it large in the app's
 * tooltip, with what kind of face it is and its name. The faces are web fonts cut to the app's own characters
 * (build_faces in build_data.py), the same on every device. A face is shown once its file for this character is
 * here, and only if it has the character: a part that is no character of its own is in few of them, or none. */
export function Faces({ el }: { el: string }) {
  const { t } = useLocale()
  const names: Record<string, string> = { mincho: 'Minchō', gothic: 'Gothic', textbook: 'sách giáo khoa', 'round gothic': 'Gothic nét tròn', marker: 'bút dạ', brush: 'bút lông' }
  const font = (kind: string) => t(`${kind} font`, `kiểu chữ ${names[kind] ?? kind}`)
  const mine = FACES.filter(f => !f.lacks.includes(el))
  const [here, setHere] = useState<string[]>([])
  useEffect(() => {
    let on = true
    setHere([])
    for (const f of mine) document.fonts.load(`34px "kanly-${f.id}"`, el).then(got => { if (on && got.length) setHere(h => [...h, f.id]) }, () => {})
    return () => { on = false }
  }, [el])
  if ([...el].length !== 1 || !mine.length) return null
  const show = (e: React.SyntheticEvent<HTMLSpanElement>, f: typeof FACES[number], tap: boolean) => {
    const r = e.currentTarget.getBoundingClientRect()
    showTip({ c: el, face: `"kanly-${f.id}"`, sense: font(f.kind), reading: f.name, at: e.currentTarget, x: r.left + r.width / 2, y: r.top, below: r.bottom, tap })
  }
  return (
    <div className="faces">
      {mine.map(f => <span key={f.id} style={{ fontFamily: `"kanly-${f.id}"`, visibility: here.includes(f.id) ? 'visible' : 'hidden' }}
        role="img" aria-label={`${el}, ${font(f.kind)}, ${f.name}`}
        onPointerEnter={e => { if (hovers(e)) show(e, f, false) }} onPointerLeave={e => { if (hovers(e)) hideTip() }} onClick={e => { if (tapped()) show(e, f, true) }}>{el}</span>)}
    </div>
  )
}
