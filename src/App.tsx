import { useState } from 'react'
import { useStore } from './store'
import { PixelAvatar } from './components/PixelAvatar'
import { Home } from './screens/Home'
import { Matches } from './screens/Matches'
import { Ranking } from './screens/Ranking'
import { Gift } from './screens/Gift'
import { Mission } from './screens/Mission'
import { Awards } from './screens/Awards'
import { Settings } from './screens/Settings'

export type Tab = 'home' | 'match' | 'ranking' | 'gift' | 'mission' | 'awards' | 'settings'

const TABS: { id: Tab; icon: string; label: string }[] = [
  { id: 'home', icon: '🏠', label: '홈' },
  { id: 'match', icon: '🎾', label: '경기' },
  { id: 'ranking', icon: '🏆', label: '랭킹' },
  { id: 'gift', icon: '🎁', label: '선물' },
  { id: 'mission', icon: '🤫', label: '미션' },
  { id: 'awards', icon: '🎖️', label: '시상' },
  { id: 'settings', icon: '⚙️', label: '설정' },
]

export default function App() {
  const [tab, setTab] = useState<Tab>('home')
  const settings = useStore((s) => s.settings)
  const session = useStore((s) => s.session)
  const me = useStore((s) => s.participants.find((p) => p.id === s.session.userId))
  const logout = useStore((s) => s.logout)

  const go = (t: Tab) => {
    setTab(t)
    window.scrollTo({ top: 0 })
  }

  return (
    <div className="relative mx-auto min-h-dvh max-w-[480px] overflow-x-hidden bg-cream pb-[84px]">
      <div className="snow" aria-hidden />

      <header className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b-3 border-santa-dark bg-santa px-3.5 py-3 text-cream shadow-[0_3px_0_var(--color-gold)]">
        <div>
          <h1 className="font-title text-lg [text-shadow:2px_2px_0_var(--color-santa-dark)]">
            {settings.eventTitle}
          </h1>
          <p className="text-xs">{settings.eventDate.replaceAll('-', '.')}</p>
        </div>
        {(me || session.isAdmin) && (
          <button
            className="flex items-center gap-1.5 border-2 border-cream bg-santa-dark px-2 py-1 text-xs text-cream"
            onClick={() => confirm('나갈까요? (다음 사람에게 폰을 넘길 때)') && logout()}
          >
            {me && <PixelAvatar gender={me.gender} look={me.look} size={28} />}
            <span>
              {me?.name ?? ''}
              {session.isAdmin ? ' 👑' : ''}
            </span>
            <span className="opacity-80">나가기</span>
          </button>
        )}
      </header>

      <main className="relative z-1 flex flex-col gap-3.5 p-3.5">
        {tab === 'home' && <Home go={go} />}
        {tab === 'match' && <Matches />}
        {tab === 'ranking' && <Ranking />}
        {tab === 'gift' && <Gift />}
        {tab === 'mission' && <Mission />}
        {tab === 'awards' && <Awards />}
        {tab === 'settings' && <Settings />}
      </main>

      <nav className="fixed bottom-0 left-1/2 z-20 grid w-full max-w-[480px] -translate-x-1/2 grid-cols-7 border-t-3 border-pine-dark bg-pine pb-[env(safe-area-inset-bottom)]">
        {TABS.map((t) => (
          <button
            key={t.id}
            className={`flex min-h-15 flex-col items-center gap-0.5 pt-2 pb-2.5 text-xl ${
              tab === t.id ? 'bg-pine-dark text-gold shadow-[inset_0_3px_0_var(--color-gold)]' : 'text-cream'
            }`}
            onClick={() => go(t.id)}
          >
            <span>{t.icon}</span>
            <small className="text-[11px]">{t.label}</small>
          </button>
        ))}
      </nav>
    </div>
  )
}
