import { useState } from 'react'
import { useEvent, useStore } from '../store'
import { AdminGate, Card, Empty } from '../components/ui'
import { useBusy } from '../components/useBusy'
import { PixelAvatar } from '../components/PixelAvatar'
import { useNow } from '../components/useNow'
import { MISSION_OPEN_AT, MISSION_OPEN_LABEL } from '../data/defaults'

export function Mission() {
  const event = useEvent()
  const userId = useStore((s) => s.session.userId)
  const isAdmin = useStore((s) => s.session.isAdmin)
  const participants = useStore((s) => s.participants)
  const missions = useStore((s) => s.missions)
  const myMissionId = useStore((s) => s.myMissionId)
  const results = useStore((s) => s.missionResults)
  const assignMissions = useStore((s) => s.assignMissions)
  const setFlag = useStore((s) => s.setFlag)
  const setSuccess = useStore((s) => s.setMissionSuccess)
  const [peek, setPeek] = useState(false)
  const [busy, run] = useBusy()

  const now = useNow(1000)
  const opened = now >= MISSION_OPEN_AT
  const revealedAll = event.missionsRevealed
  const myMission = missions.find((m) => m.id === myMissionId)
  const successCount = results.filter((a) => a.success).length

  return (
    <>
      <Card title="🤫 비밀 미션">
        <p className="text-xs text-bark">
          테니스 시작 전에 각자 미션 하나를 몰래 받아요. 애프터 파티에서 미션과 성공 여부를 공개합니다. 미션은 서버에 비공개로 저장되어 운영자도 공개 전에는 남의 미션을 볼 수 없어요.
        </p>
        <AdminGate label="미션 관리 (운영자)">
          <div className="admin-box flex-row! flex-wrap">
            <button
              className="btn"
              disabled={revealedAll || busy}
              onClick={() => {
                if (event.missionsAssigned && !confirm('이미 배정된 미션을 다시 섞을까요?')) return
                void run(assignMissions)
              }}
            >
              🎲 {event.missionsAssigned ? '다시 배정' : '미션 배정'}
            </button>
            {event.missionsAssigned && (
              <button
                className="btn btn-red"
                disabled={busy}
                onClick={() => run(() => setFlag('missions_revealed', !revealedAll))}
              >
                {revealedAll ? '공개 취소' : '🎉 전체 공개'}
              </button>
            )}
          </div>
        </AdminGate>
      </Card>

      {!revealedAll && (
        <>
          {!userId && <Empty>홈에서 입장하면 내 미션을 볼 수 있어요</Empty>}
          {userId && !myMission && <Empty>아직 미션 배정 전이에요</Empty>}
          {userId && myMission && !opened && (
            <div className="flex min-h-55 flex-col items-center justify-center gap-2 border-3 border-ink bg-pine p-5 text-center text-cream shadow-px-xl">
              <span className="text-[44px]">🔒</span>
              <b>미션이 도착했어요!</b>
              <span className="text-sm">{MISSION_OPEN_LABEL}부터 열어볼 수 있어요</span>
              <span className="font-title text-lg text-gold">{countdown(MISSION_OPEN_AT - now)}</span>
            </div>
          )}
          {userId && myMission && opened && (
            <button
              className={`flex min-h-55 flex-col items-center justify-center gap-2.5 border-3 border-ink p-5 text-center text-cream shadow-px-xl ${
                peek ? 'animate-flip bg-santa' : 'bg-pine'
              }`}
              onClick={() => setPeek(!peek)}
            >
              {peek ? (
                <>
                  <span className="text-xs text-cream-2">나의 비밀 미션</span>
                  <b className="font-title text-[26px] text-gold [text-shadow:2px_2px_0_var(--color-santa-dark)]">
                    {myMission.title}
                  </b>
                  <span>{myMission.desc}</span>
                  <span className="text-xs text-cream-2">탭해서 숨기기 · 아무에게도 말하지 마세요!</span>
                </>
              ) : (
                <>
                  <span className="text-[44px]">✉️</span>
                  <b>탭해서 몰래 확인</b>
                  <span className="text-xs text-cream-2">주변에 보는 사람이 없는지 확인!</span>
                </>
              )}
            </button>
          )}
        </>
      )}

      {revealedAll && (
        <Card
          title="미션 공개"
          right={
            <span className="text-xs text-bark">
              성공 {successCount}/{results.length}
            </span>
          }
        >
          <ul className="flex flex-col gap-2">
            {results.map((a) => {
              const p = participants.find((x) => x.id === a.participantId)
              const m = missions.find((x) => x.id === a.missionId)
              if (!p || !m) return null
              return (
                <li key={a.participantId} className="list-row animate-pop">
                  <PixelAvatar gender={p.gender} look={p.look} size={36} />
                  <div className="min-w-0 flex-1">
                    <b>{p.name}</b> · {m.title}
                    <div className="text-xs text-bark">{m.desc}</div>
                  </div>
                  {isAdmin ? (
                    <div className="flex items-center gap-2">
                      <button
                        className={`btn btn-sm ${a.success === true ? '' : 'btn-ghost'}`}
                        disabled={busy}
                        onClick={() => run(() => setSuccess(a.participantId, a.success === true ? null : true))}
                      >
                        성공
                      </button>
                      <button
                        className={`btn btn-sm ${a.success === false ? 'btn-red' : 'btn-ghost'}`}
                        disabled={busy}
                        onClick={() => run(() => setSuccess(a.participantId, a.success === false ? null : false))}
                      >
                        실패
                      </button>
                    </div>
                  ) : (
                    <span className="whitespace-nowrap text-[13px]">
                      {a.success === true ? '⭕ 성공' : a.success === false ? '❌ 실패' : '…'}
                    </span>
                  )}
                </li>
              )
            })}
          </ul>
        </Card>
      )}
    </>
  )
}

/** 남은 시간: "3일 4시간 남음" / "12분 30초 남음" */
function countdown(ms: number) {
  const sec = Math.max(0, Math.floor(ms / 1000))
  const d = Math.floor(sec / 86400)
  const h = Math.floor((sec % 86400) / 3600)
  const m = Math.floor((sec % 3600) / 60)
  const s = sec % 60
  if (d > 0) return `${d}일 ${h}시간 남음`
  if (h > 0) return `${h}시간 ${m}분 남음`
  return `${m}분 ${s}초 남음`
}
