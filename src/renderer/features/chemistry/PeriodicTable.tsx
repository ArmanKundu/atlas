import { useMemo, useState, type CSSProperties } from 'react'
import { useNavigate } from 'react-router'
import { MessageCircle, Search } from 'lucide-react'
import {
  CATEGORIES,
  CATEGORY_LABELS,
  configText,
  configuration,
  ELEMENTS,
  searchElements,
  shells,
  shortConfig,
  type Category,
  type Element,
} from '@shared/elements'
import { Button } from '@/design/Button'
import { Input } from '@/design/Form'
import { Segmented } from '@/design/Segmented'
import { cn } from '@/lib/cn'

type Colour = 'category' | 'electronegativity' | 'state' | 'block'

const HUE: Record<Category, number> = {
  alkali: 8,
  alkaline: 32,
  transition: 48,
  'post-transition': 150,
  metalloid: 175,
  nonmetal: 205,
  halogen: 255,
  noble: 285,
  lanthanide: 320,
  actinide: 345,
  unknown: 0,
}

const STATE_HUE = { solid: 30, liquid: 205, gas: 285 }
const BLOCK_HUE = { s: 8, p: 205, d: 48, f: 320 }

function tint(hue: number, strength = 1, grey = false): CSSProperties {
  if (grey) return { background: 'var(--color-sunken)' }
  return {
    background: `hsl(${hue} 75% 55% / ${0.12 + 0.2 * strength})`,
    boxShadow: `inset 0 0 0 1px hsl(${hue} 60% 45% / ${0.18 + 0.2 * strength})`,
  }
}

function cellStyle(e: Element, colour: Colour): CSSProperties {
  switch (colour) {
    case 'category':
      return tint(HUE[e.category], 1, e.category === 'unknown')
    case 'state':
      return tint(STATE_HUE[e.state])
    case 'block':
      return tint(BLOCK_HUE[e.block])
    case 'electronegativity': {
      if (e.electronegativity === null) return tint(0, 0, true)
      // 0.7 (Fr) is cool blue, 3.98 (F) is hot red.
      const t = (e.electronegativity - 0.7) / (3.98 - 0.7)
      return tint(230 - 230 * t, 0.3 + t)
    }
  }
}

/** The atom drawn the VCE way: a nucleus and its shells, electrons slowly circling. */
export function ShellDiagram({ element, size = 220 }: { element: Element; size?: number }) {
  const counts = shells(element.number)
  const c = size / 2
  const inner = size * 0.13
  const step = (c - inner - 10) / Math.max(1, counts.length)
  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      role="img"
      aria-label={`${element.name}: shells ${counts.join(', ')}`}
    >
      {counts.map((n, i) => {
        const r = inner + step * (i + 0.8)
        return (
          <g
            key={`${element.number}-${i}`}
            className="motion-safe:animate-spin"
            style={{
              transformOrigin: `${c}px ${c}px`,
              animationDuration: `${14 + i * 7}s`,
              animationDirection: i % 2 ? 'reverse' : 'normal',
            }}
          >
            <circle cx={c} cy={c} r={r} fill="none" stroke="var(--color-line-strong)" />
            {Array.from({ length: n }, (_, k) => {
              const a = (k / n) * Math.PI * 2 - Math.PI / 2
              return (
                <circle
                  key={k}
                  cx={c + Math.cos(a) * r}
                  cy={c + Math.sin(a) * r}
                  r={Math.max(2.2, Math.min(4, size / 60))}
                  fill="var(--color-ink)"
                />
              )
            })}
          </g>
        )
      })}
      <circle cx={c} cy={c} r={inner} fill={`hsl(${HUE[element.category]} 70% 55% / 0.3)`} />
      <text
        x={c}
        y={c}
        textAnchor="middle"
        dominantBaseline="central"
        fill="var(--color-ink)"
        style={{ fontSize: inner * 0.62, fontWeight: 600 }}
      >
        {element.symbol}
      </text>
    </svg>
  )
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-2xs text-ink-3">{label}</dt>
      <dd className="font-medium text-ink tabular-nums">{children}</dd>
    </div>
  )
}

const mass = (e: Element): string =>
  e.massIsotope ? `(${e.mass})` : e.mass.toFixed(e.mass < 10 ? 3 : e.mass < 100 ? 2 : 1)

function Details({ element }: { element: Element }) {
  const navigate = useNavigate()
  const ask = (): void => {
    const q = `Tell me about ${element.name} (${element.symbol}) for VCE Chemistry: its electron configuration, where it sits in the periodic table and the trends that explain how it reacts.`
    void navigate(`/?ask=${encodeURIComponent(q)}`)
  }
  const counts = shells(element.number)
  return (
    <section className="mt-6 flex flex-wrap items-center gap-8 rounded-lg border border-line bg-surface p-5">
      <ShellDiagram element={element} />
      <div className="min-w-0 flex-1 basis-[320px]">
        <p className="text-ink-3">
          {element.number} · {CATEGORY_LABELS[element.category]}
        </p>
        <h2 className="text-[1.75rem] leading-9 font-semibold tracking-[-0.02em] text-ink">
          {element.name}
        </h2>
        <dl className="mt-4 grid grid-cols-2 gap-x-8 gap-y-3 sm:grid-cols-4">
          <Fact label="Atomic mass">{mass(element)}</Fact>
          <Fact label="Electronegativity">{element.electronegativity ?? '–'}</Fact>
          <Fact label="Group · period">
            {element.group ?? '–'} · {element.period}
          </Fact>
          <Fact label="State at 25 °C">{element.state}</Fact>
          <Fact label="Shells">{counts.join(', ')}</Fact>
          <Fact label="Block">{element.block}</Fact>
          <Fact label="Protons · electrons">
            {element.number} · {element.number}
          </Fact>
          <Fact label="Outer shell">
            {(counts[counts.length - 1] ?? 0) === 1
              ? '1 electron'
              : `${counts[counts.length - 1] ?? 0} electrons`}
          </Fact>
        </dl>
        <p className="mt-4 text-2xs text-ink-3">Electron configuration</p>
        <p className="font-medium text-ink">{configText(configuration(element.number))}</p>
        <p className="text-ink-2">{shortConfig(element.number)}</p>
        <Button
          className="mt-4"
          icon={<MessageCircle className="size-3.5" aria-hidden />}
          onClick={ask}
        >
          Ask about {element.name}
        </Button>
      </div>
    </section>
  )
}

/**
 * The Chemistry explorer: the whole periodic table, coloured by family or by a trend, with each
 * element's details, configuration and shell diagram.
 */
export function PeriodicTable() {
  const [selected, setSelected] = useState<Element>(ELEMENTS[25] ?? (ELEMENTS[0] as Element))
  const [colour, setColour] = useState<Colour>('category')
  const [query, setQuery] = useState('')
  const [focusCategory, setFocusCategory] = useState<Category | null>(null)
  const matches = useMemo(() => new Set(searchElements(query).map((e) => e.number)), [query])
  const filtering = query.trim().length > 0

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="relative w-64">
          <Search
            className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-ink-3"
            aria-hidden
          />
          <Input
            aria-label="Find an element"
            placeholder="Find by name, symbol or number"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              const first = searchElements(query)[0]
              if (e.key === 'Enter' && first) setSelected(first)
            }}
            className="pl-8"
          />
        </div>
        <Segmented
          label="Colour the table by"
          value={colour}
          onChange={setColour}
          options={[
            { value: 'category', label: 'Family' },
            { value: 'electronegativity', label: 'Electronegativity' },
            { value: 'state', label: 'State' },
            { value: 'block', label: 'Block' },
          ]}
        />
      </div>

      <div
        className="grid gap-1"
        style={{ gridTemplateColumns: 'repeat(18, minmax(0, 1fr))' }}
        role="grid"
        aria-label="Periodic table"
      >
        {/* The selected element, large, in the gap above the transition metals. */}
        <div
          className="flex items-center gap-4 rounded-lg px-3"
          style={{ gridColumn: '3 / 13', gridRow: '1 / 4' }}
        >
          <div
            className="flex aspect-square h-[88%] flex-col justify-between rounded-lg p-2"
            style={cellStyle(selected, colour)}
          >
            <span className="text-2xs text-ink-2 tabular-nums">{selected.number}</span>
            <span className="text-center text-[2rem] leading-none font-semibold text-ink">
              {selected.symbol}
            </span>
            <span className="truncate text-center text-2xs text-ink-2">{mass(selected)}</span>
          </div>
          <div className="min-w-0">
            <p className="truncate text-[1.125rem] font-semibold text-ink">{selected.name}</p>
            <p className="truncate text-ink-2">{CATEGORY_LABELS[selected.category]}</p>
            <p className="truncate text-ink-2">{shortConfig(selected.number)}</p>
          </div>
        </div>

        {ELEMENTS.map((e) => {
          const dim =
            (filtering && !matches.has(e.number)) ||
            (focusCategory !== null && e.category !== focusCategory)
          return (
            <button
              key={e.number}
              type="button"
              role="gridcell"
              aria-label={`${e.number} ${e.name}`}
              aria-selected={selected.number === e.number}
              onClick={() => setSelected(e)}
              className={cn(
                'flex aspect-square min-w-0 flex-col items-center justify-center rounded-md transition-[opacity,transform] duration-150',
                'hover:z-10 hover:scale-110 focus-visible:z-10 focus-visible:scale-110',
                selected.number === e.number && 'outline-2 outline-offset-1 outline-ink',
                dim && 'opacity-20',
              )}
              style={{ ...cellStyle(e, colour), gridColumn: e.col, gridRow: e.row }}
            >
              <span className="text-[0.625rem] leading-none text-ink-3 tabular-nums">
                {e.number}
              </span>
              <span className="text-[0.9375rem] leading-5 font-semibold text-ink">{e.symbol}</span>
            </button>
          )
        })}

        {/* Markers where the f-block lifts out, and a gap row above it. */}
        {[
          { row: 6, label: '57–71' },
          { row: 7, label: '89–103' },
        ].map((m) => (
          <div
            key={m.row}
            className="flex aspect-square items-center justify-center rounded-md border border-dashed border-line-strong text-[0.625rem] text-ink-3"
            style={{ gridColumn: 3, gridRow: m.row }}
          >
            {m.label}
          </div>
        ))}
        <div className="h-3" style={{ gridColumn: '1 / 19', gridRow: 8 }} />
      </div>

      {colour === 'category' ? (
        <div className="mt-4 flex flex-wrap gap-1.5">
          {CATEGORIES.filter((c) => c !== 'unknown').map((c) => (
            <button
              key={c}
              type="button"
              onMouseEnter={() => setFocusCategory(c)}
              onMouseLeave={() => setFocusCategory(null)}
              onFocus={() => setFocusCategory(c)}
              onBlur={() => setFocusCategory(null)}
              className="flex items-center gap-1.5 rounded-full px-2.5 py-1 text-2xs text-ink-2 hover:text-ink"
              style={tint(HUE[c], 0.5)}
            >
              {CATEGORY_LABELS[c]}
            </button>
          ))}
        </div>
      ) : (
        <p className="mt-4 text-2xs text-ink-3">
          {colour === 'electronegativity'
            ? 'Pauling scale: blue is low (caesium, francium), red is high (fluorine). It rises across a period and falls down a group.'
            : colour === 'state'
              ? 'At 25 °C and 100 kPa: only bromine and mercury are liquids; eleven elements are gases.'
              : 's, p, d and f: the subshell the last electron goes into.'}
        </p>
      )}

      <Details element={selected} />
    </div>
  )
}
