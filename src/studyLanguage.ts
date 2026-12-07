import { createContext, useContext } from 'react'
import type { Word } from './data'
import catalog from '../data/study-vi.json'

export type StudyLanguage = 'en' | 'vi'
const KEY = 'kanly/study-language'

export function loadStudyLanguage(): StudyLanguage {
  try { return localStorage.getItem(KEY) === 'vi' ? 'vi' : 'en' } catch { return 'en' }
}

export function saveStudyLanguage(language: StudyLanguage) {
  try { localStorage.setItem(KEY, language) } catch {}
}

export const StudyLanguageContext = createContext<StudyLanguage>('en')
export const useStudyLanguage = () => useContext(StudyLanguageContext)

const translations: Record<string, string> = catalog

export function localizeStudy(text: string, language: StudyLanguage): string {
  return language === 'vi' && Object.hasOwn(translations, text) ? translations[text] : text
}

export function localize(language: StudyLanguage) {
  return {
    language,
    t: (english: string, vietnamese: string) => language === 'vi' ? vietnamese : english,
    study: (text: string) => localizeStudy(text, language),
  }
}

const locales = { en: localize('en'), vi: localize('vi') }
export const useLocale = () => locales[useStudyLanguage()]

export function wordMeaning(word: Pick<Word, 'g' | 'vi'>, language: StudyLanguage) {
  const vietnamese = word.vi || (Object.hasOwn(translations, word.g) ? translations[word.g] : undefined)
  if (language === 'vi' && vietnamese) return { text: vietnamese, lang: 'vi' as const }
  return { text: word.g, lang: 'en' as const }
}
