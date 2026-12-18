export type Gender = 'M' | 'F'

export interface Participant {
  id: string
  name: string
  gender: Gender
  /** 아바타 색상 팔레트 인덱스 */
  look: number
  /** PIN 해시 (미설정 시 null) */
  pinHash: string | null
  /** 선물 번호 (포장지에 붙인 번호) */
  giftNo: number | null
}

export type MatchKind = 'mixed' | 'mens'

export interface Match {
  id: string
  /** 1부터 시작하는 경기 순번 */
  order: number
  /** 블록(라운드) 번호: 혼복 2 + 남복 1 = 1 블록 */
  round: number
  kind: MatchKind
  teamA: [string, string]
  teamB: [string, string]
  scoreA: number | null
  scoreB: number | null
}

export interface MissionDef {
  id: string
  title: string
  desc: string
}

export interface MissionAssignment {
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

export interface Vote {
  awardId: string
  voterId: string
  targetId: string
}

export interface Settings {
  eventTitle: string
  eventDate: string
  /** 블록 수 (블록당 3경기) */
  rounds: number
  adminPinHash: string
}
