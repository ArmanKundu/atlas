import { useEffect, useMemo, useState } from 'react'
import { call } from '@/lib/ipc'

/** Size of the map picture in drawing units, and the size of one map tile in the same units. */
const W = 300
const H = 100
const TILE = 256
const ZOOM = 16
/** Where the red pin sits in the picture. */
const PIN = { x: 246, y: 40 }

function world(lat: number, lon: number): { x: number; y: number } {
  const scale = TILE * 2 ** ZOOM
  const sin = Math.sin((lat * Math.PI) / 180)
  return {
    x: ((lon + 180) / 360) * scale,
    y: (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * scale,
  }
}

/** A route that runs along street-like bends from the lower left up to the pin. */
interface Point {
  x: number
  y: number
}

function routeFor(seed: number): Point[] {
  const jitter = (n: number): number =>
    ((Math.imul(seed + n * 977, 2654435761) >>> 0) % 1000) / 1000
  // A winding line across the whole picture, like a walking route, ending at the pin.
  const points: Point[] = []
  for (let i = 0; i < 7; i++) points.push({ x: 12 + i * 36, y: 52 + (jitter(i) - 0.5) * 38 })
  points.push({ x: PIN.x - 6, y: PIN.y + 16 })
  points.push({ x: PIN.x, y: PIN.y + 8 })
  return points
}

function along(points: Point[], fraction: number): Point {
  const first = points[0] ?? { x: 0, y: 0 }
  const legs = points.slice(1).map((end, i) => {
    const start = points[i] ?? first
    return { start, end, length: Math.hypot(end.x - start.x, end.y - start.y) }
  })
  let left = legs.reduce((sum, leg) => sum + leg.length, 0) * Math.min(1, Math.max(0, fraction))
  for (const leg of legs) {
    if (left <= leg.length) {
      const k = leg.length === 0 ? 0 : left / leg.length
      return {
        x: leg.start.x + (leg.end.x - leg.start.x) * k,
        y: leg.start.y + (leg.end.y - leg.start.y) * k,
      }
    }
    left -= leg.length
  }
  return points[points.length - 1] ?? first
}

const tileCache = new Map<string, string | null>()

/**
 * A real street map around a place: dark map tiles fetched by the app (nothing but tile numbers
 * leave the machine), a blue route, a red pin and a blue dot that travels the route as the line
 * is sung. Offline, the tiles stay dark and only the route and pin show.
 */
export function RealMap({
  lat,
  lon,
  progress,
}: {
  lat: number
  lon: number
  /** 0 to 1: how far along the route the blue dot is. */
  progress: number
}) {
  const centre = useMemo(() => world(lat, lon), [lat, lon])
  const origin = { x: centre.x - PIN.x, y: centre.y - PIN.y }
  const wanted = useMemo(() => {
    const out: { x: number; y: number; left: number; top: number }[] = []
    for (let tx = Math.floor(origin.x / TILE); tx * TILE < origin.x + W; tx++)
      for (let ty = Math.floor(origin.y / TILE); ty * TILE < origin.y + H; ty++)
        out.push({ x: tx, y: ty, left: tx * TILE - origin.x, top: ty * TILE - origin.y })
    return out
    // origin is derived from centre, so centre is the real dependency.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [centre])
  const [, bump] = useState(0)

  useEffect(() => {
    let live = true
    for (const t of wanted) {
      const key = `${ZOOM}/${t.x}/${t.y}`
      if (tileCache.has(key)) continue
      tileCache.set(key, null)
      call('music:mapTile', { z: ZOOM, x: t.x, y: t.y })
        .then((r) => {
          tileCache.set(key, r.url)
          if (live) bump((n) => n + 1)
        })
        .catch(() => {
          tileCache.delete(key)
        })
    }
    return () => {
      live = false
    }
  }, [wanted])

  const route = useMemo(() => routeFor(Math.round(lat * 1000 + lon * 1000)), [lat, lon])
  const d = route.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x} ${p.y}`).join(' ')
  const dot = along(route, progress)
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      preserveAspectRatio="xMidYMid slice"
      className="mx-card-map"
      aria-hidden
    >
      <rect width={W} height={H} fill="#23262b" />
      {wanted.map((t) => {
        const url = tileCache.get(`${ZOOM}/${t.x}/${t.y}`)
        return url ? (
          <image
            key={`${t.x}/${t.y}`}
            href={url}
            x={t.left}
            y={t.top}
            width={TILE}
            height={TILE}
            className="mx-tile"
          />
        ) : null
      })}
      <path
        d={d}
        fill="none"
        stroke="#0b3a7a"
        strokeWidth="7.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity="0.55"
      />
      <path
        d={d}
        fill="none"
        stroke="#3d8bff"
        strokeWidth="4.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <g transform={`translate(${PIN.x} ${PIN.y})`}>
        <path
          d="M0 0 C-7 -9 -9 -13 -9 -17 A9 9 0 1 1 9 -17 C9 -13 7 -9 0 0 Z"
          fill="#ff453a"
          stroke="#fff"
          strokeWidth="1.6"
        />
        <circle cy="-17" r="3.2" fill="#fff" />
      </g>
      <g transform={`translate(${dot.x} ${dot.y})`}>
        <circle r="9" fill="#3d8bff" opacity="0.28" />
        <circle r="5.6" fill="#0a84ff" stroke="#fff" strokeWidth="2.4" />
      </g>
    </svg>
  )
}
