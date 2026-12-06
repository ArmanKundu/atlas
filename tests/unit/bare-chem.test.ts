import { describe, expect, it } from 'vitest'
import { wrapBareChem } from '@shared/bare-chem'

describe('wrapBareChem', () => {
  it('wraps bare chemistry in running text', () => {
    expect(wrapBareChem('The salt bridge contains \\ce{KNO3(aq)}.')).toBe(
      'The salt bridge contains $\\ce{KNO3(aq)}$.',
    )
  })
  it('balances nested braces', () => {
    expect(wrapBareChem('towards the \\ce{Zn^{2+}} half-cell and \\ce{K+} ions')).toBe(
      'towards the $\\ce{Zn^{2+}}$ half-cell and $\\ce{K+}$ ions',
    )
  })
  it('leaves delimited maths and code alone', () => {
    const text = 'Already $\\ce{H2O}$ and $$\\ce{A -> B}$$ and `\\ce{x}` stay; \\pu{25 mL} moves.'
    expect(wrapBareChem(text)).toBe(
      'Already $\\ce{H2O}$ and $$\\ce{A -> B}$$ and `\\ce{x}` stay; $\\pu{25 mL}$ moves.',
    )
  })
  it('handles bare chemistry after earlier inline maths', () => {
    expect(wrapBareChem('At $t_1$ add \\ce{I2(aq)} of $0.004$ M')).toBe(
      'At $t_1$ add $\\ce{I2(aq)}$ of $0.004$ M',
    )
  })
  it('leaves an unclosed command as written', () => {
    expect(wrapBareChem('broken \\ce{H2O')).toBe('broken \\ce{H2O')
  })
})
