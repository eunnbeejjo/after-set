/**
 * Supabase 데이터 접근 계층.
 * - 공개 데이터는 테이블에서 직접 읽는다 (쓰기는 RLS 로 막혀 있음).
 * - 모든 변경과 비밀 데이터 조회는 schema.sql 의 RPC 함수를 통한다.
 */
import { supabase } from './supabase'
import type { AwardTally, CarOption, EventInfo, GiftSlot, Match, MissionResult, Participant, Receipt, Rsvp, ShareStatus } from '../types'

const ERRORS: Record<string, string> = {
  invalid_session: '입장 정보가 만료됐어요. 다시 입장해주세요.',
  not_admin: '운영자 권한이 없어요. 운영자 PIN으로 다시 로그인해주세요.',
  schedule_locked: '대진이 확정되어 수정할 수 없어요.',
  bad_player: '참가자 정보가 맞지 않아요.',
  duplicate_player: '한 경기에 같은 선수가 두 번 들어갈 수 없어요.',
  already_drawn: '이미 추첨했어요.',
  bad_gift_no: '선물 번호를 모두 다르게 입력해주세요.',
  gifts_drawn: '추첨 후에는 선물 번호를 바꿀 수 없어요.',
  need_two: '2명 이상 필요해요.',
  missions_revealed: '미션이 이미 공개됐어요.',
  voting_closed: '투표가 열려 있지 않아요.',
  self_vote: '자기 자신에게는 투표할 수 없어요.',
  not_participant: '참가자로 입장해야 투표할 수 있어요.',
  bad_pin: 'PIN은 숫자 4자리예요.',
  not_found: '대상을 찾을 수 없어요.',
  not_paid: '입금 확인 후에 할 수 있어요.',
  participants_name_check: '닉네임은 1~5자예요.',
  receipts_title_check: '항목 이름은 1~40자예요.',
  receipts_memo_check: '메모는 200자까지예요.',
  receipts_image_check: '사진이 너무 커요. 다른 사진으로 해주세요.',
  receipts_amount_check: '금액을 확인해주세요.',
  receipts_bank_account_check: '계좌 정보가 너무 길어요.',
  not_owner: '영수증을 올린 사람이나 운영자만 할 수 있어요.',
  not_share: '이 영수증을 나눠 낼 사람이 아니에요.',
  already_confirmed: '받은 사람이 이미 입금을 확인했어요.',
  bad_status: '입금 상태 값이 올바르지 않아요.',
}

export class ApiError extends Error {
  code: string
  constructor(code: string) {
    super(ERRORS[code] ?? code)
    this.code = code
  }
}

const db = () => {
  if (!supabase) throw new Error('Supabase가 설정되지 않았어요.')
  return supabase
}

function codeOf(message: string): string {
  const known = Object.keys(ERRORS).find((k) => message.includes(k))
  if (known) return known
  if (/fetch|network|Failed to/i.test(message)) return '네트워크 연결을 확인해주세요.'
  return message
}

async function rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await db().rpc(fn, args)
  if (error) throw new ApiError(codeOf(error.message))
  return data as T
}

// ---------- 행 변환 ----------
interface EventRow {
  id: string
  slug: string
  title: string
  event_date: string
  rounds: number
  schedule_locked: boolean
  missions_assigned: boolean
  missions_revealed: boolean
  voting_open: boolean
  awards_revealed: boolean
  admin_pin_changed: boolean
  place: string
  time_text: string
  court_fee: number
  ball_fee: number
  rev: number
}
const toEvent = (r: EventRow): EventInfo => ({
  id: r.id,
  slug: r.slug,
  title: r.title,
  eventDate: r.event_date,
  rounds: r.rounds,
  scheduleLocked: r.schedule_locked,
  missionsAssigned: r.missions_assigned,
  missionsRevealed: r.missions_revealed,
  votingOpen: r.voting_open,
  awardsRevealed: r.awards_revealed,
  adminPinChanged: r.admin_pin_changed,
  place: r.place ?? '',
  timeText: r.time_text ?? '',
  courtFee: r.court_fee ?? 0,
  ballFee: r.ball_fee ?? 0,
  rev: Number(r.rev),
})

interface ParticipantRow {
  id: string
  sort: number
  name: string
  gender: 'M' | 'F'
  look: number
  gift_no: number | null
  has_pin: boolean
  rsvp_tennis: boolean | null
  rsvp_party: boolean | null
  rsvp_chat: boolean | null
  rsvp_car: CarOption | null
  paid: boolean
}
const toParticipant = (r: ParticipantRow): Participant => ({
  id: r.id,
  sort: r.sort,
  name: r.name,
  gender: r.gender,
  look: r.look,
  giftNo: r.gift_no,
  hasPin: r.has_pin,
  rsvp: {
    tennis: r.rsvp_tennis ?? null,
    party: r.rsvp_party ?? null,
    chat: r.rsvp_chat ?? null,
    car: r.rsvp_car ?? null,
  },
  paid: !!r.paid,
})

interface MatchRow {
  id: string
  ord: number
  round: number
  kind: 'mixed' | 'mens'
  team_a: [string, string]
  team_b: [string, string]
  score_a: number | null
  score_b: number | null
}
const toMatch = (r: MatchRow): Match => ({
  id: r.id,
  order: r.ord,
  round: r.round,
  kind: r.kind,
  teamA: r.team_a,
  teamB: r.team_b,
  scoreA: r.score_a,
  scoreB: r.score_b,
})

interface GiftRow {
  receiver_id: string
  reveal_order: number
  revealed: boolean
  giver_id: string | null
}
const toGift = (r: GiftRow): GiftSlot => ({
  receiverId: r.receiver_id,
  revealOrder: r.reveal_order,
  revealed: r.revealed,
  giverId: r.giver_id,
})

async function select<T>(promise: PromiseLike<{ data: T | null; error: { message: string } | null }>): Promise<T> {
  const { data, error } = await promise
  if (error) throw new ApiError(codeOf(error.message))
  return data as T
}

// ---------- 공개 데이터 ----------
export async function fetchEventBySlug(slug: string): Promise<EventInfo | null> {
  const row = await select(db().from('events').select('*').eq('slug', slug).maybeSingle<EventRow>())
  return row ? toEvent(row) : null
}
export async function fetchEvent(id: string): Promise<EventInfo> {
  return toEvent(await select(db().from('events').select('*').eq('id', id).single<EventRow>()))
}
export async function fetchParticipants(eventId: string): Promise<Participant[]> {
  const rows = await select(db().from('participants').select('*').eq('event_id', eventId).order('sort'))
  return (rows as ParticipantRow[]).map(toParticipant)
}
export async function fetchMatches(eventId: string): Promise<Match[]> {
  const rows = await select(db().from('matches').select('*').eq('event_id', eventId).order('ord'))
  return (rows as MatchRow[]).map(toMatch)
}
export async function fetchGifts(eventId: string): Promise<GiftSlot[]> {
  const rows = await select(db().from('gift_slots').select('*').eq('event_id', eventId).order('reveal_order'))
  return (rows as GiftRow[]).map(toGift)
}

// ---------- 입장 / 세션 ----------
type LoginResult = { token: string; status: 'ok' | 'set' } | { error: string; until?: string }

export const login = (eventId: string, participantId: string, pin: string) =>
  rpc<LoginResult>('login', { p_event: eventId, p_participant: participantId, p_pin: pin })
export const adminLogin = (eventId: string, pin: string) =>
  rpc<LoginResult>('admin_login', { p_event: eventId, p_pin: pin })
export const checkSession = (token: string) =>
  rpc<{ event_id: string; participant_id: string | null; is_admin: boolean } | null>('check_session', {
    p_token: token,
  })
export const logout = (token: string) => rpc<void>('logout', { p_token: token })
/** 참가자의 방문 1회 기록 (30분 쓰로틀은 서버에서) */
export const touchVisit = (token: string) => rpc<void>('touch_visit', { p_token: token })

// ---------- 비밀 데이터 ----------
export const getMyMission = (token: string) => rpc<string | null>('get_my_mission', { p_token: token })
export async function getMissionResults(eventId: string): Promise<MissionResult[]> {
  const rows = await rpc<{ participant_id: string; mission_id: string; success: boolean | null }[]>(
    'get_mission_results',
    { p_event: eventId },
  )
  return rows.map((r) => ({ participantId: r.participant_id, missionId: r.mission_id, success: r.success }))
}
export async function getMyVotes(token: string): Promise<Record<string, string>> {
  const rows = await rpc<{ award_id: string; target_id: string }[]>('get_my_votes', { p_token: token })
  return Object.fromEntries(rows.map((r) => [r.award_id, r.target_id]))
}
export const getVoteProgress = (eventId: string) => rpc<number>('get_vote_progress', { p_event: eventId })
export async function getAwardResults(eventId: string): Promise<AwardTally[]> {
  const rows = await rpc<{ award_id: string; target_id: string; votes: number }[]>('get_award_results', {
    p_event: eventId,
  })
  return rows.map((r) => ({ awardId: r.award_id, targetId: r.target_id, votes: r.votes }))
}

// ---------- 참가자 행동 ----------
export const setScore = (token: string, matchId: string, a: number | null, b: number | null) =>
  rpc<void>('set_score', { p_token: token, p_match: matchId, p_a: a, p_b: b })
export const castVote = (token: string, awardId: string, targetId: string) =>
  rpc<void>('cast_vote', { p_token: token, p_award: awardId, p_target: targetId })
export const setMyRsvp = (token: string, patch: Partial<Rsvp>) =>
  rpc<void>('set_my_rsvp', { p_token: token, p_patch: patch })
export const getBankAccount = (token: string) => rpc<string | null>('get_bank_account', { p_token: token })

// ---------- 결제 증빙 ----------
interface ReceiptRow {
  id: string
  title: string
  amount: number
  paid_on: string | null
  memo: string
  has_image: boolean
  updated_at: string
  /** 005 마이그레이션 전이면 없음 */
  shares?: { participant_id: string; status?: ShareStatus; paid?: boolean }[]
  owner_id?: string | null
  bank_account?: string
}
export async function getReceipts(token: string): Promise<Receipt[]> {
  const rows = await rpc<ReceiptRow[]>('get_receipts', { p_token: token })
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    amount: r.amount,
    paidOn: r.paid_on,
    memo: r.memo ?? '',
    hasImage: r.has_image,
    updatedAt: r.updated_at,
    // 007 전 DB 는 paid(boolean) 로 내려온다
    shares: (r.shares ?? []).map((x) => ({
      participantId: x.participant_id,
      status: x.status ?? (x.paid ? 'confirmed' : 'none'),
    })),
    ownerId: r.owner_id ?? null,
    bankAccount: r.bank_account ?? '',
  }))
}
export const getReceiptImage = (token: string, id: string) =>
  rpc<string | null>('get_receipt_image', { p_token: token, p_id: id })

export interface ReceiptInput {
  title: string
  amount: number
  paid_on: string | null
  memo: string
  image: string | null
  bank_account: string
}

// 입장한 사람 누구나 올리고, 올린 사람·운영자가 고친다. 권한은 서버가 확인한다.
export const addReceipt = (t: string, r: ReceiptInput) =>
  rpc<string>('add_receipt', {
    p_token: t,
    p_title: r.title,
    p_amount: r.amount,
    p_paid_on: r.paid_on,
    p_memo: r.memo,
    p_image: r.image,
    p_bank: r.bank_account,
  })
export const updateReceipt = (t: string, id: string, patch: Partial<ReceiptInput>) =>
  rpc<void>('update_receipt', { p_token: t, p_id: id, p_patch: patch })
export const deleteReceipt = (t: string, id: string) => rpc<void>('delete_receipt', { p_token: t, p_id: id })
export const setReceiptShare = (t: string, receiptId: string, participantId: string, included: boolean, status: ShareStatus) =>
  rpc<void>('set_receipt_share', {
    p_token: t,
    p_receipt: receiptId,
    p_participant: participantId,
    p_included: included,
    p_status: status,
  })

// ---------- 운영자 ----------
export type Flag = 'schedule_locked' | 'missions_revealed' | 'voting_open' | 'awards_revealed'

export interface EventPatch {
  title?: string
  event_date?: string
  rounds?: number
  place?: string
  time_text?: string
  court_fee?: number
  ball_fee?: number
  bank_account?: string
}

export const admin = {
  updateEvent: (t: string, patch: EventPatch) =>
    rpc<void>('admin_update_event', { p_token: t, p_patch: patch }),
  setFlag: (t: string, flag: Flag, value: boolean) =>
    rpc<void>('admin_set_flag', { p_token: t, p_flag: flag, p_value: value }),
  updateParticipant: (
    t: string,
    id: string,
    patch: { name?: string; gender?: 'M' | 'F'; look?: number; gift_no?: number | null },
  ) => rpc<void>('admin_update_participant', { p_token: t, p_id: id, p_patch: patch }),
  resetPin: (t: string, id: string) => rpc<void>('admin_reset_pin', { p_token: t, p_id: id }),
  setAdminPin: (t: string, pin: string) => rpc<void>('admin_set_admin_pin', { p_token: t, p_pin: pin }),
  resetEvent: (t: string) => rpc<void>('admin_reset_event', { p_token: t }),
  replaceSchedule: (t: string, matches: Match[]) =>
    rpc<void>('admin_replace_schedule', {
      p_token: t,
      p_matches: matches.map((m) => ({
        ord: m.order,
        round: m.round,
        kind: m.kind,
        team_a: m.teamA,
        team_b: m.teamB,
      })),
    }),
  updateMatchPlayers: (t: string, matchId: string, teamA: string[], teamB: string[]) =>
    rpc<void>('admin_update_match_players', { p_token: t, p_match: matchId, p_team_a: teamA, p_team_b: teamB }),
  drawGifts: (t: string) => rpc<void>('admin_draw_gifts', { p_token: t }),
  revealGift: (t: string, receiverId: string) =>
    rpc<void>('admin_reveal_gift', { p_token: t, p_receiver: receiverId }),
  resetGifts: (t: string) => rpc<void>('admin_reset_gifts', { p_token: t }),
  assignMissions: (t: string, missionIds: string[]) =>
    rpc<void>('admin_assign_missions', { p_token: t, p_mission_ids: missionIds }),
  setMissionSuccess: (t: string, participantId: string, success: boolean | null) =>
    rpc<void>('admin_set_mission_success', { p_token: t, p_participant: participantId, p_success: success }),
  setPaid: (t: string, id: string, paid: boolean) =>
    rpc<void>('admin_set_paid', { p_token: t, p_id: id, p_paid: paid }),
}
