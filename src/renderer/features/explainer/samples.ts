import type { Lesson } from '@shared/lesson'
import { parseLesson } from '@shared/lesson'

/** Example lessons for the design system and the empty Explainer page. */
const AREA = {
  title: 'Area between two curves',
  subject: 'Mathematical Methods',
  theme: 'board',
  scenes: [
    {
      title: 'Area between two curves',
      say: 'We want the area enclosed between y equals x squared minus two x, and y equals four minus x squared.',
      graph: { x: [-2.5, 3.5], y: [-2, 5], equal: false },
      items: [
        { t: 'text', text: 'Two curves:' },
        { t: 'math', tex: 'y = x^2 - 2x', c: 'blue' },
        { t: 'curve', id: 'f', fn: 'x^2 - 2x', c: 'blue', label: 'y = x² − 2x' },
        { t: 'math', tex: 'y = 4 - x^2', c: 'yellow' },
        { t: 'curve', id: 'g', fn: '4 - x^2', c: 'yellow', label: 'y = 4 − x²' },
      ],
    },
    {
      say: 'First, find where they meet. Set them equal: two x squared minus two x minus four is zero, so x is minus one or two.',
      items: [
        { t: 'math', tex: 'x^2 - 2x = 4 - x^2', c: 'ink' },
        { t: 'math', tex: '2(x+1)(x-2) = 0', c: 'ink' },
        { t: 'meet', of: ['f', 'g'], c: 'red' },
      ],
    },
    {
      say: 'Between those points the yellow curve is on top. So the height of each thin strip is top minus bottom, and we add up the strips with an integral.',
      items: [
        { t: 'area', between: ['g', 'f'], from: -1, to: 2, c: 'green', label: 'A' },
        {
          t: 'math',
          tex: 'A = \\int_{-1}^{2} \\big[(4 - x^2) - (x^2 - 2x)\\big]\\,dx',
          c: 'green',
        },
        { t: 'math', tex: '= \\left[4x - \\tfrac{2}{3}x^3 + x^2\\right]_{-1}^{2} = 9', c: 'green' },
      ],
    },
  ],
}

const SODIUM = {
  title: 'Why sodium reacts so easily',
  subject: 'Chemistry',
  theme: 'night',
  scenes: [
    {
      title: 'Sodium: 2, 8, 1',
      clear: true,
      say: 'Sodium has eleven electrons, arranged two, eight, one. That single outer electron is far from the nucleus and easy to lose.',
      items: [
        { t: 'atom', at: [32, 50], symbol: 'Na', shells: [2, 8, 1], size: 50, c: 'orange' },
        { t: 'arrow', from: [62, 78], to: [52, 66], c: 'yellow', label: 'one outer electron' },
        { t: 'box', at: [80, 40], w: 32, h: 16, text: 'Loses 1 e⁻ → Na⁺', c: 'teal' },
        { t: 'label', at: [80, 20], tex: '\\ce{Na -> Na+ + e-}', c: 'ink' },
      ],
    },
  ],
}

const PLANE = {
  title: 'A plane and its normal',
  subject: 'Specialist Mathematics',
  theme: 'board',
  scenes: [
    {
      title: 'A plane and its normal',
      say: 'Here is the plane x plus y plus z equals three. Drag the picture to turn it around and see it from any side.',
      model: {
        camera: [7, -8, 5],
        objects: [
          { k: 'axes', size: 4 },
          {
            k: 'surface',
            fn: '3 - x - y',
            x: [-1, 3],
            y: [-1, 3],
            c: 'teal',
            opacity: 0.75,
            label: 'x + y + z = 3',
          },
        ],
      },
      items: [
        { t: 'text', text: 'The plane:' },
        { t: 'math', tex: 'x + y + z = 3', c: 'teal' },
      ],
    },
    {
      say: 'The numbers in front of x, y and z give a vector that sticks straight out of the plane. We call it the normal.',
      model: {
        camera: [7, -8, 5],
        objects: [
          { k: 'axes', size: 4 },
          { k: 'surface', fn: '3 - x - y', x: [-1, 3], y: [-1, 3], c: 'teal', opacity: 0.75 },
          { k: 'sphere', at: [1, 1, 1], r: 0.12, c: 'yellow', label: 'P(1, 1, 1)' },
          { k: 'arrow', from: [1, 1, 1], to: [2.2, 2.2, 2.2], c: 'red', label: 'n = (1, 1, 1)' },
        ],
      },
      items: [{ t: 'math', tex: '\\vec n = \\begin{pmatrix}1\\\\1\\\\1\\end{pmatrix}', c: 'red' }],
      check: {
        q: 'What is a normal to the plane 2x − y + 5z = 7?',
        options: ['(2, −1, 5)', '(2, 1, 5)', '(7, 7, 7)'],
        answer: 0,
        why: 'Read the coefficients of x, y and z, signs included.',
      },
    },
    {
      say: 'So any plane a x plus b y plus c z equals d has normal a, b, c. That is the key idea.',
      items: [{ t: 'math', tex: 'ax + by + cz = d \\Rightarrow \\vec n = (a, b, c)', c: 'yellow' }],
    },
  ],
}

/** An exam walkthrough: the question pinned on top, a chapter per part, key results. */
const WALK = {
  title: 'Walkthrough: water in a tank',
  subject: 'Mathematical Methods',
  theme: 'paper',
  question:
    'Water drains from a tank. The volume V(t) litres after t minutes is given at t = 0, 2, 5 and 8: 80, 68, 50 and 38. (a) Estimate V′(3.5). (b) Use a left sum to estimate the total of V over 0 ≤ t ≤ 8.',
  scenes: [
    {
      chapter: 'Understanding the question',
      title: 'What is going on?',
      say: 'A tank is draining. V of t is how much water is left, in litres, after t minutes. We are given four readings.',
      graph: { x: [0, 9], y: [0, 90], xlabel: 't (min)', ylabel: 'V (L)' },
      items: [
        { t: 'text', text: 'V(t) = litres left', c: 'yellow' },
        { t: 'text', text: 't = minutes', c: 'blue' },
      ],
    },
    {
      say: 'Let us plot the readings. Each one is a dot: time across, water up.',
      items: [
        { t: 'point', at: [0, 80], label: '80', c: 'yellow' },
        { t: 'point', at: [2, 68], label: '68', c: 'yellow' },
        { t: 'point', at: [5, 50], label: '50', c: 'yellow' },
        { t: 'point', at: [8, 38], label: '38', c: 'yellow' },
      ],
    },
    {
      chapter: 'Part (a)',
      title: 'Estimate the rate at t = 3.5',
      clear: true,
      say: 'Part a wants the rate the water is leaving at three and a half minutes. Three and a half sits between two and five, so use those two readings.',
      graph: { x: [0, 9], y: [0, 90], xlabel: 't (min)', ylabel: 'V (L)' },
      items: [
        { t: 'point', at: [2, 68], c: 'yellow' },
        { t: 'point', at: [5, 50], c: 'yellow' },
        { t: 'line', from: [2, 68], to: [5, 50], c: 'red', label: 'slope' },
      ],
    },
    {
      say: 'The rate is change in water over change in time: fifty minus sixty eight, over five minus two. That is minus six litres per minute.',
      key: "V'(3.5) \\approx -6 \\text{ L/min}",
      items: [
        { t: 'math', tex: "V'(3.5) \\approx \\frac{50 - 68}{5 - 2}", c: 'red' },
        { t: 'math', tex: '= -6 \\text{ L/min}', c: 'red' },
      ],
    },
    {
      chapter: 'Part (b)',
      title: 'A left sum',
      clear: true,
      say: 'Part b. A left sum uses the height at the left of each gap, times the width of the gap.',
      graph: { x: [0, 9], y: [0, 90], xlabel: 't (min)', ylabel: 'V (L)' },
      items: [
        {
          t: 'poly',
          points: [
            [0, 0],
            [0, 80],
            [2, 80],
            [2, 0],
          ],
          fill: 'yellow',
          c: 'yellow',
        },
        {
          t: 'poly',
          points: [
            [2, 0],
            [2, 68],
            [5, 68],
            [5, 0],
          ],
          fill: 'yellow',
          c: 'yellow',
        },
        {
          t: 'poly',
          points: [
            [5, 0],
            [5, 50],
            [8, 50],
            [8, 0],
          ],
          fill: 'yellow',
          c: 'yellow',
        },
      ],
    },
    {
      say: 'Eighty times two, plus sixty eight times three, plus fifty times three. That gives five hundred and fourteen.',
      key: '80(2) + 68(3) + 50(3) = 514',
      items: [
        { t: 'math', tex: '80 \\times 2 + 68 \\times 3 + 50 \\times 3', c: 'yellow' },
        { t: 'math', tex: '= 514', c: 'green' },
      ],
    },
  ],
}

export const SAMPLE_LESSONS: Lesson[] = [AREA, PLANE, SODIUM, WALK]
  .map((raw) => parseLesson(JSON.stringify(raw)))
  .filter((l): l is Lesson => l !== null)

/** A made-up question page, drawn at runtime, for the marked-up sample. */
function samplePage(): { src: string; w: number; h: number } | null {
  if (typeof document === 'undefined') return null
  const c = document.createElement('canvas')
  c.width = 1100
  c.height = 700
  const ctx = c.getContext('2d')
  if (!ctx) return null
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, c.width, c.height)
  ctx.fillStyle = '#111'
  ctx.font = 'bold 34px Georgia, serif'
  ctx.fillText('Question 3', 70, 90)
  ctx.font = '30px Georgia, serif'
  ctx.fillText('(4 marks)', 860, 90)
  const lines = [
    'The graph of f(x) = x² is dilated by a factor of 2',
    'from the x-axis and then translated 1 unit to the right.',
    '',
    'a.  Write down the rule of the new graph.            2 marks',
    '',
    'b.  State the coordinates of its turning point.      2 marks',
  ]
  lines.forEach((line, i) => ctx.fillText(line, 70, 170 + i * 56))
  ctx.strokeStyle = '#999'
  ctx.setLineDash([6, 8])
  for (let i = 0; i < 3; i++) {
    ctx.beginPath()
    ctx.moveTo(70, 560 + i * 44)
    ctx.lineTo(1030, 560 + i * 44)
    ctx.stroke()
  }
  return { src: c.toDataURL('image/jpeg', 0.9), w: c.width, h: c.height }
}

const MARKED = {
  title: 'Walkthrough: transforming a parabola',
  subject: 'Mathematical Methods',
  theme: 'paper',
  scenes: [
    {
      chapter: 'Understanding the question',
      title: 'Read it with me',
      say: 'Let us read the question together. First, the starting graph: f of x equals x squared.',
      items: [
        { t: 'zoom', at: [4, 18, 62, 36] },
        { t: 'mark', shape: 'underline', at: [27, 21, 40, 25], c: 'blue', note: 'start here' },
        { t: 'text', text: 'Start: y = x²', c: 'blue' },
      ],
    },
    {
      say: 'Two things happen to it. A dilation by a factor of two from the x-axis, then a move one unit to the right.',
      mood: 'thinking',
      items: [
        { t: 'mark', shape: 'circle', at: [56, 21, 91, 26], c: 'orange', note: 'stretch ×2' },
        { t: 'mark', shape: 'highlight', at: [37, 29, 85, 34], c: 'green' },
        { t: 'text', text: 'Dilate ×2 from the x-axis', c: 'orange' },
        { t: 'text', text: 'Then 1 right', c: 'green' },
      ],
    },
    {
      say: 'Part a is worth two marks: one for each change, written in the right order.',
      items: [
        { t: 'zoom', at: [0, 0, 100, 100] },
        { t: 'mark', shape: 'box', at: [6, 40, 52, 45], c: 'red', note: '2 marks' },
      ],
    },
    {
      chapter: 'Part a',
      title: 'Build the rule',
      say: 'Now let us see it. Drag the slider and watch the graph stretch.',
      clear: true,
      graph: { x: [-3, 4], y: [-1, 9], xlabel: 'x', ylabel: 'y' },
      items: [
        { t: 'slider', name: 'a', min: 0.5, max: 3, step: 0.5, value: 2, label: 'stretch a' },
        { t: 'curve', id: 'f', fn: 'x^2', c: 'grey', dash: true, label: 'y = x²' },
        { t: 'curve', id: 'g', fn: 'a*(x-1)^2', c: 'blue', label: 'y = {a}(x − 1)²' },
        { t: 'math', tex: 'y = 2(x-1)^2', c: 'blue' },
      ],
    },
    {
      chapter: 'Part b',
      say: 'Shifting right by one moves the turning point from the origin to one, zero.',
      mood: 'happy',
      items: [
        { t: 'point', at: [1, 0], label: '(1, 0)', c: 'red' },
        { t: 'math', tex: '\\text{Turning point } (1, 0)', c: 'red' },
      ],
    },
  ],
}

/** The marked-up walkthrough sample, with its page; null outside a browser. */
export function markedSample(): Lesson | null {
  const page = samplePage()
  return page ? parseLesson(JSON.stringify({ ...MARKED, sheets: [page] })) : null
}
