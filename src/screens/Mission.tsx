import { useState } from 'react'
import { useStore } from '../store'
import { AdminGate, Card, Empty } from '../components/ui'
import { PixelAvatar } from '../components/PixelAvatar'

export function Mission() {
  const userId = useStore((s) => s.session.userId)
  const isAdmin = useStore((s) => s.session.isAdmin)
  const participants = useStore((s) => s.participants)
  const missions = useStore((s) => s.missions)
  const assignments = useStore((s) => s.missionAssignments)
  const revealedAll = useStore((s) => s.missionsRevealed)
  const assignMissions = useStore((s) => s.assignMissions)
  const setRevealed = useStore((s) => s.setMissionsRevealed)
  const setSuccess = useStore((s) => s.setMissionSuccess)
  const [peek, setPeek] = useState(false)

  const mine = assignments.find((a) => a.participantId === userId)
  const myMission = missions.find((m) => m.id === mine?.missionId)
  const successCount = assignments.filter((a) => a.success).length

  return (
    <>
      <Card title="🤫 비밀 미션">
        <p className="text-xs text-bark">
          테니스 시작 전에 각자 미션 하나를 몰래 받아요. 애프터 파티에서 미션과 성공 여부를 공개합니다. 운영자도 공개 전에는 남의 미션을 볼 수 없어요.
        </p>
        <AdminGate label="미션 관리 (운영자)">
          <div className="admin-box flex-row! flex-wrap">
            <button
              className="btn"
              disabled={revealedAll}
              onClick={() => {
                if (assignments.length && !confirm('이미 배정된 미션을 다시 섞을까요?')) return
                assignMissions()
              }}
            >
              🎲 {assignments.length ? '다시 배정' : '미션 배정'}
            </button>
            {assignments.length > 0 && (
              <button className="btn btn-red" onClick={() => setRevealed(!revealedAll)}>
                {revealedAll ? '공개 취소' : '🎉 전체 공개'}
              </button>
            )}
          </div>
        </AdminGate>
      </Card>

      {!revealedAll && (
        <>
          {!userId && <Empty>홈에서 입장하면 내 미션을 볼 수 있어요</Empty>}
          {userId && !mine && <Empty>아직 미션 배정 전이에요</Empty>}
          {userId && myMission && (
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
              성공 {successCount}/{assignments.length}
            </span>
          }
        >
          <ul className="flex flex-col gap-2">
            {assignments.map((a) => {
              const p = participants.find((x) => x.id === a.participantId)!
              const m = missions.find((x) => x.id === a.missionId)!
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
                        onClick={() => setSuccess(a.participantId, a.success === true ? null : true)}
                      >
                        성공
                      </button>
                      <button
                        className={`btn btn-sm ${a.success === false ? 'btn-red' : 'btn-ghost'}`}
                        onClick={() => setSuccess(a.participantId, a.success === false ? null : false)}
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
