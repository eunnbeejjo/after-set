import { useEffect, useState, type ReactNode } from 'react'
import { useStore } from './store'
import { EVENT_SLUG } from './lib/supabase'
import { PixelAvatar } from './components/PixelAvatar'
import { Home } from './screens/Home'
import { Matches } from './screens/Matches'
import { Ranking } from './screens/Ranking'
import { Gift } from './screens/Gift'
import { Mission } from './screens/Mission'
import { Awards } from './screens/Awards'
import { Settings } from './screens/Settings'
import { Prep } from './screens/Join'
import { Invitation } from './components/Invitation'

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
  const status = useStore((s) => s.status)
  const init = useStore((s) => s.init)

  useEffect(() => {
    void init()
  }, [init])

  return status === 'ready' ? <Main /> : <Status />
}

function Status() {
  const status = useStore((s) => s.status)
  const loadError = useStore((s) => s.loadError)
  return (
    <Shell>
      <div className="card mt-10 items-center text-center">
        {status === 'loading' && <p className="animate-blink">🎄 불러오는 중…</p>}
        {status === 'unconfigured' && (
          <>
            <h2 className="font-title text-lg">Supabase 설정이 필요해요</h2>
            <p className="text-sm text-bark">
              프로젝트 루트에 <code>.env.local</code> 파일을 만들고 <code>VITE_SUPABASE_URL</code>,{' '}
              <code>VITE_SUPABASE_PUBLISHABLE_KEY</code> 를 넣은 뒤 개발 서버를 다시 시작하세요. (README 참고)
            </p>
          </>
        )}
        {status === 'not_found' && (
          <>
            <h2 className="font-title text-lg">이벤트를 찾을 수 없어요</h2>
            <p className="text-sm text-bark">
              slug <code>{EVENT_SLUG}</code> 인 이벤트가 없어요. <code>supabase/seed.sql</code> 을 실행했는지 확인하세요.
            </p>
          </>
        )}
        {status === 'error' && (
          <>
            <h2 className="font-title text-lg">연결하지 못했어요</h2>
            <p className="text-sm break-all text-bark">{loadError}</p>
            <button className="btn" onClick={() => location.reload()}>
              다시 시도
            </button>
          </>
        )}
      </div>
    </Shell>
  )
}

function Shell({ children }: { children: ReactNode }) {
  return (
    <div className="relative mx-auto min-h-dvh max-w-[480px] overflow-x-hidden bg-cream p-3.5">
      <div className="snow" aria-hidden />
      <div className="relative z-1">{children}</div>
    </div>
  )
}

function Main() {
  const [tab, setTab] = useState<Tab>('home')
  const event = useStore((s) => s.event!)
  const session = useStore((s) => s.session)
  const connected = useStore((s) => s.connected)
  const me = useStore((s) => s.participants.find((p) => p.id === s.session.userId))
  const logout = useStore((s) => s.logout)
  // 캐릭터를 고르기 전에는 캐릭터 선택 화면만, 입금 확인 전에는 입장 준비 화면만.
  // 운영자는 통과하고, 설정 탭(운영자 로그인)은 항상 열어둔다.
  const needLogin = !me && !session.isAdmin
  const unpaid = !!me && !me.paid && !session.isAdmin
  const gated = needLogin || unpaid
  // 캐릭터 선택 전에 초대장 → "입장하기"를 한 번 거쳐간다. 헤더 제목을 누르면 다시 볼 수 있다.
  const [invited, setInvited] = useState(false)
  const [inviteOpen, setInviteOpen] = useState(false)
  const showInvite = (needLogin && !invited) || inviteOpen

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
            <button onClick={() => setInviteOpen(true)} title="초대장 보기">
              {event.title} <span className="text-sm">💌</span>
            </button>
          </h1>
          <p className="flex items-center gap-1.5 text-xs">
            {event.eventDate.replaceAll('-', '.')}
            <span
              className={`inline-block size-2 ${connected ? 'bg-[#7CFC9A]' : 'animate-blink bg-gold'}`}
              title={connected ? '실시간 연결됨' : '연결 중'}
            />
            {!connected && <span className="opacity-80">연결 중…</span>}
          </p>
        </div>
        {(me || session.isAdmin) && (
          <button
            className="flex items-center gap-1.5 border-2 border-cream bg-santa-dark px-2 py-1 text-xs text-cream"
            onClick={() => confirm('로그아웃할까요?') && logout()}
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
        {needLogin && tab !== 'settings' && <Home go={go} />}
        {unpaid && tab !== 'settings' && <Prep />}
        {!gated && tab === 'home' && <Home go={go} />}
        {!gated && tab === 'match' && <Matches />}
        {!gated && tab === 'ranking' && <Ranking />}
        {!gated && tab === 'gift' && <Gift />}
        {!gated && tab === 'mission' && <Mission />}
        {!gated && tab === 'awards' && <Awards />}
        {tab === 'settings' && <Settings />}
      </main>

      <Toast />

      {showInvite && (
        <Invitation
          label={needLogin ? '🎄 입장하기' : '닫기'}
          onClose={() => {
            setInvited(true)
            setInviteOpen(false)
          }}
        />
      )}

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

function Toast() {
  const toast = useStore((s) => s.toast)
  const showToast = useStore((s) => s.showToast)
  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => showToast(null), 3500)
    return () => clearTimeout(t)
  }, [toast, showToast])
  if (!toast) return null
  return (
    <button
      className="fixed bottom-[84px] left-1/2 z-30 w-[calc(100%-28px)] max-w-[452px] -translate-x-1/2 animate-pop border-3 border-ink bg-ink px-3 py-2.5 text-left text-sm text-cream shadow-px"
      onClick={() => showToast(null)}
    >
      ⚠ {toast}
    </button>
  )
}
