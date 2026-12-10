import { useEffect, useMemo, useState } from 'react'
import { COMP, KANJI, type Word } from './data'
import { wordMeaning } from './studyLanguage'
import { isHan, type Entry } from './tokens'

export function viPhrase(text: string): string {
  return text.normalize('NFKC').toLowerCase().replace(/[^\p{Script=Latin}\p{M}\d]+/gu, ' ').trim()
}

export function foldVietnamese(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').replaceAll('đ', 'd')
}

export function vietnameseQuery(text: string): string {
  const q = text.normalize('NFKC')
  return /\p{Script=Latin}/u.test(q) && /^[\p{Script=Latin}\p{M}\p{N}\p{P}\s]+$/u.test(q) ? viPhrase(q) : ''
}

/** Use the card's annotated word when available, or place the Reader's reading over its kanji. */
export function asWord([w, r, g, vi]: Entry): Word {
  for (const c of w) {
    const hit = KANJI[c]?.words.find(x => x.w === w && x.r === r)
    if (hit) return hit
  }
  const tail = w.match(/[ぁ-ゖ]+$/)?.[0] ?? ''
  const cut = !!tail && r.endsWith(tail) && r.length > tail.length
  return { w, r, g, vi, reading: '', f: 0, furigana: cut ? [[w.slice(0, -tail.length), r.slice(0, -tail.length)], [tail, '']] : [[w, r]] }
}

type Phrase = { text: string; folded: string }
const phrase = (text: string): Phrase => ({ text, folded: foldVietnamese(text) })
type IndexedWord = { entry: Entry; kanji: string; f: number; glosses: Phrase[]; syllables: Phrase[][] }
export type VocabularyMatch = { entry: Entry; kanji: string; sinoVietnamese?: string }

export const vocabularyKey = ([word, reading]: Entry) => `${word}/${reading}`

export function indexVocabulary(dictionary: Entry[]): IndexedWord[] {
  const words = new Map<string, IndexedWord>()
  const readings = new Map<string, Phrase[]>()
  const add = (entry: Entry, f: number) => {
    const [word, , g, vi] = entry
    const key = vocabularyKey(entry)
    const meaning = wordMeaning({ g, vi }, 'vi')
    const glosses = meaning.lang === 'vi'
      ? meaning.text.replace(/\([^)]*\)/g, '').split(/[;,/]/).map(viPhrase).filter(Boolean).map(phrase)
      : []
    const existing = words.get(key)
    if (existing) {
      existing.glosses.push(...glosses.filter(p => !existing.glosses.some(x => x.text === p.text)))
      return
    }
    const characters = [...word]
    const kanji = characters.find(c => KANJI[c])
    if (!kanji) return
    let syllables: Phrase[][] = []
    if (characters.length > 1 && characters.every(isHan)) {
      let previous = ''
      syllables = characters.map(c => {
        if (c !== '々') previous = c
        let found = readings.get(previous)
        if (!found) {
          found = (KANJI[previous]?.sinoVietnamese ?? COMP[previous]?.sinoVietnamese ?? [])
            .map(viPhrase).filter(s => s && !s.includes(' ')).map(phrase)
          readings.set(previous, found)
        }
        return found
      })
    }
    words.set(key, { entry, kanji, f, glosses, syllables })
  }
  for (const k of Object.values(KANJI)) {
    for (const w of k.words) add([w.w, w.r, w.g, w.vi], w.f)
  }
  for (const entry of dictionary) add(entry, 0)
  return [...words.values()]
}

const japaneseWord = (q: string) => [...q].length > 1 && /^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}々ー]+$/u.test(q)

export function findVocabulary(index: IndexedWord[], query: string, limit = 10): VocabularyMatch[] {
  const raw = query.normalize('NFKC').trim()
  const vi = vietnameseQuery(raw)
  const jp = japaneseWord(raw)
  if (vi.length < 2 && !jp) return []
  const folded = foldVietnamese(vi)
  const parts = vi ? vi.split(' ').map(phrase) : []
  const matches: { match: VocabularyMatch; score: number; f: number }[] = []
  for (const { entry, kanji, f, glosses, syllables } of index) {
    let score = jp && entry[0] === raw ? 7 : 0
    let sinoVietnamese: string | undefined
    if (parts.length > 1 && parts.length === syllables.length) {
      // Match each syllable against its character's readings without expanding all combinations.
      const selected = syllables.map((choices, i) =>
        choices.find(x => x.text === parts[i].text) ?? choices.find(x => x.folded === parts[i].folded))
      if (selected.every(x => x !== undefined)) {
        sinoVietnamese = selected.map(x => x.text).join(' ')
        score = sinoVietnamese === vi ? 6 : 5
      }
    }
    if (vi && score < 6) {
      if (glosses.some(x => x.text === vi)) score = 6
      else if (score < 5) {
        if (glosses.some(x => x.folded === folded)) score = 5
        else if (vi.length >= 3 && glosses.some(x => ` ${x.folded} `.includes(` ${folded} `))) score = 3
        else if (vi.length >= 3 && glosses.some(x => x.folded.startsWith(folded))) score = 1
      }
    }
    if (score) matches.push({ match: { entry, kanji, sinoVietnamese }, score, f })
  }
  return matches.sort((a, b) => b.score - a.score || b.f - a.f).slice(0, limit).map(x => x.match)
}

let vocabulary: IndexedWord[] | undefined
let loading: Promise<IndexedWord[]> | undefined

export function useVocabularySearch(query: string) {
  const [index, setIndex] = useState(() => vocabulary)
  const needed = vietnameseQuery(query).length >= 2 || japaneseWord(query.trim())
  useEffect(() => {
    if (!needed || index) return
    let active = true
    loading ??= import('./data/words.json')
      .then(m => m.default as Entry[], () => [])  // Card words also work if the Reader data fails to load.
      .then(entries => vocabulary = indexVocabulary(entries))
    loading.then(result => { if (active) setIndex(result) })
    return () => { active = false }
  }, [needed, index])
  const matches = useMemo(() => index ? findVocabulary(index, query) : [], [index, query])
  return { matches, pending: needed && !index }
}
