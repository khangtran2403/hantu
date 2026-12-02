/** How the app is shown, as set in settings; kept in this browser. */

/** How fast a kanji is drawn: how many times as long each stroke takes as the speed the app came with. */
export const PACES = [{ slow: 2.5, label: 'slow' }, { slow: 1, label: 'normal' }, { slow: 0.5, label: 'fast' }]
const PACE = 'kanly/pace'
export const loadPace = (): number => { try { const v = +(localStorage.getItem(PACE) ?? 1); return PACES.some(p => p.slow === v) ? v : 1 } catch { return 1 } }
export const savePace = (slow: number) => { try { slow === 1 ? localStorage.removeItem(PACE) : localStorage.setItem(PACE, String(slow)) } catch {} }

/** Whether a card's words have their readings over them. Off, a word shows its reading while a mouse is on it, and
 * once it is clicked or tapped (style.css, by data-kana on <html>). */
const KANA = 'kanly/kana'
export const loadKana = (): boolean => { try { return localStorage.getItem(KANA) !== '0' } catch { return true } }
export function applyKana(on: boolean) {
  if (on) document.documentElement.removeAttribute('data-kana')
  else document.documentElement.dataset.kana = 'off'
  try { on ? localStorage.removeItem(KANA) : localStorage.setItem(KANA, '0') } catch {}
}
