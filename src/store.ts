import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type {
  AwardDef,
  Match,
  MissionAssignment,
  MissionDef,
  Participant,
  Settings,
  Vote,
} from './types'
import {
  DEFAULT_ADMIN_PIN_HASH,
  DEFAULT_AWARDS,
  DEFAULT_MISSIONS,
  DEFAULT_PARTICIPANTS,
} from './data/defaults'
import { derangement, hashPin, shuffle } from './lib/random'
import { generateSchedule } from './lib/schedule'

export interface GiftAssignment {
  receiverId: string
  /** 받는 선물을 가져온 사람 */
  giverId: string
  revealed: boolean
}

interface Session {
  userId: string | null
  isAdmin: boolean
}

interface State {
  settings: Settings
  participants: Participant[]
  matches: Match[]
  scheduleLocked: boolean

  gifts: GiftAssignment[]
  /** 공개 순서 (receiverId 목록) */
  giftOrder: string[]

  missions: MissionDef[]
  missionAssignments: MissionAssignment[]
  missionsRevealed: boolean

  awards: AwardDef[]
  votes: Vote[]
  votingOpen: boolean
  awardsRevealed: boolean

  session: Session
}

interface Actions {
  // 세션
  login: (userId: string, pin: string) => 'ok' | 'wrong' | 'set'
  adminLogin: (pin: string) => boolean
  logout: () => void
  // 설정
  updateSettings: (patch: Partial<Settings>) => void
  setAdminPin: (pin: string) => void
  updateParticipant: (id: string, patch: Partial<Participant>) => void
  resetPin: (id: string) => void
  // 대진
  autoSchedule: () => string | null
  updateMatchPlayers: (matchId: string, slot: 'A0' | 'A1' | 'B0' | 'B1', playerId: string) => void
  setLocked: (locked: boolean) => void
  setScore: (matchId: string, scoreA: number | null, scoreB: number | null) => void
  // 선물
  drawGifts: () => void
  revealNextGift: () => void
  revealGift: (receiverId: string) => void
  resetGifts: () => void
  // 미션
  assignMissions: () => void
  setMissionSuccess: (participantId: string, success: boolean | null) => void
  setMissionsRevealed: (v: boolean) => void
  // 시상
  castVote: (awardId: string, targetId: string) => void
  setVotingOpen: (v: boolean) => void
  setAwardsRevealed: (v: boolean) => void
  // 전체
  importData: (json: string) => boolean
  resetAll: () => void
}

const initialState = (): State => ({
  settings: {
    eventTitle: '테니스 크리스마스 송년회',
    eventDate: '2026-12-26',
    rounds: 4,
    adminPinHash: DEFAULT_ADMIN_PIN_HASH,
  },
  participants: DEFAULT_PARTICIPANTS,
  matches: [],
  scheduleLocked: false,
  gifts: [],
  giftOrder: [],
  missions: DEFAULT_MISSIONS,
  missionAssignments: [],
  missionsRevealed: false,
  awards: DEFAULT_AWARDS,
  votes: [],
  votingOpen: false,
  awardsRevealed: false,
  session: { userId: null, isAdmin: false },
})

export const useStore = create<State & Actions>()(
  persist(
    (set, get) => ({
      ...initialState(),

      login: (userId, pin) => {
        const p = get().participants.find((x) => x.id === userId)
        if (!p) return 'wrong'
        const h = hashPin(pin)
        if (p.pinHash === null) {
          set((s) => ({
            participants: s.participants.map((x) => (x.id === userId ? { ...x, pinHash: h } : x)),
            session: { userId, isAdmin: false },
          }))
          return 'set'
        }
        if (p.pinHash !== h) return 'wrong'
        set({ session: { userId, isAdmin: false } })
        return 'ok'
      },
      adminLogin: (pin) => {
        if (hashPin(pin) !== get().settings.adminPinHash) return false
        set((s) => ({ session: { ...s.session, isAdmin: true } }))
        return true
      },
      logout: () => set({ session: { userId: null, isAdmin: false } }),

      updateSettings: (patch) => set((s) => ({ settings: { ...s.settings, ...patch } })),
      setAdminPin: (pin) =>
        set((s) => ({ settings: { ...s.settings, adminPinHash: hashPin(pin) } })),
      updateParticipant: (id, patch) =>
        set((s) => ({
          participants: s.participants.map((p) => (p.id === id ? { ...p, ...patch } : p)),
        })),
      resetPin: (id) =>
        set((s) => ({
          participants: s.participants.map((p) => (p.id === id ? { ...p, pinHash: null } : p)),
        })),

      autoSchedule: () => {
        const { participants, settings } = get()
        const r = generateSchedule(participants, settings.rounds)
        if (r.error) return r.error
        set({ matches: r.matches, scheduleLocked: false })
        return null
      },
      updateMatchPlayers: (matchId, slot, playerId) =>
        set((s) => ({
          matches: s.matches.map((m) => {
            if (m.id !== matchId) return m
            const teamA: [string, string] = [...m.teamA]
            const teamB: [string, string] = [...m.teamB]
            if (slot === 'A0') teamA[0] = playerId
            if (slot === 'A1') teamA[1] = playerId
            if (slot === 'B0') teamB[0] = playerId
            if (slot === 'B1') teamB[1] = playerId
            return { ...m, teamA, teamB }
          }),
        })),
      setLocked: (locked) => set({ scheduleLocked: locked }),
      setScore: (matchId, scoreA, scoreB) =>
        set((s) => ({
          matches: s.matches.map((m) => (m.id === matchId ? { ...m, scoreA, scoreB } : m)),
        })),

      // 전체 배정을 한 번에 확정한 뒤 순차 공개 → 본인 선물 제외 + 중복 당첨 방지
      drawGifts: () => {
        const ids = get().participants.map((p) => p.id)
        const d = derangement(ids)
        set({
          gifts: ids.map((receiverId) => ({ receiverId, giverId: d[receiverId], revealed: false })),
          giftOrder: shuffle(ids),
        })
      },
      revealNextGift: () => {
        const { giftOrder, gifts } = get()
        const next = giftOrder.find((id) => !gifts.find((g) => g.receiverId === id)?.revealed)
        if (next) get().revealGift(next)
      },
      revealGift: (receiverId) =>
        set((s) => ({
          gifts: s.gifts.map((g) => (g.receiverId === receiverId ? { ...g, revealed: true } : g)),
        })),
      resetGifts: () => set({ gifts: [], giftOrder: [] }),

      assignMissions: () => {
        const { participants, missions } = get()
        const pool = shuffle(missions)
        set({
          missionAssignments: participants.map((p, i) => ({
            participantId: p.id,
            missionId: pool[i % pool.length].id,
            success: null,
          })),
          missionsRevealed: false,
        })
      },
      setMissionSuccess: (participantId, success) =>
        set((s) => ({
          missionAssignments: s.missionAssignments.map((a) =>
            a.participantId === participantId ? { ...a, success } : a,
          ),
        })),
      setMissionsRevealed: (v) => set({ missionsRevealed: v }),

      castVote: (awardId, targetId) => {
        const voterId = get().session.userId
        if (!voterId || voterId === targetId || !get().votingOpen) return
        set((s) => ({
          votes: [
            ...s.votes.filter((v) => !(v.awardId === awardId && v.voterId === voterId)),
            { awardId, voterId, targetId },
          ],
        }))
      },
      setVotingOpen: (v) => set({ votingOpen: v }),
      setAwardsRevealed: (v) => set({ awardsRevealed: v }),

      importData: (json) => {
        try {
          const data = JSON.parse(json)
          if (!data || !Array.isArray(data.participants)) return false
          set({ ...initialState(), ...data, session: get().session })
          return true
        } catch {
          return false
        }
      },
      resetAll: () => set({ ...initialState() }),
    }),
    {
      name: 'after-set',
      version: 1,
      // 세션은 탭 단위로만 유지 (폰을 돌려 쓸 때 다음 사람이 이전 로그인을 이어받지 않도록)
      partialize: (s) => {
        const rest: Partial<State & Actions> = { ...s }
        delete rest.session
        return rest
      },
    },
  ),
)

export function exportData(): string {
  const data = Object.fromEntries(
    Object.entries(useStore.getState()).filter(([k, v]) => k !== 'session' && typeof v !== 'function'),
  )
  return JSON.stringify(data, null, 2)
}

export const useParticipant = (id: string | null) =>
  useStore((s) => s.participants.find((p) => p.id === id) ?? null)
