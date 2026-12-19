import { useEffect } from 'react'
import poster from '../assets/poster.jpg'

/** 전체 화면 초대장. 캐릭터 선택 전에 거쳐가는 단계로, "입장하기"로 닫는다. */
export function Invitation({ onClose, label = '🎄 입장하기' }: { onClose: () => void; label?: string }) {
  useEffect(() => {
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prev
    }
  }, [])

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-pine-dark"
      role="dialog"
      aria-modal="true"
    >
      <img
        src={poster}
        alt="테니스 크리스마스 송년회 초대장"
        className="min-h-0 w-full max-w-[480px] flex-1 object-contain"
      />
      <div className="w-full max-w-[480px] px-3.5 pt-2.5 pb-[max(14px,env(safe-area-inset-bottom))]">
        <button className="btn btn-red w-full text-lg" onClick={onClose}>
          {label}
        </button>
      </div>
    </div>
  )
}
