import { create } from 'zustand'
import type { RealtimeChannel } from '@supabase/supabase-js'
import type {
  AwardDef,
  AwardTally,
  EventInfo,
  GiftSlot,
  Match,
  MissionDef,
  MissionResult,
  Participant,
  Receipt,
  Rsvp,
  ShareStatus,
} from './types'
import { DEFAULT_AWARDS, DEFAULT_MISSIONS } from './data/defaults'
import { EVENT_SLUG, isConfigured, supabase } from './lib/supabase'
import * as api from './lib/api'
import { ApiError, type EventPatch, type Flag, type ReceiptInput } from './lib/api'
import { generateSchedule } from './lib/schedule'
import { isTennis } from './lib/join'

type Status = 'unconfigured' | 'loading' | 'ready' | 'not_found' | 'error'

interface State {
  status: Status
  loadError: string | null
  /** 실시간 채널 연결 여부 */
  connected: boolean
  toast: string | null

  event: EventInfo | null
  participants: Participant[]
  matches: Match[]
  gifts: GiftSlot[]

  myMissionId: string | null
  missionResults: MissionResult[]
  myVotes: Record<string, string>
  voteProgress: number
  awardTallies: AwardTally[]
  /** 입금 계좌. 입장한 사람에게만 내려온다 */
  bankAccount: string | null
  /** 결제 증빙 목록 (이미지 제외). 입장한 사람에게만 내려온다 */
  receipts: Receipt[]

  missions: MissionDef[]
  awards: AwardDef[]

  userToken: string | null
  adminToken: string | null
  session: { userId: string | null; isAdmin: boolean }
}

interface Actions {
  init: () => Promise<void>
  refreshAll: () => Promise<void>
  refreshPrivate: () => Promise<void>
  showToast: (msg: string | null) => void

  login: (participantId: string, pin: string) => Promise<string | null>
  adminLogin: (pin: string) => Promise<string | null>
  logout: () => Promise<void>

  setScore: (matchId: string, a: number | null, b: number | null) => Promise<boolean>
  castVote: (awardId: string, targetId: string) => Promise<boolean>
  setMyRsvp: (patch: Partial<Rsvp>) => Promise<boolean>

  updateEvent: (patch: EventPatch) => Promise<boolean>
  setPaid: (id: string, paid: boolean) => Promise<boolean>
  setFlag: (flag: Flag, value: boolean) => Promise<boolean>
  updateParticipant: (
    id: string,
    patch: { name?: string; gender?: 'M' | 'F'; look?: number; gift_no?: number | null },
  ) => Promise<boolean>
  resetPin: (id: string) => Promise<boolean>
  setAdminPin: (pin: string) => Promise<boolean>
  resetEvent: () => Promise<boolean>
  autoSchedule: () => Promise<boolean>
  updateMatchPlayers: (matchId: string, slot: 'A0' | 'A1' | 'B0' | 'B1', playerId: string) => Promise<boolean>
  drawGifts: () => Promise<boolean>
  revealGift: (receiverId: string) => Promise<boolean>
  resetGifts: () => Promise<boolean>
  assignMissions: () => Promise<boolean>
  setMissionSuccess: (participantId: string, success: boolean | null) => Promise<boolean>
  addReceipt: (r: ReceiptInput) => Promise<boolean>
  updateReceipt: (id: string, patch: Partial<ReceiptInput>) => Promise<boolean>
  deleteReceipt: (id: string) => Promise<boolean>
  /** included=false 면 대상자에서 뺀다 */
  setReceiptShare: (receiptId: string, participantId: string, included: boolean, status: ShareStatus) => Promise<boolean>
}

/** 화면은 이벤트 로딩이 끝난 뒤에만 렌더링되므로 non-null */
export const useEvent = () => useStore((s) => s.event!)

const tokenKey =(kind: 'user' | 'admin') => `after-set:${EVENT_SLUG}:${kind}`
const saveToken = (kind: 'user' | 'admin', token: string | null) => {
  if (token) localStorage.setItem(tokenKey(kind), token)
  else localStorage.removeItem(tokenKey(kind))
}

let channel: RealtimeChannel | null = null
const timers = new Map<string, ReturnType<typeof setTimeout>>()
/** 실시간 이벤트가 몰려도 테이블별로 한 번만 다시 읽는다 */
const debounce = (key: string, fn: () => void, ms = 150) => {
  clearTimeout(timers.get(key))
  timers.set(key, setTimeout(fn, ms))
}

export const useStore = create<State & Actions>()((set, get) => {
  const eventId = () => get().event!.id

  const refreshEvent = async () => {
    const prev = get().event
    const ev = await api.fetchEvent(eventId())
    set({ event: ev })
    // 비공개 데이터나 공개 플래그가 바뀌었으면 RPC 로 다시 조회
    if (
      !prev ||
      prev.rev !== ev.rev ||
      prev.missionsRevealed !== ev.missionsRevealed ||
      prev.awardsRevealed !== ev.awardsRevealed
    ) {
      await get().refreshPrivate()
    }
  }
  const refreshParticipants = async () => set({ participants: await api.fetchParticipants(eventId()) })
  const refreshMatches = async () => set({ matches: await api.fetchMatches(eventId()) })
  const refreshGifts = async () => set({ gifts: await api.fetchGifts(eventId()) })

  /** 세션 오류가 나면 저장된 토큰이 아직 유효한지 다시 확인한다 */
  const revalidate = async () => {
    const { userToken, adminToken } = get()
    const user = userToken ? await api.checkSession(userToken).catch(() => null) : null
    const adm = adminToken ? await api.checkSession(adminToken).catch(() => null) : null
    const nextUser = user?.participant_id ? userToken : null
    const nextAdmin = adm?.is_admin ? adminToken : null
    saveToken('user', nextUser)
    saveToken('admin', nextAdmin)
    set({
      userToken: nextUser,
      adminToken: nextAdmin,
      session: { userId: user?.participant_id ?? null, isAdmin: !!nextAdmin },
    })
  }

  const fail = async (e: unknown) => {
    const msg = e instanceof Error ? e.message : String(e)
    set({ toast: msg })
    if (e instanceof ApiError && (e.code === 'invalid_session' || e.code === 'not_admin')) await revalidate()
  }

  /** 실패하면 토스트를 띄우고 false 반환 */
  const guard = async (fn: () => Promise<unknown>, after?: () => Promise<unknown>) => {
    try {
      await fn()
      if (after) await after()
      return true
    } catch (e) {
      await fail(e)
      return false
    }
  }

  const adminToken = () => {
    const t = get().adminToken
    if (!t) throw new ApiError('not_admin')
    return t
  }

  /** 참가자·운영자 토큰 중 prefer 쪽을 먼저 */
  const anyToken = (prefer: 'user' | 'admin') => {
    const { userToken, adminToken } = get()
    const t = prefer === 'user' ? (userToken ?? adminToken) : (adminToken ?? userToken)
    if (!t) throw new ApiError('invalid_session')
    return t
  }

  const subscribe = () => {
    if (!supabase || channel) return
    const id = eventId()
    channel = supabase
      .channel(`event-${id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'events', filter: `id=eq.${id}` }, () =>
        debounce('event', () => void refreshEvent().catch(fail)),
      )
      .on('postgres_changes', { event: '*', schema: 'public', table: 'participants', filter: `event_id=eq.${id}` }, () =>
        debounce('participants', () => void refreshParticipants().catch(fail)),
      )
      .on('postgres_changes', { event: '*', schema: 'public', table: 'matches', filter: `event_id=eq.${id}` }, () =>
        debounce('matches', () => void refreshMatches().catch(fail)),
      )
      // 삭제 이벤트는 필터가 적용되지 않으므로 필터 없이 받는다
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'matches' }, () =>
        debounce('matches', () => void refreshMatches().catch(fail)),
      )
      .on('postgres_changes', { event: '*', schema: 'public', table: 'gift_slots', filter: `event_id=eq.${id}` }, () =>
        debounce('gifts', () => void refreshGifts().catch(fail)),
      )
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'gift_slots' }, () =>
        debounce('gifts', () => void refreshGifts().catch(fail)),
      )
      .subscribe((status) => {
        const connected = status === 'SUBSCRIBED'
        const wasConnected = get().connected
        set({ connected })
        // 끊겼다가 다시 연결되면 놓친 변경을 한 번에 따라잡는다
        if (connected && !wasConnected && get().status === 'ready') void get().refreshAll()
      })

    const catchUp = () => {
      if (document.visibilityState === 'visible') void get().refreshAll()
    }
    window.addEventListener('online', catchUp)
    document.addEventListener('visibilitychange', catchUp)
  }

  return {
    status: isConfigured ? 'loading' : 'unconfigured',
    loadError: null,
    connected: false,
    toast: null,
    event: null,
    participants: [],
    matches: [],
    gifts: [],
    myMissionId: null,
    missionResults: [],
    myVotes: {},
    voteProgress: 0,
    awardTallies: [],
    bankAccount: null,
    receipts: [],
    missions: DEFAULT_MISSIONS,
    awards: DEFAULT_AWARDS,
    userToken: localStorage.getItem(tokenKey('user')),
    adminToken: localStorage.getItem(tokenKey('admin')),
    session: { userId: null, isAdmin: false },

    init: async () => {
      if (!isConfigured || get().event) return
      try {
        const ev = await api.fetchEventBySlug(EVENT_SLUG)
        if (!ev) {
          set({ status: 'not_found' })
          return
        }
        set({ event: ev })
        await revalidate()
        await get().refreshAll()
        set({ status: 'ready' })
        subscribe()
        // 참가자로 입장해 있으면 이번 방문을 기록한다 (DB 에서만 조회. 실패해도 무시, 008 전이면 조용히 패스)
        const t = get().userToken
        if (t) void api.touchVisit(t).catch(() => {})
      } catch (e) {
        set({ status: 'error', loadError: e instanceof Error ? e.message : String(e) })
      }
    },

    refreshAll: async () => {
      if (!get().event) return
      try {
        await Promise.all([refreshParticipants(), refreshMatches(), refreshGifts()])
        await refreshEvent()
        await get().refreshPrivate()
      } catch (e) {
        await fail(e)
      }
    },

    refreshPrivate: async () => {
      const { event, userToken, adminToken } = get()
      if (!event) return
      const anyToken = userToken ?? adminToken
      const [myMissionId, myVotes, voteProgress, missionResults, awardTallies, bankAccount, receipts] = await Promise.all([
        userToken ? api.getMyMission(userToken) : Promise.resolve(null),
        userToken ? api.getMyVotes(userToken) : Promise.resolve({}),
        api.getVoteProgress(event.id),
        event.missionsRevealed ? api.getMissionResults(event.id) : Promise.resolve([]),
        event.awardsRevealed ? api.getAwardResults(event.id) : Promise.resolve([]),
        anyToken ? api.getBankAccount(anyToken) : Promise.resolve(null),
        // 영수증 조회가 실패해도(예: 004 마이그레이션 전) 미션·투표 등 나머지는 그대로 불러온다
        anyToken ? api.getReceipts(anyToken).catch(() => get().receipts) : Promise.resolve([]),
      ])
      set({ myMissionId, myVotes, voteProgress, missionResults, awardTallies, bankAccount, receipts })
    },

    showToast: (toast) => set({ toast }),

    login: async (participantId, pin) => {
      try {
        const r = await api.login(eventId(), participantId, pin)
        if ('error' in r) {
          if (r.error === 'wrong_pin') return 'PIN이 맞지 않아요'
          if (r.error === 'locked') return '5번 틀려서 5분간 잠겼어요. 운영자에게 PIN 초기화를 요청하세요.'
          return new ApiError(r.error).message
        }
        saveToken('user', r.token)
        set({ userToken: r.token, session: { ...get().session, userId: participantId } })
        // 로그인도 방문 1회로 센다 (30분 쓰로틀은 서버에서. 실패해도 무시)
        void api.touchVisit(r.token).catch(() => {})
        await Promise.all([refreshParticipants(), get().refreshPrivate()])
        return null
      } catch (e) {
        return e instanceof Error ? e.message : String(e)
      }
    },

    adminLogin: async (pin) => {
      try {
        const r = await api.adminLogin(eventId(), pin)
        if ('error' in r) {
          if (r.error === 'wrong_pin') return 'PIN이 맞지 않아요'
          if (r.error === 'locked') return '5번 틀려서 5분간 잠겼어요.'
          return new ApiError(r.error).message
        }
        saveToken('admin', r.token)
        set({ adminToken: r.token, session: { ...get().session, isAdmin: true } })
        await get().refreshPrivate()
        return null
      } catch (e) {
        return e instanceof Error ? e.message : String(e)
      }
    },

    logout: async () => {
      const { userToken, adminToken } = get()
      await Promise.all([userToken && api.logout(userToken), adminToken && api.logout(adminToken)]).catch(() => {})
      saveToken('user', null)
      saveToken('admin', null)
      set({
        userToken: null,
        adminToken: null,
        session: { userId: null, isAdmin: false },
        myMissionId: null,
        myVotes: {},
        bankAccount: null,
        receipts: [],
      })
    },

    setScore: (matchId, a, b) =>
      guard(() => {
        const t = get().userToken ?? get().adminToken
        if (!t) throw new ApiError('invalid_session')
        return api.setScore(t, matchId, a, b)
      }, refreshMatches),

    castVote: async (awardId, targetId) => {
      const t = get().userToken
      if (!t) {
        await fail(new ApiError('not_participant'))
        return false
      }
      const prev = get().myVotes
      // 낙관적 업데이트: 누르자마자 선택 표시
      set({ myVotes: { ...prev, [awardId]: targetId } })
      try {
        await api.castVote(t, awardId, targetId)
      } catch (e) {
        // 저장에 실패했으면 화면의 선택을 되돌린다
        set({ myVotes: prev })
        await fail(e)
        return false
      }
      await get().refreshPrivate().catch(fail)
      return true
    },

    setMyRsvp: (patch) =>
      guard(() => {
        const t = get().userToken
        if (!t) throw new ApiError('not_participant')
        return api.setMyRsvp(t, patch)
      }, refreshParticipants),

    updateEvent: (patch) => guard(() => api.admin.updateEvent(adminToken(), patch), refreshEvent),
    setFlag: (flag, value) => guard(() => api.admin.setFlag(adminToken(), flag, value), refreshEvent),
    setPaid: (id, paid) => guard(() => api.admin.setPaid(adminToken(), id, paid), refreshParticipants),
    updateParticipant: (id, patch) =>
      guard(() => api.admin.updateParticipant(adminToken(), id, patch), refreshParticipants),
    resetPin: (id) => guard(() => api.admin.resetPin(adminToken(), id), refreshParticipants),
    setAdminPin: (pin) => guard(() => api.admin.setAdminPin(adminToken(), pin), refreshEvent),
    resetEvent: () =>
      guard(
        () => api.admin.resetEvent(adminToken()),
        () => get().refreshAll(),
      ),

    autoSchedule: () =>
      guard(async () => {
        const { participants, event } = get()
        // 테니스 참석을 누른 사람만 대진에 넣는다
        const players = participants.filter(isTennis)
        if (players.length < 4) throw new Error(`테니스 참석자가 ${players.length}명이에요. 4명 이상 필요해요.`)
        const r = generateSchedule(players, event!.rounds)
        if (r.error) throw new Error(r.error)
        await api.admin.replaceSchedule(adminToken(), r.matches)
      }, refreshMatches),

    updateMatchPlayers: (matchId, slot, playerId) =>
      guard(() => {
        const m = get().matches.find((x) => x.id === matchId)!
        // [A0, A1, B0, B1]. 이미 이 경기에 있는 선수를 고르면 두 자리를 맞바꾼다.
        const four = [...m.teamA, ...m.teamB]
        const target = ['A0', 'A1', 'B0', 'B1'].indexOf(slot)
        const existing = four.indexOf(playerId)
        if (existing >= 0) four[existing] = four[target]
        four[target] = playerId
        return api.admin.updateMatchPlayers(adminToken(), matchId, four.slice(0, 2), four.slice(2))
      }, refreshMatches),

    drawGifts: () => guard(() => api.admin.drawGifts(adminToken()), refreshGifts),
    revealGift: (receiverId) => guard(() => api.admin.revealGift(adminToken(), receiverId), refreshGifts),
    resetGifts: () => guard(() => api.admin.resetGifts(adminToken()), refreshGifts),
    assignMissions: () =>
      guard(
        () => api.admin.assignMissions(adminToken(), get().missions.map((m) => m.id)),
        refreshEvent,
      ),
    setMissionSuccess: (participantId, success) =>
      guard(() => api.admin.setMissionSuccess(adminToken(), participantId, success), get().refreshPrivate),
    // 올릴 때는 참가자 토큰(올린 사람으로 기록), 고칠 때는 운영자 토큰이 있으면 우선(권한이 더 넓음)
    addReceipt: (r) => guard(() => api.addReceipt(anyToken('user'), r), get().refreshPrivate),
    updateReceipt: (id, patch) => guard(() => api.updateReceipt(anyToken('admin'), id, patch), get().refreshPrivate),
    deleteReceipt: (id) => guard(() => api.deleteReceipt(anyToken('admin'), id), get().refreshPrivate),
    setReceiptShare: async (receiptId, participantId, included, status) => {
      const prev = get().receipts
      // 낙관적 업데이트: 누르자마자 표시 (참가자 순서 유지)
      const order = get().participants.map((p) => p.id)
      set({
        receipts: prev.map((r) => {
          if (r.id !== receiptId) return r
          const rest = r.shares.filter((x) => x.participantId !== participantId)
          const shares = included ? [...rest, { participantId, status }] : rest
          shares.sort((a, b) => order.indexOf(a.participantId) - order.indexOf(b.participantId))
          return { ...r, shares }
        }),
      })
      const ok = await guard(
        () => api.setReceiptShare(anyToken('admin'), receiptId, participantId, included, status),
        get().refreshPrivate,
      )
      if (!ok) set({ receipts: prev })
      return ok
    },
  }
})
