import { z } from 'zod'

/**
 * Atlas's house style for generated notes, booklets, exams and worked solutions. It is modelled on
 * how good printed VCE booklets are laid out (see docs/house-style.md): every idea sits in a
 * labelled box, key results are display maths, questions show their marks and get ruled lines,
 * and every solution names the idea it uses before the working.
 */

/** Box kinds a note can use, written as `> [!kind] Optional heading` in Markdown. */
export const CALLOUTS = {
  context: { label: 'Context', tone: 'navy' },
  exploration: { label: 'Exploration', tone: 'orange' },
  definition: { label: 'Definition', tone: 'blue' },
  example: { label: 'Worked example', tone: 'ink' },
  yourturn: { label: 'Your turn', tone: 'ink' },
  reminder: { label: "Don't forget!", tone: 'yellow' },
  tip: { label: 'Tip', tone: 'yellow' },
  note: { label: 'Note', tone: 'yellow' },
  takeaways: { label: 'Key takeaways', tone: 'green' },
  recall: { label: 'Active recall', tone: 'green' },
  misconception: { label: 'Misconception', tone: 'red' },
  extension: { label: 'Extension', tone: 'purple' },
  analogy: { label: 'Analogy', tone: 'purple' },
  simulation: { label: 'Simulation', tone: 'purple' },
  mindmap: { label: 'Mind map', tone: 'navy' },
  discussion: { label: 'Discussion', tone: 'pink' },
  solution: { label: 'Solution', tone: 'solution' },
  examiner: { label: "Examiner's comment", tone: 'navy' },
} as const

export type CalloutKind = keyof typeof CALLOUTS

const ALIASES: Record<string, CalloutKind> = {
  warning: 'misconception',
  caution: 'misconception',
  trap: 'misconception',
  important: 'reminder',
  info: 'note',
  summary: 'takeaways',
  walkthrough: 'example',
  question: 'yourturn',
  sim: 'simulation',
  lab: 'simulation',
  map: 'mindmap',
}

/** Reads `[!kind] heading` at the start of a blockquote. Null when it is a plain quote. */
export function readCallout(firstLine: string): { kind: CalloutKind; title: string } | null {
  const match = /^\s*\[!([a-z-]+)\]\s*(.*)$/i.exec(firstLine)
  if (!match) return null
  const key = (match[1] ?? '').toLowerCase().replace(/-/g, '')
  const kind = (key in CALLOUTS ? key : ALIASES[key]) as CalloutKind | undefined
  if (!kind) return null
  return { kind, title: (match[2] ?? '').trim() }
}

/** A graph drawn in notes and solutions, written as a ```graph fenced block of JSON. */
export const GraphSpecSchema = z.object({
  title: z.string().max(120).optional(),
  x: z.tuple([z.number(), z.number()]).default([-5, 5]),
  y: z.tuple([z.number(), z.number()]).default([-5, 5]),
  /** Ticks on the x axis in multiples of pi (for trigonometry). */
  piTicks: z.boolean().optional(),
  curves: z
    .array(
      z.object({
        fn: z.string().min(1).max(200),
        label: z.string().max(60).optional(),
        /** Draw only on this x interval. */
        domain: z.tuple([z.number(), z.number()]).optional(),
        /** The second curve in a comparison (reciprocal, inverse, transformed). */
        second: z.boolean().optional(),
        dashed: z.boolean().optional(),
      }),
    )
    .max(4)
    .default([]),
  /** Key points, labelled with their coordinates. Open points are holes or excluded endpoints. */
  points: z
    .array(
      z.object({
        x: z.number(),
        y: z.number(),
        label: z.string().max(40).optional(),
        open: z.boolean().optional(),
      }),
    )
    .max(16)
    .default([]),
  asymptotes: z
    .array(
      z.union([
        z.object({ x: z.number(), label: z.string().max(40).optional() }),
        z.object({ y: z.number(), label: z.string().max(40).optional() }),
      ]),
    )
    .max(12)
    .default([]),
})

export type GraphSpec = z.infer<typeof GraphSpecSchema>

export function parseGraphSpec(source: string): GraphSpec | null {
  try {
    const result = GraphSpecSchema.safeParse(JSON.parse(source))
    return result.success ? result.data : null
  } catch {
    return null
  }
}

/** An energy profile diagram (chemistry), written as an ```energy fenced block of JSON. */
export const EnergySpecSchema = z.object({
  title: z.string().max(120).optional(),
  /** Enthalpy of the reactants, the products and the transition state, in kJ/mol. */
  reactants: z.number(),
  products: z.number(),
  peak: z.number(),
  /** A lower peak for the catalysed path, drawn dashed. */
  catalysedPeak: z.number().optional(),
  reactantsLabel: z.string().max(60).default('Reactants'),
  productsLabel: z.string().max(60).default('Products'),
  peakLabel: z.string().max(60).default('Transition state'),
  catalysedLabel: z.string().max(60).default('With catalyst'),
  eaLabel: z.string().max(40).default('Ea'),
  dhLabel: z.string().max(40).default('ΔH'),
  showEa: z.boolean().default(true),
  showDeltaH: z.boolean().default(true),
  xLabel: z.string().max(60).default('Progress of reaction'),
  yLabel: z.string().max(60).default('Enthalpy (kJ/mol)'),
})

export type EnergySpec = z.infer<typeof EnergySpecSchema>

export function parseEnergySpec(source: string): EnergySpec | null {
  try {
    const result = EnergySpecSchema.safeParse(JSON.parse(source))
    if (!result.success) return null
    const spec = result.data
    // The peak must sit above both levels, or the diagram makes no sense.
    if (spec.peak <= Math.max(spec.reactants, spec.products)) return null
    return spec
  } catch {
    return null
  }
}

const ENERGY_RULE = `Energy profile diagrams (chemistry): add a fenced block with the language "energy" holding JSON only, for example
\`\`\`energy
{"title": "Combustion of methane", "reactants": 0, "products": -890, "peak": 150, "dhLabel": "ΔH = -890 kJ/mol", "eaLabel": "Ea"}
\`\`\`
Give "catalysedPeak" to compare with a catalysed path. Use it for exothermic and endothermic reactions, activation energy and catalysts.`

const GRAPH_RULE = `Graphs: when a graph helps, add a fenced block with the language "graph" holding JSON only:
\`\`\`graph
{"title": "y = tan(x)", "x": [-3.2, 3.2], "y": [-4, 4], "piTicks": true,
 "curves": [{"fn": "tan(x)", "label": "y = tan(x)"}],
 "points": [{"x": 0, "y": 0, "label": "(0, 0)"}],
 "asymptotes": [{"x": -1.5708, "label": "x = -π/2"}, {"x": 1.5708, "label": "x = π/2"}]}
\`\`\`
"fn" is in x using + - * / ^, sqrt, sin, cos, tan, sec, cosec, cot, arcsin, arccos, arctan, ln, log, abs, exp, e and pi. Mark the second curve of a comparison (reciprocal, inverse, transformation) with "second": true. Give every intercept, turning point and endpoint as a labelled point, with "open": true for holes and excluded endpoints. Give every asymptote with its equation as the label. Use "piTicks" for trigonometric graphs.`

const BOX_RULE = `Boxes: put each idea in a labelled box, written as a blockquote whose first line is "[!kind] Heading", for example:
> [!definition] Reciprocal trigonometric functions
> The reciprocal functions are defined as follows.
Kinds: context (a short real-world story that motivates the idea), exploration (a guided "what do you notice?" activity with blanks _____ to fill), definition (the exact definition, formula or rule), example (a worked example: the question, then the solution), yourturn (a similar question for the student, with no solution), reminder (a rule that is easy to forget), tip (a shortcut or calculator move), note (a side remark), takeaways (two to five bullet points that sum up the section), recall (the same key table or facts with blanks, for self-testing), misconception (a common mistake: show the wrong line, then why it is wrong), extension (a harder idea beyond the course), analogy (an everyday comparison that makes the idea click, such as a recipe for Hess's law), simulation (an experiment or simulation to try, with what to change and what to watch), mindmap (the section's ideas as a nested bullet list, one main idea per branch), discussion (an open question to think about).
Exploration boxes may give a choice to circle in bold, for example "the temperature goes **higher / lower**", and a table of observations with blanks.`

const MATHS_RULE = `Maths: put the key result of every definition box on its own as display maths ($$...$$), and align multi-step working with \\begin{aligned} ... \\end{aligned}, one "=" per line. Write functions upright (\\sin, \\cos, \\tan, \\operatorname{cosec}, \\sec, \\cot), exact values as fractions and surds (\\frac{\\pi}{3}, \\frac{\\sqrt{3}}{2}), and angles in radians unless the course uses degrees.`

const TABLE_RULE = `Tables: use a table when facts line up (a value table, a property comparison such as domain, range, period and asymptotes for several functions, or a step-by-step method with a "Step | What to do | Working" layout). Keep cells short; maths in cells goes in $...$.`

/** How a set of notes or a booklet is laid out, for the notes maker and the summary task. */
export const NOTES_STYLE = `Lay the notes out like a well-made study booklet:
- Start with "# <topic>" and a "**Learning objectives**" list of three to six things the student will be able to do.
- Split the topic into sections "## A. <section>", "## B. <section>", and sub-sections "### <sub-section>".
- In each sub-section follow this order where it fits: a context box, an exploration box, a definition box, a worked example box, a yourturn box, then a reminder, tip or misconception box, and end the section with a takeaways box.
- End with "## Summary": the definition boxes again in short, and a recall box.
${BOX_RULE}
${MATHS_RULE}
${TABLE_RULE}
${GRAPH_RULE}
${ENERGY_RULE}
For subjects without maths (English, history, languages), keep the same boxes: definitions of key terms and techniques, examples quoted and analysed in a table ("Quote | Technique | Effect"), tips for essay structure, misconceptions about the text or task.`

/** How every worked solution is written, in notes, exams and solution booklets. */
export const SOLUTION_STYLE = `Worked solutions: put each one in a "> [!solution]" box. Begin with "**Trigger:**" and one sentence naming the idea or rule the question is testing, then "**Solve:**" and the working as aligned display maths. Put a mark code at the end of the line that earns it: "(1M)" for a method mark and "(1A)" for an answer mark. Finish with the final answer on its own line, boxed with \\boxed{...} when it is a value or expression. Draw any sketch the answer needs with a graph block.
For science and written answers, write the solution as bullet points instead, each one a single point the marker looks for, ending with "(1 mark)"; draw any diagram the answer needs (an energy block for energy profiles).`

/** Extra exam rules on top of the format the exam task already gives. */
export const EXAM_STYLE = `Question style: open each written question with a short stem that sets up the context, then the parts a., b., c. moving from routine to harder. Every part ends its line with its marks in brackets, like "(2 marks)". Write every expression in LaTeX. When a part asks for a sketch, say what must be labelled (axis intercepts, asymptotes with their equations, endpoints with their coordinates). Give each question a difficulty after the marks in its heading: "### Question 3 (5 marks) [medium]" using easy, medium or hard.`

export type Difficulty = 'easy' | 'medium' | 'hard'

/** Reads "[easy]", "[medium]" or "[hard]" from a question heading. */
export function readDifficulty(heading: string): {
  heading: string
  difficulty: Difficulty | null
} {
  const match = /\s*\[(easy|medium|hard)\]\s*/i.exec(heading)
  if (!match) return { heading, difficulty: null }
  return {
    heading: (heading.slice(0, match.index) + ' ' + heading.slice(match.index + match[0].length))
      .replace(/\s+/g, ' ')
      .trim(),
    difficulty: (match[1] ?? '').toLowerCase() as Difficulty,
  }
}
