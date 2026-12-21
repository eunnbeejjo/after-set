import { useState } from 'react'
import { useStore } from '../store'
import { PixelAvatar } from '../components/PixelAvatar'
import { Badge, Card, PinPad, PlayerChip } from '../components/ui'
import { useBusy } from '../components/useBusy'
import type { Tab } from '../App'
import { JoinSummary } from './Join'
import { ConfirmNotice, DueNotice, ReceiptsButton } from './Receipts'
import { useNow } from '../components/useNow'
import { MISSION_OPEN_AT } from '../data/defaults'

export function Home({ go }: { go: (t: Tab) => void }) {
  const userId = useStore((s) => s.session.userId)
  return userId ? <Dashboard userId={userId} go={go} /> : <Entry />
}

function Entry() {
  const participants = useStore((s) => s.participants)
  const login = useStore((s) => s.login)
  const [picked, setPicked] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [busy, run] = useBusy()
  const p = participants.find((x) => x.id === picked)

  if (p) {
    return (
      <Card title={`${p.name} 입장`}>
        <div className="flex flex-col items-center gap-2.5 text-center">
          <PixelAvatar gender={p.gender} look={p.look} size={96} />
          <p className="text-bark">
            {busy
              ? '확인 중…'
              : p.hasPin
                ? 'PIN 4자리를 입력하세요'
                : '처음이네요! 앞으로 쓸 PIN 4자리를 정해주세요 (잊어버리면 운영자가 초기화할 수 있어요)'}
          </p>
          <PinPad error={err} onSubmit={(pin) => run(async () => setErr(await login(p.id, pin)))} />
          <button
            className="btn btn-ghost btn-sm"
            onClick={() => {
              setPicked(null)
              setErr(null)
            }}
          >
            ← 다른 사람 선택
          </button>
        </div>
      </Card>
    )
  }

  return (
    <>
      <Card title="누구세요?">
        <div className="grid grid-cols-3 gap-2.5">
          {participants.map((x) => (
            <button key={x.id} className="tile" onClick={() => setPicked(x.id)}>
              <PixelAvatar gender={x.gender} look={x.look} size={72} />
              <span>{x.name}</span>
            </button>
          ))}
        </div>
      </Card>
    </>
  )
}

function MenuButton({
  icon,
  label,
  sub,
  green,
  onClick,
}: {
  icon: string
  label: string
  sub?: string
  green?: boolean
  onClick: () => void
}) {
  return (
    <button
      className={`flex min-h-25 flex-col items-center gap-1 border-3 border-ink px-2 py-4 text-cream shadow-px-lg ${
        green ? 'bg-pine' : 'bg-santa'
      }`}
      onClick={onClick}
    >
      <span className="text-[26px]">{icon}</span>
      {label}
      {sub && <small className="text-[11px] opacity-85">{sub}</small>}
    </button>
  )
}

function Dashboard({ userId, go }: { userId: string; go: (t: Tab) => void }) {
  const me = useStore((s) => s.participants.find((p) => p.id === userId))!
  const matches = useStore((s) => s.matches)
  const assignment = useStore((s) => s.myMissionId)
  const missionOpened = useNow() >= MISSION_OPEN_AT
  const votingOpen = useStore((s) => s.event!.votingOpen)
  const myVotes = useStore((s) => Object.keys(s.myVotes).length)
  const voteAwards = useStore((s) => s.awards.filter((a) => a.type === 'vote').length)

  const next = matches.find((m) => m.scoreA === null && [...m.teamA, ...m.teamB].includes(userId))
  const current = matches.find((m) => m.scoreA === null)

  return (
    <>
      <Card>
        <div className="flex items-center gap-3.5">
          <PixelAvatar gender={me.gender} look={me.look} size={72} />
          <div>
            <p className="text-bark">메리 크리스마스!</p>
            <h2 className="text-[22px]">{me.name}</h2>
          </div>
        </div>
      </Card>

      <ConfirmNotice />
      <DueNotice />

      <JoinSummary />

      <Card title="다음 경기">
        {!matches.length && <p className="text-bark">아직 대진이 없어요. 운영자가 곧 편성합니다.</p>}
        {matches.length > 0 && !next && <p className="text-bark">남은 출전 경기가 없어요. 수고했어요!</p>}
        {next && (
          <button
            className="flex flex-col items-start gap-1.5 border-2 border-ink bg-cream-2 p-2.5 text-left"
            onClick={() => go('match')}
          >
            <span className="flex items-center gap-2">
              <Badge>#{next.order}</Badge>
              {current?.id === next.id ? (
                <b className="animate-blink">지금 코트로!</b>
              ) : (
                <span className="text-bark">{next.order - (current?.order ?? next.order)}경기 후</span>
              )}
            </span>
            <span className="flex flex-wrap items-center gap-1.5 text-[13px]">
              <PlayerChip id={next.teamA[0]} size={20} />
              <PlayerChip id={next.teamA[1]} size={20} />
              <b>VS</b>
              <PlayerChip id={next.teamB[0]} size={20} />
              <PlayerChip id={next.teamB[1]} size={20} />
            </span>
          </button>
        )}
      </Card>

      <div className="grid grid-cols-2 gap-3">
        <MenuButton
          icon="🤫"
          label="비밀 미션"
          sub={!assignment ? '배정 전' : missionOpened ? '확인 가능!' : '26일 13시 오픈'}
          onClick={() => go('mission')}
        />
        <MenuButton icon="🏆" label="랭킹" green onClick={() => go('ranking')} />
        <MenuButton icon="🎁" label="시크릿 기프트" green onClick={() => go('gift')} />
        <MenuButton
          icon="🎖️"
          label="연말 시상식"
          sub={votingOpen ? `투표 ${myVotes}/${voteAwards}` : '투표 전'}
          onClick={() => go('awards')}
        />
      </div>

      <ReceiptsButton className="btn btn-ghost btn-sm" />
    </>
  )
}
