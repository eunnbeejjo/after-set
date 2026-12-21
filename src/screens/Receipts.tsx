import { useEffect, useRef, useState, type ChangeEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useEvent, useStore } from '../store'
import { Card, CommitInput, PlayerChip } from '../components/ui'
import { useBusy } from '../components/useBusy'
import { bankCopyText, feeSummary, formatDate, parseBank, serializeBank, shareOf, won, type BankAccount } from '../lib/join'
import { copyToClipboard } from '../lib/clipboard'
import { PixelAvatar } from '../components/PixelAvatar'
import { compressImage } from '../lib/image'
import * as api from '../lib/api'
import { EVENT_SLUG } from '../lib/supabase'
import type { Receipt, ReceiptShare, ShareStatus } from '../types'

/**
 * 결제 증빙 페이지를 여는 버튼. 페이지는 body 로 포털해서 헤더·탭바 위에 띄운다
 * (main 이 z-index 쌓임 맥락을 만들기 때문).
 */
export function ReceiptsButton({ className = 'btn btn-ghost btn-sm', children }: { className?: string; children?: ReactNode }) {
  const [open, setOpen] = useState(false)
  const count = useStore((s) => s.receipts.length)
  return (
    <>
      <button className={className} onClick={() => setOpen(true)}>
        {children ?? `🧾 결제 증빙 보기${count ? ` (${count})` : ''}`}
      </button>
      {open && createPortal(<ReceiptsPage onClose={() => setOpen(false)} />, document.body)}
    </>
  )
}

function ReceiptsPage({ onClose }: { onClose: () => void }) {
  const receipts = useStore((s) => s.receipts)
  const loggedIn = useStore((s) => !!(s.userToken ?? s.adminToken))
  const [viewing, setViewing] = useState<string | null>(null)

  useEffect(() => {
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = prev
      window.removeEventListener('keydown', onKey)
    }
  }, [onClose])

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-cream" role="dialog" aria-modal="true" aria-label="결제 증빙">
      <div className="mx-auto min-h-full max-w-[480px]">
        <header className="sticky top-0 z-10 flex items-center gap-2 border-b-3 border-santa-dark bg-santa px-3.5 py-3 text-cream shadow-[0_3px_0_var(--color-gold)]">
          <button className="border-2 border-cream bg-santa-dark px-2 py-1 text-sm" onClick={onClose}>
            ← 돌아가기
          </button>
          <h1 className="font-title text-lg [text-shadow:2px_2px_0_var(--color-santa-dark)]">🧾 결제 증빙</h1>
        </header>

        <main className="flex flex-col gap-3.5 p-3.5 pb-[max(14px,env(safe-area-inset-bottom))]">
          {!loggedIn ? (
            <Card>
              <p className="text-sm">캐릭터를 골라 입장하면 영수증을 보고 올릴 수 있어요.</p>
            </Card>
          ) : (
            <>
              <ConfirmNotice />
              <Summary receipts={receipts} />
              <AddReceipt />
              {receipts.length === 0 && (
                <Card>
                  <p className="py-6 text-center text-bark">
                    아직 올라온 영수증이 없어요. 모임에서 결제한 게 있으면 위에서 올려주세요.
                  </p>
                </Card>
              )}
              {receipts.map((r) => (
                <ReceiptItem key={r.id} receipt={r} onView={() => setViewing(r.id)} />
              ))}
            </>
          )}
        </main>
      </div>

      {viewing && (
        <Lightbox receipt={receipts.find((r) => r.id === viewing) ?? null} onClose={() => setViewing(null)} />
      )}
    </div>
  )
}

/** 영수증 합계 vs 정산 금액, 그리고 걷은 돈 */
function Summary({ receipts }: { receipts: Receipt[] }) {
  const event = useEvent()
  const participants = useStore((s) => s.participants)
  const me = useStore((s) => s.session.userId)
  const fee = feeSummary(event, participants)
  const due = useMyDue()
  const spent = receipts.reduce((sum, r) => sum + r.amount, 0)
  const paidCount = participants.filter((p) => p.paid).length
  const collected = paidCount * fee.perPerson
  const line = 'flex justify-between text-sm'

  return (
    <Card title="💰 한눈에 보기">
      <p className={line}>
        <span className="text-bark">영수증 합계 ({receipts.length}장)</span>
        <b>{won(spent)}</b>
      </p>
      <p className={line}>
        <span className="text-bark">테니스 정산 (코트비 + 캔볼)</span>
        {won(fee.total)}
      </p>
      <p className={`${line} border-t-2 border-dotted border-cream-2 pt-1.5`}>
        <span className="text-bark">
          테니스비 걷은 돈 ({paidCount}/{participants.length}명 × {won(fee.perPerson)})
        </span>
        <b className="text-pine">{won(collected)}</b>
      </p>
      {me && due.unsent > 0 && (
        <p className="border-2 border-dashed border-santa bg-gold-light px-2 py-1.5 text-sm">
          내가 낼 몫 <b className="text-santa">{won(due.total)}</b>{' '}
          <span className="text-xs text-bark">
            ({due.items.filter((d) => d.status === 'none').map((d) => d.receipt.title).join(', ')})
          </span>
        </p>
      )}
    </Card>
  )
}

// ---------- 권한 · 계좌 ----------

/** 이 영수증을 고칠 수 있는지 (운영자 또는 올린 사람). 서버도 같은 규칙으로 확인한다 */
function useCanEdit(r: Receipt) {
  return useStore((s) => s.session.isAdmin || (!!s.session.userId && r.ownerId === s.session.userId))
}

const hasBank = (b: BankAccount) => !!(b.bank || b.number || b.holder)

/** 영수증에 적힌 계좌. 비어 있으면 모임 계좌로 */
function useReceiptBank(r: Receipt): BankAccount {
  const eventBank = useStore((s) => s.bankAccount)
  const own = parseBank(r.bankAccount)
  return hasBank(own) ? own : parseBank(eventBank)
}

function BankBox({ bank }: { bank: BankAccount }) {
  const [copied, setCopied] = useState<'ok' | 'fail' | null>(null)
  const text = bankCopyText(bank)
  if (!text) return <p className="text-xs text-bark">받을 계좌가 아직 없어요. 올린 사람에게 물어봐주세요.</p>
  const copy = async () => {
    setCopied((await copyToClipboard(text)) ? 'ok' : 'fail')
    setTimeout(() => setCopied(null), 2000)
  }
  return (
    <>
      <div className="flex items-center gap-2 border-2 border-ink bg-cream p-2">
        <span className="flex flex-1 flex-col text-sm break-all">
          <span className="select-all">{text}</span>
          {bank.holder && <span className="text-xs text-bark">예금주 {bank.holder}</span>}
        </span>
        <button className="btn btn-sm" onClick={copy}>
          {copied === 'ok' ? '복사됨!' : '복사'}
        </button>
      </div>
      {copied === 'fail' && <p className="text-xs text-santa">복사가 막혀 있어요. 계좌번호를 길게 눌러 복사해주세요.</p>}
    </>
  )
}

// ---------- 미입금 안내 ----------

/** 내가 대상자인데 아직 받은 사람이 확인하지 않은 영수증과 내 몫 (내가 올린 영수증은 제외) */
function useMyDue() {
  const me = useStore((s) => s.session.userId)
  const receipts = useStore((s) => s.receipts)
  const items = me
    ? receipts.flatMap((r) => {
        const mine = r.shares.find((x) => x.participantId === me)
        if (r.ownerId === me || !mine || mine.status === 'confirmed') return []
        return [{ receipt: r, amount: shareOf(r.amount, r.shares.length), status: mine.status }]
      })
    : []
  const unsent = items.filter((d) => d.status === 'none')
  return { items, total: unsent.reduce((sum, d) => sum + d.amount, 0), unsent: unsent.length }
}

/**
 * 아직 낼 돈이 있는 참가자에게 홈·입장 준비 화면 위쪽에 띄운다.
 * "입금했어요"를 누르면 확인 대기로 바뀌고, 받은 사람이 확인하면 사라진다.
 */
export function DueNotice() {
  const due = useMyDue()
  if (!due.items.length) return null
  const waitingOnly = due.unsent === 0
  return (
    <section
      className={`flex flex-col gap-2.5 border-3 p-3.5 shadow-px-lg ${
        waitingOnly ? 'border-ink bg-cream-2' : 'border-santa bg-gold-light'
      }`}
    >
      <h2
        className={`flex items-baseline justify-between gap-2 font-title text-[17px] ${waitingOnly ? '' : 'text-santa'}`}
      >
        {waitingOnly ? '⏳ 입금 확인 대기 중' : '💸 입금이 필요해요'}
        {due.unsent > 1 && <span className="text-base">합계 {won(due.total)}</span>}
      </h2>
      {due.items.map((d) => (
        <DueItem key={d.receipt.id} receipt={d.receipt} amount={d.amount} sent={d.status === 'sent'} />
      ))}
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs text-bark">
          {waitingOnly ? '받은 사람이 확인하면 이 안내는 사라져요.' : '입금한 뒤 "입금했어요"를 눌러주세요.'}
        </span>
        <ReceiptsButton className="btn btn-ghost btn-sm shrink-0">🧾 영수증 보기</ReceiptsButton>
      </div>
    </section>
  )
}

function DueItem({ receipt: r, amount, sent }: { receipt: Receipt; amount: number; sent: boolean }) {
  const me = useStore((s) => s.session.userId)
  const owner = useStore((s) => s.participants.find((p) => p.id === r.ownerId))
  const setReceiptShare = useStore((s) => s.setReceiptShare)
  const bank = useReceiptBank(r)
  const [busy, run] = useBusy()
  const to = owner ? ` · ${owner.name}에게` : ''
  return (
    <div className="flex flex-col gap-1.5 border-t-2 border-dotted border-santa/40 pt-2">
      <p className="flex items-baseline justify-between gap-2 text-sm">
        <span className="min-w-0">
          <b>{r.title}</b>{' '}
          <span className="text-xs text-bark">
            ({won(r.amount)} ÷ {r.shares.length}명{to})
          </span>
        </span>
        <b className={`shrink-0 font-title text-xl ${sent ? 'text-bark' : 'text-santa'}`}>{won(amount)}</b>
      </p>
      {sent ? (
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm">⏳ {owner ? `${owner.name}의` : '운영자'} 확인을 기다리는 중</span>
          <button
            className="btn btn-ghost btn-sm"
            disabled={busy || !me}
            onClick={() => me && confirm('입금했어요 표시를 취소할까요?') && run(() => setReceiptShare(r.id, me, true, 'none'))}
          >
            취소
          </button>
        </div>
      ) : (
        <>
          <BankBox bank={bank} />
          <button
            className="btn btn-red btn-sm self-end"
            disabled={busy || !me}
            onClick={() =>
              me && confirm(`${r.title} ${won(amount)} 입금했어요?`) && run(() => setReceiptShare(r.id, me, true, 'sent'))
            }
          >
            ✔ 입금했어요
          </button>
        </>
      )}
    </div>
  )
}

/** 내가 확인해야 할 입금: 내가 올린 영수증(운영자는 운영자가 올린 영수증)에서 "입금했어요"를 누른 사람들 */
function usePendingConfirms() {
  const me = useStore((s) => s.session.userId)
  const isAdmin = useStore((s) => s.session.isAdmin)
  const receipts = useStore((s) => s.receipts)
  return receipts.flatMap((r) => {
    const mineToConfirm = (me && r.ownerId === me) || (isAdmin && r.ownerId === null)
    if (!mineToConfirm) return []
    const amount = shareOf(r.amount, r.shares.length)
    return r.shares.filter((x) => x.status === 'sent').map((x) => ({ receipt: r, participantId: x.participantId, amount }))
  })
}

/** 받은 사람에게: "입금했어요"를 누른 사람을 바로 확인하거나 못 받았다고 되돌린다 */
export function ConfirmNotice() {
  const pending = usePendingConfirms()
  const participants = useStore((s) => s.participants)
  const setReceiptShare = useStore((s) => s.setReceiptShare)
  const [busy, run] = useBusy()
  if (!pending.length) return null
  return (
    <section className="flex flex-col gap-2 border-3 border-pine bg-pine-light p-3.5 shadow-px-lg">
      <h2 className="font-title text-[17px] text-pine-dark">💰 입금 확인해주세요 ({pending.length})</h2>
      <p className="text-xs text-bark">통장에 들어왔는지 보고 확인을 눌러주세요.</p>
      <ul className="flex flex-col gap-1.5">
        {pending.map(({ receipt: r, participantId, amount }) => {
          const p = participants.find((q) => q.id === participantId)
          if (!p) return null
          return (
            <li key={`${r.id}:${p.id}`} className="flex items-center gap-2 border-2 border-ink bg-cream p-1.5 text-sm">
              <PixelAvatar gender={p.gender} look={p.look} size={24} />
              <span className="min-w-0 flex-1">
                <b>{p.name}</b> <span className="text-xs text-bark">{r.title}</span>
                <br />
                {won(amount)}
              </span>
              <button
                className="btn btn-sm"
                disabled={busy}
                onClick={() => run(() => setReceiptShare(r.id, p.id, true, 'confirmed'))}
              >
                확인
              </button>
              <button
                className="btn btn-ghost btn-sm px-2!"
                disabled={busy}
                onClick={() =>
                  confirm(`${p.name}의 ${r.title} 입금을 못 받았나요? 다시 "입금 전"으로 돌려요.`) &&
                  run(() => setReceiptShare(r.id, p.id, true, 'none'))
                }
              >
                못 받음
              </button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

// ---------- 이미지 ----------

/** 같은 영수증 이미지를 여러 번 받지 않도록 메모리에 담아둔다 (수정되면 updatedAt 이 바뀌어 새로 받음) */
const imageCache = new Map<string, Promise<string | null>>()

function useReceiptImage(r: Receipt | null): { src: string | null; loading: boolean } {
  const token = useStore((s) => s.userToken ?? s.adminToken)
  const key = r && r.hasImage ? `${r.id}:${r.updatedAt}` : null
  const [state, setState] = useState<{ key: string | null; src: string | null }>({ key: null, src: null })

  useEffect(() => {
    if (!key || !token || !r) return
    let alive = true
    let p = imageCache.get(key)
    if (!p) {
      p = api.getReceiptImage(token, r.id).catch((e) => {
        imageCache.delete(key)
        throw e
      })
      imageCache.set(key, p)
    }
    p.then(
      (src) => alive && setState({ key, src }),
      () => alive && setState({ key, src: null }),
    )
    return () => {
      alive = false
    }
  }, [key, token, r])

  if (!key) return { src: null, loading: false }
  return state.key === key ? { src: state.src, loading: false } : { src: null, loading: true }
}

function Thumb({ receipt, onClick }: { receipt: Receipt; onClick: () => void }) {
  const { src, loading } = useReceiptImage(receipt)
  const box = 'flex size-24 shrink-0 items-center justify-center border-3 border-ink bg-cream-2 text-xs text-bark'
  if (!receipt.hasImage) return <span className={box}>사진 없음</span>
  if (loading || !src) return <span className={`${box} ${loading ? 'animate-blink' : ''}`}>{loading ? '불러오는 중' : '사진 오류'}</span>
  return (
    <button className="size-24 shrink-0 border-3 border-ink bg-white shadow-px-sm" onClick={onClick} title="크게 보기">
      <img src={src} alt={`${receipt.title} 영수증`} className="size-full object-cover" />
    </button>
  )
}

function Lightbox({ receipt, onClose }: { receipt: Receipt | null; onClose: () => void }) {
  const { src, loading } = useReceiptImage(receipt)
  const [zoom, setZoom] = useState(false)
  if (!receipt) return null
  return (
    <div className="fixed inset-0 z-60 flex flex-col bg-ink/95 text-cream" role="dialog" aria-modal="true">
      <div className="flex items-center justify-between gap-2 px-3.5 py-3">
        <span className="truncate text-sm">
          {receipt.title} · {won(receipt.amount)}
        </span>
        <div className="flex shrink-0 gap-2">
          {src && (
            <a className="btn btn-sm" href={src} download={`영수증-${receipt.title}.jpg`}>
              저장
            </a>
          )}
          <button className="btn btn-sm btn-red" onClick={onClose}>
            닫기
          </button>
        </div>
      </div>
      <div className={`min-h-0 flex-1 ${zoom ? 'overflow-auto' : 'flex items-center justify-center overflow-hidden'}`}>
        {loading && <p className="animate-blink p-6 text-center">불러오는 중…</p>}
        {src && (
          <img
            src={src}
            alt={`${receipt.title} 영수증`}
            className={zoom ? 'max-w-none cursor-zoom-out' : 'max-h-full max-w-full cursor-zoom-in object-contain'}
            onClick={() => setZoom(!zoom)}
          />
        )}
      </div>
      <p className="px-3.5 pt-1 pb-[max(10px,env(safe-area-inset-bottom))] text-center text-xs opacity-75">
        사진을 누르면 {zoom ? '화면에 맞춰요' : '원래 크기로 크게 봐요'}
      </p>
    </div>
  )
}

// ---------- 목록 ----------

function ReceiptItem({ receipt: r, onView }: { receipt: Receipt; onView: () => void }) {
  const [editing, setEditing] = useState(false)
  const canEdit = useCanEdit(r)
  const bank = useReceiptBank(r)
  return (
    <section className="card">
      <div className="flex gap-3">
        <Thumb receipt={r} onClick={onView} />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h2 className="font-title text-[17px] break-all">{r.title}</h2>
          <b className="font-title text-xl text-santa">{won(r.amount)}</b>
          {r.paidOn && <span className="text-xs text-bark">결제일 {formatDate(r.paidOn)}</span>}
          {r.memo && <p className="text-sm break-all whitespace-pre-wrap">{r.memo}</p>}
          <span className="flex items-center gap-1 text-xs text-bark">
            올린 사람 {r.ownerId ? <PlayerChip id={r.ownerId} size={18} /> : '운영자'}
          </span>
        </div>
      </div>
      <BankBox bank={bank} />
      <Shares receipt={r} canEdit={canEdit} />
      {canEdit && (
        <>
          <button className="btn btn-ghost btn-sm self-end" onClick={() => setEditing(!editing)}>
            {editing ? '수정 닫기 ▲' : '✏️ 수정 ▼'}
          </button>
          {editing && <EditReceipt receipt={r} />}
        </>
      )}
    </section>
  )
}

function EditReceipt({ receipt: r }: { receipt: Receipt }) {
  const updateReceipt = useStore((s) => s.updateReceipt)
  const deleteReceipt = useStore((s) => s.deleteReceipt)
  const [busy, run] = useBusy()
  const [err, setErr] = useState<string | null>(null)
  const field = 'flex flex-col gap-1 text-[13px]'
  const bank = parseBank(r.bankAccount)
  const saveBank = (patch: Partial<BankAccount>) =>
    run(() => updateReceipt(r.id, { bank_account: serializeBank({ ...bank, ...patch }) }))

  const replaceImage = (file: File) =>
    run(async () => {
      setErr(null)
      try {
        await updateReceipt(r.id, { image: await compressImage(file) })
      } catch (e) {
        setErr(e instanceof Error ? e.message : String(e))
      }
    })

  return (
    <div className="admin-box">
      <label className={field}>
        항목
        <CommitInput
          value={r.title}
          maxLength={40}
          onCommit={(v) => v.trim() && run(() => updateReceipt(r.id, { title: v.trim() }))}
        />
      </label>
      <div className="grid grid-cols-2 gap-2">
        <label className={field}>
          금액 (원)
          <CommitInput
            inputMode="numeric"
            value={String(r.amount)}
            onCommit={(v) => run(() => updateReceipt(r.id, { amount: toWon(v) }))}
          />
        </label>
        <label className={field}>
          결제일
          <input
            type="date"
            value={r.paidOn ?? ''}
            onChange={(e) => run(() => updateReceipt(r.id, { paid_on: e.target.value || null }))}
          />
        </label>
      </div>
      <label className={field}>
        메모
        <CommitInput
          value={r.memo}
          maxLength={200}
          placeholder="예: 3시간 × 2면, 카드 결제"
          onCommit={(v) => run(() => updateReceipt(r.id, { memo: v.trim() }))}
        />
      </label>
      <fieldset className={field}>
        <legend>받을 계좌</legend>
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
        <span className="text-xs text-bark">비워두면 모임 계좌가 보여요.</span>
      </fieldset>
      <ShareTargets receipt={r} />
      <div className="flex flex-wrap gap-2">
        <FilePick disabled={busy} onPick={replaceImage}>
          📷 {r.hasImage ? '사진 바꾸기' : '사진 올리기'}
        </FilePick>
        {r.hasImage && (
          <button
            className="btn btn-ghost btn-sm"
            disabled={busy}
            onClick={() => confirm('사진만 지울까요?') && run(() => updateReceipt(r.id, { image: null }))}
          >
            사진 지우기
          </button>
        )}
        <button
          className="btn btn-red btn-sm ml-auto"
          disabled={busy}
          onClick={() => confirm(`"${r.title}" 영수증을 지울까요? 되돌릴 수 없어요.`) && run(() => deleteReceipt(r.id))}
        >
          삭제
        </button>
      </div>
      {busy && <p className="animate-blink text-xs text-bark">저장 중…</p>}
      {err && <p className="text-xs text-santa">{err}</p>}
    </div>
  )
}

// ---------- 입금자 확인 ----------

const STATUS_STYLE: Record<ShareStatus, string> = {
  none: 'border-ink bg-cream-2',
  sent: 'border-gold bg-gold-light',
  confirmed: 'border-pine bg-pine-light',
}
const STATUS_MARK: Record<ShareStatus, ReactNode> = {
  none: <span className="text-bark">…</span>,
  sent: <span title="확인 대기">⏳</span>,
  confirmed: <b className="text-pine">✔</b>,
}

/**
 * 대상자별 입금 현황. 각자 자기 이름을 눌러 "입금했어요"를 표시하고,
 * 올린 사람·운영자는 누구의 이름이든 눌러 입금 확인을 켜고 끈다.
 */
function Shares({ receipt: r, canEdit }: { receipt: Receipt; canEdit: boolean }) {
  const participants = useStore((s) => s.participants)
  const me = useStore((s) => s.session.userId)
  const setReceiptShare = useStore((s) => s.setReceiptShare)
  const n = r.shares.length
  const each = shareOf(r.amount, n)
  const paid = r.shares.filter((x) => x.status === 'confirmed').length
  const waiting = r.shares.filter((x) => x.status === 'sent').length
  const done = n > 0 && paid === n
  const imIn = r.shares.some((x) => x.participantId === me)

  /**
   * 올린 사람·운영자: 확인 안 됨 → 확인, 확인됨 → 되돌리기.
   * 본인: 아직 → 입금했어요(확인 대기), 확인 대기 → 취소. 확인된 뒤에는 못 바꾼다.
   */
  const tap = (x: ReceiptShare, name: string) => {
    if (canEdit) {
      if (x.status !== 'confirmed') return void setReceiptShare(r.id, x.participantId, true, 'confirmed')
      if (confirm(`${name}의 입금 확인을 취소할까요?`)) void setReceiptShare(r.id, x.participantId, true, 'none')
      return
    }
    if (x.status === 'none') {
      if (confirm(`${r.title} ${won(each)} 입금했어요?`)) void setReceiptShare(r.id, x.participantId, true, 'sent')
    } else if (x.status === 'sent') {
      if (confirm('입금했어요 표시를 취소할까요?')) void setReceiptShare(r.id, x.participantId, true, 'none')
    }
  }

  return (
    <div className="flex flex-col gap-1.5 border-t-2 border-dotted border-cream-2 pt-2">
      <p className="flex items-baseline justify-between gap-2 text-sm">
        <span>
          👥 입금 확인{' '}
          <b className={done ? 'text-pine' : 'text-santa'}>
            {paid}/{n}
          </b>
          {done && ' 완료!'}
          {waiting > 0 && <span className="text-xs text-bark"> · 확인 대기 {waiting}</span>}
        </span>
        {n > 0 && <span className="text-xs text-bark">1인 {won(each)}</span>}
      </p>
      {n === 0 ? (
        <p className="text-xs text-bark">나눠 낼 사람이 없어요.{canEdit && ' 수정에서 골라주세요.'}</p>
      ) : (
        <div className="grid grid-cols-3 gap-1.5">
          {r.shares.map((x) => {
            const p = participants.find((q) => q.id === x.participantId)
            if (!p) return null
            const mine = p.id === me
            const cls = `flex items-center gap-1 border-2 px-1 py-1 text-left text-xs ${STATUS_STYLE[x.status]} ${
              mine ? 'outline-2 outline-gold' : ''
            }`
            const body = (
              <>
                <PixelAvatar gender={p.gender} look={p.look} size={20} />
                <span className="min-w-0 flex-1 truncate">{p.name}</span>
                {STATUS_MARK[x.status]}
              </>
            )
            const clickable = canEdit || (mine && x.status !== 'confirmed')
            return clickable ? (
              <button
                key={p.id}
                className={cls}
                title={
                  canEdit
                    ? x.status === 'confirmed'
                      ? '입금 확인 취소'
                      : '입금 확인'
                    : x.status === 'sent'
                      ? '입금했어요 취소'
                      : '입금했어요'
                }
                onClick={() => tap(x, p.name)}
              >
                {body}
              </button>
            ) : (
              <span key={p.id} className={cls}>
                {body}
              </span>
            )
          })}
        </div>
      )}
      {n > 0 && (canEdit || imIn) && (
        <p className="text-xs text-bark">
          {canEdit
            ? '⏳ 는 "입금했어요"를 누른 사람이에요. 통장을 보고 이름을 눌러 ✔ 확인해주세요.'
            : '입금했으면 내 이름을 눌러주세요. ⏳ 확인 대기 → 받은 사람이 확인하면 ✔'}
        </p>
      )}
    </div>
  )
}

/** 수정 패널: 이 영수증을 나눠 낼 사람 고르기 */
function ShareTargets({ receipt: r }: { receipt: Receipt }) {
  const participants = useStore((s) => s.participants)
  const setReceiptShare = useStore((s) => s.setReceiptShare)
  return (
    <fieldset className="flex flex-col gap-1 text-[13px]">
      <legend>나눌 사람 ({r.shares.length}명)</legend>
      <div className="flex flex-wrap gap-1.5">
        {participants.map((p) => {
          const share = r.shares.find((x) => x.participantId === p.id)
          return (
            <button
              key={p.id}
              className={`btn btn-sm ${share ? '' : 'btn-ghost'}`}
              onClick={() =>
                share
                  ? (share.status === 'none' || p.id === r.ownerId || confirm(`${p.name}은 이미 입금했다고 했어요. 대상에서 뺄까요?`)) &&
                    void setReceiptShare(r.id, p.id, false, 'none')
                  : void setReceiptShare(r.id, p.id, true, p.id === r.ownerId ? 'confirmed' : 'none')
              }
            >
              {share ? '✔ ' : ''}
              {p.name}
            </button>
          )
        })}
      </div>
      <span className="text-xs text-bark">애프터파티처럼 일부만 낸 영수증은 여기서 대상자를 골라주세요.</span>
    </fieldset>
  )
}

// ---------- 올리기 (누구나) ----------

const PRESETS = ['코트비', '캔볼', '애프터파티']
const today = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** 내가 마지막으로 적은 계좌를 이 기기에 기억해 다음에 채워 준다 */
const MY_BANK_KEY = `after-set:${EVENT_SLUG}:my-bank`
const loadMyBank = (): BankAccount => parseBank(localStorage.getItem(MY_BANK_KEY))

function AddReceipt() {
  const addReceipt = useStore((s) => s.addReceipt)
  const [open, setOpen] = useState(false)
  const [title, setTitle] = useState('')
  const [amount, setAmount] = useState('')
  const [paidOn, setPaidOn] = useState(today)
  const [memo, setMemo] = useState('')
  const [bank, setBank] = useState<BankAccount>(loadMyBank)
  const [image, setImage] = useState<string | null>(null)
  const [compressing, setCompressing] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [busy, run] = useBusy()
  const field = 'flex flex-col gap-1 text-[13px]'

  if (!open)
    return (
      <button className="btn btn-red" onClick={() => setOpen(true)}>
        ＋ 내가 결제한 영수증 올리기
      </button>
    )

  const pick = async (file: File) => {
    setErr(null)
    setCompressing(true)
    try {
      setImage(await compressImage(file))
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e))
    } finally {
      setCompressing(false)
    }
  }

  const reset = () => {
    setTitle('')
    setAmount('')
    setPaidOn(today())
    setMemo('')
    setImage(null)
    setErr(null)
    setOpen(false)
  }

  const save = () =>
    run(async () => {
      if (!title.trim()) return setErr('항목 이름을 적어주세요.')
      const cleanBank = { bank: bank.bank.trim(), number: bank.number.trim(), holder: bank.holder.trim() }
      const ok = await addReceipt({
        title: title.trim(),
        amount: toWon(amount),
        paid_on: paidOn || null,
        memo: memo.trim(),
        image,
        bank_account: serializeBank(cleanBank),
      })
      if (ok) {
        if (hasBank(cleanBank)) localStorage.setItem(MY_BANK_KEY, serializeBank(cleanBank))
        reset()
      }
    })

  const setBankField = (k: keyof BankAccount) => (e: ChangeEvent<HTMLInputElement>) =>
    setBank({ ...bank, [k]: e.target.value })

  return (
    <Card title="＋ 영수증 올리기">
      <p className="text-xs text-bark">
        모임을 위해 결제한 영수증을 올리면 1인 몫과 내 계좌가 모두에게 보여요. 처음엔 전원이 나눠 내는 것으로 잡히고,
        올린 뒤 "수정"에서 나눌 사람을 바꿀 수 있어요. 누가 입금했는지는 각자 체크하고, 올린 사람이 확인해요.
      </p>
      <div className="flex items-center gap-3">
        {image ? (
          <img src={image} alt="미리보기" className="size-24 shrink-0 border-3 border-ink object-cover" />
        ) : (
          <span className="flex size-24 shrink-0 items-center justify-center border-3 border-dashed border-ink bg-cream-2 text-xs text-bark">
            {compressing ? <span className="animate-blink">줄이는 중…</span> : '사진'}
          </span>
        )}
        <div className="flex flex-col gap-2">
          <FilePick disabled={compressing || busy} onPick={pick}>
            📷 {image ? '다른 사진' : '사진 고르기'}
          </FilePick>
          <span className="text-xs text-bark">글씨가 보이게 찍어주세요. 올릴 때 자동으로 줄여요.</span>
        </div>
      </div>
      <label className={field}>
        항목
        <input value={title} maxLength={40} placeholder="예: 애프터파티" onChange={(e) => setTitle(e.target.value)} />
      </label>
      <div className="flex flex-wrap gap-1.5">
        {PRESETS.map((p) => (
          <button key={p} className={`btn btn-sm ${title === p ? '' : 'btn-ghost'}`} onClick={() => setTitle(p)}>
            {p}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <label className={field}>
          금액 (원)
          <input inputMode="numeric" value={amount} placeholder="90000" onChange={(e) => setAmount(e.target.value)} />
        </label>
        <label className={field}>
          결제일
          <input type="date" value={paidOn} onChange={(e) => setPaidOn(e.target.value)} />
        </label>
      </div>
      <label className={field}>
        메모 (선택)
        <input value={memo} maxLength={200} placeholder="예: 3시간 × 2면, 카드 결제" onChange={(e) => setMemo(e.target.value)} />
      </label>
      <fieldset className={field}>
        <legend>입금받을 내 계좌</legend>
        <div className="grid grid-cols-[2fr_3fr] gap-2">
          <input value={bank.bank} maxLength={20} placeholder="은행" aria-label="은행" onChange={setBankField('bank')} />
          <input
            value={bank.number}
            maxLength={30}
            inputMode="numeric"
            placeholder="계좌번호"
            aria-label="계좌번호"
            onChange={setBankField('number')}
          />
        </div>
        <input value={bank.holder} maxLength={20} placeholder="예금주" aria-label="예금주" onChange={setBankField('holder')} />
        <span className="text-xs text-bark">이 폰에 기억해서 다음에 자동으로 채워요. 비워두면 모임 계좌가 보여요.</span>
      </fieldset>
      {err && <p className="text-sm text-santa">{err}</p>}
      <div className="flex gap-2">
        <button className="btn btn-ghost flex-1" disabled={busy} onClick={reset}>
          취소
        </button>
        <button className="btn btn-red flex-2" disabled={busy || compressing} onClick={save}>
          {busy ? '올리는 중…' : '올리기'}
        </button>
      </div>
    </Card>
  )
}

/** 숨긴 파일 입력. 폰에서는 카메라·앨범 중에서 고를 수 있다 */
function FilePick({ onPick, disabled, children }: { onPick: (f: File) => void; disabled?: boolean; children: ReactNode }) {
  const ref = useRef<HTMLInputElement>(null)
  return (
    <>
      <button className="btn btn-sm" disabled={disabled} onClick={() => ref.current?.click()}>
        {children}
      </button>
      <input
        ref={ref}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0]
          e.target.value = '' // 같은 사진을 다시 골라도 onChange 가 오게
          if (f) onPick(f)
        }}
      />
    </>
  )
}

const toWon = (v: string) => Math.max(0, Math.min(2_000_000_000, Number(v.replace(/\D/g, '')) || 0))
