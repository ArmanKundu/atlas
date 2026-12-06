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
  tech: { label: 'Calculator commands', tone: 'blue' },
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
  calculator: 'tech',
  cas: 'tech',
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
- For a Year 12 booklet that teaches a whole topic, follow the teaching sections with practice sections the way tutoring booklets do: "## Skill building questions" grouped by learning objective ("### Learning objective 1"), then "## Application questions" in exam-style contexts, "## Combined questions" that mix this topic with earlier ones, and "## Extension questions". Give each practice question a heading "#### Question N (2 marks) [easy]" so its difficulty shows, and note a question modelled on a past paper as "*Inspired by the VCAA <year> exam*" only when it truly is.
- In maths subjects with a calculator, add tech skills where a calculator method helps: a "> [!tech] <what it does>" box giving the TI-Nspire and ClassPad steps (one bullet each), then a question tagged "*Tech-active*" that uses it.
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
export const EXAM_STYLE = `Question style: write like the VCAA examiners. Open each written question with a short stem that sets up a real context (an experiment with its data, a company's ledger, a population study, a function modelling a situation), then the parts a., b., c. moving from routine to harder, later parts building on earlier answers ("Using your answer to part b., ..."). Every part ends its line with its marks in brackets, like "(2 marks)". Write every expression in LaTeX and chemical formulas and equations as \\ce{...}. When a part asks for a sketch, say what must be labelled (axis intercepts, asymptotes with their equations, endpoints with their coordinates).
Difficulty: every question heading, multiple-choice included, ends with easy, medium or hard in square brackets: "### Question 3 (5 marks) [medium]", "### Question 12 [hard]". Aim for about a quarter easy, half medium and a quarter hard, and make hard mean hard: multi-step, unfamiliar context, or a twist on the usual method.
Multiple-choice questions must read like the real paper:
- One clearly correct answer; every other option is a distractor, each the answer a student gets from one specific mistake: a sign or unit slip, a wrong formula, a reversed ratio, forgetting a coefficient or a step, confusing two related terms (mitosis and meiosis, oxidant and reductant, accrual and cash), or a true statement that does not answer the question.
- Keep the options alike: same form, similar length, same number of significant figures and the same units. Never make the correct option the longest or the most qualified one.
- Numeric options go in ascending order; statements go in a natural order. Never "all of the above", "none of the above", jokes or obviously absurd values.
- Spread the correct letters evenly across all the option letters (A to D, or A to E on maths papers), with no more than two in a row the same.
- Many stems should give data to read: a table, a graph, a diagram, a matrix or a network, with the question about that figure. Some ask which statement is correct, some for a value, some use I, II, III combinations as VCAA does.
Figures: draw the diagrams, graphs, tables and models the question needs, as VCAA papers do, with these fenced blocks (JSON or SVG only inside the fence):
- Function graphs: a "graph" block, e.g. \`\`\`graph {"x": [-2, 4], "y": [-3, 5], "curves": [{"fn": "x^2 - 2*x", "label": "y = f(x)"}], "points": [{"x": 2, "y": 0, "label": "(2, 0)"}]}\`\`\` For a trigonometric function, give the x range in radians (e.g. [0, 3.1416]) and add "piTicks": true so the axis reads π/4, π/2, …; label points with exact values like "(π/2, -1)".
- Data: a "chart" block. type is line, scatter, bar, column or histogram; scatter series can set "fit": true for the least-squares line.
\`\`\`chart
{"type": "scatter", "title": "Arm span and height", "x": {"label": "arm span (cm)", "min": 150, "max": 200}, "y": {"label": "height (cm)"},
 "series": [{"name": "students", "points": [[152, 155], [160, 163], [171, 170], [185, 183]], "markers": true, "style": "none", "fit": true}]}
\`\`\`
Bars use "bars": [{"label": "2021", "value": 42}], histograms "bins": [{"from": 0, "to": 10, "count": 4}].
- Networks and graphs of vertices: a "network" block; positions x and y run 0 to 100 with y downwards.
\`\`\`network
{"nodes": [{"id": "A", "x": 10, "y": 50}, {"id": "B", "x": 50, "y": 10}, {"id": "C", "x": 90, "y": 50}],
 "edges": [{"from": "A", "to": "B", "weight": 4}, {"from": "B", "to": "C", "weight": 7, "directed": true}]}
\`\`\`
- Energy profiles: an "energy" block, e.g. \`\`\`energy {"reactants": 0, "products": -890, "peak": 150, "dhLabel": "ΔH = -890 kJ mol⁻¹"}\`\`\`
- Spectra (chemistry): a "spectrum" block with type ir, hnmr, cnmr or mass and its peaks; Atlas draws the axes (IR and NMR run right to left).
\`\`\`spectrum
{"type": "hnmr", "title": "¹H NMR spectrum of compound X", "tms": true, "peaks": [{"x": 1.2, "y": 0.9, "split": 3, "label": "3H"}, {"x": 4.1, "y": 0.6, "split": 4, "label": "2H"}, {"x": 2.0, "y": 0.9, "label": "3H"}]}
\`\`\`
IR peaks give the wavenumber, the depth (y, 0 to 1), a "width" (sharp C=O about 40, broad O–H of an alcohol about 300, of an acid about 700) and a label like "C=O"; mass spectra give m/z and relative heights, with the molecular ion labelled. Use real values from the Data Book ranges.
- Anything else (apparatus, galvanic and electrolytic cells, cell structures, organic structures, pathways, flowcharts, pedigrees, timelines, number lines, Venn and tree diagrams, vectors, geometry): a "diagram" block holding one <svg viewBox="0 0 W H"> drawing in black stroke on white, with <text> labels at font-size 12 to 14, no scripts, images or links. Draw it as a careful textbook figure, not a sketch: straight ruled lines, even spacing, arrowheads made with <marker>, labels kept clear of lines (leader lines where needed), a light grey fill (#e6e6e6) to pick out parts, and a caption-style title when it helps. Organic structures show every bond the question needs (skeletal or full structural with bond angles near 120° drawn as zig-zags), atoms as text centred on the bond ends. Cells show both half-cells, electrodes labelled with their material and sign, the electrolyte, the salt bridge and an arrow for electron flow when asked. Label every part a question refers to (electrodes, salt bridge, organelles, functional groups, angles, vectors).
- Tables of data and ledgers: Markdown tables with units in the header row.
Put a figure the whole question uses in the stem, before the parts, and refer to it as "the graph below", "Figure 1" or "the network shown". Use one wherever the real paper would; across a full paper about a third of questions should have one.
Sketch on given axes: when a part says "Sketch ... on the axes below" or "Plot ... on the Argand diagram below", put an empty graph block (axes only, "curves": []) on the line straight after that part. The axes are the answer space, so the part gets no lines.
Money: write dollar amounts in plain text as \\$1 200 (a backslash before the dollar sign). Never put a dollar amount inside $...$ maths: write "Interest $= 400 + 399.75 =$ \\$799.75", not "$= \\$799.75$". A bare $ before a number starts maths and garbles the line.
Choice of texts (English Section A): write each text as a bold numbered line, "**1. *The Crucible* by Arthur Miller**", followed by its "i." and "ii." prompts on separate lines.`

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
