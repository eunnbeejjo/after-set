export type Gender = 'M' | 'F'

export interface Participant {
  id: string
  sort: number
  name: string
  gender: Gender
  /** 아바타 색상 팔레트 인덱스 */
  look: number
  /** 선물 번호 (포장지에 붙인 번호) */
  giftNo: number | null
  hasPin: boolean
}

export type MatchKind = 'mixed' | 'mens'

export interface Match {
  id: string
  /** 1부터 시작하는 경기 순번 */
  order: number
  /** 라운드 번호: 6인 기준 혼복 2 + 남복 1 = 1 라운드 */
  round: number
  kind: MatchKind
  teamA: [string, string]
  teamB: [string, string]
  scoreA: number | null
  scoreB: number | null
}

export interface EventInfo {
  id: string
  slug: string
  title: string
  eventDate: string
  rounds: number
  scheduleLocked: boolean
  missionsAssigned: boolean
  missionsRevealed: boolean
  votingOpen: boolean
  awardsRevealed: boolean
  adminPinChanged: boolean
  rev: number
}

export interface GiftSlot {
  receiverId: string
  revealOrder: number
  revealed: boolean
  /** 공개 전에는 null */
  giverId: string | null
}

export interface MissionDef {
  id: string
  title: string
  desc: string
}

export interface MissionResult {
  participantId: string
  missionId: string
  success: boolean | null
}

export interface AwardDef {
  id: string
  title: string
  desc: string
  /** record: 기록 기반, vote: 익명 투표 */
  type: 'record' | 'vote'
}

export interface AwardTally {
  awardId: string
  targetId: string
  votes: number
}
