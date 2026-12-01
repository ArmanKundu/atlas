import { useId, useMemo } from 'react'
import QRCode from 'qrcode'
import { character } from '@shared/characters'

/**
 * Atlas blue, from the app icon, kept dark enough to scan: the lightest stop still prints well
 * below mid grey, so the code reads in colour and on a black-and-white photocopy.
 */
const INK = { from: '#1270ee', mid: '#0a45bd', to: '#0b2160' } as const
/** The app icon's tile, for the badge in the middle. */
const TILE = { from: '#3cb9ff', to: '#0c64ef' } as const
/** Modules of white around the code. */
const QUIET = 2
/** Share of the width kept clear in the middle for the badge (error correction Q restores 25%). */
const HOLE = 0.22

interface Grid {
  size: number
  dark: (r: number, c: number) => boolean
}

function grid(text: string): Grid {
  const qr = QRCode.create(text, { errorCorrectionLevel: 'Q' })
  const size = qr.modules.size
  const data = qr.modules.data
  return {
    size,
    dark: (r, c) => r >= 0 && c >= 0 && r < size && c < size && data[r * size + c] === 1,
  }
}

/** The three 7 × 7 corner targets, drawn separately as rounded "eyes". */
function inFinder(r: number, c: number, size: number): boolean {
  const near = (v: number, at: number): boolean => v >= at && v < at + 7
  return (
    (near(r, 0) && near(c, 0)) ||
    (near(r, 0) && near(c, size - 7)) ||
    (near(r, size - 7) && near(c, 0))
  )
}

/**
 * Data modules as liquid dots: each dark module is a dot, and neighbouring dots melt together
 * into capsules, so runs read as soft strokes rather than squares. Every piece winds the same
 * way, so overlaps add up instead of cutting holes.
 */
function liquidPath(g: Grid, hole: (r: number, c: number) => boolean): string {
  const parts: string[] = []
  const r0 = 0.46
  const on = (r: number, c: number): boolean =>
    g.dark(r, c) && !inFinder(r, c, g.size) && !hole(r, c)
  for (let r = 0; r < g.size; r++) {
    for (let c = 0; c < g.size; c++) {
      if (!on(r, c)) continue
      const x = c + 0.5
      const y = r + 0.5
      parts.push(`M${x - r0},${y}a${r0},${r0} 0 1,1 ${r0 * 2},0a${r0},${r0} 0 1,1 ${-r0 * 2},0`)
      if (on(r, c + 1)) parts.push(`M${x},${y - r0}h1v${r0 * 2}h-1z`)
      if (on(r + 1, c)) parts.push(`M${x - r0},${y}h${r0 * 2}v1h${-r0 * 2}z`)
    }
  }
  return parts.join('')
}

function Eye({ x, y, id }: { x: number; y: number; id: string }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <path
        fillRule="evenodd"
        fill={`url(#${id}-eye)`}
        d="M1,0h5a1,1 0 0 1 1,1v5a1,1 0 0 1 -1,1h-5a1,1 0 0 1 -1,-1v-5a1,1 0 0 1 1,-1zM1.5,1a0.5,0.5 0 0 0 -0.5,0.5v4a0.5,0.5 0 0 0 0.5,0.5h4a0.5,0.5 0 0 0 0.5,-0.5v-4a0.5,0.5 0 0 0 -0.5,-0.5z"
      />
      {/* Softly rounded only: scanners find the code by these targets' 1:1:3:1:1 stripes. */}
      <rect x={2} y={2} width={3} height={3} rx={0.5} fill={INK.to} />
    </g>
  )
}

/** The app icon in miniature: the blue tile and the glowing Atlas "a" with its two eyes. */
function Badge({ x, size, id }: { x: number; size: number; id: string }) {
  const atlas = character('atlas')
  const pad = size * 0.16
  const scale = (size - pad * 2) / 100
  return (
    <g transform={`translate(${x} ${x})`}>
      <rect width={size} height={size} rx={size * 0.26} fill="#fff" />
      <rect
        x={size * 0.06}
        y={size * 0.06}
        width={size * 0.88}
        height={size * 0.88}
        rx={size * 0.22}
        fill={`url(#${id}-tile)`}
      />
      <g transform={`translate(${pad} ${pad + size * 0.01}) scale(${scale})`}>
        <path d={atlas.path} fill={`url(#${id}-core)`} />
        {atlas.eyes.map((e, i) => {
          const half = 0.5 * atlas.eyeSize
          const tilt = (i === 0 ? -0.2 : -0.14) * atlas.eyeSize
          return (
            <line
              key={i}
              x1={e.x - tilt}
              y1={e.y + half}
              x2={e.x + tilt}
              y2={e.y - half}
              stroke="#fff"
              strokeWidth={atlas.eyeSize * 0.6}
              strokeLinecap="round"
            />
          )
        })}
      </g>
    </g>
  )
}

/**
 * A QR code in Atlas blue: liquid dots that melt into their neighbours, softly rounded corner
 * targets, and the app icon in the middle. Error correction Q covers the badge.
 */
export function ExamQr({ url, size = '32mm' }: { url: string; size?: string }) {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, '')
  const g = useMemo(() => grid(url), [url])
  const span = g.size + QUIET * 2
  // A clear square in the middle, in whole modules, for the badge.
  const holeModules = Math.ceil((g.size * HOLE) / 2) * 2 + (g.size % 2)
  const lo = (g.size - holeModules) / 2
  const path = useMemo(
    () =>
      liquidPath(g, (r, c) => r >= lo && r < lo + holeModules && c >= lo && c < lo + holeModules),
    [g, lo, holeModules],
  )

  return (
    <div className="exam-qr" style={{ width: size, height: size }}>
      <svg
        viewBox={`${-QUIET} ${-QUIET} ${span} ${span}`}
        role="img"
        aria-label={`QR code: ${url}`}
      >
        <defs>
          <linearGradient id={`${id}-ink`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor={INK.from} />
            <stop offset="0.55" stopColor={INK.mid} />
            <stop offset="1" stopColor={INK.to} />
          </linearGradient>
          <linearGradient id={`${id}-eye`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor={INK.from} />
            <stop offset="1" stopColor={INK.mid} />
          </linearGradient>
          <linearGradient id={`${id}-tile`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={TILE.from} />
            <stop offset="1" stopColor={TILE.to} />
          </linearGradient>
          <radialGradient id={`${id}-core`} gradientUnits="userSpaceOnUse" cx={54} cy={56} r={44}>
            <stop offset="0" stopColor="#1592ee" />
            <stop offset="0.5" stopColor="#5cbcff" />
            <stop offset="0.86" stopColor="#ffffff" />
          </radialGradient>
        </defs>
        <rect x={-QUIET} y={-QUIET} width={span} height={span} rx={2.4} fill="#fff" />
        <path d={path} fill={`url(#${id}-ink)`} />
        <Eye x={0} y={0} id={id} />
        <Eye x={g.size - 7} y={0} id={id} />
        <Eye x={0} y={g.size - 7} id={id} />
        <Badge x={lo + 0.25} size={holeModules - 0.5} id={id} />
      </svg>
    </div>
  )
}
