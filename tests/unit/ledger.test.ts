import { describe, expect, it } from 'vitest'
import {
  DEFAULT_ACCOUNTS,
  money,
  postLedger,
  statements,
  trialBalance,
  type Entry,
} from '../../src/shared/ledger'

let n = 0
const entry = (date: string, debit: string, credit: string, amount: number): Entry => ({
  id: String(n++),
  date,
  narration: '',
  debit,
  credit,
  amount,
})

const ENTRIES: Entry[] = [
  entry('2026-03-01', 'Bank', 'Capital', 20000),
  entry('2026-03-02', 'Equipment', 'Bank', 6000),
  entry('2026-03-03', 'Inventory', 'Accounts payable', 4000),
  entry('2026-03-05', 'Accounts receivable', 'Sales', 3000),
  entry('2026-03-05', 'Cost of sales', 'Inventory', 1800),
  entry('2026-03-10', 'Wages', 'Bank', 700),
  entry('2026-03-15', 'Drawings', 'Bank', 500),
  entry('2026-03-20', 'Bank', 'Accounts receivable', 1000),
]

describe('accounting workbook', () => {
  it('posts double entries with running balances', () => {
    const ledger = postLedger(DEFAULT_ACCOUNTS, ENTRIES)
    const bank = ledger.find((l) => l.account.name === 'Bank')
    expect(bank?.balance).toBe(20000 - 6000 - 700 - 500 + 1000)
    expect(bank?.lines.map((l) => l.other)).toEqual([
      'Capital',
      'Equipment',
      'Wages',
      'Drawings',
      'Accounts receivable',
    ])
    expect(ledger.find((l) => l.account.name === 'Inventory')?.balance).toBe(2200)
    expect(ledger.find((l) => l.account.name === 'Drawings')?.balance).toBe(500)
  })

  it('balances the trial balance', () => {
    const tb = trialBalance(postLedger(DEFAULT_ACCOUNTS, ENTRIES))
    expect(tb.balanced).toBe(true)
    expect(tb.debit).toBe(tb.credit)
    expect(tb.rows.find((r) => r.name === 'Drawings')).toMatchObject({ debit: 500, credit: 0 })
  })

  it('shows an overdraft on the credit side', () => {
    const tb = trialBalance(
      postLedger(DEFAULT_ACCOUNTS, [entry('2026-01-01', 'Equipment', 'Bank', 100)]),
    )
    expect(tb.rows.find((r) => r.name === 'Bank')).toMatchObject({ debit: 0, credit: 100 })
  })

  it('prepares the income statement and balance sheet', () => {
    const s = statements(postLedger(DEFAULT_ACCOUNTS, ENTRIES))
    expect(s.totalRevenue).toBe(3000)
    expect(s.totalExpenses).toBe(2500)
    expect(s.netProfit).toBe(500)
    expect(s.drawings).toBe(500)
    expect(s.equity).toBe(20000)
    expect(s.totalAssets).toBe(24000)
    expect(s.totalLiabilities).toBe(4000)
    expect(s.balances).toBe(true)
  })

  it('writes money the Accounting way', () => {
    expect(money(12500)).toBe('12,500')
    expect(money(-300)).toBe('(300)')
    expect(money(10.5)).toBe('10.50')
  })
})
