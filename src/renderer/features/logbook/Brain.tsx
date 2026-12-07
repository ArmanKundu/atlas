import { useMemo, useState } from 'react'
import { Brain as BrainIcon, Sparkles } from 'lucide-react'
import {
  brainDigest,
  brainSummary,
  LOGBOOK_SUBJECTS,
  MISTAKE_LABEL,
  type BrainNode,
  type LogbookEntry,
} from '@shared/logbook'
import { Button } from '@/design/Button'
import { Markdown } from '@/design/Markdown'
import { useNow } from '@/lib/now'
import { useSetting } from '@/lib/settings'
import { call } from '@/lib/ipc'

const colourOf = (key: string): string =>
  LOGBOOK_SUBJECTS.find((s) => s.key === key.split(':')[0])?.colour ?? '#888'

interface Placed {
  node: BrainNode
  depth: number
  x: number
  y: number
  angle: number
  parent: Placed | null
}

/** Lays the tree out in rings: subjects, then areas of study, then key knowledge. */
function place(tree: BrainNode[]): Placed[] {
  const leaves = (n: BrainNode): number =>
    n.children.length ? n.children.reduce((s, c) => s + leaves(c), 0) : 1
  const total = tree.reduce((s, n) => s + leaves(n), 0) || 1
  const radius = [0, 120, 225, 320]
  const out: Placed[] = []
  const walk = (
    nodes: BrainNode[],
    depth: number,
    from: number,
    span: number,
    parent: Placed | null,
  ) => {
    let a = from
    for (const node of nodes) {
      const share = (leaves(node) / total) * Math.PI * 2
      const angle = depth === 1 && nodes.length === 1 ? -Math.PI / 2 : a + share / 2
      const r = radius[depth] ?? 320
      const p: Placed = {
        node,
        depth,
        x: Math.cos(angle) * r,
        y: Math.sin(angle) * r,
        angle,
        parent,
      }
      out.push(p)
      walk(node.children, depth + 1, a, share, p)
      a += share
    }
    void span
  }
  walk(tree, 1, -Math.PI / 2, Math.PI * 2, null)
  return out
}

/**
 * The second brain (D-086): every logbook mistake on one map, grouped by subject, area of study
 * and key knowledge, with the patterns over time. Drawn from the entries alone; the AI is asked
 * only when the student wants a written read of it.
 */
export function Brain({ entries }: { entries: LogbookEntry[] }) {
  const now = useNow(3_600_000)
  const summary = useMemo(() => brainSummary(entries, now), [entries, now])
  const placed = useMemo(() => place(summary.tree), [summary.tree])
  const [insight, setInsight] = useSetting<{ md: string; at: number } | null>('logbook.brain', null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const peak = Math.max(1, ...summary.weekly)

  const ask = async (): Promise<void> => {
    setBusy(true)
    setError(null)
    try {
      const res = await call('ai:complete', {
        task: 'logbook_brain',
        prompt: brainDigest(entries),
        subjectId: null,
      })
      setInsight({ md: res.text.trim(), at: Date.now() })
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The AI could not be reached.')
    } finally {
      setBusy(false)
    }
  }

  if (!entries.length)
    return (
      <div className="rounded-2xl bg-sunken p-8 text-center text-ink-2">
        <BrainIcon className="mx-auto mb-2 size-8 text-ink-3" />
        Log a few mistakes and your map of what keeps costing marks appears here.
      </div>
    )

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        <Stat label="Mistakes logged" value={summary.total} />
        <Stat label="Still to fix" value={summary.open} tone="text-danger" />
        <Stat label="Mastered" value={summary.mastered} tone="text-success" />
        <Stat label="Slips" value={summary.slips} tone="text-blue" />
        <Stat label="Marks lost" value={summary.marksLost} />
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_300px]">
        <div className="overflow-hidden rounded-2xl bg-surface ring-1 ring-line">
          <svg
            viewBox="-470 -400 940 800"
            className="block h-auto w-full"
            role="img"
            aria-label="Mind map of mistakes"
          >
            {placed.map((p) => {
              const from = p.parent ?? { x: 0, y: 0 }
              return (
                <path
                  key={`l-${p.node.key}`}
                  d={`M${from.x},${from.y} Q${(from.x + p.x) / 2 + (p.y - from.y) * 0.08},${(from.y + p.y) / 2 - (p.x - from.x) * 0.08} ${p.x},${p.y}`}
                  stroke={colourOf(p.node.key)}
                  strokeOpacity={0.35}
                  strokeWidth={p.depth === 1 ? 3 : 1.6}
                  fill="none"
                />
              )
            })}
            <circle r={42} fill="#1c1c1c" />
            <text textAnchor="middle" y={-2} fill="#fff" fontSize={13} fontWeight={700}>
              My mistakes
            </text>
            <text textAnchor="middle" y={15} fill="#fff" fillOpacity={0.7} fontSize={11}>
              {summary.total} logged
            </text>
            {placed.map((p) => {
              const c = colourOf(p.node.key)
              const r =
                p.depth === 1
                  ? 30
                  : p.depth === 2
                    ? 14 + Math.min(10, p.node.count * 2)
                    : 6 + Math.min(10, p.node.count * 2.5)
              const right = Math.cos(p.angle) >= 0
              const label =
                p.node.label.length > 30 ? `${p.node.label.slice(0, 28)}…` : p.node.label
              return (
                <g key={p.node.key} transform={`translate(${p.x},${p.y})`}>
                  <circle r={r} fill={c} fillOpacity={p.depth === 1 ? 1 : 0.85} />
                  {p.node.open ? (
                    <circle
                      r={r + 3}
                      fill="none"
                      stroke="#e0201b"
                      strokeWidth={2.5}
                      strokeDasharray={`${(p.node.open / p.node.count) * 2 * Math.PI * (r + 3)} 999`}
                      transform="rotate(-90)"
                    />
                  ) : null}
                  <text
                    textAnchor="middle"
                    y={4}
                    fill="#fff"
                    fontSize={p.depth === 1 ? 13 : 10}
                    fontWeight={700}
                  >
                    {p.node.count}
                  </text>
                  {p.depth === 1 ? (
                    <text
                      textAnchor="middle"
                      y={r + 16}
                      fontSize={12}
                      fontWeight={700}
                      fill="currentColor"
                      className="fill-[var(--color-ink)]"
                    >
                      {label}
                    </text>
                  ) : (
                    <text
                      x={right ? r + 6 : -(r + 6)}
                      y={4}
                      textAnchor={right ? 'start' : 'end'}
                      fontSize={p.depth === 2 ? 11 : 10}
                      className="fill-[var(--color-ink-2)]"
                    >
                      {label}
                    </text>
                  )}
                </g>
              )
            })}
          </svg>
          <p className="border-t border-line px-4 py-2 text-2xs text-ink-3">
            Bigger circles are more mistakes; the red arc is the share still to fix.
          </p>
        </div>

        <div className="space-y-4">
          <Panel title="Mistakes per week">
            <div className="flex h-20 items-end gap-1">
              {summary.weekly.map((n, i) => (
                <div
                  key={i}
                  className="flex-1 rounded-t bg-ink/80"
                  style={{ height: `${Math.max(4, (n / peak) * 100)}%` }}
                  title={`${n}`}
                />
              ))}
            </div>
            <p className="mt-1 text-2xs text-ink-3">
              Last {summary.weekly.length} weeks, this week on the right.
            </p>
          </Panel>
          <Panel title="Why marks were lost">
            {summary.byMistake.map((m) => (
              <div key={m.type} className="mb-1.5 flex items-center gap-2 text-2xs">
                <span className="w-28 text-ink-2">{MISTAKE_LABEL[m.type]}</span>
                <span
                  className="h-2 rounded-full bg-danger/70"
                  style={{ width: `${(m.count / summary.total) * 100}%` }}
                />
                <span className="text-ink-3">{m.count}</span>
              </div>
            ))}
          </Panel>
          {summary.hotspots.length ? (
            <Panel title="Repeat offenders">
              {summary.hotspots.map((h) => (
                <p key={`${h.subject}${h.kk}`} className="text-2xs text-ink-2">
                  <b className="text-ink">{h.kk}</b> {h.title} · {h.subject} · {h.count} open
                </p>
              ))}
            </Panel>
          ) : null}
        </div>
      </div>

      <div className="rounded-2xl bg-surface p-5 ring-1 ring-line">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h3 className="font-semibold text-ink">Coach’s read</h3>
            <p className="text-2xs text-ink-3">
              {insight
                ? `Written ${new Date(insight.at).toLocaleDateString('en-AU')}`
                : 'One short AI pass over your whole logbook.'}
            </p>
          </div>
          <Button
            variant="primary"
            icon={<Sparkles className="size-4" />}
            disabled={busy}
            onClick={() => void ask()}
          >
            {busy ? 'Reading your logbook…' : insight ? 'Update' : 'Find my patterns'}
          </Button>
        </div>
        {error ? <p className="mt-3 text-danger">{error}</p> : null}
        {insight ? <Markdown className="mt-3">{insight.md}</Markdown> : null}
      </div>
    </div>
  )
}

function Stat({ label, value, tone }: { label: string; value: number; tone?: string }) {
  return (
    <div className="rounded-2xl bg-surface p-4 ring-1 ring-line">
      <p className={`text-2xl font-bold ${tone ?? 'text-ink'}`}>{value}</p>
      <p className="text-2xs text-ink-3">{label}</p>
    </div>
  )
}

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-2xl bg-surface p-4 ring-1 ring-line">
      <h4 className="mb-2 text-2xs font-semibold tracking-wide text-ink-3 uppercase">{title}</h4>
      {children}
    </div>
  )
}
