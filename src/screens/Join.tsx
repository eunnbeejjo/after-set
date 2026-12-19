import { useState, type ReactNode } from 'react'
import { useEvent, useStore } from '../store'
import { Card } from '../components/ui'
import { useBusy } from '../components/useBusy'
import { bankCopyText, CAR_LABEL, feeSummary, formatDate, parseBank, rsvpComplete, won } from '../lib/join'
import type { CarOption, Rsvp } from '../types'

/** 입금 확인 전 참가자가 보는 화면: 안내 + 응답 + 정산 */
export function Prep() {
  return (
    <>
      <Card title="🎄 입장 준비">
        <p className="text-sm">
          아래 질문에 답하고 테니스 비용을 입금해주세요. 운영자가 입금을 확인하면 대진·랭킹·선물·미션·시상 메뉴가 모두
          열려요!
        </p>
        <p className="animate-blink text-sm text-santa">⏳ 입금 확인 대기 중</p>
      </Card>
      <EventInfoCard />
      <RsvpCard />
      <FeeCard />
    </>
  )
}

/**
 * 입금 확인 후 홈 화면: 평소엔 접어두고 필요할 때 펼쳐서 응답 수정.
 * 필수 응답을 다 고르기 전에는 접을 수 없게 계속 펼쳐 둔다.
 */
export function JoinSummary() {
  const [open, setOpen] = useState(false)
  const me = useStore((s) => s.participants.find((p) => p.id === s.session.userId))
  if (!me) return null
  const r = me.rsvp
  const incomplete = !rsvpComplete(me)
  const shown = open || incomplete
  const yn = (v: boolean | null) =>
    v === null ? <span className="text-bark">?</span> : v ? <b className="text-pine">✔</b> : <b className="text-santa">✕</b>
  return (
    <>
      <button
        className={`flex items-center justify-between gap-2 border-3 border-ink px-3 py-2 text-left text-[13px] shadow-px ${
          incomplete ? 'bg-gold-light' : 'bg-cream-2'
        }`}
        onClick={() => !incomplete && setOpen(!open)}
        aria-expanded={shown}
      >
        <span>
          📋 🎾{yn(r.tennis)} 🍻{yn(r.party)} 💬{yn(r.chat)} 🚗{r.car ? CAR_LABEL[r.car] : '?'}
        </span>
        <span className={`shrink-0 ${incomplete ? 'text-santa' : 'text-bark'}`}>
          {incomplete ? '응답을 모두 골라주세요' : shown ? '접기 ▲' : '일정·정산·수정 ▼'}
        </span>
      </button>
      {shown && (
        <>
          <EventInfoCard />
          <RsvpCard />
          <FeeCard />
        </>
      )}
    </>
  )
}

function EventInfoCard() {
  const event = useEvent()
  const row = 'flex gap-2 text-sm'
  return (
    <Card title="📅 일정">
      <p className={row}>
        <span className="w-10 shrink-0 text-bark">날짜</span>
        {formatDate(event.eventDate)}
      </p>
      {event.timeText && (
        <p className={row}>
          <span className="w-10 shrink-0 text-bark">시간</span>
          {event.timeText}
        </p>
      )}
      {event.place && (
        <p className={row}>
          <span className="w-10 shrink-0 text-bark">장소</span>
          {event.place}
        </p>
      )}
    </Card>
  )
}

function FeeCard() {
  const event = useEvent()
  const participants = useStore((s) => s.participants)
  const bank = parseBank(useStore((s) => s.bankAccount))
  const copyText = bankCopyText(bank)
  const me = useStore((s) => s.participants.find((p) => p.id === s.session.userId))
  const [copied, setCopied] = useState<'ok' | 'fail' | null>(null)
  const fee = feeSummary(event, participants)
  const line = 'flex justify-between text-sm'

  const copy = async () => {
    if (!copyText) return
    setCopied((await copyToClipboard(copyText)) ? 'ok' : 'fail')
    setTimeout(() => setCopied(null), 2000)
  }

  return (
    <Card
      title="💰 테니스 정산"
      right={me && (me.paid ? <span className="text-pine">✔ 입금 확인</span> : <span className="text-santa">입금 전</span>)}
    >
      <p className={line}>
        <span className="text-bark">코트비</span>
        {won(event.courtFee)}
      </p>
      <p className={line}>
        <span className="text-bark">캔볼</span>
        {won(event.ballFee)}
      </p>
      <p className={`${line} border-t-2 border-dotted border-cream-2 pt-1.5`}>
        <span className="text-bark">합계</span>
        {won(fee.total)}
      </p>
      <p className="flex items-baseline justify-between">
        <span className="text-sm text-bark">
          인당 ({fee.n}명{fee.byAnswers ? '' : ', 전원 기준'})
        </span>
        <b className="font-title text-xl text-santa">{won(fee.perPerson)}</b>
      </p>
      {copyText ? (
        <div className="flex items-center gap-2 border-2 border-ink bg-cream-2 p-2">
          <span className="flex flex-1 flex-col text-sm break-all">
            <span className="select-all">{copyText}</span>
            {bank.holder && <span className="text-xs text-bark">예금주 {bank.holder}</span>}
          </span>
          <button className="btn btn-sm" onClick={copy}>
            {copied === 'ok' ? '복사됨!' : '복사'}
          </button>
        </div>
      ) : (
        <p className="text-xs text-bark">입금 계좌는 운영자가 곧 등록해요.</p>
      )}
      {copied === 'fail' && <p className="text-xs text-santa">복사가 막혀 있어요. 계좌번호를 길게 눌러 복사해주세요.</p>}
    </Card>
  )
}

function RsvpCard() {
  const me = useStore((s) => s.participants.find((p) => p.id === s.session.userId))
  const locked = useEvent().scheduleLocked
  const setMyRsvp = useStore((s) => s.setMyRsvp)
  const [busy, run] = useBusy()
  if (!me) return null
  const r = me.rsvp
  const save = (patch: Partial<Rsvp>) => run(() => setMyRsvp(patch))

  return (
    <Card title="🙋 참석 응답" right={<span className="text-xs text-bark">언제든 바꿀 수 있어요</span>}>
      <Question missing={r.tennis === null} label="🎾 테니스 참석" hint={locked ? '대진이 확정되어 바꿀 수 없어요' : '참석을 눌러야 대진에 들어가요'}>
        <Choice on={r.tennis === true} disabled={busy || locked} onClick={() => save({ tennis: true })}>
          참석
        </Choice>
        <Choice on={r.tennis === false} disabled={busy || locked} onClick={() => save({ tennis: false })}>
          불참
        </Choice>
      </Question>
      <Question missing={r.party === null} label="🍻 애프터파티 참석">
        <Choice on={r.party === true} disabled={busy} onClick={() => save({ party: true })}>
          참석
        </Choice>
        <Choice on={r.party === false} disabled={busy} onClick={() => save({ party: false })}>
          불참
        </Choice>
      </Question>
      <Question missing={r.chat === null} label="💬 단톡방 입장" hint="사진 공유용">
        <Choice on={r.chat === true} disabled={busy} onClick={() => save({ chat: true })}>
          들어갈게요
        </Choice>
        <Choice on={r.chat === false} disabled={busy} onClick={() => save({ chat: false })}>
          괜찮아요
        </Choice>
      </Question>
      <Question missing={r.car === null} label="🚗 이동">
        {(Object.keys(CAR_LABEL) as CarOption[]).map((c) => (
          <Choice key={c} on={r.car === c} disabled={busy} onClick={() => save({ car: c })}>
            {CAR_LABEL[c]}
          </Choice>
        ))}
      </Question>
    </Card>
  )
}

function Question({
  label,
  hint,
  missing,
  children,
}: {
  label: string
  hint?: string
  /** 아직 안 고른 필수 항목이면 표시 */
  missing?: boolean
  children: ReactNode
}) {
  return (
    <div className="flex flex-col gap-1.5 border-b-2 border-dotted border-cream-2 pb-2.5 last:border-b-0 last:pb-0">
      <p className="text-sm">
        {label} {missing && <b className="text-xs text-santa">필수</b>}{' '}
        {hint && <span className="text-xs text-bark">· {hint}</span>}
      </p>
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  )
}

function Choice({
  on,
  disabled,
  onClick,
  children,
}: {
  on: boolean
  disabled?: boolean
  onClick: () => void
  children: ReactNode
}) {
  return (
    <button className={`btn btn-sm ${on ? 'btn-red' : 'btn-ghost'}`} disabled={disabled} onClick={onClick}>
      {on && '✔ '}
      {children}
    </button>
  )
}

/**
 * 클립보드 복사. navigator.clipboard 는 https·localhost 에서만 되고 일부 인앱 브라우저(카톡 등)는 막으므로
 * 실패하면 숨긴 textarea + execCommand('copy') 로 한 번 더 시도한다.
 */
async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    /* 아래 방식으로 재시도 */
  }
  const ta = document.createElement('textarea')
  ta.value = text
  ta.setAttribute('readonly', '')
  ta.style.position = 'fixed'
  ta.style.top = '0'
  ta.style.opacity = '0'
  document.body.appendChild(ta)
  ta.select()
  ta.setSelectionRange(0, text.length) // iOS
  let ok: boolean
  try {
    ok = document.execCommand('copy')
  } catch {
    ok = false
  }
  document.body.removeChild(ta)
  return ok
}
