import { useMemo, useState } from 'react'
import { useEvent, useStore } from '../store'
import { AdminGate, Card, Empty } from '../components/ui'
import { useBusy } from '../components/useBusy'
import { PixelAvatar } from '../components/PixelAvatar'
import { computeStandings } from '../lib/ranking'
import type { AwardDef, Participant } from '../types'

export function Awards() {
  const event = useEvent()
  const userId = useStore((s) => s.session.userId)
  const participants = useStore((s) => s.participants)
  const matches = useStore((s) => s.matches)
  const awards = useStore((s) => s.awards)
  const myVotes = useStore((s) => s.myVotes)
  const tallies = useStore((s) => s.awardTallies)
  const voteProgress = useStore((s) => s.voteProgress)
  const castVote = useStore((s) => s.castVote)
  const setFlag = useStore((s) => s.setFlag)
  const [opened, setOpened] = useState<Set<string>>(new Set())
  const [cert, setCert] = useState<{ award: AwardDef; p: Participant } | null>(null)
  const [busy, run] = useBusy()

  const { votingOpen, awardsRevealed: revealed } = event
  const voteAwards = awards.filter((a) => a.type === 'vote')
  const standings = useMemo(() => computeStandings(participants, matches), [participants, matches])

  const winners = (a: AwardDef): { list: Participant[]; detail: string } => {
    if (a.type === 'record') {
      const max = Math.max(0, ...standings.map((s) => s.wins))
      if (max === 0) return { list: [], detail: '' }
      return { list: standings.filter((s) => s.wins === max).map((s) => s.participant), detail: `${max}승` }
    }
    const rows = tallies.filter((t) => t.awardId === a.id)
    const max = Math.max(0, ...rows.map((t) => t.votes))
    if (max === 0) return { list: [], detail: '' }
    const ids = new Set(rows.filter((t) => t.votes === max).map((t) => t.targetId))
    return { list: participants.filter((p) => ids.has(p.id)), detail: `${max}표` }
  }

  return (
    <>
      <Card title="🎖️ 연말 시상식">
        <p className="text-xs text-bark">
          코트의 지배자상은 경기 기록으로, 나머지는 익명 투표로 정해요. 투표 원본은 서버에 비공개로 저장되고 발표 때는 득표 수만 공개돼요. (자기 자신에게는 투표 불가)
        </p>
        <AdminGate label="시상식 관리 (운영자)">
          <div className="admin-box">
            <p className="text-xs">
              투표 참여: {voteProgress}/{participants.length}명
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <button
                className="btn"
                onClick={() => run(() => setFlag('voting_open', !votingOpen))}
                disabled={revealed || busy}
              >
                {votingOpen ? '⏹ 투표 마감' : '▶ 투표 시작'}
              </button>
              <button
                className="btn btn-red"
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    if (await setFlag('awards_revealed', !revealed)) setOpened(new Set())
                  })
                }
              >
                {revealed ? '발표 취소' : '🏆 시상 발표'}
              </button>
            </div>
          </div>
        </AdminGate>
      </Card>

      {!revealed && votingOpen && !userId && <Empty>홈에서 입장하면 투표할 수 있어요</Empty>}
      {!revealed && !votingOpen && <Empty>투표가 아직 열리지 않았어요</Empty>}

      {!revealed &&
        votingOpen &&
        userId &&
        voteAwards.map((a) => {
          const my = myVotes[a.id]
          return (
            <Card key={a.id} title={a.title} right={my ? <span className="text-xs text-pine">✔ 투표함</span> : null}>
              <p className="text-xs text-bark">{a.desc}</p>
              <div className="grid grid-cols-3 gap-2">
                {participants
                  .filter((p) => p.id !== userId)
                  .map((p) => (
                    <button
                      key={p.id}
                      className={`tile ${my === p.id ? 'bg-gold shadow-[inset_0_0_0_3px_var(--color-santa)]' : ''}`}
                      onClick={() => castVote(a.id, p.id)}
                    >
                      <PixelAvatar gender={p.gender} look={p.look} size={44} />
                      <span className="text-xs">{p.name}</span>
                    </button>
                  ))}
              </div>
            </Card>
          )
        })}

      {revealed &&
        awards.map((a) => {
          const isOpen = opened.has(a.id)
          const w = winners(a)
          return (
            <div
              key={a.id}
              className={`flex flex-col items-center gap-2.5 border-3 border-ink p-3.5 text-cream shadow-px-lg ${
                isOpen ? 'bg-santa' : 'bg-pine'
              }`}
            >
              <div className="flex flex-col items-center gap-0.5">
                <b>🏅 {a.title}</b>
                <span className="text-xs text-cream-2">{a.desc}</span>
              </div>
              {!isOpen ? (
                <button className="btn btn-red" onClick={() => setOpened(new Set([...opened, a.id]))}>
                  두구두구… 공개!
                </button>
              ) : w.list.length === 0 ? (
                <p className="text-cream-2">수상자 없음</p>
              ) : (
                <div className="flex flex-wrap justify-center gap-2.5">
                  {w.list.map((p) => (
                    <button
                      key={p.id}
                      className="flex animate-pop flex-col items-center gap-1 border-3 border-ink bg-gold px-3.5 py-2.5 text-ink"
                      onClick={() => setCert({ award: a, p })}
                    >
                      <PixelAvatar gender={p.gender} look={p.look} size={64} />
                      <b>{p.name}</b>
                      <span className="text-xs">{w.detail} · 상장 보기</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )
        })}

      {cert && <Certificate award={cert.award} p={cert.p} onClose={() => setCert(null)} />}
    </>
  )
}

function Certificate({ award, p, onClose }: { award: AwardDef; p: Participant; onClose: () => void }) {
  const event = useEvent()
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onClick={onClose}>
      <div
        className="certificate flex w-full max-w-[360px] animate-pop flex-col items-center gap-2.5 border-6 border-double border-gold bg-cream px-5 py-6 text-center outline-3 outline-ink"
        onClick={(e) => e.stopPropagation()}
      >
        <p className="font-title text-[28px] tracking-[12px] text-santa">상 장</p>
        <h2 className="text-xl">{award.title}</h2>
        <PixelAvatar gender={p.gender} look={p.look} size={96} />
        <p className="font-title text-[22px]">{p.name}</p>
        <p className="text-sm leading-relaxed">
          위 사람은 {event.title}에서
          <br />「{award.desc}」의 영예를 안았기에
          <br />이 상장을 수여합니다.
        </p>
        <p className="text-xs">{event.eventDate.replaceAll('-', '. ')}.</p>
        <p className="text-pine">🎄 AFTER SET 🎄</p>
        <div className="no-print flex items-center gap-2">
          <button className="btn btn-sm" onClick={() => window.print()}>
            인쇄 / 저장
          </button>
          <button className="btn btn-ghost btn-sm" onClick={onClose}>
            닫기
          </button>
        </div>
      </div>
    </div>
  )
}
