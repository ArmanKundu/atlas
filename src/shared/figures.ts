import { z } from 'zod'

/**
 * Figures an AI can put in a paper as fenced JSON blocks, drawn by Atlas the way exam papers draw
 * them (black ink, light grid, labelled axes):
 *   ```chart    bar, column, line, scatter and histogram charts of data
 *   ```network  vertices and weighted or directed edges (General Mathematics networks)
 *   ```spectrum IR, ¹H NMR, ¹³C NMR and mass spectra (chemistry), from a list of peaks
 *   ```diagram  any other figure as SVG (apparatus, cells, structures, pathways), sanitised
 * Function graphs keep the existing ```graph block and energy profiles the ```energy block.
 */

const Axis = z.object({
  label: z.string().max(80).default(''),
  min: z.number().optional(),
  max: z.number().optional(),
  step: z.number().positive().optional(),
})

const Series = z.object({
  name: z.string().max(60).default(''),
  points: z
    .array(z.tuple([z.number(), z.number()]))
    .max(400)
    .default([]),
  style: z.enum(['solid', 'dashed', 'dotted', 'none']).default('solid'),
  markers: z.boolean().default(false),
  /** Draw the least-squares regression line through the points. */
  fit: z.boolean().default(false),
})

export const ChartSpecSchema = z.object({
  type: z.enum(['line', 'scatter', 'bar', 'column', 'histogram']).default('line'),
  title: z.string().max(120).default(''),
  x: Axis.default({ label: '' }),
  y: Axis.default({ label: '' }),
  series: z.array(Series).max(6).default([]),
  /** Bar and column charts: one bar per category. */
  bars: z
    .array(z.object({ label: z.string().max(40), value: z.number() }))
    .max(30)
    .default([]),
  /** Histograms: touching bars over intervals. */
  bins: z
    .array(z.object({ from: z.number(), to: z.number(), count: z.number().min(0) }))
    .max(40)
    .default([]),
  grid: z.boolean().default(true),
})
export type ChartSpec = z.infer<typeof ChartSpecSchema>

export const NetworkSpecSchema = z.object({
  /** Positions in 0–100 on both axes; y grows downwards. */
  nodes: z
    .array(
      z.object({
        id: z.string().max(12),
        x: z.number().min(0).max(100),
        y: z.number().min(0).max(100),
        label: z.string().max(24).optional(),
      }),
    )
    .min(1)
    .max(40),
  edges: z
    .array(
      z.object({
        from: z.string().max(12),
        to: z.string().max(12),
        weight: z.union([z.number(), z.string().max(12)]).optional(),
        directed: z.boolean().default(false),
        /** Bend the edge sideways, as a share of its length (-0.5 to 0.5). */
        curve: z.number().min(-0.5).max(0.5).default(0),
      }),
    )
    .max(80)
    .default([]),
  /** Height relative to width (0.3 to 1). */
  aspect: z.number().min(0.3).max(1).default(0.55),
})
export type NetworkSpec = z.infer<typeof NetworkSpecSchema>

function parseJson<T>(schema: z.ZodType<T>, source: string): T | null {
  try {
    const result = schema.safeParse(JSON.parse(source))
    return result.success ? result.data : null
  } catch {
    return null
  }
}

/** A spectrum drawn from its peaks: IR dips, NMR lines (split into multiplets) or mass-spec bars. */
export const SpectrumSpecSchema = z.object({
  type: z.enum(['ir', 'hnmr', 'cnmr', 'mass']),
  title: z.string().max(120).default(''),
  peaks: z
    .array(
      z.object({
        /** Wavenumber (cm⁻¹), chemical shift (ppm) or m/z. */
        x: z.number(),
        /** Height from 0 to 1: depth of an IR dip, height of an NMR line or mass-spec bar. */
        y: z.number().min(0).max(1).default(0.6),
        /** IR only: width of the band in cm⁻¹ (O–H of an acid is broad, about 600). */
        width: z.number().positive().max(1500).optional(),
        /** ¹H NMR only: number of lines in the multiplet (1 singlet, 2 doublet, 3 triplet …). */
        split: z.number().int().min(1).max(9).default(1),
        label: z.string().max(40).optional(),
      }),
    )
    .max(40)
    .default([]),
  /** ¹H and ¹³C NMR: draw the TMS reference line at 0 ppm. */
  tms: z.boolean().default(false),
  /** Override the axis range; NMR and IR axes run right to left as printed spectra do. */
  min: z.number().optional(),
  max: z.number().optional(),
})

export type SpectrumSpec = z.infer<typeof SpectrumSpecSchema>

export const parseSpectrumSpec = (source: string): SpectrumSpec | null =>
  parseJson(SpectrumSpecSchema, source)

export const parseChartSpec = (source: string): ChartSpec | null =>
  parseJson(ChartSpecSchema, source)
export const parseNetworkSpec = (source: string): NetworkSpec | null =>
  parseJson(NetworkSpecSchema, source)

/** Least-squares line y = a + b·x, or null with fewer than two distinct x values. */
export function leastSquares(points: [number, number][]): { a: number; b: number } | null {
  const n = points.length
  if (n < 2) return null
  const mx = points.reduce((s, p) => s + p[0], 0) / n
  const my = points.reduce((s, p) => s + p[1], 0) / n
  const sxx = points.reduce((s, p) => s + (p[0] - mx) ** 2, 0)
  if (sxx === 0) return null
  const sxy = points.reduce((s, p) => s + (p[0] - mx) * (p[1] - my), 0)
  const b = sxy / sxx
  return { a: my - b * mx, b }
}

/** Round axis bounds and a step that gives about five to ten ticks. */
export function niceAxis(
  lo: number,
  hi: number,
  given?: { min?: number; max?: number; step?: number },
): { min: number; max: number; step: number } {
  let min = given?.min ?? lo
  let max = given?.max ?? hi
  if (max <= min) max = min + 1
  const raw = (max - min) / 6
  const mag = 10 ** Math.floor(Math.log10(raw))
  const step =
    given?.step ?? [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? 10 * mag
  if (given?.min === undefined) min = Math.floor(min / step) * step
  if (given?.max === undefined) max = Math.ceil(max / step) * step
  return { min, max, step }
}

/** SVG elements and attributes a ```diagram block may use; everything else is dropped. */
export const SVG_ELEMENTS = new Set([
  'svg',
  'g',
  'path',
  'line',
  'polyline',
  'polygon',
  'rect',
  'circle',
  'ellipse',
  'text',
  'tspan',
  'defs',
  'marker',
  'title',
  'pattern',
  'lineargradient',
  'stop',
  'use',
  'clippath',
])

export const SVG_ATTRIBUTES = new Set([
  'viewbox',
  'width',
  'height',
  'x',
  'y',
  'x1',
  'x2',
  'y1',
  'y2',
  'cx',
  'cy',
  'r',
  'rx',
  'ry',
  'd',
  'points',
  'fill',
  'stroke',
  'stroke-width',
  'stroke-dasharray',
  'stroke-linecap',
  'stroke-linejoin',
  'fill-opacity',
  'stroke-opacity',
  'opacity',
  'transform',
  'font-size',
  'font-weight',
  'font-style',
  'font-family',
  'text-anchor',
  'dominant-baseline',
  'dx',
  'dy',
  'id',
  'marker-end',
  'marker-start',
  'markerwidth',
  'markerheight',
  'refx',
  'refy',
  'orient',
  'markerunits',
  'patternunits',
  'offset',
  'stop-color',
  'href',
  'xlink:href',
  'clip-path',
  'preserveaspectratio',
  'xmlns',
  'xmlns:xlink',
])

/** True when an attribute value is safe to keep (no script, no outside references). */
export function safeSvgValue(name: string, value: string): boolean {
  const v = value.trim().toLowerCase()
  if (/javascript:|data:|expression\(|url\(\s*['"]?(?!#)/.test(v)) return false
  if (name === 'href' || name === 'xlink:href') return v.startsWith('#')
  return true
}
