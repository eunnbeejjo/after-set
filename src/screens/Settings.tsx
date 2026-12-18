import { useRef, useState } from 'react'
import { exportData, useStore } from '../store'
import { AdminGate, Card } from '../components/ui'
import { PixelAvatar } from '../components/PixelAvatar'
import { LOOKS } from '../components/looks'
import { DEFAULT_ADMIN_PIN_HASH } from '../data/defaults'

export function Settings() {
  return (
    <AdminGate label="운영자 로그인">
      <AdminSettings />
    </AdminGate>
  )
}

function AdminSettings() {
  const settings = useStore((s) => s.settings)
  const participants = useStore((s) => s.participants)
  const updateSettings = useStore((s) => s.updateSettings)
  const updateParticipant = useStore((s) => s.updateParticipant)
  const resetPin = useStore((s) => s.resetPin)
  const setAdminPin = useStore((s) => s.setAdminPin)
  const importData = useStore((s) => s.importData)
  const resetAll = useStore((s) => s.resetAll)
  const [newPin, setNewPin] = useState('')
  const [msg, setMsg] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  const download = () => {
    const blob = new Blob([exportData()], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `after-set-backup-${new Date().toISOString().slice(0, 16).replace(':', '')}.json`
    a.click()
    URL.revokeObjectURL(a.href)
  }

  const field = 'flex flex-col gap-1 text-[13px]'

  return (
    <>
      {settings.adminPinHash === DEFAULT_ADMIN_PIN_HASH && (
        <p className="border-2 border-dashed border-amber-600 bg-gold-light px-2.5 py-1.5 text-amber-800">
          ⚠ 운영자 PIN이 기본값(0000)이에요. 아래에서 바꿔주세요.
        </p>
      )}

      <Card title="이벤트">
        <label className={field}>
          이벤트 이름
          <input value={settings.eventTitle} onChange={(e) => updateSettings({ eventTitle: e.target.value })} />
        </label>
        <label className={field}>
          날짜
          <input
            type="date"
            value={settings.eventDate}
            onChange={(e) => updateSettings({ eventDate: e.target.value })}
          />
        </label>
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
              <input
                className="flex-1"
                value={p.name}
                onChange={(e) => updateParticipant(p.id, { name: e.target.value })}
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
                disabled={!p.pinHash}
                onClick={() => confirm(`${p.name}의 PIN을 초기화할까요?`) && resetPin(p.id)}
              >
                {p.pinHash ? 'PIN 초기화' : 'PIN 없음'}
              </button>
            </li>
          ))}
        </ul>
        <p className="text-xs text-bark">아바타를 누르면 색이 바뀌어요. 성별을 바꾸면 대진을 다시 편성하세요.</p>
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
            disabled={newPin.length !== 4}
            onClick={() => {
              setAdminPin(newPin)
              setNewPin('')
              setMsg('운영자 PIN을 바꿨어요')
            }}
          >
            변경
          </button>
        </div>
      </Card>

      <Card title="백업 / 복원">
        <p className="text-xs text-bark">
          데이터는 이 기기 브라우저에 저장돼요. 혹시 모를 상황에 대비해 중간중간 백업해두세요.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <button className="btn" onClick={download}>
            💾 백업 다운로드
          </button>
          <button className="btn btn-ghost" onClick={() => fileRef.current?.click()}>
            📂 복원
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json"
            hidden
            onChange={async (e) => {
              const f = e.target.files?.[0]
              if (!f) return
              setMsg(importData(await f.text()) ? '복원 완료' : '파일을 읽지 못했어요')
              e.target.value = ''
            }}
          />
          <button
            className="btn btn-red"
            onClick={() => confirm('모든 데이터(대진·점수·추첨·미션·투표)를 지울까요?') && resetAll()}
          >
            전체 초기화
          </button>
        </div>
      </Card>
      {msg && <p className="text-center text-pine">{msg}</p>}
    </>
  )
}
