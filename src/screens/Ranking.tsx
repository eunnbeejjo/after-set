import { useMemo } from 'react'
import { useStore } from '../store'
import { Card } from '../components/ui'
import { PixelAvatar } from '../components/PixelAvatar'
import { computeStandings } from '../lib/ranking'
import { isTennis } from '../lib/join'

const PODIUM_BLOCK: Record<number, string> = {
  1: 'h-20 bg-santa text-gold',
  2: 'h-14 bg-pine text-cream',
  3: 'h-10 bg-pine text-cream',
}

export function Ranking() {
  const participants = useStore((s) => s.participants)
  const matches = useStore((s) => s.matches)
  const userId = useStore((s) => s.session.userId)
  const standings = useMemo(() => {
    // 테니스 참석자 + 실제로 경기에 나온 사람만 순위표에
    const played = new Set(matches.flatMap((m) => [...m.teamA, ...m.teamB]))
    return computeStandings(
      participants.filter((p) => isTennis(p) || played.has(p.id)),
      matches,
    )
  }, [participants, matches])
  const scored = matches.filter((m) => m.scoreA !== null).length

  const podium = standings.filter((s) => s.rank <= 3 && s.played > 0)
  const cell = 'border-b-2 border-dotted border-cream-2 px-1 py-2 text-center'

  return (
    <>
      {podium.length > 0 && (
        <div className="grid grid-cols-3 items-end gap-1.5 pt-2">
          {[2, 1, 3].map((r) => {
            const list = podium.filter((s) => s.rank === r)
            return (
              <div key={r} className="flex flex-col items-center gap-1">
                <div className="flex flex-wrap justify-center gap-1">
                  {list.map((s) => (
                    <div key={s.participant.id} className="flex flex-col items-center">
                      <PixelAvatar gender={s.participant.gender} look={s.participant.look} size={r === 1 ? 64 : 48} />
                      <span className="text-xs">{s.participant.name}</span>
                    </div>
                  ))}
                </div>
                <div className={`w-full border-3 border-ink text-center font-title text-[22px] ${PODIUM_BLOCK[r]}`}>
                  {list.length ? r : ''}
                </div>
              </div>
            )
          })}
        </div>
      )}

      <Card title="개인 순위" right={<span className="text-xs text-bark">{scored}경기 반영</span>}>
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="text-xs text-bark">
              {['#', '이름', '승', '패', '승률', '득실'].map((h) => (
                <th key={h} className={cell}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {standings.map((s) => (
              <tr key={s.participant.id} className={s.participant.id === userId ? 'bg-gold-light' : ''}>
                <td className={cell}>{s.played ? s.rank : '-'}</td>
                <td className={`${cell} text-left!`}>
                  <span className="flex items-center gap-1.5">
                    <PixelAvatar gender={s.participant.gender} look={s.participant.look} size={22} />
                    {s.participant.name}
                  </span>
                </td>
                <td className={cell}>{s.wins}</td>
                <td className={cell}>{s.losses}</td>
                <td className={cell}>{s.played ? `${Math.round(s.winRate * 100)}%` : '-'}</td>
                <td className={`${cell} ${s.diff > 0 ? 'text-pine' : s.diff < 0 ? 'text-santa' : ''}`}>
                  {s.diff > 0 ? `+${s.diff}` : s.diff}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="text-xs text-bark">순위 기준: 승률 → 득실차, 둘 다 같으면 공동 순위</p>
      </Card>
    </>
  )
}
