// 선물 추첨·미션 배정의 무작위 처리는 서버(schema.sql)에서 한다.
// 클라이언트에서는 대진 생성 시 임시 id 만 필요하다.
export function uid(): string {
  return crypto.randomUUID()
}
