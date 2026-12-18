import type { Match, Participant } from '../types'

export interface Standing {
  participant: Participant
  played: number
  wins: number
  losses: number
  draws: number
  pointsFor: number
  pointsAgainst: number
  diff: number
  winRate: number
  rank: number
}

export const isScored = (m: Match) => m.scoreA !== null && m.scoreB !== null

/** 순위 기준: 승률 → 득실차. 둘 다 같으면 공동 순위. */
export function computeStandings(participants: Participant[], matches: Match[]): Standing[] {
  const rows = new Map<string, Standing>(
    participants.map((p) => [
      p.id,
      {
        participant: p,
        played: 0,
        wins: 0,
        losses: 0,
        draws: 0,
        pointsFor: 0,
        pointsAgainst: 0,
        diff: 0,
        winRate: 0,
        rank: 0,
      },
    ]),
  )

  for (const m of matches) {
    if (!isScored(m)) continue
    const a = m.scoreA!
    const b = m.scoreB!
    const apply = (team: [string, string], my: number, op: number) => {
      for (const id of team) {
        const r = rows.get(id)
        if (!r) continue
        r.played++
        r.pointsFor += my
        r.pointsAgainst += op
        if (my > op) r.wins++
        else if (my < op) r.losses++
        else r.draws++
      }
    }
    apply(m.teamA, a, b)
    apply(m.teamB, b, a)
  }

  const list = [...rows.values()].map((r) => ({
    ...r,
    diff: r.pointsFor - r.pointsAgainst,
    winRate: r.played ? (r.wins + r.draws * 0.5) / r.played : 0,
  }))
  list.sort((x, y) => y.winRate - x.winRate || y.diff - x.diff)

  let rank = 0
  list.forEach((r, i) => {
    const prev = list[i - 1]
    if (!prev || prev.winRate !== r.winRate || prev.diff !== r.diff) rank = i + 1
    r.rank = rank
  })
  return list
}
