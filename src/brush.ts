/** A stroke as a brush leaves it: KanjiVG gives the line through its middle and its kind (㇐ ㇑ ㇒ ㇏ ㇔ ㇚ …), and the
 * kind says how it ends. A stop (㇐ ㇑) is pressed and stays full; a hook (㇚ ㇆ ㇟) thins to a point from its turn;
 * a sweep (㇒ ㇀) thins all the way, the right one (㇏) after swelling; a dot (㇔) grows as it is pressed. Every stroke
 * but a dot and a rising one starts with the press of the brush landing. */

/** The width of a stroke's body, in KanjiVG's 109 × 109 box. */
export const WIDTH = 3.06
/** The widest a stroke gets: what a line drawn over it has to cover to show all of it (the animation). */
export const WIDEST = WIDTH * 1.5

const HOOKED = '㇚㇆㇟㇁㇂㇃㇈㇉㇖㇙㇞㇡', SWEPT = '㇒㇓', RISING = '㇀㇇㇋'
const STEP = 1.2
const ease = (x: number) => { const t = Math.max(0, Math.min(1, x)); return t * t * (3 - 2 * t) }
const mix = (a: number, b: number, x: number) => a + (b - a) * ease(x)

type P = [x: number, y: number, at: number]

/** Where a hook starts: back from the tip for as long as the stroke points the way the tip does, a few units at least. */
function hookAt(p: P[], len: number): number | null {
  const n = p.length - 1, k = 2
  const dir = (i: number) => { const j = Math.max(k, Math.min(n, i)); return Math.atan2(p[j][1] - p[j - k][1], p[j][0] - p[j - k][0]) }
  const tip = dir(n)
  let i = n
  for (; i > k; i--) {
    let d = Math.abs(dir(i) - tip)
    if (d > Math.PI) d = 2 * Math.PI - d
    if (d > 1.3) break
  }
  const at = Math.min(p[i][2], len - 4.5)
  return at < len * 0.2 ? null : at
}

/** How wide the stroke is at each point along it, as a share of WIDTH. */
function widths(kind: string, p: P[], len: number): (at: number) => number {
  if (kind === '㇔') return at => mix(0.55, 1.3, at / len / 0.7)
  const hook = HOOKED.includes(kind) ? hookAt(p, len) : null
  // the press and the stop take a quarter and a fifth of a short stroke at most: it would be thick all along otherwise
  const press = Math.min(7, len / 4), stop = Math.min(5, len / 5)
  return at => {
    const t = at / len
    let w = kind === '㇀' ? 1 : mix(1.28, 1, at / press)
    if (hook != null) w *= at > hook ? mix(1.05, 0.1, (at - hook) / (len - hook)) : mix(1, 1.15, (at - (hook - 6)) / 6)
    else if (SWEPT.includes(kind)) w *= mix(1, 0.12, (t - 0.3) / 0.7)
    else if (RISING.includes(kind)) w *= mix(1, 0.14, (t - 0.45) / 0.55)
    else if (kind === '㇏') w *= t < 0.72 ? mix(0.8, 1.5, t / 0.72) : mix(1.5, 0.14, (t - 0.72) / 0.28)
    else w *= mix(1, 1.16, (at - (len - stop)) / stop)
    return w
  }
}

// a disc is written as sixteen straight sides: WebKit draws half-circle arcs this small with bumps
const ROUND = Array.from({ length: 16 }, (_, i) => [Math.cos(Math.PI - i * Math.PI / 8), Math.sin(Math.PI - i * Math.PI / 8)])
const made = new Map<string, string>()
let ruler: SVGPathElement | undefined
// to a hundredth: at a tenth the edge of a slanted stroke shows steps
const f = (x: number) => x.toFixed(2)

/** The stroke's outline as a filled path: a disc at each point along the middle line and a four-sided piece between
 * each two, all wound the same way, so that they fill as one shape. */
export function outline(d: string, kind = '㇐', width = WIDTH): string {
  const key = kind + width + d
  const had = made.get(key)
  if (had) return had
  ruler ??= document.createElementNS('http://www.w3.org/2000/svg', 'path')
  ruler.setAttribute('d', d)
  const len = ruler.getTotalLength()
  const n = Math.max(3, Math.ceil(len / STEP))
  const p: P[] = Array.from({ length: n + 1 }, (_, i) => { const q = ruler!.getPointAtLength(len * i / n); return [q.x, q.y, len * i / n] })
  const w = widths(kind, p, len)
  const r = p.map(q => Math.max(0.15, width * w(q[2]) / 2))
  let out = ''
  p.forEach(([x, y], i) => {
    out += 'M' + ROUND.map(([c, s]) => f(x + c * r[i]) + ',' + f(y + s * r[i])).join('L') + 'Z'
    if (i === n) return
    const [x2, y2] = p[i + 1], l = Math.hypot(x2 - x, y2 - y) || 1, nx = -(y2 - y) / l, ny = (x2 - x) / l
    out += `M${f(x + nx * r[i])},${f(y + ny * r[i])}L${f(x2 + nx * r[i + 1])},${f(y2 + ny * r[i + 1])}L${f(x2 - nx * r[i + 1])},${f(y2 - ny * r[i + 1])}L${f(x - nx * r[i])},${f(y - ny * r[i])}Z`
  })
  made.set(key, out)
  return out
}
