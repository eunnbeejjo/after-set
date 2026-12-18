import type { Match, MatchKind, Participant } from '../types'
import { uid } from './random'

/**
 * 자동 대진 생성기.
 *
 * - 매 경기마다 가능한 4인 조합 × 팀 분할(3가지)을 모두 후보로 두고
 *   비용(cost)이 가장 낮은 후보를 고르는 그리디 탐색을 여러 번 반복해
 *   전체 비용이 가장 낮은 대진을 채택한다.
 * - 팀 구성 규칙: 혼복(남1+여1 vs 남1+여1), 남복(남4), 여복(여4)만 허용.
 * - 6인(남4·여2) 기준으로는 출전 균등 조건 때문에 자연스럽게
 *   "혼복 2 + 남복 1" 블록이 만들어지고, 블록마다 각자 2경기씩 출전한다.
 */

const W_PLAY_BALANCE = 1000 // 출전 횟수 편차 (사실상 강제)
const W_PARTNER = 30 // 같은 파트너 반복
const W_OPPONENT = 4 // 같은 상대 반복
const W_CONSEC = 6 // 연속 출전
const W_CONSEC3 = 40 // 3연속 출전
const W_REST2 = 6 // 연속 휴식

export function gcd(a: number, b: number): number {
  return b === 0 ? a : gcd(b, a % b)
}

/** 모든 참가자가 같은 횟수씩 출전하는 최소 경기 묶음 크기 */
export function cycleLength(n: number): number {
  return n / gcd(n, 4)
}

function combos4<T>(arr: T[]): T[][] {
  const out: T[][] = []
  for (let a = 0; a < arr.length; a++)
    for (let b = a + 1; b < arr.length; b++)
      for (let c = b + 1; c < arr.length; c++)
        for (let d = c + 1; d < arr.length; d++) out.push([arr[a], arr[b], arr[c], arr[d]])
  return out
}

function kindOf(
  teamA: [string, string],
  teamB: [string, string],
  gender: Map<string, string>,
): MatchKind | 'womens' | null {
  const g = (t: [string, string]) => t.map((id) => gender.get(id)).sort().join('')
  const a = g(teamA)
  const b = g(teamB)
  if (a !== b) return null
  if (a === 'FM') return 'mixed'
  if (a === 'MM') return 'mens'
  if (a === 'FF') return 'womens'
  return null
}

const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`)

interface Candidate {
  teamA: [string, string]
  teamB: [string, string]
  kind: MatchKind
}

export interface ScheduleResult {
  matches: Match[]
  cost: number
  error?: string
}

export function generateSchedule(
  participants: Participant[],
  rounds: number,
  tries = 300,
): ScheduleResult {
  const n = participants.length
  if (n < 4) return { matches: [], cost: 0, error: '최소 4명이 필요합니다.' }

  const ids = participants.map((p) => p.id)
  const gender = new Map(participants.map((p) => [p.id, p.gender]))
  const cycle = cycleLength(n)
  const total = cycle * rounds

  // 후보 목록 미리 계산
  const candidates: Candidate[] = []
  for (const [a, b, c, d] of combos4(ids)) {
    const splits: [[string, string], [string, string]][] = [
      [[a, b], [c, d]],
      [[a, c], [b, d]],
      [[a, d], [b, c]],
    ]
    for (const [tA, tB] of splits) {
      const k = kindOf(tA, tB, gender)
      // 여복은 MatchKind에 포함하지 않고 남복과 같은 "동성 복식"으로 취급
      if (k === 'mixed' || k === 'mens') candidates.push({ teamA: tA, teamB: tB, kind: k })
      else if (k === 'womens') candidates.push({ teamA: tA, teamB: tB, kind: 'mens' })
    }
  }
  if (candidates.length === 0)
    return { matches: [], cost: 0, error: '규칙에 맞는 팀 구성이 없습니다.' }

  let best: { list: Candidate[]; cost: number } | null = null

  for (let t = 0; t < tries; t++) {
    const plays = new Map(ids.map((id) => [id, 0]))
    const partner = new Map<string, number>()
    const opponent = new Map<string, number>()
    const lastPlayed = new Map<string, number>() // 마지막 출전 경기 index
    const streak = new Map(ids.map((id) => [id, 0])) // 연속 출전 수
    const restStreak = new Map(ids.map((id) => [id, 0]))
    const list: Candidate[] = []
    let totalCost = 0

    for (let i = 0; i < total; i++) {
      let bestC: Candidate | null = null
      let bestCost = Infinity
      const minPlay = Math.min(...plays.values())

      for (const c of candidates) {
        const four = [...c.teamA, ...c.teamB]
        let cost = 0
        for (const p of four) {
          cost += (plays.get(p)! - minPlay) * W_PLAY_BALANCE
          if (lastPlayed.get(p) === i - 1) {
            cost += W_CONSEC
            if (streak.get(p)! >= 2) cost += W_CONSEC3
          }
        }
        for (const p of ids) {
          if (!four.includes(p) && restStreak.get(p)! >= 1) cost += W_REST2
        }
        cost += (partner.get(pairKey(...c.teamA)) ?? 0) * W_PARTNER
        cost += (partner.get(pairKey(...c.teamB)) ?? 0) * W_PARTNER
        for (const x of c.teamA)
          for (const y of c.teamB) cost += (opponent.get(pairKey(x, y)) ?? 0) * W_OPPONENT
        cost += Math.random() // 랜덤 타이브레이크
        if (cost < bestCost) {
          bestCost = cost
          bestC = c
        }
      }

      const c = bestC!
      list.push(c)
      totalCost += bestCost
      const four = [...c.teamA, ...c.teamB]
      for (const p of ids) {
        if (four.includes(p)) {
          plays.set(p, plays.get(p)! + 1)
          streak.set(p, lastPlayed.get(p) === i - 1 ? streak.get(p)! + 1 : 1)
          lastPlayed.set(p, i)
          restStreak.set(p, 0)
        } else {
          streak.set(p, 0)
          restStreak.set(p, restStreak.get(p)! + 1)
        }
      }
      partner.set(pairKey(...c.teamA), (partner.get(pairKey(...c.teamA)) ?? 0) + 1)
      partner.set(pairKey(...c.teamB), (partner.get(pairKey(...c.teamB)) ?? 0) + 1)
      for (const x of c.teamA)
        for (const y of c.teamB) opponent.set(pairKey(x, y), (opponent.get(pairKey(x, y)) ?? 0) + 1)
    }

    if (!best || totalCost < best.cost) best = { list, cost: totalCost }
  }

  const matches: Match[] = best!.list.map((c, i) => ({
    id: uid(),
    order: i + 1,
    round: Math.floor(i / cycle) + 1,
    kind: c.kind,
    teamA: c.teamA,
    teamB: c.teamB,
    scoreA: null,
    scoreB: null,
  }))
  return { matches, cost: best!.cost }
}

export interface ScheduleCheck {
  playCount: Record<string, number>
  balanced: boolean
  duplicatePlayer: boolean
  repeatedPartners: string[]
}

/** 대진 검증: 출전 횟수 균등, 한 경기 내 중복 선수, 파트너 반복 */
export function checkSchedule(matches: Match[], participants: Participant[]): ScheduleCheck {
  const playCount: Record<string, number> = Object.fromEntries(participants.map((p) => [p.id, 0]))
  const partner = new Map<string, number>()
  let duplicatePlayer = false
  for (const m of matches) {
    const four = [...m.teamA, ...m.teamB]
    if (new Set(four).size !== 4) duplicatePlayer = true
    for (const p of four) if (p in playCount) playCount[p]++
    for (const t of [m.teamA, m.teamB]) {
      const k = pairKey(t[0], t[1])
      partner.set(k, (partner.get(k) ?? 0) + 1)
    }
  }
  const counts = Object.values(playCount)
  const name = (id: string) => participants.find((p) => p.id === id)?.name ?? '?'
  const repeatedPartners = [...partner.entries()]
    .filter(([, v]) => v > 1)
    .map(([k, v]) => {
      const [a, b] = k.split('|')
      return `${name(a)}·${name(b)} ×${v}`
    })
  return {
    playCount,
    balanced: counts.length > 0 && Math.max(...counts) === Math.min(...counts),
    duplicatePlayer,
    repeatedPartners,
  }
}
