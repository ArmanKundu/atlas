/**
 * Chemistry data book: the standard reference values a VCE Chemistry student looks up, and a cell
 * predictor built on the electrochemical series. Values are standard textbook data at 25 °C.
 */

export interface Constant {
  name: string
  symbol: string
  value: string
  unit: string
}

export const DATA_CONSTANTS: Constant[] = [
  { name: 'Avogadro constant', symbol: 'Nₐ', value: '6.02 × 10²³', unit: 'mol⁻¹' },
  { name: 'Charge of one electron', symbol: 'e', value: '−1.60 × 10⁻¹⁹', unit: 'C' },
  { name: 'Faraday constant', symbol: 'F', value: '96 500', unit: 'C mol⁻¹' },
  { name: 'Molar gas constant', symbol: 'R', value: '8.31', unit: 'J mol⁻¹ K⁻¹' },
  {
    name: 'Molar volume of an ideal gas at SLC (25 °C, 100 kPa)',
    symbol: 'Vₘ',
    value: '24.8',
    unit: 'L mol⁻¹',
  },
  { name: 'Ionic product of water at 25 °C', symbol: 'K_w', value: '1.00 × 10⁻¹⁴', unit: 'M²' },
  { name: 'Specific heat capacity of water', symbol: 'c', value: '4.18', unit: 'J g⁻¹ K⁻¹' },
  { name: 'Density of water at 25 °C', symbol: 'd', value: '0.997', unit: 'g mL⁻¹' },
]

export const SI_PREFIXES: { prefix: string; symbol: string; factor: string }[] = [
  { prefix: 'giga', symbol: 'G', factor: '10⁹' },
  { prefix: 'mega', symbol: 'M', factor: '10⁶' },
  { prefix: 'kilo', symbol: 'k', factor: '10³' },
  { prefix: 'deci', symbol: 'd', factor: '10⁻¹' },
  { prefix: 'centi', symbol: 'c', factor: '10⁻²' },
  { prefix: 'milli', symbol: 'm', factor: '10⁻³' },
  { prefix: 'micro', symbol: 'μ', factor: '10⁻⁶' },
  { prefix: 'nano', symbol: 'n', factor: '10⁻⁹' },
  { prefix: 'pico', symbol: 'p', factor: '10⁻¹²' },
]

export const UNIT_CONVERSIONS: string[] = [
  '0 °C = 273 K',
  '100 kPa = 1 bar = 0.987 atm = 750 mmHg',
  '1 L = 1 dm³ = 1000 cm³ = 1000 mL',
  '1 m³ = 1000 L',
  '1 t = 1000 kg = 10⁶ g',
  '1 M = 1 mol L⁻¹',
]

export interface Formula {
  name: string
  formula: string
  note?: string
}

export const FORMULAS: Formula[] = [
  { name: 'Amount from mass', formula: 'n = m / M' },
  { name: 'Amount in solution', formula: 'n = c × V', note: 'V in litres' },
  { name: 'Amount of gas at SLC', formula: 'n = V / Vₘ', note: 'Vₘ = 24.8 L mol⁻¹' },
  { name: 'Ideal gas equation', formula: 'pV = nRT', note: 'p in kPa, V in L, T in K' },
  { name: 'Dilution', formula: 'c₁V₁ = c₂V₂' },
  { name: 'Heat energy', formula: 'q = m c ΔT' },
  { name: 'Enthalpy change', formula: 'ΔH = −q / n', note: 'per mole of the limiting reactant' },
  { name: 'Electric charge', formula: 'Q = I t' },
  { name: 'Amount of electrons', formula: 'n(e⁻) = Q / F' },
  { name: 'pH', formula: 'pH = −log₁₀[H₃O⁺]' },
  { name: 'Ionic product of water', formula: 'K_w = [H₃O⁺][OH⁻]' },
  { name: 'Percentage yield', formula: '% yield = actual / theoretical × 100' },
  { name: 'Energy efficiency', formula: '% efficiency = useful energy out / energy in × 100' },
  { name: 'Retention factor', formula: 'R_f = distance by component / distance by solvent' },
]

export interface HalfEquation {
  /** Oxidised form → reduced form, written as a reduction. */
  equation: string
  oxidant: string
  reductant: string
  /** Standard reduction potential, volts at 25 °C. */
  e0: number
}

/** The electrochemical series, strongest oxidant first. */
export const ELECTROCHEMICAL_SERIES: HalfEquation[] = [
  { equation: 'F₂(g) + 2e⁻ ⇌ 2F⁻(aq)', oxidant: 'F₂', reductant: 'F⁻', e0: 2.87 },
  {
    equation: 'H₂O₂(aq) + 2H⁺(aq) + 2e⁻ ⇌ 2H₂O(l)',
    oxidant: 'H₂O₂',
    reductant: 'H₂O',
    e0: 1.77,
  },
  { equation: 'Au⁺(aq) + e⁻ ⇌ Au(s)', oxidant: 'Au⁺', reductant: 'Au', e0: 1.68 },
  { equation: 'Cl₂(g) + 2e⁻ ⇌ 2Cl⁻(aq)', oxidant: 'Cl₂', reductant: 'Cl⁻', e0: 1.36 },
  {
    equation: 'O₂(g) + 4H⁺(aq) + 4e⁻ ⇌ 2H₂O(l)',
    oxidant: 'O₂ (acidic)',
    reductant: 'H₂O',
    e0: 1.23,
  },
  { equation: 'Br₂(l) + 2e⁻ ⇌ 2Br⁻(aq)', oxidant: 'Br₂', reductant: 'Br⁻', e0: 1.09 },
  { equation: 'Ag⁺(aq) + e⁻ ⇌ Ag(s)', oxidant: 'Ag⁺', reductant: 'Ag', e0: 0.8 },
  { equation: 'Fe³⁺(aq) + e⁻ ⇌ Fe²⁺(aq)', oxidant: 'Fe³⁺', reductant: 'Fe²⁺', e0: 0.77 },
  {
    equation: 'O₂(g) + 2H⁺(aq) + 2e⁻ ⇌ H₂O₂(aq)',
    oxidant: 'O₂ (to H₂O₂)',
    reductant: 'H₂O₂',
    e0: 0.68,
  },
  { equation: 'I₂(s) + 2e⁻ ⇌ 2I⁻(aq)', oxidant: 'I₂', reductant: 'I⁻', e0: 0.54 },
  {
    equation: 'O₂(g) + 2H₂O(l) + 4e⁻ ⇌ 4OH⁻(aq)',
    oxidant: 'O₂ (neutral/basic)',
    reductant: 'OH⁻',
    e0: 0.4,
  },
  { equation: 'Cu²⁺(aq) + 2e⁻ ⇌ Cu(s)', oxidant: 'Cu²⁺', reductant: 'Cu', e0: 0.34 },
  { equation: 'Sn⁴⁺(aq) + 2e⁻ ⇌ Sn²⁺(aq)', oxidant: 'Sn⁴⁺', reductant: 'Sn²⁺', e0: 0.15 },
  { equation: 'S(s) + 2H⁺(aq) + 2e⁻ ⇌ H₂S(g)', oxidant: 'S', reductant: 'H₂S', e0: 0.14 },
  { equation: '2H⁺(aq) + 2e⁻ ⇌ H₂(g)', oxidant: 'H⁺', reductant: 'H₂', e0: 0 },
  { equation: 'Pb²⁺(aq) + 2e⁻ ⇌ Pb(s)', oxidant: 'Pb²⁺', reductant: 'Pb', e0: -0.13 },
  { equation: 'Sn²⁺(aq) + 2e⁻ ⇌ Sn(s)', oxidant: 'Sn²⁺', reductant: 'Sn', e0: -0.14 },
  { equation: 'Ni²⁺(aq) + 2e⁻ ⇌ Ni(s)', oxidant: 'Ni²⁺', reductant: 'Ni', e0: -0.25 },
  { equation: 'Co²⁺(aq) + 2e⁻ ⇌ Co(s)', oxidant: 'Co²⁺', reductant: 'Co', e0: -0.28 },
  { equation: 'Cd²⁺(aq) + 2e⁻ ⇌ Cd(s)', oxidant: 'Cd²⁺', reductant: 'Cd', e0: -0.4 },
  { equation: 'Fe²⁺(aq) + 2e⁻ ⇌ Fe(s)', oxidant: 'Fe²⁺', reductant: 'Fe', e0: -0.44 },
  { equation: 'Zn²⁺(aq) + 2e⁻ ⇌ Zn(s)', oxidant: 'Zn²⁺', reductant: 'Zn', e0: -0.76 },
  {
    equation: '2H₂O(l) + 2e⁻ ⇌ H₂(g) + 2OH⁻(aq)',
    oxidant: 'H₂O',
    reductant: 'H₂ (basic)',
    e0: -0.83,
  },
  { equation: 'Mn²⁺(aq) + 2e⁻ ⇌ Mn(s)', oxidant: 'Mn²⁺', reductant: 'Mn', e0: -1.18 },
  { equation: 'Al³⁺(aq) + 3e⁻ ⇌ Al(s)', oxidant: 'Al³⁺', reductant: 'Al', e0: -1.66 },
  { equation: 'Mg²⁺(aq) + 2e⁻ ⇌ Mg(s)', oxidant: 'Mg²⁺', reductant: 'Mg', e0: -2.37 },
  { equation: 'Na⁺(aq) + e⁻ ⇌ Na(s)', oxidant: 'Na⁺', reductant: 'Na', e0: -2.71 },
  { equation: 'Ca²⁺(aq) + 2e⁻ ⇌ Ca(s)', oxidant: 'Ca²⁺', reductant: 'Ca', e0: -2.87 },
  { equation: 'K⁺(aq) + e⁻ ⇌ K(s)', oxidant: 'K⁺', reductant: 'K', e0: -2.93 },
  { equation: 'Li⁺(aq) + e⁻ ⇌ Li(s)', oxidant: 'Li⁺', reductant: 'Li', e0: -3.04 },
]

export interface CellPrediction {
  cathode: HalfEquation
  anode: HalfEquation
  /** Standard cell potential, E°(cathode) − E°(anode), volts. */
  emf: number
  /** The species reduced at the cathode (+) and oxidised at the anode (−). */
  reduced: string
  oxidised: string
}

/**
 * A galvanic cell from two half-cells: the half with the higher E° is reduced at the cathode,
 * the other is oxidised at the anode. Null when the two halves are the same.
 */
export function predictCell(a: HalfEquation, b: HalfEquation): CellPrediction | null {
  if (a.equation === b.equation) return null
  const [cathode, anode] = a.e0 >= b.e0 ? [a, b] : [b, a]
  return {
    cathode,
    anode,
    emf: Math.round((cathode.e0 - anode.e0) * 100) / 100,
    reduced: cathode.oxidant,
    oxidised: anode.reductant,
  }
}

/** Whether an oxidant reacts with a reductant under standard conditions (oxidant higher, left). */
export function reacts(oxidant: HalfEquation, reductant: HalfEquation): boolean {
  return oxidant.e0 > reductant.e0
}

export interface Indicator {
  name: string
  range: [number, number]
  acid: string
  base: string
  /** CSS colours for the acid and base forms. */
  colours: [string, string]
}

export const INDICATORS: Indicator[] = [
  {
    name: 'Methyl orange',
    range: [3.1, 4.4],
    acid: 'red',
    base: 'yellow',
    colours: ['#d9412b', '#e8c22f'],
  },
  {
    name: 'Methyl red',
    range: [4.4, 6.2],
    acid: 'red',
    base: 'yellow',
    colours: ['#d23a3a', '#e8c22f'],
  },
  { name: 'Litmus', range: [5.0, 8.0], acid: 'red', base: 'blue', colours: ['#c9343f', '#3a5fc9'] },
  {
    name: 'Bromothymol blue',
    range: [6.0, 7.6],
    acid: 'yellow',
    base: 'blue',
    colours: ['#e3c93a', '#2f62c4'],
  },
  {
    name: 'Phenol red',
    range: [6.8, 8.4],
    acid: 'yellow',
    base: 'red',
    colours: ['#e6c53a', '#d23a55'],
  },
  {
    name: 'Phenolphthalein',
    range: [8.3, 10.0],
    acid: 'colourless',
    base: 'pink',
    colours: ['transparent', '#e04fa8'],
  },
]

/** Indicators whose colour change falls inside a titration's pH jump at equivalence. */
export function indicatorsFor(equivalencePh: number): Indicator[] {
  return INDICATORS.filter(
    (i) => equivalencePh >= i.range[0] - 0.5 && equivalencePh <= i.range[1] + 0.5,
  ).sort(
    (a, b) =>
      Math.abs((a.range[0] + a.range[1]) / 2 - equivalencePh) -
      Math.abs((b.range[0] + b.range[1]) / 2 - equivalencePh),
  )
}

export const IR_ABSORPTIONS: { bond: string; where: string; range: string }[] = [
  { bond: 'O–H', where: 'alcohols', range: '3200–3600 (broad)' },
  { bond: 'O–H', where: 'carboxylic acids', range: '2500–3300 (very broad)' },
  { bond: 'N–H', where: 'amines, amides', range: '3300–3500' },
  { bond: 'C–H', where: 'alkanes, alkenes, arenes', range: '2850–3100' },
  { bond: 'C≡N', where: 'nitriles', range: '2220–2260' },
  { bond: 'C=O', where: 'aldehydes, ketones, acids, esters, amides', range: '1670–1750 (sharp)' },
  { bond: 'C=C', where: 'alkenes', range: '1620–1680' },
  { bond: 'C–O', where: 'alcohols, esters, ethers', range: '1000–1300' },
  { bond: 'C–Cl', where: 'chloroalkanes', range: '600–800' },
]

export const H_NMR_SHIFTS: { environment: string; shift: string }[] = [
  { environment: 'R–CH₃', shift: '0.9–1.0' },
  { environment: 'R–CH₂–R', shift: '1.3–1.4' },
  { environment: 'R–OH (alcohol)', shift: '1–6 (varies)' },
  { environment: 'CH₃–CO– (next to C=O)', shift: '2.1–2.7' },
  { environment: 'R–CH₂–Cl / Br', shift: '3.4–3.7' },
  { environment: 'R–O–CH₃, R–CH₂–O– (next to O)', shift: '3.3–4.3' },
  { environment: 'R–COO–CH₂– (ester, next to O)', shift: '4.0–4.3' },
  { environment: 'Aromatic C–H', shift: '6.9–9.0' },
  { environment: 'R–CHO (aldehyde)', shift: '9.4–10.0' },
  { environment: 'R–COOH', shift: '9–13' },
]

export const C_NMR_SHIFTS: { environment: string; shift: string }[] = [
  { environment: 'R–CH₃', shift: '8–25' },
  { environment: 'R–CH₂–R', shift: '20–45' },
  { environment: 'R–CH₂–Cl / Br', shift: '20–50' },
  { environment: 'R–CH₂–NH₂', shift: '35–60' },
  { environment: 'R–CH₂–OH, R–O–C', shift: '50–90' },
  { environment: 'C=C (alkene)', shift: '110–150' },
  { environment: 'Aromatic C', shift: '110–160' },
  { environment: 'C=O (acid, ester, amide)', shift: '160–185' },
  { environment: 'C=O (aldehyde, ketone)', shift: '190–220' },
]
