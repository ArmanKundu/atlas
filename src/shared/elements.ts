/**
 * The periodic table for the Chemistry explorer: every element with its standard atomic mass,
 * Pauling electronegativity and family, plus its place in the table and its electron
 * configuration (the Aufbau order with the known exceptions such as Cr and Cu).
 */

export const CATEGORIES = [
  'alkali',
  'alkaline',
  'transition',
  'post-transition',
  'metalloid',
  'nonmetal',
  'halogen',
  'noble',
  'lanthanide',
  'actinide',
  'unknown',
] as const
export type Category = (typeof CATEGORIES)[number]

export const CATEGORY_LABELS: Record<Category, string> = {
  alkali: 'Alkali metal',
  alkaline: 'Alkaline earth metal',
  transition: 'Transition metal',
  'post-transition': 'Post-transition metal',
  metalloid: 'Metalloid',
  nonmetal: 'Nonmetal',
  halogen: 'Halogen',
  noble: 'Noble gas',
  lanthanide: 'Lanthanide',
  actinide: 'Actinide',
  unknown: 'Properties not yet known',
}

export type State = 'solid' | 'liquid' | 'gas'

export interface Element {
  number: number
  symbol: string
  name: string
  /** Standard atomic mass; for elements with no stable isotope, the mass of the longest-lived one. */
  mass: number
  /** True when `mass` is a most-stable-isotope mass number, shown in brackets. */
  massIsotope: boolean
  /** Pauling scale, or null where it is not known. */
  electronegativity: number | null
  category: Category
  /** At 25 °C and 100 kPa. */
  state: State
  group: number | null
  period: number
  block: 's' | 'p' | 'd' | 'f'
  /** Column and row in the drawn table (1-based); the f-block sits in rows 9 and 10. */
  col: number
  row: number
}

// symbol, name, mass ("(98)" for an isotope mass), electronegativity ("" if unknown), category code
const C: Record<string, Category> = {
  a: 'alkali',
  e: 'alkaline',
  t: 'transition',
  p: 'post-transition',
  m: 'metalloid',
  n: 'nonmetal',
  h: 'halogen',
  g: 'noble',
  l: 'lanthanide',
  c: 'actinide',
  u: 'unknown',
}

const DATA = `H Hydrogen 1.008 2.20 n|He Helium 4.003 - g|Li Lithium 6.94 0.98 a|Be Beryllium 9.012 1.57 e|B Boron 10.81 2.04 m|C Carbon 12.01 2.55 n|N Nitrogen 14.01 3.04 n|O Oxygen 16.00 3.44 n|F Fluorine 19.00 3.98 h|Ne Neon 20.18 - g|Na Sodium 22.99 0.93 a|Mg Magnesium 24.31 1.31 e|Al Aluminium 26.98 1.61 p|Si Silicon 28.09 1.90 m|P Phosphorus 30.97 2.19 n|S Sulfur 32.06 2.58 n|Cl Chlorine 35.45 3.16 h|Ar Argon 39.95 - g|K Potassium 39.10 0.82 a|Ca Calcium 40.08 1.00 e|Sc Scandium 44.96 1.36 t|Ti Titanium 47.87 1.54 t|V Vanadium 50.94 1.63 t|Cr Chromium 52.00 1.66 t|Mn Manganese 54.94 1.55 t|Fe Iron 55.85 1.83 t|Co Cobalt 58.93 1.88 t|Ni Nickel 58.69 1.91 t|Cu Copper 63.55 1.90 t|Zn Zinc 65.38 1.65 t|Ga Gallium 69.72 1.81 p|Ge Germanium 72.63 2.01 m|As Arsenic 74.92 2.18 m|Se Selenium 78.97 2.55 n|Br Bromine 79.90 2.96 h|Kr Krypton 83.80 3.00 g|Rb Rubidium 85.47 0.82 a|Sr Strontium 87.62 0.95 e|Y Yttrium 88.91 1.22 t|Zr Zirconium 91.22 1.33 t|Nb Niobium 92.91 1.60 t|Mo Molybdenum 95.95 2.16 t|Tc Technetium (98) 1.90 t|Ru Ruthenium 101.07 2.20 t|Rh Rhodium 102.91 2.28 t|Pd Palladium 106.42 2.20 t|Ag Silver 107.87 1.93 t|Cd Cadmium 112.41 1.69 t|In Indium 114.82 1.78 p|Sn Tin 118.71 1.96 p|Sb Antimony 121.76 2.05 m|Te Tellurium 127.60 2.10 m|I Iodine 126.90 2.66 h|Xe Xenon 131.29 2.60 g|Cs Caesium 132.91 0.79 a|Ba Barium 137.33 0.89 e|La Lanthanum 138.91 1.10 l|Ce Cerium 140.12 1.12 l|Pr Praseodymium 140.91 1.13 l|Nd Neodymium 144.24 1.14 l|Pm Promethium (145) 1.13 l|Sm Samarium 150.36 1.17 l|Eu Europium 151.96 1.20 l|Gd Gadolinium 157.25 1.20 l|Tb Terbium 158.93 1.20 l|Dy Dysprosium 162.50 1.22 l|Ho Holmium 164.93 1.23 l|Er Erbium 167.26 1.24 l|Tm Thulium 168.93 1.25 l|Yb Ytterbium 173.05 1.10 l|Lu Lutetium 174.97 1.27 l|Hf Hafnium 178.49 1.30 t|Ta Tantalum 180.95 1.50 t|W Tungsten 183.84 2.36 t|Re Rhenium 186.21 1.90 t|Os Osmium 190.23 2.20 t|Ir Iridium 192.22 2.20 t|Pt Platinum 195.08 2.28 t|Au Gold 196.97 2.54 t|Hg Mercury 200.59 2.00 t|Tl Thallium 204.38 1.62 p|Pb Lead 207.2 2.33 p|Bi Bismuth 208.98 2.02 p|Po Polonium (209) 2.00 p|At Astatine (210) 2.20 h|Rn Radon (222) 2.20 g|Fr Francium (223) 0.70 a|Ra Radium (226) 0.90 e|Ac Actinium (227) 1.10 c|Th Thorium 232.04 1.30 c|Pa Protactinium 231.04 1.50 c|U Uranium 238.03 1.38 c|Np Neptunium (237) 1.36 c|Pu Plutonium (244) 1.28 c|Am Americium (243) 1.13 c|Cm Curium (247) 1.28 c|Bk Berkelium (247) 1.30 c|Cf Californium (251) 1.30 c|Es Einsteinium (252) 1.30 c|Fm Fermium (257) 1.30 c|Md Mendelevium (258) 1.30 c|No Nobelium (259) 1.30 c|Lr Lawrencium (266) - c|Rf Rutherfordium (267) - t|Db Dubnium (268) - t|Sg Seaborgium (269) - t|Bh Bohrium (270) - t|Hs Hassium (269) - t|Mt Meitnerium (278) - u|Ds Darmstadtium (281) - u|Rg Roentgenium (282) - u|Cn Copernicium (285) - u|Nh Nihonium (286) - u|Fl Flerovium (289) - u|Mc Moscovium (290) - u|Lv Livermorium (293) - u|Ts Tennessine (294) - u|Og Oganesson (294) - u`

const GASES = new Set(['H', 'He', 'N', 'O', 'F', 'Ne', 'Cl', 'Ar', 'Kr', 'Xe', 'Rn'])
const LIQUIDS = new Set(['Br', 'Hg'])

/** Subshells in filling (Aufbau / Madelung) order. */
const ORDER = [
  '1s',
  '2s',
  '2p',
  '3s',
  '3p',
  '4s',
  '3d',
  '4p',
  '5s',
  '4d',
  '5p',
  '6s',
  '4f',
  '5d',
  '6p',
  '7s',
  '5f',
  '6d',
  '7p',
] as const
const CAPACITY: Record<string, number> = { s: 2, p: 6, d: 10, f: 14 }

/** Ground states that break the Aufbau order (the subshells that differ). */
const EXCEPTIONS: Record<number, Record<string, number>> = {
  24: { '4s': 1, '3d': 5 },
  29: { '4s': 1, '3d': 10 },
  41: { '5s': 1, '4d': 4 },
  42: { '5s': 1, '4d': 5 },
  44: { '5s': 1, '4d': 7 },
  45: { '5s': 1, '4d': 8 },
  46: { '5s': 0, '4d': 10 },
  47: { '5s': 1, '4d': 10 },
  57: { '4f': 0, '5d': 1 },
  58: { '4f': 1, '5d': 1 },
  64: { '4f': 7, '5d': 1 },
  78: { '6s': 1, '5d': 9 },
  79: { '6s': 1, '5d': 10 },
  89: { '5f': 0, '6d': 1 },
  90: { '5f': 0, '6d': 2 },
  91: { '5f': 2, '6d': 1 },
  92: { '5f': 3, '6d': 1 },
  93: { '5f': 4, '6d': 1 },
  96: { '5f': 7, '6d': 1 },
}

const NOBLE = [2, 10, 18, 36, 54, 86]

export interface Subshell {
  name: string
  n: number
  l: 's' | 'p' | 'd' | 'f'
  electrons: number
}

/** The ground-state configuration, subshells listed by shell then s, p, d, f (the VCE way). */
export function configuration(z: number): Subshell[] {
  const counts: Record<string, number> = {}
  let left = z
  for (const name of ORDER) {
    if (left <= 0) break
    const take = Math.min(left, CAPACITY[name.slice(-1)] ?? 0)
    counts[name] = take
    left -= take
  }
  Object.assign(counts, EXCEPTIONS[z] ?? {})
  const rank = { s: 0, p: 1, d: 2, f: 3 }
  return Object.entries(counts)
    .filter(([, e]) => e > 0)
    .map(([name, electrons]) => ({
      name,
      n: Number(name.slice(0, -1)),
      l: name.slice(-1) as Subshell['l'],
      electrons,
    }))
    .sort((a, b) => a.n - b.n || rank[a.l] - rank[b.l])
}

/** Electrons in each shell, innermost first (for the shell diagram: 2, 8, 8, 1 for potassium). */
export function shells(z: number): number[] {
  const out: number[] = []
  for (const s of configuration(z)) out[s.n - 1] = (out[s.n - 1] ?? 0) + s.electrons
  return Array.from(out, (e) => e ?? 0)
}

/** "1s² 2s² 2p⁶ 3s¹" */
export function configText(subshells: Subshell[]): string {
  const sup = '⁰¹²³⁴⁵⁶⁷⁸⁹'
  const up = (n: number): string => String(n).replace(/\d/g, (d) => sup[Number(d)] ?? d)
  return subshells.map((s) => `${s.name}${up(s.electrons)}`).join(' ')
}

/** Noble-gas shorthand, e.g. "[Ar] 3d⁵ 4s¹" (outer subshells in shell order). */
export function shortConfig(z: number): string {
  const core = [...NOBLE].reverse().find((g) => g < z)
  if (!core) return configText(configuration(z))
  const inner = new Map(configuration(core).map((s) => [s.name, s.electrons]))
  const outer = configuration(z).filter((s) => s.electrons !== (inner.get(s.name) ?? 0))
  const symbol = ELEMENTS[core - 1]?.symbol ?? ''
  return `[${symbol}] ${configText(outer)}`
}

function place(z: number): Pick<Element, 'group' | 'period' | 'block' | 'col' | 'row'> {
  const starts = [1, 3, 11, 19, 37, 55, 87, 119]
  const period = starts.findIndex((s, i) => z >= s && z < (starts[i + 1] ?? 999)) + 1
  const first = starts[period - 1] ?? 1
  const k = z - first
  if (period === 1)
    return z === 1
      ? { group: 1, period, block: 's', col: 1, row: 1 }
      : { group: 18, period, block: 's', col: 18, row: 1 }
  if (period <= 3) {
    const group = k < 2 ? k + 1 : k + 11
    return { group, period, block: k < 2 ? 's' : 'p', col: group, row: period }
  }
  if (period <= 5) {
    const group = k + 1
    return { group, period, block: k < 2 ? 's' : k < 12 ? 'd' : 'p', col: group, row: period }
  }
  // Periods 6 and 7: 2 s-block, 15 f-block (La–Lu drawn below), then groups 4–18.
  if (k < 2) return { group: k + 1, period, block: 's', col: k + 1, row: period }
  if (k < 17) return { group: k === 2 ? 3 : null, period, block: 'f', col: k + 1, row: period + 3 }
  const group = k - 13
  return { group, period, block: group <= 12 ? 'd' : 'p', col: group, row: period }
}

export const ELEMENTS: Element[] = DATA.split('|').map((line, i) => {
  const [symbol = '', name = '', massText = '', en = '', code = 'u'] = line.split(' ')
  const number = i + 1
  return {
    number,
    symbol,
    name,
    mass: Number(massText.replace(/[()]/g, '')),
    massIsotope: massText.startsWith('('),
    electronegativity: en === '-' ? null : Number(en),
    category: C[code] ?? 'unknown',
    state: GASES.has(symbol) ? 'gas' : LIQUIDS.has(symbol) ? 'liquid' : 'solid',
    ...place(number),
  }
})

/** Finds elements by name, symbol or atomic number. */
export function searchElements(query: string): Element[] {
  const q = query.trim().toLowerCase()
  if (!q) return []
  return ELEMENTS.filter(
    (e) =>
      e.symbol.toLowerCase() === q || String(e.number) === q || e.name.toLowerCase().startsWith(q),
  )
}
