import { useEffect, useState } from 'react'

/** 현재 시각(ms). intervalMs 마다 다시 렌더링해 시간 조건이 저절로 풀리게 한다. */
export function useNow(intervalMs = 30_000) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), intervalMs)
    return () => clearInterval(t)
  }, [intervalMs])
  return now
}
