import { useState, type InputHTMLAttributes, type ReactNode } from 'react'
import { useStore } from '../store'
import { PixelAvatar } from './PixelAvatar'
import { useBusy } from './useBusy'

/**
 * 입력 중에는 로컬 상태만 바꾸고, 포커스를 벗어나거나 Enter 를 누를 때 서버에 저장한다.
 * 다른 기기에서 값이 바뀌면 (입력 중이 아닐 때) 따라간다.
 */
export function CommitInput({
  value,
  onCommit,
  ...rest
}: { value: string; onCommit: (v: string) => void } & Omit<
  InputHTMLAttributes<HTMLInputElement>,
  'value' | 'onChange'
>) {
  const [draft, setDraft] = useState<string | null>(null)
  const commit = () => {
    if (draft !== null && draft !== value) onCommit(draft)
    setDraft(null)
  }
  return (
    <input
      {...rest}
      value={draft ?? value}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
    />
  )
}

export function Card({ title, children, right }: { title?: ReactNode; children: ReactNode; right?: ReactNode }) {
  return (
    <section className="card">
      {(title || right) && (
        <header className="flex items-center justify-between gap-2">
          <h2 className="font-title text-[17px]">{title}</h2>
          {right}
        </header>
      )}
      {children}
    </section>
  )
}

export function PlayerChip({ id, size = 28 }: { id: string; size?: number }) {
  const p = useStore((s) => s.participants.find((x) => x.id === id))
  if (!p) return <span>?</span>
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap">
      <PixelAvatar gender={p.gender} look={p.look} size={size} />
      <span>{p.name}</span>
    </span>
  )
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="py-8 text-center text-bark">{children}</p>
}

export function Badge({ children }: { children: ReactNode }) {
  return <span className="bg-ink px-1.5 py-0.5 text-xs text-cream">{children}</span>
}

/** 숫자 PIN 입력 패드 */
export function PinPad({
  length = 4,
  onSubmit,
  error,
}: {
  length?: number
  onSubmit: (pin: string) => void
  error?: string | null
}) {
  const [pin, setPin] = useState('')
  const press = (d: string) => {
    const next = (pin + d).slice(0, length)
    setPin(next)
    if (next.length === length) {
      onSubmit(next)
      setPin('')
    }
  }
  const key = 'btn min-h-14 p-0 text-xl'
  return (
    <div className="flex flex-col items-center gap-2.5">
      <div className="flex gap-2.5">
        {Array.from({ length }, (_, i) => (
          <span key={i} className={`size-[18px] border-3 border-ink ${i < pin.length ? 'bg-santa' : 'bg-white'}`} />
        ))}
      </div>
      {error && <p className="text-santa">{error}</p>}
      <div className="grid grid-cols-[repeat(3,64px)] gap-2">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
          <button key={d} className={key} onClick={() => press(d)}>
            {d}
          </button>
        ))}
        <button className={`${key} btn-ghost`} onClick={() => setPin('')}>
          C
        </button>
        <button className={key} onClick={() => press('0')}>
          0
        </button>
        <button className={`${key} btn-ghost`} onClick={() => setPin(pin.slice(0, -1))}>
          ←
        </button>
      </div>
    </div>
  )
}

/** 운영자 전용 영역. 운영자가 아니면 PIN 입력을 안내한다. */
export function AdminGate({ children, label = '운영자 메뉴' }: { children: ReactNode; label?: string }) {
  const isAdmin = useStore((s) => s.session.isAdmin)
  const adminLogin = useStore((s) => s.adminLogin)
  const [open, setOpen] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [busy, run] = useBusy()
  if (isAdmin) return <>{children}</>
  if (!open)
    return (
      <button className="btn btn-ghost btn-sm self-start" onClick={() => setOpen(true)}>
        🔒 {label}
      </button>
    )
  return (
    <div className="flex flex-col items-center gap-2">
      <p>운영자 PIN {busy && <span className="text-bark">확인 중…</span>}</p>
      <PinPad error={err} onSubmit={(pin) => run(async () => setErr(await adminLogin(pin)))} />
      <button className="btn btn-ghost btn-sm" onClick={() => setOpen(false)}>
        닫기
      </button>
    </div>
  )
}
