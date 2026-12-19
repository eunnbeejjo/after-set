import type { CarOption, EventInfo, Participant } from '../types'

/** 테니스 참석을 누른 사람만 대진·랭킹에 들어간다 */
export const isTennis = (p: Participant) => p.rsvp.tennis === true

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
 * 테니스 정산: (코트비 + 캔볼) ÷ 테니스 참석자 수, 100원 단위 올림.
 * 아직 아무도 응답하지 않았으면 전체 인원으로 나눈다.
 */
export function feeSummary(event: EventInfo, participants: Participant[]) {
  const total = event.courtFee + event.ballFee
  const tennis = participants.filter(isTennis).length
  const n = tennis || participants.length
  const perPerson = n ? Math.ceil(total / n / 100) * 100 : 0
  return { total, n, perPerson, byAnswers: tennis > 0 }
}
