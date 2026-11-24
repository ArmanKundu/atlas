import { useState } from 'react'
import { ArrowDown } from 'lucide-react'
import {
  C_NMR_SHIFTS,
  DATA_CONSTANTS,
  ELECTROCHEMICAL_SERIES,
  FORMULAS,
  H_NMR_SHIFTS,
  INDICATORS,
  indicatorsFor,
  IR_ABSORPTIONS,
  predictCell,
  SI_PREFIXES,
  UNIT_CONVERSIONS,
} from '@shared/databook'
import { Input, Select } from '@/design/Form'
import { Segmented } from '@/design/Segmented'
import { cn } from '@/lib/cn'
import { useSetting } from '@/lib/settings'

type Tab = 'constants' | 'electro' | 'formulas' | 'indicators' | 'spectra'

function Table({
  head,
  rows,
  className,
}: {
  head: string[]
  rows: (string | number)[][]
  className?: string
}) {
  return (
    <div className={cn('overflow-x-auto rounded-lg border border-line', className)}>
      <table className="w-full border-collapse text-left">
        <thead className="bg-sunken text-2xs text-ink-2">
          <tr>
            {head.map((h) => (
              <th key={h} scope="col" className="px-3 py-2 font-medium">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-t border-line">
              {r.map((cell, j) => (
                <td key={j} className={cn('px-3 py-2', j === 0 ? 'text-ink' : 'text-ink-2')}>
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function Constants() {
  return (
    <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
      <section>
        <h3 className="mb-2 font-medium text-ink">Physical constants</h3>
        <Table
          head={['Quantity', 'Symbol', 'Value']}
          rows={DATA_CONSTANTS.map((c) => [c.name, c.symbol, `${c.value} ${c.unit}`])}
        />
      </section>
      <div className="flex flex-col gap-6">
        <section>
          <h3 className="mb-2 font-medium text-ink">SI prefixes</h3>
          <Table
            head={['Prefix', 'Symbol', 'Factor']}
            rows={SI_PREFIXES.map((p) => [p.prefix, p.symbol, p.factor])}
          />
        </section>
        <section>
          <h3 className="mb-2 font-medium text-ink">Units</h3>
          <ul className="flex flex-col gap-1.5 rounded-lg border border-line p-3 text-ink-2">
            {UNIT_CONVERSIONS.map((u) => (
              <li key={u} className="tabular-nums">
                {u}
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  )
}

function Electrochemistry() {
  const [a, setA] = useState(ELECTROCHEMICAL_SERIES.findIndex((h) => h.oxidant === 'Cu²⁺'))
  const [b, setB] = useState(ELECTROCHEMICAL_SERIES.findIndex((h) => h.oxidant === 'Zn²⁺'))
  const halfA = ELECTROCHEMICAL_SERIES[a]
  const halfB = ELECTROCHEMICAL_SERIES[b]
  const cell = halfA && halfB ? predictCell(halfA, halfB) : null
  const pick = (i: number): void => {
    // Clicking a row replaces the half-cell picked longer ago.
    if (i === a || i === b) return
    setA(b)
    setB(i)
  }
  const sign = (n: number): string => (n > 0 ? `+${n.toFixed(2)}` : n.toFixed(2))

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
      <section>
        <h3 className="mb-1 font-medium text-ink">Electrochemical series</h3>
        <p className="mb-3 text-ink-3">
          Standard reduction potentials at 25 °C. Click two half-equations to build a cell.
        </p>
        <div className="flex gap-3">
          <div
            aria-hidden
            className="hidden w-5 flex-col items-center justify-between py-2 text-2xs text-ink-3 sm:flex"
          >
            <span className="[writing-mode:vertical-rl]">stronger oxidant</span>
            <ArrowDown className="size-3.5" />
            <span className="[writing-mode:vertical-rl]">stronger reductant</span>
          </div>
          <div className="min-w-0 flex-1 overflow-hidden rounded-lg border border-line">
            <table className="w-full border-collapse text-left">
              <thead className="bg-sunken text-2xs text-ink-2">
                <tr>
                  <th scope="col" className="px-3 py-2 font-medium">
                    Reaction
                  </th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">
                    E° (V)
                  </th>
                </tr>
              </thead>
              <tbody>
                {ELECTROCHEMICAL_SERIES.map((h, i) => {
                  const role =
                    cell && h === cell.cathode
                      ? 'cathode'
                      : cell && h === cell.anode
                        ? 'anode'
                        : null
                  return (
                    <tr
                      key={h.equation}
                      onClick={() => pick(i)}
                      aria-selected={role !== null}
                      className={cn(
                        'cursor-pointer border-t border-line',
                        role === 'cathode'
                          ? 'bg-success/10'
                          : role === 'anode'
                            ? 'bg-warning/10'
                            : 'hover:bg-hover',
                      )}
                    >
                      <td className="px-3 py-1.5 text-ink">
                        {h.equation}
                        {role ? (
                          <span className="ml-2 text-2xs text-ink-3">
                            {role === 'cathode' ? 'cathode (+)' : 'anode (−)'}
                          </span>
                        ) : null}
                      </td>
                      <td className="px-3 py-1.5 text-right text-ink-2 tabular-nums">
                        {sign(h.e0)}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      </section>
      <aside className="flex flex-col gap-3 lg:sticky lg:top-4 lg:self-start">
        <h3 className="font-medium text-ink">Galvanic cell</h3>
        {[
          { value: a, set: setA, label: 'First half-cell' },
          { value: b, set: setB, label: 'Second half-cell' },
        ].map((s) => (
          <Select
            key={s.label}
            aria-label={s.label}
            value={s.value}
            onChange={(e) => s.set(Number(e.target.value))}
          >
            {ELECTROCHEMICAL_SERIES.map((h, i) => (
              <option key={h.equation} value={i}>
                {h.oxidant} / {h.reductant} ({sign(h.e0)} V)
              </option>
            ))}
          </Select>
        ))}
        {cell ? (
          <div className="rounded-lg border border-line bg-surface p-4">
            <p className="text-2xs text-ink-3">Standard cell potential</p>
            <p className="text-[1.75rem] leading-9 font-semibold text-ink tabular-nums">
              {cell.emf.toFixed(2)} V
            </p>
            <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-ink-2">
              <dt className="text-ink-3">Cathode (+)</dt>
              <dd>
                {cell.reduced} is reduced
                <br />
                <span className="text-2xs">{cell.cathode.equation}</span>
              </dd>
              <dt className="text-ink-3">Anode (−)</dt>
              <dd>
                {cell.oxidised} is oxidised
                <br />
                <span className="text-2xs">reverse of {cell.anode.equation}</span>
              </dd>
              <dt className="text-ink-3">Electrons</dt>
              <dd>flow from anode to cathode through the wire</dd>
            </dl>
            <p className="mt-3 text-2xs text-ink-3">
              E°cell = E°(cathode) − E°(anode). Standard conditions only; real cells also depend on
              concentration, temperature and rate.
            </p>
          </div>
        ) : (
          <p className="text-ink-3">Pick two different half-cells.</p>
        )}
      </aside>
    </div>
  )
}

function Formulas() {
  return (
    <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {FORMULAS.map((f) => (
        <li key={f.name} className="rounded-lg border border-line bg-surface p-4">
          <p className="text-2xs text-ink-3">{f.name}</p>
          <p className="mt-1 text-[1.0625rem] font-medium text-ink">{f.formula}</p>
          {f.note ? <p className="mt-1 text-2xs text-ink-3">{f.note}</p> : null}
        </li>
      ))}
    </ul>
  )
}

function Indicators() {
  const [ph, setPh] = useState('')
  const value = Number(ph)
  const valid = ph.trim() !== '' && Number.isFinite(value) && value >= 0 && value <= 14
  const suited = valid ? new Set(indicatorsFor(value).map((i) => i.name)) : null
  const x = (p: number): string => `${(p / 14) * 100}%`
  return (
    <div className="flex flex-col gap-4">
      <label className="flex flex-wrap items-center gap-2 text-ink-2">
        pH at the equivalence point
        <Input
          aria-label="pH at the equivalence point"
          inputMode="decimal"
          value={ph}
          placeholder="e.g. 8.7"
          onChange={(e) => setPh(e.target.value)}
          className="w-24"
        />
        <span className="text-2xs text-ink-3">
          Strong acid + strong base ≈ 7, weak acid + strong base above 7, strong acid + weak base
          below 7.
        </span>
      </label>
      <div className="rounded-lg border border-line p-4">
        <div className="relative mb-2 ml-40 h-4 text-2xs text-ink-3">
          {Array.from({ length: 15 }, (_, i) => (
            <span key={i} className="absolute -translate-x-1/2 tabular-nums" style={{ left: x(i) }}>
              {i}
            </span>
          ))}
        </div>
        <ul className="flex flex-col gap-2">
          {INDICATORS.map((ind) => {
            const dim = suited !== null && !suited.has(ind.name)
            return (
              <li key={ind.name} className={cn('flex items-center', dim && 'opacity-40')}>
                <span className="w-40 shrink-0 pr-3 text-ink">
                  {ind.name}
                  <span className="block text-2xs text-ink-3">
                    {ind.acid} → {ind.base}, {ind.range[0]}–{ind.range[1]}
                  </span>
                </span>
                <div className="relative h-6 flex-1 rounded bg-sunken">
                  <div
                    className="absolute inset-y-0 left-0 rounded-l"
                    style={{ width: x(ind.range[0]), background: ind.colours[0], opacity: 0.55 }}
                  />
                  <div
                    className="absolute inset-y-0"
                    style={{
                      left: x(ind.range[0]),
                      width: `${((ind.range[1] - ind.range[0]) / 14) * 100}%`,
                      background: `linear-gradient(to right, ${ind.colours[0]}, ${ind.colours[1]})`,
                    }}
                  />
                  <div
                    className="absolute inset-y-0 right-0 rounded-r"
                    style={{ left: x(ind.range[1]), background: ind.colours[1], opacity: 0.55 }}
                  />
                  {valid ? (
                    <div
                      aria-hidden
                      className="absolute -inset-y-1 w-0.5 bg-ink"
                      style={{ left: x(value) }}
                    />
                  ) : null}
                </div>
              </li>
            )
          })}
        </ul>
      </div>
      {valid ? (
        <p className="text-ink-2">
          {suited && suited.size
            ? `Suits a pH of ${value}: ${[...suited].join(', ')}. Choose one whose colour change sits inside the steep part of the titration curve.`
            : `None of these change colour near pH ${value}.`}
        </p>
      ) : null}
    </div>
  )
}

function Spectra() {
  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <section>
        <h3 className="mb-2 font-medium text-ink">Infrared absorption (cm⁻¹)</h3>
        <Table
          head={['Bond', 'Found in', 'Wavenumber']}
          rows={IR_ABSORPTIONS.map((r) => [r.bond, r.where, r.range])}
        />
      </section>
      <section>
        <h3 className="mb-2 font-medium text-ink">¹H NMR chemical shift (ppm)</h3>
        <Table
          head={['Environment', 'δ']}
          rows={H_NMR_SHIFTS.map((r) => [r.environment, r.shift])}
        />
      </section>
      <section>
        <h3 className="mb-2 font-medium text-ink">¹³C NMR chemical shift (ppm)</h3>
        <Table
          head={['Environment', 'δ']}
          rows={C_NMR_SHIFTS.map((r) => [r.environment, r.shift])}
        />
      </section>
      <p className="text-2xs text-ink-3 lg:col-span-3">
        Typical ranges. Your exam’s data book is the one to use in the exam; check its values when
        they differ.
      </p>
    </div>
  )
}

/** The Chemistry data book: constants, formulas, the electrochemical series and spectroscopy data. */
export function DataBook() {
  const [tab, setTab] = useSetting<Tab>('databook.tab', 'constants')
  return (
    <div>
      <Segmented
        label="Section"
        value={tab}
        onChange={setTab}
        className="mb-5"
        options={[
          { value: 'constants', label: 'Constants and units' },
          { value: 'electro', label: 'Electrochemical series' },
          { value: 'formulas', label: 'Formulas' },
          { value: 'indicators', label: 'Indicators' },
          { value: 'spectra', label: 'Spectroscopy' },
        ]}
      />
      {tab === 'constants' ? <Constants /> : null}
      {tab === 'electro' ? <Electrochemistry /> : null}
      {tab === 'formulas' ? <Formulas /> : null}
      {tab === 'indicators' ? <Indicators /> : null}
      {tab === 'spectra' ? <Spectra /> : null}
    </div>
  )
}
