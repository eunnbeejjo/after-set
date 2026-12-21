import { useState } from 'react'
import { useEvent, useStore } from '../store'
import { AdminGate, Card, CommitInput } from '../components/ui'
import { useBusy } from '../components/useBusy'
import { PixelAvatar } from '../components/PixelAvatar'
import { LOOKS } from '../components/looks'
import { CAR_LABEL, feeSummary, parseBank, serializeBank, won, type BankAccount } from '../lib/join'
import type { Participant } from '../types'
import { ConfirmNotice, ReceiptsButton } from './Receipts'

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
  const receiptCount = useStore((s) => s.receipts.length)
  const bank = parseBank(useStore((s) => s.bankAccount))
  const saveBank = (patch: Partial<BankAccount>) =>
    updateEvent({ bank_account: serializeBank({ ...bank, ...patch }) })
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
        <label className={field}>
          시간
          <CommitInput
            value={event.timeText}
            maxLength={40}
            placeholder="14:00 ~ 17:00"
            onCommit={(v) => updateEvent({ time_text: v.trim() })}
          />
        </label>
        <label className={field}>
          장소
          <CommitInput
            value={event.place}
            maxLength={60}
            placeholder="용인플렉스테니스장"
            onCommit={(v) => updateEvent({ place: v.trim() })}
          />
        </label>
        <div className="grid grid-cols-2 gap-2">
          <label className={field}>
            코트비 (원)
            <CommitInput
              inputMode="numeric"
              value={String(event.courtFee)}
              onCommit={(v) => updateEvent({ court_fee: toWon(v) })}
            />
          </label>
          <label className={field}>
            캔볼 (원)
            <CommitInput
              inputMode="numeric"
              value={String(event.ballFee)}
              onCommit={(v) => updateEvent({ ball_fee: toWon(v) })}
            />
          </label>
        </div>
        <fieldset className="flex flex-col gap-1 text-[13px]">
          <legend>입금 계좌 (입장한 사람에게만 보여요)</legend>
          <div className="grid grid-cols-[2fr_3fr] gap-2">
            <CommitInput
              value={bank.bank}
              maxLength={20}
              placeholder="은행"
              aria-label="은행"
              onCommit={(v) => saveBank({ bank: v.trim() })}
            />
            <CommitInput
              value={bank.number}
              maxLength={30}
              inputMode="numeric"
              placeholder="계좌번호"
              aria-label="계좌번호"
              onCommit={(v) => saveBank({ number: v.trim() })}
            />
          </div>
          <CommitInput
            value={bank.holder}
            maxLength={20}
            placeholder="예금주"
            aria-label="예금주"
            onCommit={(v) => saveBank({ holder: v.trim() })}
          />
          <span className="text-xs text-bark">참가자가 복사 버튼을 누르면 "은행 계좌번호"만 복사돼요.</span>
        </fieldset>
        <p className="text-xs text-bark">
          이벤트 주소(slug): <code>{event.slug}</code>
        </p>
      </Card>

      <Attendance />

      <ConfirmNotice />

      <Card title="🧾 결제 증빙">
        <p className="text-xs text-bark">
          참가자 누구나 결제한 영수증과 받을 계좌를 올릴 수 있어요. 각자 "입금했어요"를 누르면 올린 사람이 통장을 보고 확인해요. 운영자는 모든 영수증을 고칠 수 있어요.
        </p>
        <ReceiptsButton className="btn self-start">
          영수증 관리 ({receiptCount}장)
        </ReceiptsButton>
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
                className="min-w-0 flex-1"
                maxLength={5}
                placeholder="최대 5자"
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
          닉네임은 최대 5자예요. 아바타를 누르면 색이 바뀌어요. 성별을 바꾸면 대진을 다시 편성하세요. PIN을 초기화하면 그 사람은 다음 입장 때 새 PIN을 정해요.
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

const toWon = (v: string) => Math.max(0, Number(v.replace(/\D/g, '')) || 0)

const yn = (v: boolean | null) =>
  v === null ? <span className="text-bark">?</span> : v ? <b className="text-pine">✔</b> : <b className="text-santa">✕</b>

/** 참석 응답 + 입금 확인 현황 */
function Attendance() {
  const event = useEvent()
  const participants = useStore((s) => s.participants)
  const setPaid = useStore((s) => s.setPaid)
  const [busy, run] = useBusy()
  const fee = feeSummary(event, participants)
  const paid = participants.filter((p) => p.paid).length
  const count = (f: (p: Participant) => boolean) => participants.filter(f).length
  const cell = 'border-b-2 border-dotted border-cream-2 px-1 py-1.5 text-center'

  return (
    <Card title="참석·입금 현황" right={<span className="text-sm">입금 {paid}/{participants.length}</span>}>
      <p className="text-xs text-bark">
        인당 {won(fee.perPerson)} · 테니스 {count((p) => p.rsvp.tennis === true)} · 파티{' '}
        {count((p) => p.rsvp.party === true)} · 단톡 {count((p) => p.rsvp.chat === true)} · 차량 제공{' '}
        {count((p) => p.rsvp.car === 'offer')} · 카풀 희망 {count((p) => p.rsvp.car === 'want')}
      </p>
      <table className="w-full border-collapse text-[13px]">
        <thead>
          <tr className="text-xs text-bark">
            {['이름', '🎾', '🍻', '💬', '🚗', '입금'].map((h) => (
              <th key={h} className={cell}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {participants.map((p) => (
            <tr key={p.id}>
              <td className={`${cell} text-left!`}>
                <span className="flex items-center gap-1">
                  <PixelAvatar gender={p.gender} look={p.look} size={20} />
                  {p.name}
                </span>
              </td>
              <td className={cell}>{yn(p.rsvp.tennis)}</td>
              <td className={cell}>{yn(p.rsvp.party)}</td>
              <td className={cell}>{yn(p.rsvp.chat)}</td>
              <td className={`${cell} text-[11px]`}>{p.rsvp.car ? CAR_LABEL[p.rsvp.car] : '?'}</td>
              <td className={cell}>
                <button
                  className={`btn btn-sm min-h-8! px-2! ${p.paid ? '' : 'btn-ghost'}`}
                  disabled={busy}
                  onClick={() =>
                    (p.paid ? confirm(`${p.name}의 입금 확인을 취소할까요? 다시 입장 준비 화면만 보여요.`) : true) &&
                    run(() => setPaid(p.id, !p.paid))
                  }
                >
                  {p.paid ? '✔ 확인' : '확인'}
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="text-xs text-bark">
        입금을 확인하면 그 사람 폰에서 바로 모든 메뉴가 열려요. ?는 아직 응답 안 함.
      </p>
    </Card>
  )
}
