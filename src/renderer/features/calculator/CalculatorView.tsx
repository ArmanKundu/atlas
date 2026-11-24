import { useMemo, useRef, useState } from 'react'
import { CornerDownLeft, Plus, Trash2, X } from 'lucide-react'
import { CONSTANTS, evaluate, formatNumber, type AngleMode } from '@shared/calculator'
import { compileFormula } from '@shared/whiteboard'
import { Button, IconButton } from '@/design/Button'
import { GraphBlock } from '@/design/GraphBlock'
import { Input } from '@/design/Form'
import { Segmented } from '@/design/Segmented'
import { cn } from '@/lib/cn'
import { useSetting } from '@/lib/settings'

interface Line {
  input: string
  result: string
  value: number
}

/** Keypad rows: label shown, text inserted. */
const KEYS: [string, string][][] = [
  [
    ['sin', 'sin('],
    ['cos', 'cos('],
    ['tan', 'tan('],
    ['(', '('],
    [')', ')'],
  ],
  [
    ['sin⁻¹', 'asin('],
    ['cos⁻¹', 'acos('],
    ['tan⁻¹', 'atan('],
    ['xʸ', '^'],
    ['√', '√('],
  ],
  [
    ['log', 'log('],
    ['ln', 'ln('],
    ['eˣ', 'exp('],
    ['x²', '^2'],
    ['x!', '!'],
  ],
  [
    ['nCr', 'nCr('],
    ['nPr', 'nPr('],
    ['×10ˣ', 'E'],
    ['π', 'π'],
    ['Ans', 'Ans'],
  ],
]

function Calculator() {
  const [mode, setMode] = useSetting<AngleMode>('calculator.mode', 'deg')
  const [history, setHistory] = useSetting<Line[]>('calculator.history', [])
  const [input, setInput] = useState('')
  const field = useRef<HTMLInputElement>(null)
  const ans = history[history.length - 1]?.value ?? 0
  const preview = useMemo(
    () => (input.trim() ? evaluate(input, mode, ans) : null),
    [input, mode, ans],
  )

  const insert = (text: string): void => {
    const el = field.current
    const start = el?.selectionStart ?? input.length
    const end = el?.selectionEnd ?? input.length
    const next = input.slice(0, start) + text + input.slice(end)
    setInput(next)
    requestAnimationFrame(() => {
      el?.focus()
      el?.setSelectionRange(start + text.length, start + text.length)
    })
  }

  const run = (): void => {
    const r = evaluate(input, mode, ans)
    if (!r.ok) return
    setHistory([...history.slice(-49), { input, result: formatNumber(r.value), value: r.value }])
    setInput('')
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="flex min-h-[420px] flex-col rounded-lg border border-line bg-surface">
        <div className="flex items-center justify-between border-b border-line px-4 py-2">
          <Segmented
            label="Angle unit"
            value={mode}
            onChange={setMode}
            options={[
              { value: 'deg', label: 'Degrees' },
              { value: 'rad', label: 'Radians' },
            ]}
          />
          {history.length ? (
            <Button
              size="sm"
              variant="ghost"
              icon={<Trash2 className="size-3.5" aria-hidden />}
              onClick={() => setHistory([])}
            >
              Clear history
            </Button>
          ) : null}
        </div>
        <ol
          className="flex flex-1 flex-col justify-end gap-1 overflow-y-auto px-4 py-3"
          aria-label="History"
        >
          {history.length === 0 ? (
            <li className="text-ink-3">
              Type a calculation, for example <code>0.25 × NA</code> or <code>sin 30 + 2²</code>,
              and press Enter. Click a line to use it again.
            </li>
          ) : null}
          {history.map((line, i) => (
            <li key={i}>
              <button
                type="button"
                onClick={() => insert(line.input)}
                className="flex w-full items-baseline justify-between gap-4 rounded-md px-2 py-1 text-left hover:bg-hover"
              >
                <span className="truncate text-ink-2">{line.input}</span>
                <span className="shrink-0 font-semibold text-ink tabular-nums">
                  = {line.result}
                </span>
              </button>
            </li>
          ))}
        </ol>
        <form
          className="border-t border-line px-4 py-3"
          onSubmit={(e) => {
            e.preventDefault()
            run()
          }}
        >
          <div className="flex items-center gap-2">
            <Input
              ref={field}
              aria-label="Calculation"
              autoFocus
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'ArrowUp' && !input && history.length)
                  setInput(history[history.length - 1]?.input ?? '')
                if (e.key === 'Escape') setInput('')
              }}
              placeholder="e.g. 2.5 × 10^-3 × 58.44"
              className="h-11 font-mono text-[1.0625rem]"
            />
            <Button
              type="submit"
              variant="primary"
              className="h-11 px-4"
              disabled={!preview?.ok}
              icon={<CornerDownLeft className="size-4" aria-hidden />}
            >
              =
            </Button>
          </div>
          <p
            className={cn(
              'mt-1.5 h-5 text-right tabular-nums',
              preview && !preview.ok ? 'text-ink-3' : 'text-ink-2',
            )}
            aria-live="polite"
          >
            {preview ? (preview.ok ? `= ${formatNumber(preview.value)}` : preview.error) : ''}
          </p>
        </form>
      </div>

      <div className="flex flex-col gap-4">
        <div className="grid grid-cols-5 gap-1.5">
          {KEYS.flat().map(([label, text]) => (
            <button
              key={label}
              type="button"
              onClick={() => insert(text)}
              className="h-10 rounded-md bg-sunken font-medium text-ink transition-colors hover:bg-active"
            >
              {label}
            </button>
          ))}
        </div>
        <div>
          <p className="mb-1.5 text-2xs text-ink-3">Data book constants</p>
          <ul className="rounded-lg border border-line bg-surface">
            {CONSTANTS.slice(2).map((c) => (
              <li key={c.name} className="border-b border-line last:border-b-0">
                <button
                  type="button"
                  onClick={() => insert(c.name)}
                  className="flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-hover"
                >
                  <code className="w-8 font-semibold text-ink">{c.name}</code>
                  <span className="min-w-0 flex-1 truncate text-2xs text-ink-2">{c.label}</span>
                  <span className="text-2xs text-ink-3 tabular-nums">{formatNumber(c.value)}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  )
}

interface Plot {
  fn: string
}

function NumberField({
  label,
  value,
  onChange,
}: {
  label: string
  value: number
  onChange: (v: number) => void
}) {
  const [draft, setDraft] = useState<string | null>(null)
  return (
    <label className="flex items-center gap-1.5 text-2xs text-ink-3">
      {label}
      <Input
        aria-label={label}
        value={draft ?? String(value)}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => {
          const n = Number(draft)
          if (draft !== null && Number.isFinite(n)) onChange(n)
          setDraft(null)
        }}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        className="h-8 w-16 px-2 text-right tabular-nums"
      />
    </label>
  )
}

function Grapher() {
  const [plots, setPlots] = useSetting<Plot[]>('calculator.plots', [{ fn: 'x^2 - 2' }])
  const [win, setWin] = useSetting('calculator.window', { x0: -5, x1: 5, y0: -5, y1: 5 })
  const valid = plots.filter((p) => p.fn.trim() && compileFormula(p.fn))
  const okWindow = win.x1 > win.x0 && win.y1 > win.y0
  const spec = JSON.stringify({
    x: [win.x0, win.x1],
    y: [win.y0, win.y1],
    curves: valid.map((p, i) => ({ fn: p.fn, label: `y = ${p.fn}`, second: i % 2 === 1 })),
  })
  return (
    <div className="grid gap-6 lg:grid-cols-[320px_minmax(0,1fr)]">
      <div className="flex flex-col gap-2">
        {plots.map((p, i) => {
          const bad = p.fn.trim() !== '' && !compileFormula(p.fn)
          return (
            <div key={i} className="flex items-center gap-2">
              <span className="w-8 shrink-0 text-ink-3">y =</span>
              <Input
                aria-label={`Function ${i + 1}`}
                value={p.fn}
                onChange={(e) =>
                  setPlots(plots.map((q, j) => (j === i ? { fn: e.target.value } : q)))
                }
                placeholder="e.g. 2sin(x) + 1"
                className={cn('font-mono', bad && 'ring-danger')}
              />
              <IconButton
                label={`Remove function ${i + 1}`}
                size="sm"
                onClick={() => setPlots(plots.filter((_, j) => j !== i))}
              >
                <X className="size-3.5" aria-hidden />
              </IconButton>
            </div>
          )
        })}
        {plots.length < 4 ? (
          <Button
            size="sm"
            variant="ghost"
            className="self-start"
            icon={<Plus className="size-3.5" aria-hidden />}
            onClick={() => setPlots([...plots, { fn: '' }])}
          >
            Add a function
          </Button>
        ) : null}
        <div className="mt-3 grid grid-cols-2 gap-2">
          <NumberField label="x from" value={win.x0} onChange={(x0) => setWin({ ...win, x0 })} />
          <NumberField label="to" value={win.x1} onChange={(x1) => setWin({ ...win, x1 })} />
          <NumberField label="y from" value={win.y0} onChange={(y0) => setWin({ ...win, y0 })} />
          <NumberField label="to" value={win.y1} onChange={(y1) => setWin({ ...win, y1 })} />
        </div>
        <p className="mt-2 text-2xs text-ink-3">
          Use x, + − × ÷ ^, brackets, sin, cos, tan (radians), sqrt, ln, log, e and π.
        </p>
      </div>
      <div className="min-w-0">
        {okWindow ? (
          <GraphBlock code={spec} />
        ) : (
          <p className="p-6 text-ink-3">The window needs “from” smaller than “to”.</p>
        )}
      </div>
    </div>
  )
}

/** Scientific calculator and a simple grapher, for Maths and Chemistry. */
export function CalculatorView() {
  const [tab, setTab] = useSetting<'calc' | 'graph'>('calculator.tab', 'calc')
  return (
    <div>
      <Segmented
        label="Tool"
        className="mb-5"
        value={tab}
        onChange={setTab}
        options={[
          { value: 'calc', label: 'Scientific' },
          { value: 'graph', label: 'Grapher' },
        ]}
      />
      {tab === 'calc' ? <Calculator /> : <Grapher />}
    </div>
  )
}
