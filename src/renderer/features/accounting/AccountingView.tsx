import { useState, type ReactNode } from 'react'
import { Check, Plus, Trash2, TriangleAlert } from 'lucide-react'
import {
  ACCOUNT_TYPES,
  DEFAULT_ACCOUNTS,
  money,
  postLedger,
  statements,
  trialBalance,
  TYPE_LABELS,
  type Account,
  type AccountType,
  type Entry,
} from '@shared/ledger'
import { Button, IconButton } from '@/design/Button'
import { Input, Select } from '@/design/Form'
import { Segmented } from '@/design/Segmented'
import { cn } from '@/lib/cn'
import { useSetting } from '@/lib/settings'

interface Workbook {
  accounts: Account[]
  entries: Entry[]
}

const EMPTY: Workbook = { accounts: DEFAULT_ACCOUNTS, entries: [] }

const id = (): string => Math.random().toString(36).slice(2, 10)

/** An invented month of trading for a small shop, to show how everything flows. */
function example(): Workbook {
  const e = (date: string, narration: string, debit: string, credit: string, amount: number) => ({
    id: id(),
    date,
    narration,
    debit,
    credit,
    amount,
  })
  return {
    accounts: DEFAULT_ACCOUNTS,
    entries: [
      e('2026-03-01', 'Owner contributed cash', 'Bank', 'Capital', 20000),
      e('2026-03-02', 'Bought shop equipment', 'Equipment', 'Bank', 6000),
      e('2026-03-03', 'Inventory bought on credit', 'Inventory', 'Accounts payable', 4000),
      e('2026-03-05', 'Credit sale', 'Accounts receivable', 'Sales', 3000),
      e('2026-03-05', 'Cost of the credit sale', 'Cost of sales', 'Inventory', 1800),
      e('2026-03-10', 'Paid wages', 'Wages', 'Bank', 700),
      e('2026-03-15', 'Owner took cash', 'Drawings', 'Bank', 500),
      e('2026-03-20', 'Debtor paid part of account', 'Bank', 'Accounts receivable', 1000),
      e(
        '2026-03-31',
        'Depreciation for March',
        'Depreciation expense',
        'Accumulated depreciation',
        100,
      ),
    ],
  }
}

function Table({
  head,
  children,
  foot,
}: {
  head: string[]
  children: ReactNode
  foot?: ReactNode
}) {
  return (
    <table className="w-full border-collapse text-left tabular-nums">
      <thead>
        <tr className="border-b border-line-strong text-2xs text-ink-3">
          {head.map((h, i) => (
            <th
              key={h}
              className={cn('px-3 py-2 font-medium', i >= head.length - 2 && 'text-right')}
            >
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>{children}</tbody>
      {foot ? <tfoot>{foot}</tfoot> : null}
    </table>
  )
}

const td = 'border-b border-line px-3 py-2'
const num = cn(td, 'text-right')

function Journal({ book, setBook }: { book: Workbook; setBook: (b: Workbook) => void }) {
  const names = book.accounts.map((a) => a.name)
  const [draft, setDraft] = useState({
    date: new Date().toISOString().slice(0, 10),
    narration: '',
    debit: 'Bank',
    credit: 'Sales',
    amount: '',
  })
  const amount = Number(draft.amount)
  const valid = amount > 0 && draft.debit !== draft.credit
  const add = (): void => {
    if (!valid) return
    setBook({ ...book, entries: [...book.entries, { ...draft, id: id(), amount }] })
    setDraft({ ...draft, narration: '', amount: '' })
  }
  const sorted = [...book.entries].sort((a, b) => a.date.localeCompare(b.date))
  return (
    <div>
      <form
        className="mb-4 grid grid-cols-[140px_1fr_1fr_110px_auto] items-end gap-2 rounded-lg border border-line bg-surface p-3"
        onSubmit={(e) => {
          e.preventDefault()
          add()
        }}
      >
        <label className="text-2xs text-ink-3">
          Date
          <Input
            type="date"
            value={draft.date}
            onChange={(e) => setDraft({ ...draft, date: e.target.value })}
            className="mt-1 h-8"
          />
        </label>
        <label className="text-2xs text-ink-3">
          Debit (Dr)
          <Select
            value={draft.debit}
            onChange={(e) => setDraft({ ...draft, debit: e.target.value })}
            className="mt-1 h-8"
          >
            {names.map((n) => (
              <option key={n}>{n}</option>
            ))}
          </Select>
        </label>
        <label className="text-2xs text-ink-3">
          Credit (Cr)
          <Select
            value={draft.credit}
            onChange={(e) => setDraft({ ...draft, credit: e.target.value })}
            className="mt-1 h-8"
          >
            {names.map((n) => (
              <option key={n}>{n}</option>
            ))}
          </Select>
        </label>
        <label className="text-2xs text-ink-3">
          Amount ($)
          <Input
            inputMode="decimal"
            value={draft.amount}
            onChange={(e) => setDraft({ ...draft, amount: e.target.value })}
            className="mt-1 h-8 text-right"
          />
        </label>
        <Button
          type="submit"
          variant="primary"
          disabled={!valid}
          icon={<Plus className="size-3.5" aria-hidden />}
        >
          Journal
        </Button>
        <Input
          aria-label="Narration"
          placeholder="Narration, e.g. Credit sale to J. Smith, Invoice 102"
          value={draft.narration}
          onChange={(e) => setDraft({ ...draft, narration: e.target.value })}
          className="col-span-5 h-8"
        />
      </form>
      {sorted.length ? (
        <Table head={['Date', 'Details', 'Debit', 'Credit']}>
          {sorted.map((e) => (
            <tr key={e.id} className="group align-top">
              <td className={cn(td, 'w-28 text-ink-2')}>{e.date}</td>
              <td className={td}>
                <div className="text-ink">{e.debit}</div>
                <div className="pl-6 text-ink">{e.credit}</div>
                {e.narration ? (
                  <div className="mt-0.5 text-2xs text-ink-3 italic">{e.narration}</div>
                ) : null}
              </td>
              <td className={num}>{money(e.amount)}</td>
              <td className={num}>
                <div className="flex items-start justify-end gap-2">
                  <span className="mt-5">{money(e.amount)}</span>
                  <IconButton
                    label="Delete entry"
                    size="sm"
                    className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
                    onClick={() =>
                      setBook({ ...book, entries: book.entries.filter((x) => x.id !== e.id) })
                    }
                  >
                    <Trash2 className="size-3.5" aria-hidden />
                  </IconButton>
                </div>
              </td>
            </tr>
          ))}
        </Table>
      ) : (
        <p className="py-8 text-center text-ink-3">
          No entries yet. Journal a transaction above, or load the example month.
        </p>
      )}
    </div>
  )
}

function Ledger({ book }: { book: Workbook }) {
  const ledger = postLedger(book.accounts, book.entries).filter((l) => l.lines.length)
  if (!ledger.length) return <p className="py-8 text-center text-ink-3">Nothing posted yet.</p>
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {ledger.map((l) => (
        <section key={l.account.name} className="rounded-lg border border-line bg-surface">
          <h3 className="border-b border-line px-3 py-2 font-semibold text-ink">
            {l.account.name}
            <span className="ml-2 text-2xs font-normal text-ink-3">
              {TYPE_LABELS[l.account.type]}
            </span>
          </h3>
          <Table head={['Date', 'Cross-reference', 'Dr', 'Cr', 'Balance']}>
            {l.lines.map((line, i) => (
              <tr key={i}>
                <td className={cn(td, 'text-ink-2')}>{line.date.slice(5)}</td>
                <td className={td}>{line.other}</td>
                <td className={num}>{line.debit ? money(line.debit) : ''}</td>
                <td className={num}>{line.credit ? money(line.credit) : ''}</td>
                <td className={cn(num, 'font-medium')}>{money(line.balance)}</td>
              </tr>
            ))}
          </Table>
        </section>
      ))}
    </div>
  )
}

function Status({ ok, good, bad }: { ok: boolean; good: string; bad: string }) {
  return (
    <p className={cn('mt-3 flex items-center gap-1.5', ok ? 'text-success' : 'text-danger')}>
      {ok ? (
        <Check className="size-3.5" aria-hidden />
      ) : (
        <TriangleAlert className="size-3.5" aria-hidden />
      )}
      {ok ? good : bad}
    </p>
  )
}

function Trial({ book }: { book: Workbook }) {
  const tb = trialBalance(postLedger(book.accounts, book.entries))
  return (
    <div className="max-w-[620px]">
      <Table
        head={['Account', 'Debit', 'Credit']}
        foot={
          <tr className="font-semibold text-ink">
            <td className="px-3 py-2">Totals</td>
            <td className="px-3 py-2 text-right underline decoration-double">{money(tb.debit)}</td>
            <td className="px-3 py-2 text-right underline decoration-double">{money(tb.credit)}</td>
          </tr>
        }
      >
        {tb.rows.map((r) => (
          <tr key={r.name}>
            <td className={td}>{r.name}</td>
            <td className={num}>{r.debit ? money(r.debit) : ''}</td>
            <td className={num}>{r.credit ? money(r.credit) : ''}</td>
          </tr>
        ))}
      </Table>
      <Status
        ok={tb.balanced}
        good="Debits equal credits."
        bad="The trial balance does not balance."
      />
    </div>
  )
}

function Lines({
  title,
  rows,
  total,
  totalLabel,
}: {
  title: string
  rows: { name: string; amount: number }[]
  total?: number
  totalLabel?: string
}) {
  if (!rows.length && total === undefined) return null
  return (
    <>
      <tr>
        <td colSpan={2} className="px-3 pt-4 pb-1 font-semibold text-ink">
          {title}
        </td>
      </tr>
      {rows.map((r) => (
        <tr key={r.name}>
          <td className="px-3 py-1 pl-6 text-ink-2">{r.name}</td>
          <td className="px-3 py-1 text-right tabular-nums">{money(r.amount)}</td>
        </tr>
      ))}
      {total !== undefined ? (
        <tr className="font-medium">
          <td className="px-3 py-1 pl-6">{totalLabel}</td>
          <td className="border-t border-line-strong px-3 py-1 text-right tabular-nums">
            {money(total)}
          </td>
        </tr>
      ) : null}
    </>
  )
}

function Statements({ book }: { book: Workbook }) {
  const s = statements(postLedger(book.accounts, book.entries))
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <section className="rounded-lg border border-line bg-surface pb-3">
        <h3 className="border-b border-line px-3 py-2 font-semibold text-ink">Income statement</h3>
        <table className="w-full">
          <tbody>
            <Lines
              title="Revenue"
              rows={s.revenue}
              total={s.totalRevenue}
              totalLabel="Total revenue"
            />
            <Lines
              title="Less expenses"
              rows={s.expenses}
              total={s.totalExpenses}
              totalLabel="Total expenses"
            />
            <tr className="font-semibold text-ink">
              <td className="px-3 pt-3">{s.netProfit >= 0 ? 'Net profit' : 'Net loss'}</td>
              <td className="px-3 pt-3 text-right tabular-nums underline decoration-double">
                {money(s.netProfit)}
              </td>
            </tr>
          </tbody>
        </table>
      </section>
      <section className="rounded-lg border border-line bg-surface pb-3">
        <h3 className="border-b border-line px-3 py-2 font-semibold text-ink">Balance sheet</h3>
        <table className="w-full">
          <tbody>
            <Lines title="Current assets" rows={s.currentAssets} />
            <Lines
              title="Non-current assets"
              rows={s.nonCurrentAssets}
              total={s.totalAssets}
              totalLabel="Total assets"
            />
            <Lines title="Current liabilities" rows={s.currentLiabilities} />
            <Lines
              title="Non-current liabilities"
              rows={s.nonCurrentLiabilities}
              total={s.totalLiabilities}
              totalLabel="Total liabilities"
            />
            <Lines
              title="Owner's equity"
              rows={[
                { name: 'Capital', amount: s.capital },
                {
                  name: s.netProfit >= 0 ? 'Add net profit' : 'Less net loss',
                  amount: s.netProfit,
                },
                { name: 'Less drawings', amount: -s.drawings },
              ]}
              total={s.equity}
              totalLabel="Total owner's equity"
            />
          </tbody>
        </table>
        <div className="px-3">
          <Status
            ok={s.balances}
            good="Assets = Liabilities + Owner's equity."
            bad="The accounting equation does not hold: check the entries."
          />
        </div>
      </section>
    </div>
  )
}

function Accounts({ book, setBook }: { book: Workbook; setBook: (b: Workbook) => void }) {
  const [name, setName] = useState('')
  const [type, setType] = useState<AccountType>('expense')
  const [current, setCurrent] = useState(true)
  const used = new Set(book.entries.flatMap((e) => [e.debit, e.credit]))
  return (
    <div className="max-w-[720px]">
      <form
        className="mb-4 flex flex-wrap items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          const n = name.trim()
          if (!n || book.accounts.some((a) => a.name.toLowerCase() === n.toLowerCase())) return
          const withCurrent = type === 'asset' || type === 'liability'
          setBook({
            ...book,
            accounts: [...book.accounts, { name: n, type, ...(withCurrent ? { current } : {}) }],
          })
          setName('')
        }}
      >
        <Input
          aria-label="Account name"
          placeholder="New account, e.g. Electricity"
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="h-8 w-64"
        />
        <Select
          aria-label="Account type"
          value={type}
          onChange={(e) => setType(e.target.value as AccountType)}
          className="h-8 w-44"
        >
          {ACCOUNT_TYPES.map((t) => (
            <option key={t} value={t}>
              {TYPE_LABELS[t]}
            </option>
          ))}
        </Select>
        {type === 'asset' || type === 'liability' ? (
          <Select
            aria-label="Current or non-current"
            value={current ? 'c' : 'n'}
            onChange={(e) => setCurrent(e.target.value === 'c')}
            className="h-8 w-40"
          >
            <option value="c">Current</option>
            <option value="n">Non-current</option>
          </Select>
        ) : null}
        <Button
          type="submit"
          size="sm"
          icon={<Plus className="size-3.5" aria-hidden />}
          disabled={!name.trim()}
        >
          Add account
        </Button>
      </form>
      <ul className="rounded-lg border border-line bg-surface">
        {book.accounts.map((a) => (
          <li
            key={a.name}
            className="group flex items-center gap-3 border-b border-line px-3 py-2 last:border-b-0"
          >
            <span className="flex-1 text-ink">{a.name}</span>
            <span className="text-2xs text-ink-3">
              {TYPE_LABELS[a.type]}
              {a.contra ? ' (contra)' : ''}
              {a.current === undefined ? '' : a.current ? ' · current' : ' · non-current'}
            </span>
            <IconButton
              label={`Remove ${a.name}`}
              size="sm"
              disabled={used.has(a.name)}
              className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
              onClick={() =>
                setBook({ ...book, accounts: book.accounts.filter((x) => x.name !== a.name) })
              }
            >
              <Trash2 className="size-3.5" aria-hidden />
            </IconButton>
          </li>
        ))}
      </ul>
    </div>
  )
}

type Tab = 'journal' | 'ledger' | 'trial' | 'statements' | 'accounts'

/** Accounting practice: journal, ledger, trial balance and reports from your own entries. */
export function AccountingView() {
  const [book, setBook] = useSetting<Workbook>('accounting.workbook', EMPTY)
  const [tab, setTab] = useSetting<Tab>('accounting.tab', 'journal')
  return (
    <div>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <Segmented
          label="View"
          value={tab}
          onChange={setTab}
          options={[
            { value: 'journal', label: 'General journal' },
            { value: 'ledger', label: 'Ledger' },
            { value: 'trial', label: 'Trial balance' },
            { value: 'statements', label: 'Reports' },
            { value: 'accounts', label: 'Accounts' },
          ]}
        />
        <div className="flex gap-2">
          <Button size="sm" variant="ghost" onClick={() => setBook(example())}>
            Load the example month
          </Button>
          {book.entries.length ? (
            <Button size="sm" variant="ghost" onClick={() => setBook({ ...book, entries: [] })}>
              Clear entries
            </Button>
          ) : null}
        </div>
      </div>
      {tab === 'journal' ? <Journal book={book} setBook={setBook} /> : null}
      {tab === 'ledger' ? <Ledger book={book} /> : null}
      {tab === 'trial' ? <Trial book={book} /> : null}
      {tab === 'statements' ? <Statements book={book} /> : null}
      {tab === 'accounts' ? <Accounts book={book} setBook={setBook} /> : null}
    </div>
  )
}
