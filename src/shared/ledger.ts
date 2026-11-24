/**
 * Accounting practice: transactions entered as general-journal lines (debit one account, credit
 * another) are posted to the general ledger, then summarised in a trial balance, an income
 * statement and a balance sheet, the way VCE Accounting sets them out for a sole trader.
 */

export const ACCOUNT_TYPES = ['asset', 'liability', 'equity', 'revenue', 'expense'] as const
export type AccountType = (typeof ACCOUNT_TYPES)[number]

export const TYPE_LABELS: Record<AccountType, string> = {
  asset: 'Asset',
  liability: 'Liability',
  equity: "Owner's equity",
  revenue: 'Revenue',
  expense: 'Expense',
}

export interface Account {
  name: string
  type: AccountType
  /** Contra accounts (Drawings, Accumulated depreciation) carry the opposite normal balance. */
  contra?: boolean
  /** Current (within 12 months) or not, for the balance sheet. Assets and liabilities only. */
  current?: boolean
}

export interface Entry {
  id: string
  date: string
  narration: string
  debit: string
  credit: string
  amount: number
}

/** A small business's starting chart of accounts (perpetual inventory). */
export const DEFAULT_ACCOUNTS: Account[] = [
  { name: 'Bank', type: 'asset', current: true },
  { name: 'Accounts receivable', type: 'asset', current: true },
  { name: 'Inventory', type: 'asset', current: true },
  { name: 'Prepaid rent', type: 'asset', current: true },
  { name: 'Equipment', type: 'asset', current: false },
  { name: 'Vehicle', type: 'asset', current: false },
  { name: 'Accumulated depreciation', type: 'asset', contra: true, current: false },
  { name: 'Accounts payable', type: 'liability', current: true },
  { name: 'GST clearing', type: 'liability', current: true },
  { name: 'Loan', type: 'liability', current: false },
  { name: 'Capital', type: 'equity' },
  { name: 'Drawings', type: 'equity', contra: true },
  { name: 'Sales', type: 'revenue' },
  { name: 'Fees revenue', type: 'revenue' },
  { name: 'Cost of sales', type: 'expense' },
  { name: 'Wages', type: 'expense' },
  { name: 'Rent expense', type: 'expense' },
  { name: 'Advertising', type: 'expense' },
  { name: 'Depreciation expense', type: 'expense' },
  { name: 'Interest expense', type: 'expense' },
]

/** True when the account's balance normally sits on the debit side. */
export function normalDebit(account: Account): boolean {
  const debitType = account.type === 'asset' || account.type === 'expense'
  return account.contra ? !debitType : debitType
}

export interface LedgerLine {
  date: string
  /** The other account in the entry ("cross-reference"), as written in a ledger. */
  other: string
  debit: number
  credit: number
  /** Running balance, positive on the account's normal side. */
  balance: number
}

export interface LedgerAccount {
  account: Account
  lines: LedgerLine[]
  balance: number
}

const cents = (n: number): number => Math.round(n * 100) / 100

/** Posts every entry to its two accounts, in date order. Unknown accounts are skipped. */
export function postLedger(accounts: Account[], entries: Entry[]): LedgerAccount[] {
  const map = new Map(
    accounts.map((a) => [a.name, { account: a, lines: [] as LedgerLine[], balance: 0 }]),
  )
  const sorted = [...entries].sort((a, b) => a.date.localeCompare(b.date))
  for (const e of sorted) {
    if (!(e.amount > 0) || e.debit === e.credit) continue
    const dr = map.get(e.debit)
    const cr = map.get(e.credit)
    if (!dr || !cr) continue
    dr.balance = cents(dr.balance + (normalDebit(dr.account) ? e.amount : -e.amount))
    dr.lines.push({
      date: e.date,
      other: e.credit,
      debit: e.amount,
      credit: 0,
      balance: dr.balance,
    })
    cr.balance = cents(cr.balance + (normalDebit(cr.account) ? -e.amount : e.amount))
    cr.lines.push({ date: e.date, other: e.debit, debit: 0, credit: e.amount, balance: cr.balance })
  }
  return [...map.values()]
}

export interface TrialBalance {
  rows: { name: string; debit: number; credit: number }[]
  debit: number
  credit: number
  balanced: boolean
}

export function trialBalance(ledger: LedgerAccount[]): TrialBalance {
  const rows = ledger
    .filter((l) => l.balance !== 0)
    .map((l) => {
      // A balance on the "wrong" side (a bank overdraft) shows in the other column.
      const onDebit = normalDebit(l.account) === l.balance > 0
      return {
        name: l.account.name,
        debit: onDebit ? Math.abs(l.balance) : 0,
        credit: onDebit ? 0 : Math.abs(l.balance),
      }
    })
  const debit = cents(rows.reduce((n, r) => n + r.debit, 0))
  const credit = cents(rows.reduce((n, r) => n + r.credit, 0))
  return { rows, debit, credit, balanced: Math.abs(debit - credit) < 0.005 }
}

export interface Statements {
  revenue: { name: string; amount: number }[]
  expenses: { name: string; amount: number }[]
  totalRevenue: number
  totalExpenses: number
  netProfit: number
  currentAssets: { name: string; amount: number }[]
  nonCurrentAssets: { name: string; amount: number }[]
  currentLiabilities: { name: string; amount: number }[]
  nonCurrentLiabilities: { name: string; amount: number }[]
  totalAssets: number
  totalLiabilities: number
  capital: number
  drawings: number
  equity: number
  /** Assets = Liabilities + Owner's equity. */
  balances: boolean
}

export function statements(ledger: LedgerAccount[]): Statements {
  const pick = (test: (a: Account) => boolean): { name: string; amount: number }[] =>
    ledger
      .filter((l) => test(l.account) && l.balance !== 0)
      .map((l) => ({ name: l.account.name, amount: l.account.contra ? -l.balance : l.balance }))
  const sum = (rows: { amount: number }[]): number => cents(rows.reduce((n, r) => n + r.amount, 0))
  const revenue = pick((a) => a.type === 'revenue')
  const expenses = pick((a) => a.type === 'expense')
  const totalRevenue = sum(revenue)
  const totalExpenses = sum(expenses)
  const netProfit = cents(totalRevenue - totalExpenses)
  const currentAssets = pick((a) => a.type === 'asset' && a.current !== false)
  const nonCurrentAssets = pick((a) => a.type === 'asset' && a.current === false)
  const currentLiabilities = pick((a) => a.type === 'liability' && a.current !== false)
  const nonCurrentLiabilities = pick((a) => a.type === 'liability' && a.current === false)
  const totalAssets = cents(sum(currentAssets) + sum(nonCurrentAssets))
  const totalLiabilities = cents(sum(currentLiabilities) + sum(nonCurrentLiabilities))
  const capital = sum(pick((a) => a.type === 'equity' && !a.contra))
  const drawings = -sum(pick((a) => a.type === 'equity' && !!a.contra))
  const equity = cents(capital + netProfit - drawings)
  return {
    revenue,
    expenses,
    totalRevenue,
    totalExpenses,
    netProfit,
    currentAssets,
    nonCurrentAssets,
    currentLiabilities,
    nonCurrentLiabilities,
    totalAssets,
    totalLiabilities,
    capital,
    drawings,
    equity,
    balances: Math.abs(totalAssets - (totalLiabilities + equity)) < 0.005,
  }
}

/** Money the way Accounting writes it: whole dollars with commas, losses in brackets. */
export function money(n: number): string {
  const text = Math.abs(n).toLocaleString('en-AU', {
    minimumFractionDigits: Number.isInteger(n) ? 0 : 2,
    maximumFractionDigits: 2,
  })
  return n < 0 ? `(${text})` : text
}
