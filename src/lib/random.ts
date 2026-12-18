export function uid(): string {
  return crypto.randomUUID().slice(0, 8)
}

export function randInt(max: number): number {
  const buf = new Uint32Array(1)
  crypto.getRandomValues(buf)
  return buf[0] % max
}

export function shuffle<T>(arr: T[]): T[] {
  const a = [...arr]
  for (let i = a.length - 1; i > 0; i--) {
    const j = randInt(i + 1)
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

/**
 * 완전순열(derangement): 누구도 자기 자신을 받지 않는 배정.
 * 반환값: giver id -> receiver id (받는 사람이 아닌 "누구의 선물을 받는지"로 쓰려면 반대로 해석)
 */
export function derangement(ids: string[]): Record<string, string> {
  if (ids.length < 2) throw new Error('2명 이상 필요')
  for (;;) {
    const s = shuffle(ids)
    if (s.every((v, i) => v !== ids[i])) {
      return Object.fromEntries(ids.map((id, i) => [id, s[i]]))
    }
  }
}

/** 로컬 전용 PIN 해시 (서버 검증 도입 전 임시) */
export function hashPin(pin: string): string {
  let h = 2166136261
  const s = `after-set:${pin}`
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return (h >>> 0).toString(16)
}
