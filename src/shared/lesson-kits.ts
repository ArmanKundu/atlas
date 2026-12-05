/**
 * Kits: ready-made 3D props the AI names in one line instead of writing every shape, which is
 * most of what a 3D lesson used to cost. `{"k":"kit","kit":"cricket-ball","id":"b","at":[0,0,1]}`
 * becomes a group of simple shapes that moves, shows, hides and glows as one part.
 *
 * Coordinates are [x, y, z] with z up, as in the rest of the 3D model; a kit is built around its
 * own origin at about one unit across, then placed at `at` and grown by `scale`.
 */

type Raw = Record<string, unknown>

export interface KitInfo {
  /** One line for the AI: what it is and what it is good for. */
  hint: string
  /** Its parts, around its own origin. `c` is the kit's main colour. */
  parts: (c: string) => Raw[]
  /** The kit's colour when the lesson does not give one. */
  colour: string
}

export const KITS: Record<string, KitInfo> = {
  'cricket-ball': {
    hint: 'a cricket ball with its raised seam (swing, spin, projectiles)',
    colour: 'red',
    parts: (c) => [
      { k: 'sphere', at: [0, 0, 0], r: 0.6, c },
      { k: 'torus', at: [0, 0, 0], r: 0.61, tube: 0.035, c: 'ink' },
    ],
  },
  'tennis-ball': {
    hint: 'a tennis ball (topspin, bounce, Magnus effect)',
    colour: 'yellow',
    parts: (c) => [
      { k: 'sphere', at: [0, 0, 0], r: 0.5, c },
      { k: 'torus', at: [0, 0, 0], r: 0.505, tube: 0.02, c: 'ink' },
    ],
  },
  ball: {
    hint: 'a plain ball (falling, rolling, collisions)',
    colour: 'blue',
    parts: (c) => [{ k: 'sphere', at: [0, 0, 0], r: 0.5, c }],
  },
  'block-on-incline': {
    hint: 'a block on a ramp with weight, normal and friction arrows (inclined planes)',
    colour: 'orange',
    parts: (c) => [
      { k: 'box', at: [0, 0, -0.55], size: [4, 1.6, 0.1], c: 'grey' },
      { k: 'box', at: [0, 0, 0], size: [0.9, 0.9, 0.9], c },
      { k: 'arrow', from: [0, 0, 0], to: [0, 0, -1.6], c: 'red', label: 'Weight' },
      { k: 'arrow', from: [0, 0, 0.45], to: [0, 0, 1.6], c: 'green', label: 'Normal' },
      { k: 'arrow', from: [-0.45, 0, 0], to: [-1.6, 0, 0], c: 'pink', label: 'Friction' },
    ],
  },
  'force-diagram': {
    hint: 'a box with four force arrows: weight, normal, applied and friction',
    colour: 'teal',
    parts: (c) => [
      { k: 'box', at: [0, 0, 0], size: [1, 1, 1], c },
      { k: 'arrow', from: [0, 0, -0.5], to: [0, 0, -1.8], c: 'red', label: 'Weight' },
      { k: 'arrow', from: [0, 0, 0.5], to: [0, 0, 1.8], c: 'green', label: 'Normal' },
      { k: 'arrow', from: [0.5, 0, 0], to: [1.9, 0, 0], c: 'blue', label: 'Applied' },
      { k: 'arrow', from: [-0.5, 0, 0], to: [-1.4, 0, 0], c: 'pink', label: 'Friction' },
    ],
  },
  pendulum: {
    hint: 'a pendulum: a pivot, string and bob (use with a swing motion)',
    colour: 'purple',
    parts: (c) => [
      { k: 'box', at: [0, 0, 2.05], size: [1.2, 0.3, 0.1], c: 'grey' },
      { k: 'cylinder', from: [0, 0, 2], to: [0, 0, 0.3], r: 0.025, c: 'ink' },
      { k: 'sphere', at: [0, 0, 0], r: 0.3, c },
    ],
  },
  'planet-orbit': {
    hint: 'a sun with an orbit ring and a planet on it (orbits, gravity, seasons)',
    colour: 'blue',
    parts: (c) => [
      { k: 'sphere', at: [0, 0, 0], r: 0.7, c: 'yellow', label: 'Sun' },
      { k: 'curve', fn: ['3*cos(t)', '3*sin(t)', '0'], t: [0, 6.2832], c: 'grey' },
      { k: 'sphere', at: [3, 0, 0], r: 0.3, c, label: 'Planet' },
    ],
  },
  car: {
    hint: 'a simple car (motion, momentum, collisions, circular motion)',
    colour: 'red',
    parts: (c) => [
      { k: 'box', at: [0, 0, 0.35], size: [2, 0.95, 0.45], c },
      { k: 'box', at: [-0.15, 0, 0.78], size: [1.05, 0.85, 0.42], c: 'ink', opacity: 0.8 },
      ...(
        [
          [0.65, 0.5],
          [0.65, -0.5],
          [-0.65, 0.5],
          [-0.65, -0.5],
        ] as const
      ).map(([x, y]) => ({
        k: 'cylinder',
        from: [x, y - 0.08 * Math.sign(y), 0.18],
        to: [x, y + 0.08 * Math.sign(y), 0.18],
        r: 0.2,
        c: 'grey',
      })),
    ],
  },
  beaker: {
    hint: 'a glass beaker of liquid (solutions, reactions, density)',
    colour: 'blue',
    parts: (c) => [
      { k: 'cylinder', from: [0, 0, -0.8], to: [0, 0, 0.8], r: 0.62, c: 'ink', opacity: 0.25 },
      { k: 'cylinder', from: [0, 0, -0.78], to: [0, 0, 0.2], r: 0.58, c, opacity: 0.7 },
    ],
  },
  'spring-mass': {
    hint: 'a mass hanging on a spring (oscillation, Hooke’s law)',
    colour: 'green',
    parts: (c) => [
      { k: 'box', at: [0, 0, 2.1], size: [1, 0.3, 0.1], c: 'grey' },
      {
        k: 'curve',
        fn: ['0.25*cos(t)', '0.25*sin(t)', '2 - t/(6.2832*8)*1.4'],
        t: [0, 50.27],
        c: 'grey',
      },
      { k: 'box', at: [0, 0, 0.3], size: [0.6, 0.6, 0.6], c },
    ],
  },
  'wave-string': {
    hint: 'a wave along a string (wavelength, amplitude, standing waves)',
    colour: 'blue',
    parts: (c) => [{ k: 'curve', fn: ['t', '0', '0.6*sin(2*t)'], t: [-3.1416, 3.1416], c }],
  },
  launcher: {
    hint: 'a small cannon on a base, aimed up at 45° (projectile motion)',
    colour: 'grey',
    parts: (c) => [
      { k: 'box', at: [0, 0, -0.3], size: [1, 0.8, 0.4], c: 'orange' },
      { k: 'cylinder', from: [0, 0, 0], to: [0.85, 0, 0.85], r: 0.18, c },
    ],
  },
  'magnet-bar': {
    hint: 'a bar magnet, north red and south blue (magnetic fields)',
    colour: 'red',
    parts: (c) => [
      { k: 'box', at: [0.5, 0, 0], size: [1, 0.5, 0.35], c, label: 'N' },
      { k: 'box', at: [-0.5, 0, 0], size: [1, 0.5, 0.35], c: 'blue', label: 'S' },
    ],
  },
  'earth-tilt': {
    hint: 'the Earth tilted on its axis with its equator (seasons, day length)',
    colour: 'blue',
    parts: (c) => [
      { k: 'sphere', at: [0, 0, 0], r: 0.8, c },
      { k: 'cylinder', from: [-0.48, 0, -1.08], to: [0.48, 0, 1.08], r: 0.03, c: 'ink' },
      {
        k: 'curve',
        fn: ['0.82*cos(t)*0.917', '0.82*sin(t)', '-0.82*cos(t)*0.398'],
        t: [0, 6.2832],
        c: 'yellow',
      },
    ],
  },
}

const NAMES = Object.keys(KITS)

/** The kit list for the AI's prompt: one short line each. */
export function kitCatalogue(): string {
  return NAMES.map((n) => `- "${n}": ${KITS[n]?.hint ?? ''}`).join('\n')
}

/**
 * A kit as a group of shapes, or null for a kit Atlas does not have. The group keeps the kit's
 * id, label, place and scale; its parts are placed around the group's own origin.
 */
export function expandKit(raw: Raw): Raw | null {
  const name = typeof raw['kit'] === 'string' ? raw['kit'].toLowerCase().trim() : ''
  const kit = KITS[name]
  if (!kit) return null
  const c = typeof raw['c'] === 'string' ? raw['c'] : kit.colour
  return {
    k: 'group',
    ...(typeof raw['id'] === 'string' ? { id: raw['id'] } : {}),
    at: raw['at'] ?? [0, 0, 0],
    scale: raw['scale'] ?? 1,
    label: typeof raw['label'] === 'string' ? raw['label'] : '',
    parts: kit.parts(c),
  }
}
