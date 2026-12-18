import type { ReactElement } from 'react'
import type { Gender } from '../types'
import { LOOKS } from './looks'

// 12x12 도트 아바타. 산타 모자 + 성별에 따른 헤어 + 팔레트별 옷 색.
// . 투명  R 모자(빨강)  W 흰 털  H 머리  S 피부  E 눈  C 볼  B 옷  T 옷 장식
const MALE = [
  '.......WW...',
  '.....RRRWW..',
  '....RRRRR...',
  '...RRRRRRR..',
  '..WWWWWWWWW.',
  '..HSSSSSSSH.',
  '..SSESSSESS.',
  '..SCSSSSSCS.',
  '...SSSMMSS..',
  '....SSSSS...',
  '..BBBBTBBBB.',
  '.BBBBBTBBBBB',
]

const FEMALE = [
  '.......WW...',
  '.....RRRWW..',
  '....RRRRR...',
  '...RRRRRRR..',
  '..WWWWWWWWW.',
  '.HHSSSSSSSHH',
  '.HSSESSSESSH',
  '.HSCSSSSSCSH',
  '.HHSSSMMSSHH',
  '.HH.SSSSS.HH',
  '..BBBBTBBBB.',
  '.BBBBBTBBBBB',
]

const FIXED: Record<string, string> = {
  R: '#c8202b',
  W: '#fbf5e6',
  E: '#1b1b1b',
  C: '#f08a8a',
  M: '#9c2a2a',
}

export function PixelAvatar({
  gender,
  look,
  size = 64,
  dim = false,
}: {
  gender: Gender
  look: number
  size?: number
  dim?: boolean
}) {
  const grid = gender === 'F' ? FEMALE : MALE
  const pal = { ...FIXED, ...LOOKS[look % LOOKS.length] } as Record<string, string>
  const rects: ReactElement[] = []
  grid.forEach((row, y) =>
    [...row].forEach((ch, x) => {
      if (ch === '.') return
      rects.push(<rect key={`${x}-${y}`} x={x} y={y} width={1.02} height={1.02} fill={pal[ch]} />)
    }),
  )
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 12 12"
      shapeRendering="crispEdges"
      style={{ opacity: dim ? 0.35 : 1, imageRendering: 'pixelated' }}
      aria-hidden
    >
      {rects}
    </svg>
  )
}
