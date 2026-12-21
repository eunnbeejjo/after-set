/**
 * 영수증 사진을 폰에서 줄여 JPEG data URL 로 만든다.
 * 글씨가 읽히는 선(긴 변 1600px)에서 시작해, 너무 크면 크기·화질을 조금씩 낮춘다.
 */
const MAX_CHARS = 1_300_000 // DB 제한(3MB)보다 넉넉히 작게

export async function compressImage(file: File): Promise<string> {
  if (!file.type.startsWith('image/') && !/\.(heic|heif)$/i.test(file.name)) {
    throw new Error('사진 파일만 올릴 수 있어요.')
  }
  const img = await loadImage(file)
  const steps: [number, number][] = [
    [1600, 0.82],
    [1400, 0.75],
    [1200, 0.7],
    [1000, 0.65],
  ]
  let out = ''
  for (const [side, quality] of steps) {
    out = draw(img, side, quality)
    if (out.length <= MAX_CHARS) return out
  }
  if (out.length <= MAX_CHARS) return out
  throw new Error('사진이 너무 커요. 다른 사진으로 해주세요.')
}

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      URL.revokeObjectURL(url)
      resolve(img)
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('사진을 열 수 없어요. JPG·PNG 로 다시 시도해주세요.'))
    }
    img.src = url
  })
}

function draw(img: HTMLImageElement, maxSide: number, quality: number) {
  const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight))
  const w = Math.max(1, Math.round(img.naturalWidth * scale))
  const h = Math.max(1, Math.round(img.naturalHeight * scale))
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')!
  // 투명 PNG(스크린샷 등)도 흰 배경으로
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, w, h)
  ctx.drawImage(img, 0, 0, w, h)
  return canvas.toDataURL('image/jpeg', quality)
}
