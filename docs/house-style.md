# Atlas house style for notes, booklets, exams and solutions

What Atlas generates should read like a well-made printed VCE study booklet, not a chat reply.
This page records the patterns, studied page by page from professionally made VCE booklets
(a class booklet, its homework solutions and a welcome workbook) and from a component library
for interactive maths questions. It holds no content from them, only layout and teaching
patterns. Code: `src/shared/house-style.ts` (prompt rules, box kinds, graph spec),
`src/renderer/design/Markdown.tsx` (boxes), `src/renderer/design/GraphBlock.tsx` (graphs),
`src/renderer/features/exam/ExamPaper.tsx` (papers).

## How a topic is taught

Each concept moves through the same beats, and every beat has its own box:

1. **Context**: a short story with recurring characters or a real situation that makes the idea needed.
2. **Exploration**: "what do you notice?", with blanks to fill and choices to circle.
3. **Definition**: the exact rule, its key result as centred display maths, often with a table.
4. **Worked example** (walkthrough): the question in a question box, the solution under it.
5. **Your turn**: a matching question with ruled lines and no solution.
6. **Reminder / Tip / Note / Misconception**: the trap, the shortcut, the side remark.
7. **Key takeaways**: two to five bullets.

A booklet opens with learning objectives (numbered pills), lists sections A, B, C… with page
ranges, and closes with a summary (definitions again, short) and an active-recall table (the same
table with blanks). A transition banner ("Let's try one together!", "Your turn!") sits between
teaching and practice.

## Boxes

Shared shape: thick colour bar on the left, rounded top-right corner, thin border, pill label top
left, bold heading beside it. Markdown: a blockquote whose first line is `[!kind] Heading`.

| Kind                | Colour            | Use                                   |
| ------------------- | ----------------- | ------------------------------------- |
| context             | navy              | the motivating story                  |
| exploration         | orange            | guided discovery with blanks          |
| definition          | blue              | the exact rule; display maths in blue |
| example             | ink               | worked example (question first)       |
| yourturn            | ink               | practice, no solution                 |
| reminder, tip, note | yellow            | easy-to-forget rule, shortcut, aside  |
| takeaways, recall   | green             | summary bullets, self-test table      |
| misconception       | red               | wrong line, then why it is wrong      |
| extension, analogy  | purple            | beyond the course, comparison         |
| simulation          | purple            | an experiment or simulation to try    |
| mindmap             | navy              | the section as a nested bullet map    |
| discussion          | pink              | open question                         |
| solution            | brand red outline | Trigger / Solve working               |
| tech                | blue              | calculator commands (TI, ClassPad)    |

Sampled colours: brand red `#b93d3f`, ink `#212121`, navy `#0c3166`, orange `#f08300`, blue
`#007aff` (fill `#f8fbff`), formula blue `#005cbf`, green `#419b6d`, yellow `#ffc000`, purple
`#a266ab`, pink `#ff527f`, rule grey `#dde3e8`.

## Year 12 booklets (Units 3 and 4)

Studied from a second batch of tutoring booklets (Chemistry, Methods and Specialist 3/4 class
booklets with their homework solutions, December 2026). Same frame and boxes as above, plus:

- Sections are lettered pills with the section's marks ("A · Skill Building Questions · 27 marks").
  Sub-sections are banners named after the learning objective ("Learning objective 1.1.1") with a
  one-line tinted strip saying what it covers.
- Practice runs skill building (by learning objective) → application → combined (mixes earlier
  topics) → extension, then an exam-skills section of past-paper-style questions marked
  "Inspired by VCAA … Exam 1 2016" with a timing box ("Mastery: 20 marks, 25 minutes").
- Difficulty per question as one to three chilli icons beside the heading (Atlas: flames).
- A "Tech Skills" section: calculator-command boxes with the same steps for TI, Casio and
  Mathematica side by side, then questions tagged with a "Tech-active" pill.
- Every question block ends with a "Space for notes" panel.
- Homework solutions keep the question layout and put the answer in a red-outlined box under each
  part: maths as Trigger / Solve with (1A) codes, science as bullets each ending "(1 mark)".

- Key results centred on their own line; multi-step working aligned on `=`, one step per line.
- Functions upright (sin, cosec, sec, cot); exact values as fractions and surds; radians.
- Maths inside table cells and definitions is bold blue in print; Atlas tints display maths blue
  inside boxes.

## Tables

Rounded outer corners, header row tinted with the box colour, light grid, centred cells. Used for
property comparisons (domain, range, period, asymptotes), value tables, and step methods
(Step | What to do | Working). For essays: Quote | Technique | Effect.

## Graphs

Black axes with arrowheads, light grey grid, π-fraction ticks for trig. Original function blue,
second function (reciprocal, inverse, transformation) green, key points pink with coordinate
labels, asymptotes dashed orange with their equations, open circles for holes and excluded
endpoints, `y = x` dashed purple. Framed in a rounded card. Markdown: a ` ```graph ` block of
JSON (see `GraphSpecSchema`).

## Energy profile diagrams (chemistry)

Axes "Enthalpy (kJ/mol)" against "Progress of reaction". Reaction path blue, Reactants and
Products labels green, ΔH and Ea as pink arrows, guide lines dashed orange, the transition state
purple with a pink dot, a catalysed path dashed green with a legend. Markdown: a ` ```energy `
block of JSON (see `EnergySpecSchema`).

Science booklets use the same frame as maths with a subject accent, flat outlined cartoon
illustrations for analogies (a recipe for Hess's law, a campfire for combustion), exploration
tables with choices to circle (**higher / lower**), and homework split into skill building,
application, combined and extension questions.

## Questions and exams

- "Question N" bold, total marks in brackets, difficulty on the right (one green, two orange or
  three red flames for easy, medium, hard).
- A stem, then parts a., b., c. with hanging indents, routine to harder; marks right-aligned.
- Ruled answer lines sized from the marks: about three lines per mark for maths, marks plus two
  for short science answers, three per mark for essays.
- Sketch parts say what must be labelled; a blank grid with labelled ticks is given.
- Sketching method tables (Step | Find | Working out) for multi-feature graphs.

## Worked solutions

A red-outlined rounded box under the part. **Trigger:** one sentence naming the idea being tested.
**Solve:** aligned working, with `(1M)` method and `(1A)` answer marks at the line that earns them,
the final answer on its own line. Sketch answers redraw the graph with every feature labelled.
Science and written answers are bullet points instead, one marking point each, ending "(1 mark)",
with any diagram redrawn inside the box.

## Explainer videos

The same beats in order (hook, notice, rule, worked example, trap), the same colour language on
graphs, and for exam questions: say the trigger first and where each mark is earned.
