import { useRef, useState } from 'react'

/** 서버 요청 중 중복 탭 방지 */
export function useBusy() {
  const [busy, setBusy] = useState(false)
  const lock = useRef(false)
  const run = async <T>(fn: () => Promise<T>): Promise<T | undefined> => {
    if (lock.current) return undefined
    lock.current = true
    setBusy(true)
    try {
      return await fn()
    } finally {
      lock.current = false
      setBusy(false)
    }
  }
  return [busy, run] as const
}
