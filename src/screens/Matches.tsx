import { useState } from 'react'
import { useEvent, useStore } from '../store'
import { AdminGate, Badge, Card, Empty, PlayerChip } from '../components/ui'
import { useBusy } from '../components/useBusy'
import { checkSchedule } from '../lib/schedule'
import { isTennis } from '../lib/join'
import type { Match } from '../types'

export function Matches() {
  const event = useEvent()
  const matches = useStore((s) => s.matches)
  const participants = useStore((s) => s.participants)
  const isAdmin = useStore((s) => s.session.isAdmin)
  const autoSchedule = useStore((s) => s.autoSchedule)
  const setFlag = useStore((s) => s.setFlag)
  const updateEvent = useStore((s) => s.updateEvent)
  const [busy, run] = useBusy()

  const locked = event.scheduleLocked
  const players = participants.filter(isTennis)
  const noAnswer = participants.filter((p) => p.rsvp.tennis === null)
  const check = checkSchedule(matches, players)
  const scored = matches.filter((m) => m.scoreA !== null).length
  const byRound = new Map<number, Match[]>()
  for (const m of matches) byRound.set(m.round, [...(byRound.get(m.round) ?? []), m])

  return (
    <>
      <Card
        title="대진표"
        right={<span className="text-bark">{matches.length ? `${scored}/${matches.length} 경기 완료` : ''}</span>}
      >
        {locked ? (
          <p className="text-pine">✔ 대진 확정됨</p>
        ) : matches.length ? (
          <p className="border-2 border-dashed border-amber-600 bg-gold-light px-2.5 py-1.5 text-amber-800">
            대진 확정 전 (운영자가 수정 중)
          </p>
        ) : null}

        <AdminGate label="대진 편성 (운영자)">
          <div className="admin-box">
            <p className="text-xs">
              🎾 테니스 참석 {players.length}명: {players.map((p) => p.name).join(', ') || '없음'}
              {noAnswer.length > 0 && <span className="text-santa"> · 미응답: {noAnswer.map((p) => p.name).join(', ')}</span>}
            </p>
            <label className="flex flex-wrap items-center gap-2">
              라운드 수
              <select
                value={event.rounds}
                disabled={locked || busy}
                onChange={(e) => run(() => updateEvent({ rounds: +e.target.value }))}
              >
                {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
              <span className="text-xs text-bark">(6인 기준 라운드당 혼복2+남복1)</span>
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <button
                className="btn"
                disabled={locked || busy}
                onClick={() => {
                  if (scored && !confirm('입력된 점수가 모두 지워집니다. 다시 편성할까요?')) return
                  void run(autoSchedule)
                }}
              >
                {busy ? '…' : '🎲 자동 편성'}
              </button>
              {matches.length > 0 && (
                <button
                  className="btn btn-red"
                  disabled={busy}
                  onClick={() => run(() => setFlag('schedule_locked', !locked))}
                >
                  {locked ? '🔓 확정 해제' : '🔒 대진 확정'}
                </button>
              )}
            </div>
            {matches.length > 0 && (
              <div className="text-xs">
                <p className={check.balanced ? 'text-pine' : 'text-santa'}>
                  출전 횟수: {players.map((p) => `${p.name} ${check.playCount[p.id]}`).join(' · ')}
                </p>
                {check.repeatedPartners.length > 0 && (
                  <p className="text-bark">파트너 반복: {check.repeatedPartners.join(', ')}</p>
                )}
                {!locked && <p className="text-bark">선수를 바꿀 때 같은 경기에 있는 사람을 고르면 자리가 맞바뀌어요.</p>}
              </div>
            )}
          </div>
        </AdminGate>
      </Card>

      {!matches.length && <Empty>아직 대진표가 없어요 🎾</Empty>}

      {[...byRound.entries()].map(([round, list]) => (
        <div key={round} className="flex flex-col gap-2.5">
          <h3 className="mt-1.5 font-title text-sm tracking-[2px] text-pine">ROUND {round}</h3>
          {list.map((m) => (
            <MatchCard key={m.id} match={m} editable={isAdmin && !locked} />
          ))}
        </div>
      ))}
    </>
  )
}

function MatchCard({ match: m, editable }: { match: Match; editable: boolean }) {
  const participants = useStore((s) => s.participants)
  const userId = useStore((s) => s.session.userId)
  const isAdmin = useStore((s) => s.session.isAdmin)
  const setScore = useStore((s) => s.setScore)
  const updateMatchPlayers = useStore((s) => s.updateMatchPlayers)
  const [editing, setEditing] = useState(false)
  const [a, setA] = useState(m.scoreA ?? 0)
  const [b, setB] = useState(m.scoreB ?? 0)
  const [busy, run] = useBusy()

  const four = [...m.teamA, ...m.teamB]
  // 대진 후보: 테니스 참석자 + (응답을 바꿨더라도) 이미 이 경기에 들어가 있는 사람
  const pool = participants.filter((p) => isTennis(p) || four.includes(p.id))
  const resting = participants.filter((p) => isTennis(p) && !four.includes(p.id))
  const done = m.scoreA !== null && m.scoreB !== null
  const mine = !!userId && four.includes(userId)
  const canScore = !!userId || isAdmin
  const winA = done && m.scoreA! > m.scoreB!
  const winB = done && m.scoreB! > m.scoreA!

  const save = (sa: number | null, sb: number | null) =>
    run(async () => {
      if (await setScore(m.id, sa, sb)) setEditing(false)
    })

  const slotSelect = (slot: 'A0' | 'A1' | 'B0' | 'B1', value: string) => (
    <select
      className="w-full"
      value={value}
      disabled={busy}
      onChange={(e) => run(() => updateMatchPlayers(m.id, slot, e.target.value))}
    >
      {pool.map((p) => (
        <option key={p.id} value={p.id}>
          {p.name}
        </option>
      ))}
    </select>
  )

  const team = (t: [string, string], win: boolean, side: 'A' | 'B') => (
    <div
      className={`flex flex-col gap-1 p-1 text-[13px] ${side === 'B' ? 'items-end' : ''} ${
        win ? 'bg-gold-light outline-2 outline-gold' : ''
      }`}
    >
      {editable ? (
        <>
          {slotSelect(`${side}0`, t[0])}
          {slotSelect(`${side}1`, t[1])}
        </>
      ) : (
        <>
          <PlayerChip id={t[0]} />
          <PlayerChip id={t[1]} />
        </>
      )}
    </div>
  )

  return (
    <div
      className={`flex flex-col gap-2 border-3 border-ink p-2.5 ${done ? 'bg-[#f1ecdf]' : 'bg-paper'} ${
        mine ? 'shadow-[inset_6px_0_0_var(--color-gold)]' : ''
      }`}
    >
      <div className="flex items-center gap-2">
        <Badge>#{m.order}</Badge>
        <span className={`px-1.5 py-0.5 text-xs text-white ${m.kind === 'mixed' ? 'bg-santa' : 'bg-pine'}`}>
          {m.kind === 'mixed' ? '혼복' : '남복'}
        </span>
        {resting.length > 0 && (
          <span className="text-xs text-bark">휴식: {resting.map((p) => p.name).join(', ')}</span>
        )}
      </div>

      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-1.5">
        {team(m.teamA, winA, 'A')}
        <div className="font-title text-xl">
          {done ? (
            <>
              <b>{m.scoreA}</b> : <b>{m.scoreB}</b>
            </>
          ) : (
            <b>VS</b>
          )}
        </div>
        {team(m.teamB, winB, 'B')}
      </div>

      {canScore && !editing && (
        <button
          className="btn btn-ghost btn-sm self-start"
          onClick={() => {
            setA(m.scoreA ?? 0)
            setB(m.scoreB ?? 0)
            setEditing(true)
          }}
        >
          {done ? '✏️ 점수 수정' : '📝 점수 입력'}
        </button>
      )}

      {editing && (
        <div className="flex flex-wrap items-center justify-center gap-2.5">
          <Stepper value={a} onChange={setA} />
          <span>:</span>
          <Stepper value={b} onChange={setB} />
          <div className="flex items-center gap-2">
            <button className="btn btn-red btn-sm" disabled={busy} onClick={() => save(a, b)}>
              {busy ? '저장 중…' : '저장'}
            </button>
            {done && (
              <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => save(null, null)}>
                지우기
              </button>
            )}
            <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => setEditing(false)}>
              취소
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

function Stepper({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  return (
    <div className="flex items-center gap-2">
      <button className="btn btn-sm" onClick={() => onChange(Math.max(0, value - 1))}>
        −
      </button>
      <b className="min-w-8 text-center text-2xl">{value}</b>
      <button className="btn btn-sm" onClick={() => onChange(Math.min(99, value + 1))}>
        +
      </button>
    </div>
  )
}
