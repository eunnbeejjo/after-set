import type { CarOption, EventInfo, Participant } from '../types'

/** 테니스 참석을 누른 사람만 대진·랭킹에 들어간다 */
export const isTennis = (p: Participant) => p.rsvp.tennis === true

/** 참석 응답 4개를 모두 골랐는지 (모두 필수) */
export const rsvpComplete = (p: Participant) =>
  p.rsvp.tennis !== null && p.rsvp.party !== null && p.rsvp.chat !== null && p.rsvp.car !== null

export const CAR_LABEL: Record<CarOption, string> = {
  offer: '차량 제공 가능',
  want: '카풀 원해요',
  none: '따로 갈게요',
}

export const won = (n: number) => `${n.toLocaleString('ko-KR')}원`

/** 2026-12-26 → 2026.12.26 (토) */
export function formatDate(iso: string) {
  const day = '일월화수목금토'[new Date(`${iso}T00:00:00`).getDay()]
  return `${iso.replaceAll('-', '.')} (${day})`
}

/**
 * 테니스 정산: (코트비 + 캔볼) ÷ 전체 인원, 100원 단위 올림.
 * 참석 응답과 상관없이 항상 전원(6명)으로 나눈다.
 */
export function feeSummary(event: EventInfo, participants: Participant[]) {
  const total = event.courtFee + event.ballFee
  const n = participants.length
  const perPerson = n ? Math.ceil(total / n / 100) * 100 : 0
  return { total, n, perPerson }
}

/** 입금 계좌. DB 에는 bank_account 한 칸에 JSON 으로 저장한다 */
export interface BankAccount {
  bank: string
  number: string
  holder: string
}

const EMPTY_BANK: BankAccount = { bank: '', number: '', holder: '' }

export function parseBank(raw: string | null): BankAccount {
  if (!raw) return EMPTY_BANK
  try {
    const v = JSON.parse(raw) as Partial<BankAccount>
    if (v && typeof v === 'object') return { bank: v.bank ?? '', number: v.number ?? '', holder: v.holder ?? '' }
  } catch {
    /* 예전처럼 한 줄로 적은 값이면 통째로 계좌번호 칸에 */
  }
  return { ...EMPTY_BANK, number: raw }
}

export const serializeBank = (b: BankAccount) => (b.bank || b.number || b.holder ? JSON.stringify(b) : '')

/** 복사용: "은행 계좌번호" (예금주는 송금 앱이 알아서 보여주므로 뺀다) */
export const bankCopyText = (b: BankAccount) => [b.bank, b.number].filter(Boolean).join(' ')

/** 영수증 1인 몫: 금액 ÷ 대상자 수, 100원 단위 올림 */
export const shareOf = (amount: number, n: number) => (n ? Math.ceil(amount / n / 100) * 100 : 0)
