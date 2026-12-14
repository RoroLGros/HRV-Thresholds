import { useState } from 'react'
import { AnalyseScreen } from './ui/AnalyseScreen'
import { ConnectionBadge } from './ui/ConnectionBadge'
import { LangContext, loadLang, saveLang, translate, type Lang, type MessageKey } from './i18n'

type Screen = 'test' | 'analyse' | 'history'

const screens: { id: Screen; label: MessageKey; intro: MessageKey }[] = [
  { id: 'test', label: 'nav.test', intro: 'test.intro' },
  { id: 'analyse', label: 'nav.analyse', intro: 'analyse.intro' },
  { id: 'history', label: 'nav.history', intro: 'history.intro' },
]

export default function App() {
  const [lang, setLang] = useState<Lang>(loadLang)
  const [screen, setScreen] = useState<Screen>('test')
  const t = (key: MessageKey) => translate(lang, key)

  function toggleLang() {
    const next: Lang = lang === 'fr' ? 'en' : 'fr'
    setLang(next)
    saveLang(next)
    document.documentElement.lang = next
  }

  const current = screens.find((s) => s.id === screen)!

  return (
    <LangContext.Provider value={lang}>
      <header>
        <h1>{t('app.title')}</h1>
        <button className="link" onClick={toggleLang}>{t('lang.switch')}</button>
      </header>
      <p className="tagline">{t('app.tagline')}</p>

      <ConnectionBadge />

      <nav>
        {screens.map((s) => (
          <button key={s.id} aria-current={s.id === screen} onClick={() => setScreen(s.id)}>
            {t(s.label)}
          </button>
        ))}
      </nav>

      <main>
        {screen === 'analyse' ? <AnalyseScreen /> : <p>{t(current.intro)}</p>}
      </main>

      <footer>{t('disclaimer')}</footer>
    </LangContext.Provider>
  )
}
