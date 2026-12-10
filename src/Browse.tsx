import { useEffect, useMemo, useState } from 'react'
import { COMP, KANJI, ORDER, gloss, reads, type Word } from './data'
import { status, type Store } from './srs'
import { BEGINNER, lam, levelOf, marks, mu, pOf } from './levels'
import { KanjiTip, mainReadings } from './Card'
import { track } from './track'
import { Legend, type Mark } from './Legend'
import { localizeStudy, useLocale, wordMeaning, type StudyLanguage } from './studyLanguage'
import { asWord, foldVietnamese, useVocabularySearch, viPhrase, vietnameseQuery, vocabularyKey, type VocabularyMatch } from './vocabulary'


/** What a search looks through: every meaning the card or the dictionary gives, as terms (day; sun is two), and the readings. */
const INDEX = new Map<string, { terms: string[]; vietnamese: string[]; folded: string[]; readings: string[] }>()
function indexed(el: string) {
  let x = INDEX.get(el)
  if (!x) {
    const k = KANJI[el], c = COMP[el]
    const said = [gloss(el), ...(k?.also ?? []), ...(k?.means ?? []).map(m => m[0]), ...(k?.meanings ?? []), c?.meaning ?? '']
    const vietnamese = [...new Set([...said.map(s => localizeStudy(s, 'vi')), ...(k?.sinoVietnamese ?? c?.sinoVietnamese ?? [])].flatMap(s => s.split(/[;,]/)).map(viPhrase).filter(Boolean))]
    x = {
      // as plain words: each term (day; sun is two), and each meaning as given (day sun), for one typed off the card
      terms: [...new Set(said.flatMap(s => [s, ...s.split(/[;,]/)]).map(s => words(s.toLowerCase()).join(' ')).filter(Boolean))],
      vietnamese,
      folded: [...new Set(vietnamese.map(foldVietnamese))],
      readings: [...(k?.on ?? c?.on ?? []), ...(k?.kun ?? c?.kun ?? [])].map(r => r.replace(/^-|-$/g, '')),
    }
    INDEX.set(el, x)
  }
  return x
}

/** How well an item answers a search, 0 for not at all, best first:
 * 6 the character itself, typed or pasted, alone or in a word (明日 finds 明 and 日; kana in a search is a reading, not the part マ);
 * 5 a meaning in full (sun), 4 a reading in full, in kana or romaji (めい, mei; あか or あかるい for あか.るい);
 * 3 whole words of a meaning (rising sun), 2 the start of one (brig, sunk), 1 the start of a reading (me). */
export function rank(el: string, query: string, language: StudyLanguage = 'en'): number {
  // full-width letters as typed through an input method; to eat, the sun: eat, sun
  const q = query.normalize('NFKC').trim().toLowerCase().replace(/^(to|a|an|the)\s+(?=\S)/, '')
  if (!q) return 1
  if (el.toLowerCase() === q || (!/^[ぁ-ゖァ-ヶ]$/.test(el) && [...q].includes(el))) return 6
  const { terms, vietnamese, folded, readings } = indexed(el)
  const vi = language === 'vi' ? vietnameseQuery(q) : ''
  if (vi && vietnamese.includes(vi)) return 5
  // a meaning is asked for in plain letters only: kō is a reading, and must not find every word in k
  const phrase = /^[\x20-\x7e]+$/.test(q) ? words(q).join(' ') : ''
  if (phrase && terms.includes(phrase)) return 5
  if (readings.some(r => reads(q, r) || (r.includes('.') && reads(q, r.split('.')[0])))) return 4
  if (vi && folded.includes(foldVietnamese(vi))) return 4
  if (phrase && terms.some(t => ` ${t} `.includes(` ${phrase} `))) return 3
  if (vi && vietnamese.some(t => ` ${t} `.includes(` ${vi} `))) return 3
  if (phrase && terms.some(t => ` ${t}`.includes(` ${phrase}`))) return 2
  if (vi && vietnamese.some(t => ` ${t}`.includes(` ${vi}`))) return 2
  return readings.some(r => reads(q, r, true)) ? 1 : 0
}
function words(s: string) { return s.split(/[^a-z0-9']+/).filter(Boolean) }
export function VocabularyLabel({ match, language }: { match: VocabularyMatch; language: StudyLanguage }) {
  const [word, reading, g, vi] = match.entry
  const meaning = wordMeaning({ g, vi }, language)
  return (
    <>
      <span className="search-word-jp" lang="ja">{word} <span>{reading}</span></span>
      <span lang={meaning.lang}>{meaning.text}</span>
      {match.sinoVietnamese && <span className="search-word-han" lang="vi">Hán Việt: {match.sinoVietnamese}</span>}
    </>
  )
}

export function Browse({ store, open }: { store: Store; open: (el: string, word?: Word) => void }) {
  const { t, language } = useLocale()
  const [q, setQ] = useState('')
  const { matches, pending } = useVocabularySearch(q)
  // what is shown: the tiles drawn with each mark of the legend that is switched on. What has no card yet is a kanji or
  // a part; who starts beyond a beginner is not shown the parts they have not met; #kanji/seen is what has a card
  const [on, setOn] = useState<Record<Mark, boolean>>(() => {
    const seen = location.hash === '#kanji/seen'
    return { kanji: !seen, part: !seen && mu(store) <= BEGINNER, known: true, learning: true }
  })
  // one order, the one that fits the learner: for a beginner the order things are taught in; for who starts further on,
  // from what they most likely know to what they least likely do (an unseen kanji's ink says how likely)
  const byLevel = mu(store) > BEGINNER
  // a part is as hard as the easiest kanji using it, so parts sit next to the kanji they build
  const sorted = useMemo(() => byLevel ? [...ORDER].sort((a, b) => levelOf(a, lam(store)) - levelOf(b, lam(store))) : ORDER, [byLevel, lam(store)])
  // the best answers first, each rank in the order chosen; a character that was typed shows whatever the filter says
  const list = useMemo(() => {
    // a tile with a card is drawn with two marks, of its meaning and of its reading: shown if either is on
    const shown = (el: string) => store.cards[el] ? on[status(store, el, 'm') as Mark] || on[status(store, el, 'r') as Mark] : on[KANJI[el] ? 'kanji' : 'part']
    if (!q.trim()) return sorted.filter(shown)
    return sorted.map(el => [el, rank(el, q, language)] as const).filter(([el, r]) => r === 6 || (r > 0 && shown(el))).sort((a, b) => b[1] - a[1]).map(([el]) => el)
  }, [q, on, store, sorted, language])
  // what was looked for, once the typing has rested a second, with how many it found
  useEffect(() => {
    const s = q.trim().slice(0, 40)
    if (!s) return
    const t = setTimeout(() => track('search', { q: s, n: list.length + matches.length }), 1000)
    return () => clearTimeout(t)
  }, [q, list.length, matches.length])

  return (
    <div className="browse">
      <search className="controls">
        <input type="search" className="search" placeholder={t('Find kanji or words, e.g. nhật bản', 'Tìm kanji hoặc từ, ví dụ: nhật bản')} value={q} onChange={e => setQ(e.target.value)}
          autoCapitalize="none" autoCorrect="off" spellCheck={false} enterKeyHint="search" onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) e.currentTarget.blur() }} aria-label={t('Search kanji and vocabulary by character, meaning or reading', 'Tìm kanji và từ vựng theo mặt chữ, nghĩa hoặc âm Hán Việt')} />
        <Legend on={on} flip={m => setOn(o => ({ ...o, [m]: !o[m] }))} />
      </search>
      {pending && <p className="sub small" role="status">{t('Loading vocabulary…', 'Đang tải từ vựng…')}</p>}
      {matches.length > 0 && (
        <section className="vocabulary-results">
          <h2>{t('Vocabulary', 'Từ vựng')}</h2>
          <ul>
            {matches.map(match => (
              <li key={vocabularyKey(match.entry)}>
                <button type="button" className="search-word" onClick={() => open(match.kanji, asWord(match.entry))}>
                  <VocabularyLabel match={match} language={language} />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {!pending && !matches.length && !list.length && <p className="sub none" role="status">{q.trim() ? t(`Nothing found for “${q.trim()}”${Object.values(on).every(Boolean) ? '' : ' among what is switched on'}.`, `Không tìm thấy “${q.trim()}”${Object.values(on).every(Boolean) ? '' : ' trong các mục đang bật'}.`) : t('Everything is switched off.', 'Tất cả bộ lọc đều đang tắt.')}</p>}
      <div className={'cells' + (on.kanji ? '' : ' plain')}>
          {list.map(el => (
            <button key={el} className={'cell ' + marks(store, el) + (KANJI[el] ? '' : ' part')} onClick={() => { track('browse', { el, ...(q.trim() && { q: q.trim().slice(0, 40) }) }); open(el) }}
              style={byLevel && KANJI[el] && !store.cards[el] ? { '--p': pOf(store, el) } as React.CSSProperties : undefined}>
              <KanjiTip c={el} reading={mainReadings(el)} />
            </button>
          ))}
      </div>
    </div>
  )
}
