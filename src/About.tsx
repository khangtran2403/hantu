import { useMemo, useState } from 'react'
import { useLocale } from './studyLanguage'
import { COMP, D, KANJI, gloss, kata } from './data'
import type { Aspect, Store } from './srs'
import { KanjiTip, mainReadings } from './Card'
import { BEGINNER, Phi, byLevel, lam, levelOf, mu, reach, temp } from './levels'

type Open = (el: string) => void
type Cov = ReturnType<typeof reach>

/* Both charts are drawn at their own size (400 px wide, never stretched: at a page's width the axis numbers were
larger than the text) and say what they show on the axes, not in a key. */
const W = 400, H = 214, P = { l: 38, r: 14, t: 24, b: 38 }
const N = Object.keys(KANJI).length
/** The lead's example: a kanji, then its two parts. */
const EXAMPLE = ['照', '昭', '灬']
const x = (i: number) => P.l + (i / N) * (W - P.l - P.r)
const y = (v: number) => H - P.b - v * (H - P.t - P.b)
const at = (e: React.MouseEvent<SVGSVGElement>) => {
  const r = e.currentTarget.getBoundingClientRect()
  const i = Math.round(((e.clientX - r.left) * (W / r.width) - P.l) / (W - P.l - P.r) * N)
  return i >= 0 && i <= N ? i : null
}

function Axes({ yTicks, yTitle, xTitle }: { yTicks: number[]; yTitle: string; xTitle: string }) {
  return (
    <>
      <text className="axis" x={0} y={11}>{yTitle}</text>
      {yTicks.map(v => <g key={v}><line className="grid" x1={P.l} x2={W - P.r} y1={y(v)} y2={y(v)} /><text className="axis" x={P.l - 6} y={y(v) + 4} textAnchor="end">{v * 100}%</text></g>)}
      {[0, 500, 1000, 1500, 2000].map(i => <text key={i} className="axis" x={x(i)} y={H - P.b + 15} textAnchor="middle">{i}</text>)}
      <text className="axis" x={(P.l + W - P.r) / 2} y={H - 4} textAnchor="middle">{xTitle}</text>
    </>
  )
}

/** Share of the kanji in running text written with the n most written kanji, n = 0 … 2136. */
const COVER = Object.values(KANJI).map(k => k.freq).sort((a, b) => b - a).reduce<number[]>((acc, f) => [...acc, acc[acc.length - 1] + f], [0])
/** How many of the most written kanji it takes to read that share of the kanji in text. */
const need = (share: number) => COVER.findIndex(v => v >= share)

/** How much of the kanji in text can be read, by kanji learned; the learner where their own shares put them, once by
 * the meanings known and once by the readings. */
function CoverageChart({ cov }: { cov: Cov }) {
  const { t } = useLocale()
  const [hover, setHover] = useState<number | null>(null)
  const line = COVER.filter((_, i) => i % 4 === 0 || i === N).map((v, j, a) => `${j ? 'L' : 'M'}${x(j === a.length - 1 ? N : j * 4).toFixed(1)},${y(v).toFixed(1)}`).join('')
  // the higher of the two first; the label of the lower gives way where the two are close
  const you = (['meaning', 'reading'] as const).filter(a => cov[a] > 0.005).map(a => ({ a, v: cov[a], n: need(cov[a]) })).sort((p, q) => q.v - p.v)
  const labelY = you.map(u => y(u.v) + (u.n > 1500 ? 16 : 14))
  if (you.length > 1 && labelY[1] - labelY[0] < 13) labelY[1] = labelY[0] + 13
  return (
    <figure className="chart">
      <svg viewBox={`0 0 ${W} ${H}`} onMouseMove={e => setHover(at(e))} onMouseLeave={() => setHover(null)} role="img"
        aria-label={t('Share of kanji in text you can read by number learned, most frequent first', 'Tỉ lệ kanji bạn đọc được theo số chữ đã học, xếp từ chữ thường gặp nhất')}>
        <Axes yTicks={[0, .25, .5, .75, 1]} yTitle={t('kanji in text you can read', 'tỉ lệ kanji đọc được')} xTitle={t('kanji learned, most written first', 'số kanji đã học, ưu tiên chữ thường gặp')} />
        <path className="line s1" d={line} />
        {you.map((u, i) => (
          <g key={u.a}>
            <line className="you-line" x1={x(u.n)} x2={x(u.n)} y1={y(u.v)} y2={H - P.b} />
            <circle className="you-dot" cx={x(u.n)} cy={y(u.v)} r={5} />
            <text className="dlabel" x={x(u.n) + (u.n > 1500 ? -9 : 9)} y={labelY[i]} textAnchor={u.n > 1500 ? 'end' : 'start'}>{u.a === 'meaning' ? t('meaning', 'nghĩa') : t('reading', 'cách đọc')} {Math.round(u.v * 100)}%</text>
          </g>
        ))}
        {hover !== null && <g><line className="cross" x1={x(hover)} x2={x(hover)} y1={P.t} y2={H - P.b} /><circle className="pt s1" cx={x(hover)} cy={y(COVER[hover])} r={4} /></g>}
      </svg>
      {hover !== null && <div className="tip" style={{ left: `${(x(hover) / W) * 100}%` }}><b>{hover} kanji</b><span>{t(`${(COVER[hover] * 100).toFixed(1)}% of the kanji in text`, `${(COVER[hover] * 100).toFixed(1)}% số kanji trong văn bản`)}</span></div>}
    </figure>
  )
}

const edgeLabel = { you: 'bạn', meaning: 'nghĩa', reading: 'cách đọc' } as const
const r10 = (v: number) => Math.max(0, Math.round(v / 10) * 10)
/** The edges worth telling apart: of meaning and of reading where one is ahead by ten kanji or more, else the one of both. */
const edges = (store: Store): { of?: Aspect; name: 'you' | 'meaning' | 'reading'; mu: number }[] =>
  Math.abs(mu(store, 'm') - mu(store, 'r')) < 10 ? [{ name: 'you', mu: mu(store) }]
    : ([['m', 'meaning'], ['r', 'reading']] as const).map(([of, name]) => ({ of, name, mu: mu(store, of) })).sort((a, b) => b.mu - a.mu)

/** The chance of knowing a kanji against how hard it is: the estimate fitted to the learner's quiz answers, and the
 * answers. Where the meanings are ahead of the readings, or the other way, one curve for each: the reading's dashed,
 * its answers hollow. */
function LevelChart({ store }: { store: Store }) {
  const { t } = useLocale()
  const [hover, setHover] = useState<number | null>(null)
  const BY_LEVEL = byLevel(lam(store))
  const temperature = temp(store), es = edges(store)
  const p = (m: number, r: number) => Phi((m - r) / temperature)
  const curve = (m: number) => Array.from({ length: N / 20 + 1 }, (_, i) => Math.min(N, i * 20)).map((r, j) => `${j ? 'L' : 'M'}${x(r).toFixed(1)},${y(p(m, r)).toFixed(1)}`).join('')
  // the answers by hundreds of kanji: the share right, a larger dot for more answers; one saved as right or wrong for both counts as that for each
  const right = (a: NonNullable<Store['answers']>[number], of?: Aspect) => of === 'm' ? a[1] : of === 'r' ? a[2] ?? a[1] : a[1] && (a[2] ?? 1)
  const dots = (of?: Aspect) => {
    const bins = new Map<number, [number, number]>()
    for (const a of store.answers ?? []) {
      const b = Math.floor(levelOf(a[0], lam(store)) / 100)
      const [k, c] = bins.get(b) ?? [0, 0]
      bins.set(b, [k + right(a, of), c + 1])
    }
    return [...bins]
  }
  const at50 = es.map(e => x(Math.max(0, Math.min(N, e.mu))))
  return (
    <figure className="chart">
      <svg viewBox={`0 0 ${W} ${H}`} onMouseMove={e => setHover(at(e))} onMouseLeave={() => setHover(null)} role="img"
        aria-label={t('Chance that you know a kanji, for kanji from the easiest to the hardest', 'Khả năng bạn biết một kanji, xếp từ chữ dễ đến chữ khó')}>
        <Axes yTicks={[0, .5, 1]} yTitle={t('chance you know it', 'khả năng bạn biết chữ')} xTitle={t('kanji, easiest to hardest', 'kanji từ dễ đến khó')} />
        {es.map((e, i) => (
          <g key={e.name} className={e.of === 'r' ? 'reading' : ''}>
            <path className="line s1" d={curve(e.mu)} />
            <line className="you-line" x1={at50[i]} x2={at50[i]} y1={y(.5)} y2={H - P.b} />
            {/* the label of the lower edge gives way where the two are close */}
            <text className="dlabel" x={at50[i] + (e.mu > 1500 ? -9 : 9)} y={y(.5) + (i && Math.abs(at50[0] - at50[1]) < 130 ? 18 : 4)} textAnchor={e.mu > 1500 ? 'end' : 'start'}>{t(`${e.name}: about ${r10(e.mu)}`, `${edgeLabel[e.name]}: khoảng ${r10(e.mu)}`)}</text>
            {dots(e.of).map(([b, [k, c]]) => <circle key={b} className="you-dot" cx={x(b * 100 + 50)} cy={y(k / c)} r={Math.min(7, 2.5 + Math.sqrt(c))} />)}
          </g>
        ))}
        {hover !== null && <g><line className="cross" x1={x(hover)} x2={x(hover)} y1={P.t} y2={H - P.b} />{es.map(e => <circle key={e.name} className="pt s1" cx={x(hover)} cy={y(p(e.mu, hover))} r={4} />)}</g>}
      </svg>
      {hover !== null && hover < N && (
        <div className="tip" style={{ left: `${(x(hover) / W) * 100}%` }}>
          <span className="jp">{BY_LEVEL.slice(Math.max(0, hover - 3), hover + 4).join('')}</span>
          <span>{es.length > 1 ? es.map(e => `${t(e.name, edgeLabel[e.name])} ${Math.round(p(e.mu, hover) * 100)}%`).join(', ') + t(' that you know', ' khả năng bạn biết') : t(`${Math.round(p(es[0].mu, hover) * 100)}% that you know them`, `${Math.round(p(es[0].mu, hover) * 100)}% khả năng bạn biết các chữ này`)}</span>
        </div>
      )}
    </figure>
  )
}

/** How many of the common parts and common readings are listed. */
const TOP = 10

const Kanji = ({ s, open }: { s: string[]; open: Open }) =>
  <>{s.map(c => <button key={c} className="kbtn" onClick={() => open(c)}><KanjiTip c={c} reading={mainReadings(c)} /></button>)}</>

/** How Kanly works, said plainly for the person using it, in three groups (no labels, only space between them), each set side by side where there is room:
 * you (what you can read, your level), how it works (quiz and card, reviews, data), kanji in numbers (the common parts
 * and readings). The lists come last, so that they do not split the text. No pitch, and nothing the README is for. */
export function About({ store, open }: { store: Store; open: Open }) {
  const { t, study } = useLocale()
  const cov = reach(store)
  // a level worth drawing: fitted above the beginner's start and at least a few kanji (a μ at or under 0 is "none yet")
  const m = Math.round(mu(store))
  const placed = mu(store) > BEGINNER && m >= 10
  const edge = Math.min(N - 5, Math.max(5, m)), es = edges(store)
  // the parts whose kanji write the most text, and the parts that most often give a kanji its on-reading
  const parts = useMemo(() => Object.entries(COMP)
    .map(([el, c]) => ({ el, n: c.usedIn.length, share: c.usedIn.reduce((a, k) => a + KANJI[k].freq, 0) }))
    .sort((a, b) => b.share - a.share).slice(0, TOP), [])
  const fams = useMemo(() => [...D.families].sort((a, b) => b.hits.length - a.hits.length || a.misses.length - b.misses.length).slice(0, TOP), [])
  const hits = D.families.reduce((a, f) => a + f.hits.length, 0)
  const members = D.families.reduce((a, f) => a + f.hits.length + f.misses.length, 0)
  const read = <p>{Math.max(cov.meaning, cov.reading) > 0.005 && t(`Of the kanji in text you know the meaning of ${Math.round(cov.meaning * 100)}% and the reading of ${Math.round(cov.reading * 100)}%. `, `Trong văn bản, bạn biết nghĩa của ${Math.round(cov.meaning * 100)}% và cách đọc của ${Math.round(cov.reading * 100)}% số kanji. `)}{t(`Half of it is the ${need(.5)} most written kanji, 90% the ${need(.9)} most written.`, `${need(.5)} chữ thường gặp nhất chiếm một nửa số lần kanji xuất hiện. ${need(.9)} chữ thường gặp nhất chiếm 90%.`)}</p>
  return (
    <div className="about">
      {/* the example names each thing as its card does: 照 illuminate = 昭 shining + 灬 fire */}
      <p className="lead">{t(`Kanly is for learning the ${N} jōyō kanji, each shown as its parts: `, `Kanly giúp bạn học ${N} kanji thông dụng (jōyō) qua các thành phần: `)}{EXAMPLE.map((el, i) =>
        <span key={el}>{i > 0 && (i === 1 ? ' = ' : ' + ')}<span className="term"><span className="jp">{el}</span> {study(gloss(el))}</span></span>)}.</p>

      {placed ? (
        <div className="cols">
          <section>
            <h2>{t('What you can read', 'Bạn đọc được bao nhiêu?')}</h2>
            <CoverageChart cov={cov} />
            {read}
          </section>
          <section>
            <h2>{t('Your level', 'Trình độ của bạn')}</h2>
            <LevelChart store={store} />
            <p>{es.length > 1
              ? t(`About ${r10(es[0].mu)} kanji by ${es[0].name} and ${r10(es[1].mu)} by ${es[1].name}`, `Ước tính ${r10(es[0].mu)} chữ theo ${edgeLabel[es[0].name]} và ${r10(es[1].mu)} chữ theo ${edgeLabel[es[1].name]}`)
              : t(`About ${r10(m)} kanji`, `Ước tính khoảng ${r10(m)} kanji`)}
              {t(', from your quiz answers', ', dựa trên các câu trả lời')}{(store.answers ?? []).length > 0 && t(' (the dots)', ' (các chấm trên biểu đồ)')}.
              {' '}{es.length > 1 ? t(`Around the ${r10(m)}th:`, `Các chữ quanh vị trí ${r10(m)}:`) : t('Around it:', 'Các chữ ở trình độ này:')} <span className="edge jp"><Kanji s={byLevel(lam(store)).slice(edge - 5, edge + 5)} open={open} /></span></p>
          </section>
        </div>
      ) : (
        // no level to draw yet: the one chart, with its text beside it
        <>
          <h2>{t('What you can read', 'Bạn đọc được bao nhiêu?')}</h2>
          <div className="cols"><CoverageChart cov={cov} />{read}</div>
        </>
      )}

      <div className="cols">
        <section>
          <h2>{t('New kanji', 'Kanji mới')}</h2>
          <p>{t('Come most written first, each after its parts; those you surely know are skipped. Each is a quiz first, meaning then reading; what you get right counts as known, then you get its card.', 'Bạn học các chữ thường gặp trước, sau khi đã gặp các thành phần của chúng. Những chữ bạn đã biết rõ được bỏ qua. Bài kiểm tra hỏi nghĩa rồi đến cách đọc. Câu đúng được tính vào tiến độ trước khi thẻ hiện ra.')}</p>
        </section>
        <section>
          <h2>{t('Old kanji', 'Ôn kanji đã học')}</h2>
          <p>{t('Come back when you are likely to be forgetting their meaning or their reading, each remembered on its own, not on fixed dates; after a day, as a word whose reading and meaning you type.', 'Hệ thống nhắc ôn khi bạn có khả năng quên nghĩa hoặc cách đọc. Hai kỹ năng được theo dõi riêng. Sau một ngày, bạn có thể ôn chữ qua một từ bằng cách nhập cách đọc và nghĩa của từ đó.')}</p>
        </section>
      </div>

      <div className="cols">
        <section>
          <h2>{t('Common parts', 'Thành phần thường gặp')}</h2>
          <p>{t('Share of the kanji in text written with each part, and how many kanji it is in.', 'Tỉ lệ xuất hiện trong văn bản và số kanji có chứa từng thành phần.')}</p>
          <div className="bars">
            {parts.map(({ el, n, share }) => (
              <button key={el} className="brow" onClick={() => open(el)}>
                <span className="bch">{el}</span>
                <span className="bname">{study(gloss(el))}</span>
                <span className="btrack"><span className="bfill" style={{ width: `${share / parts[0].share * 100}%` }} /></span>
                <span className="bval">{(share * 100).toFixed(1)}%</span>
                <span className="bn">{n}</span>
              </button>
            ))}
          </div>
        </section>
        <section>
          <h2>{t('Common readings', 'Cách đọc thường gặp')}</h2>
          <p>{t(`These parts suggest a reading for ${Math.round(100 * hits / members)}% of the kanji shown. Exceptions are struck through.`, `Các thành phần này gợi cách đọc cho ${Math.round(100 * hits / members)}% số kanji được liệt kê. Những chữ ngoại lệ được gạch ngang.`)}</p>
          <table className="tbl">
            <tbody>{fams.map(f => (
              <tr key={f.phonetic}>
                <td><span className="jp"><Kanji s={[f.phonetic]} open={open} /></span></td>
                <td>{kata(f.reading)}</td>
                <td className="jp"><Kanji s={f.hits} open={open} />{f.misses.length > 0 && <span className="miss"> <Kanji s={f.misses} open={open} /></span>}</td>
              </tr>
            ))}</tbody>
          </table>
        </section>
      </div>

      <p className="by">{t('Progress is saved in this browser. You can export it from Settings. Made by ', 'Tiến độ được lưu trong trình duyệt này. Bạn có thể xuất dữ liệu từ phần Cài đặt. Tác giả: ')}<a href="https://p.migdal.pl" target="_blank" rel="noreferrer">Piotr Migdał</a>. <a href="https://github.com/stared/kanly" target="_blank" rel="noreferrer">{t('Source code', 'Mã nguồn')}</a>{t(' on GitHub.', ' trên GitHub.')}</p>
    </div>
  )
}
