import { useState } from 'react'
import { useStore } from '../store'
import { AdminGate, Card, CommitInput, Empty } from '../components/ui'
import { useBusy } from '../components/useBusy'
import { PixelAvatar } from '../components/PixelAvatar'

export function Gift() {
  const participants = useStore((s) => s.participants)
  const gifts = useStore((s) => s.gifts) // reveal_order 순으로 정렬되어 있음
  const isAdmin = useStore((s) => s.session.isAdmin)
  const drawGifts = useStore((s) => s.drawGifts)
  const revealGift = useStore((s) => s.revealGift)
  const resetGifts = useStore((s) => s.resetGifts)
  const updateParticipant = useStore((s) => s.updateParticipant)
  const [opening, setOpening] = useState(false)
  const [showGiver, setShowGiver] = useState(false)
  const [busy, run] = useBusy()

  const byId = (id: string) => participants.find((p) => p.id === id)
  const nextSlot = gifts.find((g) => !g.revealed)
  const revealed = gifts.filter((g) => g.revealed)
  const nums = participants.map((p) => p.giftNo)
  const numsOk = nums.every((n) => n !== null) && new Set(nums).size === nums.length

  const open = () => {
    if (!nextSlot || opening) return
    setOpening(true)
    // 애니메이션이 끝날 즈음 서버에 공개 요청 → 실시간으로 모두에게 반영
    setTimeout(() => {
      void revealGift(nextSlot.receiverId).finally(() => setOpening(false))
    }, 1600)
  }

  const next = nextSlot ? byId(nextSlot.receiverId) : null

  return (
    <>
      <Card title="🎁 시크릿 기프트">
        <p className="text-xs text-bark">
          2만원 이내 선물에 번호를 붙여 가져와요. 본인 선물은 절대 뽑히지 않고, 배정은 서버에서 한 번에 확정된 뒤 순서대로 공개됩니다.
        </p>
        <AdminGate label="선물 추첨 관리 (운영자)">
          <div className="admin-box">
            <p className="text-xs">선물 번호</p>
            <div className="grid grid-cols-3 gap-1.5">
              {participants.map((p) => (
                <label key={p.id} className="flex flex-col gap-0.5 text-xs">
                  {p.name}
                  <CommitInput
                    type="number"
                    inputMode="numeric"
                    className="w-full"
                    value={p.giftNo === null ? '' : String(p.giftNo)}
                    disabled={gifts.length > 0}
                    onCommit={(v) => updateParticipant(p.id, { gift_no: v === '' ? null : +v })}
                  />
                </label>
              ))}
            </div>
            {!numsOk && <p className="text-xs text-santa">선물 번호를 모두 다르게 입력해주세요</p>}
            <div className="flex flex-wrap items-center gap-2">
              {gifts.length === 0 ? (
                <button className="btn btn-red" disabled={!numsOk || busy} onClick={() => run(drawGifts)}>
                  🎲 추첨 확정
                </button>
              ) : (
                <button
                  className="btn btn-ghost btn-sm"
                  disabled={busy}
                  onClick={() => confirm('추첨 결과를 지우고 다시 할까요?') && run(resetGifts)}
                >
                  추첨 초기화
                </button>
              )}
              <label className="flex items-center gap-2 text-xs">
                <input type="checkbox" checked={showGiver} onChange={(e) => setShowGiver(e.target.checked)} />
                보낸 사람도 보기
              </label>
            </div>
          </div>
        </AdminGate>
      </Card>

      {gifts.length === 0 && <Empty>아직 추첨 전이에요</Empty>}

      {next && (
        <div className="flex flex-col items-center gap-3 py-4.5">
          <p>
            <b>{next.name}</b> 님의 선물은...?
          </p>
          <PixelAvatar gender={next.gender} look={next.look} size={64} />
          <button
            className={`giftbox ${opening ? 'opening' : ''}`}
            onClick={open}
            disabled={!isAdmin}
            aria-label="선물 상자 열기"
          >
            <span className="lid" />
            <span className="box" />
            <span className="ribbon" />
          </button>
          {isAdmin ? (
            <p className="animate-blink text-xs text-bark">상자를 눌러 열기</p>
          ) : (
            <p className="text-xs text-bark">운영자가 상자를 열 거예요</p>
          )}
        </div>
      )}

      {gifts.length > 0 && !next && <p className="text-center text-xl">🎄 모든 선물 공개 완료! 🎄</p>}

      {revealed.length > 0 && (
        <Card title="공개된 선물">
          <ul className="flex flex-col gap-2">
            {revealed.map((g) => {
              const r = byId(g.receiverId)
              const giver = g.giverId ? byId(g.giverId) : undefined
              if (!r) return null
              return (
                <li key={g.receiverId} className="list-row animate-pop">
                  <PixelAvatar gender={r.gender} look={r.look} size={32} />
                  <span>{r.name}</span>
                  <span className="text-bark">←</span>
                  <span className="ml-auto font-title text-santa">🎁 {giver?.giftNo ?? '?'}번</span>
                  {showGiver && giver && <span className="text-xs text-bark">from {giver.name}</span>}
                </li>
              )
            })}
          </ul>
        </Card>
      )}
    </>
  )
}
