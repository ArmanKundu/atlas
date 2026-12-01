/**
 * The app icon's look (D-072): a white body lit from inside by a soft core of the character's
 * colour, with a faint rim in the same hue so it still reads on a white page.
 */
export interface Glow {
  core: string
  mid: string
  rim: string
  shadow: string
}

function rgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '')
  const n = parseInt(h.length === 3 ? h.replace(/./g, (c) => c + c) : h, 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

/** `t` of the way from `a` to `b`, as hex. */
export function mix(a: string, b: string, t: number): string {
  const [r1, g1, b1] = rgb(a)
  const [r2, g2, b2] = rgb(b)
  const c = (x: number, y: number): string =>
    Math.round(x + (y - x) * t)
      .toString(16)
      .padStart(2, '0')
  return `#${c(r1, r2)}${c(g1, g2)}${c(b1, b2)}`
}

export function glowOf(hex: string): Glow {
  const [r, g, b] = rgb(hex)
  return {
    core: mix(hex, '#000000', 0.06),
    mid: mix(hex, '#ffffff', 0.32),
    rim: mix(hex, '#ffffff', 0.62),
    shadow: `rgba(${r}, ${g}, ${b}, 0.32)`,
  }
}
