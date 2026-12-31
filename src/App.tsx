import { useState } from 'react'
import { AnalyseScreen } from './ui/AnalyseScreen'
import { ConnectionBadge } from './ui/ConnectionBadge'
import { HistoryScreen } from './ui/HistoryScreen'
import { TestScreen } from './ui/TestScreen'
import { UserBar } from './ui/UserBar'
import type { Session } from './record/storage'
import { currentUserId, loadUsers, saveUsers, setCurrentUserId } from './record/users'
import { LangContext, loadLang, saveLang, translate, type Lang, type MessageKey } from './i18n'

type Screen = 'test' | 'analyse' | 'history'

const screens: { id: Screen; label: MessageKey }[] = [
  { id: 'test', label: 'nav.test' },
  { id: 'analyse', label: 'nav.analyse' },
  { id: 'history', label: 'nav.history' },
]

export default function App() {
  const [lang, setLang] = useState<Lang>(loadLang)
  const [screen, setScreen] = useState<Screen>('test')
  const [toAnalyse, setToAnalyse] = useState<Session | null>(null)
  const [users, setUsers] = useState(loadUsers)
  const [userId, setUserId] = useState(currentUserId)
  // Each person's screens start fresh: nothing of the previous one stays on screen.
  const switchUser = (id: string) => {
    setCurrentUserId(id)
    setUserId(id)
    setToAnalyse(null)
  }
  const openInAnalyse = (s: Session) => {
    setToAnalyse(s)
    setScreen('analyse')
  }
  const t = (key: MessageKey) => translate(lang, key)

  function toggleLang() {
    const next: Lang = lang === 'fr' ? 'en' : 'fr'
    setLang(next)
    saveLang(next)
    document.documentElement.lang = next
  }

  return (
    <LangContext.Provider value={lang}>
      <header>
        <h1>{t('app.title')}</h1>
        <button className="link" onClick={toggleLang}>{t('lang.switch')}</button>
      </header>
      <p className="tagline">{t('app.tagline')}</p>

      <UserBar
        users={users}
        currentId={userId}
        onUsers={(next) => {
          saveUsers(next)
          setUsers(next)
        }}
        onSwitch={switchUser}
      />
      <ConnectionBadge />

      <nav>
        {screens.map((s) => (
          <button key={s.id} aria-current={s.id === screen} onClick={() => setScreen(s.id)}>
            {t(s.label)}
          </button>
        ))}
      </nav>

      <main>
        {/* Kept mounted (only hidden) so a recording continues while another tab is open. */}
        <div hidden={screen !== 'test'}>
          <TestScreen key={userId} onAnalyse={openInAnalyse} />
        </div>
        {screen === 'analyse' && <AnalyseScreen key={toAnalyse?.id ?? userId} session={toAnalyse} />}
        {screen === 'history' && <HistoryScreen key={userId} userId={userId} users={users} onAnalyse={openInAnalyse} />}
      </main>

      <footer>{t('disclaimer')}</footer>
    </LangContext.Provider>
  )
}
