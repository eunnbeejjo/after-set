import type { AwardDef, MissionDef } from '../types'

// 참가자와 운영자 PIN 은 Supabase(seed.sql)에서 관리한다.

export const DEFAULT_MISSIONS: MissionDef[] = [
  { id: 'm1', title: '칭찬봇', desc: '모든 멤버에게 한 번 이상 칭찬하기' },
  { id: 'm2', title: '철벽 수비', desc: '한 경기에서 로브 3회 성공' },
  { id: 'm3', title: '하이파이브 중독', desc: '모든 멤버와 하이파이브' },
  { id: 'm4', title: '크리스마스 전도사', desc: '"메리 크리스마스" 5회 말하기' },
  { id: 'm5', title: '인간 볼머신', desc: '한 포인트에서 랠리 10회 이상' },
  { id: 'm6', title: '비밀 산타', desc: '몰래 누군가의 음료 챙겨주기' },
]

export const DEFAULT_AWARDS: AwardDef[] = [
  { id: 'a1', title: '코트의 지배자상', desc: '최다승 (기록 기반)', type: 'record' },
  { id: 'a2', title: '황금 파트너상', desc: '함께 치고 싶은 최고의 파트너', type: 'vote' },
  { id: 'a3', title: '테니스 광인상', desc: '오늘 가장 테니스에 진심이었던 사람', type: 'vote' },
  { id: 'a4', title: '베스트 드레서상', desc: '크리스마스 드레스코드 1등', type: 'vote' },
  { id: 'a5', title: '예능 대상', desc: '오늘의 분위기 메이커', type: 'vote' },
  { id: 'a6', title: '좀비 체력상', desc: '끝까지 지치지 않은 체력왕', type: 'vote' },
]
