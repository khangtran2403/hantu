import { expect, it } from 'vitest'
import { COMP, KANJI } from './data'
import { rank } from './Browse'
import words from './data/words.json'
import type { Entry } from './tokens'
import { findVocabulary, indexVocabulary } from './vocabulary'

const ALL = [...Object.keys(KANJI), ...Object.keys(COMP).filter(el => !KANJI[el])]
/** What a search finds, best first (ties in the order of the data). */
const find = (q: string) => ALL.map(el => [el, rank(el, q)] as const).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1]).map(x => x[0])

it('finds a kanji by a character, typed alone or pasted in a word', () => {
  expect(find('明')).toEqual(['明'])
  expect(find('亻')).toEqual(['亻'])
  expect(find('明日は晴れ').sort()).toEqual(['日', '明', '晴'].sort())
})

it('finds a kanji by meaning: the card\'s own, the dictionary\'s, a phrase; a full match first', () => {
  expect(find('sun')[0]).toBe('日')
  expect(find('Sun')).toEqual(find('sun'))
  expect(find('bright')).toContain('明')
  expect(find('brig')).toContain('明')
  expect(find('student')).toContain('生')  // on the card, not in KANJIDIC
  expect(find('to eat')).toContain('食')
  expect(find('eat')[0]).toBe('食')
  expect(find('xyzzy')).toEqual([])
})

it('finds localized meanings and Hán Việt readings in Vietnamese mode', () => {
  expect(rank('日', 'mặt trời', 'vi')).toBe(5)
  expect(rank('日', 'nhật', 'vi')).toBe(5)
  expect(rank('日', 'nhat', 'vi')).toBe(4)
  expect(rank('明', 'minh', 'vi')).toBe(5)
  expect(rank('明', 'めい', 'vi')).toBe(4)
  expect(rank('日', 'mặt trời')).toBe(0)
})

const vocabulary = indexVocabulary(words as Entry[])

it('finds words by their Hán Việt readings, including alternate and unaccented readings', () => {
  for (const [query, word, reading] of [
    ['NHẬT BẢN', '日本', 'nhật bản'],
    ['nhat-bon', '日本', 'nhật bổn'],
    ['do thu quan', '図書館', 'đồ thư quán'],
    ['dien xa', '電車', 'điện xa'],
    ['quoc quoc', '国々', 'quốc quốc'],
  ]) {
    expect(findVocabulary(vocabulary, query), query).toContainEqual(expect.objectContaining({
      entry: expect.arrayContaining([word]), sinoVietnamese: reading,
    }))
  }
  expect(findVocabulary(vocabulary, 'nhật xyzzy')).toEqual([])
})

it('finds words by a Vietnamese definition or their exact Japanese spelling', () => {
  for (const query of ['thư viện', 'thu vien', '図書館']) {
    expect(findVocabulary(vocabulary, query)[0].entry.slice(0, 2)).toEqual(['図書館', 'としょかん'])
  }
})

it('finds a kanji by reading, in kana or romaji, whole readings before longer ones', () => {
  for (const q of ['めい', 'メイ', 'mei']) expect(find(q), q).toEqual(expect.arrayContaining(['名', '明', '命']))
  expect(find('めい').every(c => KANJI[c].on.includes('メイ') || KANJI[c].kun.some(r => r.replace(/[.-]/g, '').startsWith('めい')))).toBe(true)
  expect(find('nichi')).toEqual(['日'])
  expect(find('akarui')).toEqual(['明'])
  expect(find('あか.るい')).toEqual(['明'])
  const hi = find('hi')
  expect(hi.indexOf('日')).toBeLessThan(hi.indexOf('人'))  // ひ in full, before ひと
  expect(hi.indexOf('火')).toBeLessThan(hi.indexOf('人'))
  expect(find('mizu')[0]).toBe('水')
})

it('takes a search as it comes: off the card, with an article, full-width, with a stray comma', () => {
  expect(rank('日', 'day; sun')).toBe(5)
  expect(rank('日', 'day, sun')).toBe(5)
  expect(rank('日', 'the sun')).toBe(5)
  expect(rank('日', 'sun,')).toBe(5)
  expect(rank('明', 'ｍｅｉ')).toBe(4)
  expect(rank('明', 'ﾒｲ')).toBe(4)
  expect(find('-')).toEqual([])
  expect(find('..')).toEqual([])
})

it('keeps a reading a reading: a macron or kana finds no English word, and no kana-shaped part', () => {
  expect(find('tō').every(c => [1, 4].includes(rank(c, 'tō')))).toBe(true)  // found by reading alone
  expect(find('jū').length).toBeLessThan(40)
  expect(find('マン')[0]).not.toBe('マ')
  expect(find('マン')).toContain('万')
  expect(find('マ')[0]).toBe('マ')  // typed alone, it is the part
})

it('ranks whole words of a meaning over the start of one, also for a phrase', () => {
  const some = find('counter for')
  expect(some.length).toBeGreaterThan(10)
  expect(Math.max(...some.map(c => rank(c, 'counter for')))).toBe(3)
})
