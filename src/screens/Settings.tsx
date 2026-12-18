import { useState } from 'react'
import { useEvent, useStore } from '../store'
import { AdminGate, Card, CommitInput } from '../components/ui'
import { useBusy } from '../components/useBusy'
import { PixelAvatar } from '../components/PixelAvatar'
import { LOOKS } from '../components/looks'

export function Settings() {
  return (
    <AdminGate label="운영자 로그인">
      <AdminSettings />
    </AdminGate>
  )
}

function AdminSettings() {
  const event = useEvent()
  const participants = useStore((s) => s.participants)
  const updateEvent = useStore((s) => s.updateEvent)
  const updateParticipant = useStore((s) => s.updateParticipant)
  const resetPin = useStore((s) => s.resetPin)
  const setAdminPin = useStore((s) => s.setAdminPin)
  const resetEvent = useStore((s) => s.resetEvent)
  const [newPin, setNewPin] = useState('')
  const [msg, setMsg] = useState<string | null>(null)
  const [busy, run] = useBusy()

  const field = 'flex flex-col gap-1 text-[13px]'

  return (
    <>
      {!event.adminPinChanged && (
        <p className="border-2 border-dashed border-amber-600 bg-gold-light px-2.5 py-1.5 text-amber-800">
          ⚠ 운영자 PIN이 기본값(0000)이에요. 아래에서 바꿔주세요.
        </p>
      )}

      <Card title="이벤트">
        <label className={field}>
          이벤트 이름
          <CommitInput value={event.title} maxLength={40} onCommit={(v) => v.trim() && updateEvent({ title: v.trim() })} />
        </label>
        <label className={field}>
          날짜
          <input
            type="date"
            value={event.eventDate}
            onChange={(e) => e.target.value && updateEvent({ event_date: e.target.value })}
          />
        </label>
        <p className="text-xs text-bark">
          이벤트 주소(slug): <code>{event.slug}</code>
        </p>
      </Card>

      <Card title="참가자">
        <ul className="flex flex-col gap-2">
          {participants.map((p) => (
            <li key={p.id} className="list-row">
              <button
                title="아바타 바꾸기"
                onClick={() => updateParticipant(p.id, { look: (p.look + 1) % LOOKS.length })}
              >
                <PixelAvatar gender={p.gender} look={p.look} size={40} />
              </button>
              <CommitInput
                className="flex-1"
                maxLength={20}
                value={p.name}
                onCommit={(v) => v.trim() && updateParticipant(p.id, { name: v.trim() })}
              />
              <select
                value={p.gender}
                onChange={(e) => updateParticipant(p.id, { gender: e.target.value as 'M' | 'F' })}
              >
                <option value="M">남</option>
                <option value="F">여</option>
              </select>
              <button
                className="btn btn-ghost btn-sm"
                disabled={!p.hasPin || busy}
                onClick={() => confirm(`${p.name}의 PIN을 초기화할까요?`) && run(() => resetPin(p.id))}
              >
                {p.hasPin ? 'PIN 초기화' : 'PIN 없음'}
              </button>
            </li>
          ))}
        </ul>
        <p className="text-xs text-bark">
          아바타를 누르면 색이 바뀌어요. 성별을 바꾸면 대진을 다시 편성하세요. PIN을 초기화하면 그 사람은 다음 입장 때 새 PIN을 정해요.
        </p>
      </Card>

      <Card title="운영자 PIN 변경">
        <div className="flex items-center gap-2">
          <input
            inputMode="numeric"
            maxLength={4}
            placeholder="새 PIN 4자리"
            value={newPin}
            onChange={(e) => setNewPin(e.target.value.replace(/\D/g, ''))}
          />
          <button
            className="btn btn-sm"
            disabled={newPin.length !== 4 || busy}
            onClick={() =>
              run(async () => {
                if (await setAdminPin(newPin)) {
                  setNewPin('')
                  setMsg('운영자 PIN을 바꿨어요')
                }
              })
            }
          >
            변경
          </button>
        </div>
      </Card>

      <Card title="초기화">
        <p className="text-xs text-bark">
          대진·점수·선물 추첨·미션·투표를 모두 지워요. 참가자와 PIN은 그대로 남아요. 리허설 후 당일 전에 한 번 실행하세요.
        </p>
        <button
          className="btn btn-red self-start"
          disabled={busy}
          onClick={() =>
            confirm('대진·점수·추첨·미션·투표를 모두 지울까요? 되돌릴 수 없어요.') &&
            run(async () => {
              if (await resetEvent()) setMsg('초기화했어요')
            })
          }
        >
          게임 데이터 초기화
        </button>
      </Card>
      {msg && <p className="text-center text-pine">{msg}</p>}
    </>
  )
}
