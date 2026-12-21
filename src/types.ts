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
  rsvp: Rsvp
  /** 운영자가 입금을 확인했는지. false 면 입장 준비 화면만 보인다. */
  paid: boolean
}

/** offer: 차량 제공 가능, want: 카풀 원함, none: 따로 이동 */
export type CarOption = 'offer' | 'want' | 'none'

/** 참가 응답. null = 아직 응답 안 함 */
export interface Rsvp {
  /** true 인 사람만 자동 대진에 들어간다 */
  tennis: boolean | null
  party: boolean | null
  /** 단톡방 입장 (사진 공유) */
  chat: boolean | null
  car: CarOption | null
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
  place: string
  timeText: string
  courtFee: number
  ballFee: number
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

/** 결제 증빙(영수증). 이미지는 따로 불러온다 */
export interface Receipt {
  id: string
  title: string
  amount: number
  /** YYYY-MM-DD, 없으면 null */
  paidOn: string | null
  memo: string
  hasImage: boolean
  /** 이미지 캐시 키로 쓴다 */
  updatedAt: string
  /** 나눠 낼 사람(대상자)과 입금 여부. 참가자 순서대로 */
  shares: ReceiptShare[]
  /** 올린 사람(결제한 사람). 운영자가 올렸으면 null */
  ownerId: string | null
  /** 받을 계좌 (BankAccount JSON). 비어 있으면 모임 계좌로 */
  bankAccount: string
}

/** none: 아직 / sent: 본인이 입금했다고 표시(확인 대기) / confirmed: 받은 사람이 확인 */
export type ShareStatus = 'none' | 'sent' | 'confirmed'

export interface ReceiptShare {
  participantId: string
  status: ShareStatus
}
