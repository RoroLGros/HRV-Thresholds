// Minimal translation system: French by default, English as an option.
// To add a text: add the same key to fr.json AND en.json.
import { createContext, useContext } from 'react'
import fr from './fr.json'
import en from './en.json'

export type Lang = 'fr' | 'en'
export type MessageKey = keyof typeof fr

const messages: Record<Lang, Record<MessageKey, string>> = { fr, en }

export function translate(lang: Lang, key: MessageKey): string {
  return messages[lang][key] ?? messages.fr[key] ?? key
}

export const LangContext = createContext<Lang>('fr')

/** Hook used in components: const t = useT(); t('nav.test') */
export function useT() {
  const lang = useContext(LangContext)
  return (key: MessageKey) => translate(lang, key)
}

const STORAGE_KEY = 'hrv-seuils.lang'

export function loadLang(): Lang {
  return localStorage.getItem(STORAGE_KEY) === 'en' ? 'en' : 'fr'
}

export function saveLang(lang: Lang) {
  localStorage.setItem(STORAGE_KEY, lang)
}
