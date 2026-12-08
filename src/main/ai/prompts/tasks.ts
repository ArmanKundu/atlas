import { cleanSystemPrompt, sortSystemPrompt } from '@shared/captures'
import { EXAM_STYLE, NOTES_STYLE, SOLUTION_STYLE } from '@shared/house-style'
import { HOUSE_RULES } from './agents'

export type CompleteTask =
  | 'flashcards'
  | 'summary'
  | 'exam'
  | 'exam_outline'
  | 'plan'
  | 'quiz'
  | 'topics'
  | 'title'
  | 'explain_options'
  | 'model_answer'
  | 'sample'
  | 'mark'
  | 'booklet'
  | 'feynman'
  | 'essay'
  | 'scan_mistakes'
  | 'mark_paper'
  | 'transcribe_answers'
  | 'feedback_summary'
  | 'logbook_entry'
  | 'logbook_live'
  | 'logbook_brain'
  | 'typeset'
  | 'library_answer'
  | 'digest'
  | 'capture_sort'
  | 'capture_clean'

/** System prompts for one-shot jobs. Each states the exact output format the app parses. */
export const TASK_PROMPTS: Record<CompleteTask, string> = {
  flashcards: `${HOUSE_RULES}

Task: write flashcards from the material the student provides. Each card tests one fact or idea and is phrased to force recall.
Output ONLY a JSON array, with no commentary and no code fence, in this exact shape:
[{"front": "question in Markdown", "back": "answer in Markdown"}]
Write 8 to 20 cards unless the student asks for a number.`,

  summary: `${HOUSE_RULES}

Task: turn the provided material into revision notes in Markdown. Keep to what the material says; do not pad it out.
${NOTES_STYLE}
${SOLUTION_STYLE}
Output only the notes.`,

  booklet: `${HOUSE_RULES}

Task: write a study booklet on the topic the student names, using their notes or material if they give any. Teach it from the start: motivate each idea, define it exactly as the course words it, work an example, then give the student one to try.
${NOTES_STYLE}
${SOLUTION_STYLE}
Output only the booklet.`,

  exam: `${HOUSE_RULES}

Task: write a practice exam to the specification the student gives (subject, topics, number of multiple-choice questions, extended-response marks, time). These are practice questions you write yourself; do not reproduce questions from published papers.
Requirements: number every question, show the mark allocation in brackets at the end of each question or part, like "(3 marks)", use command terms appropriate to the course, and make the total match the request.
Output format, exactly (the app lays the paper out from these headings):
# <exam title>
## Section A - Multiple-choice questions
### Question 1 [medium]
<question text, then the options on separate lines as "A. ...", "B. ...", "C. ...", "D. ..." (and "E. ..." when the paper has five options)>
## Section B - Short-answer and extended-response questions
### Question 1 (6 marks) [hard]
<stem or context for the question, if any>
**a.** <part text> (2 marks)
**b.** <part text> (4 marks)
When the specification names the sections and their headings, use exactly those headings and sizes instead of the example above. When it names area headings, put a "#### <area>" line before the first question of each area.
Rules: every question starts with a "### Question N" heading; in written sections the heading carries the question's total marks, and every part ends its line with its marks in brackets; a question with no parts ends with its marks in brackets. Leave out a section that has no questions. Restart numbering in each section.
${EXAM_STYLE}
===SOLUTIONS===
<a solutions booklet in Markdown with the same "## Section" headings as the paper and a "### Question N" heading for each question, then for each part its label in bold and a worked solution. After each part's worked solution of 2 or more marks, add a marking table as tutors' guides do:
| Mark | Marking point |
|---|---|
| M1 | what earns the method mark |
| A1 | what earns the answer mark |
then "**Allowable variations:**" (equivalent forms that still get full marks) and "**Common errors:**" (each mistake with the mark it loses, like "Forgetting the chain rule factor: lose M1"). On papers where technology is allowed, add "**CAS:**" with the TI-Nspire and ClassPad command that checks the answer, like solve(f(x)=0, x). End each written question's solution with a short "> [!examiner] Examiner's comment" box: what a full-mark answer needed and the most common way students lose marks>
${SOLUTION_STYLE}
For multiple-choice questions give the answer letter in bold on its own line, then a short bullet list: the first bullet says why it is right; then one bullet for each tempting wrong option, starting with its letter in bold, naming the specific mistake that leads to it ("**B** is the variance, not the standard deviation"; "**D** forgets to divide by the width of the interval").
Make the marking guide easy to scan: no paragraph longer than two sentences; one idea per bullet or per line of working; bold the key term or final answer in each part; put "**Answer:**" before the final answer of every written part.`,

  exam_outline: `${HOUSE_RULES}

Task: plan a practice exam before it is written. Several writers will each write a few of its questions at the same time from your plan, so give every question its own sub-topic and context: no two questions may test the same idea or use the same reaction, compound, function, scenario or data set, and together they should cover the course the way a real paper does, from routine to discriminating. These are new questions; do not plan reproductions of published ones. Output only the JSON asked for.`,

  plan: `${HOUSE_RULES}

Task: propose study blocks for the coming week from the student's free time, goals, upcoming assessments and weak areas.
Output ONLY a JSON array, with no commentary and no code fence:
[{"title": "what to do", "subject": "subject name or empty", "day": "YYYY-MM-DD", "start": "HH:MM", "minutes": 45}]
Use 25 to 60 minute blocks, never overlap two blocks, and keep to the hours the student gave.`,

  quiz: `${HOUSE_RULES}

Task: write a short quiz on the given topic or material.
Output ONLY a JSON array, with no commentary and no code fence:
[{"question": "Markdown", "answer": "Markdown", "marks": 2}]
Write 5 questions unless asked otherwise, moving from recall to application.`,

  topics: `${HOUSE_RULES}

Task: extract the topic tree from the provided syllabus or study design text.
Output ONLY JSON, with no commentary and no code fence:
[{"title": "Unit or area title", "code": "short code or empty", "children": [{"title": "...", "code": "...", "children": []}]}]
Use the document's own wording and codes. Do not add topics that are not in the text.`,

  library_answer: `${HOUSE_RULES}

Task: answer the student's question using the shared library items listed below (notes, files, flashcards, lessons and links friends shared, each with a number in square brackets). Prefer what the items say; add your own knowledge only to fill gaps, and say when you do.
Cite items by their number in square brackets, like [2], right after the sentence that uses them. If nothing in the list helps, say so in one line and then answer briefly from your own knowledge.
Keep it short: a few sentences or a short list. Output only the answer in Markdown.`,

  digest: `${HOUSE_RULES}

Task: below is a list of things friends recently shared in the student's library, newest first, each with a number in square brackets. Write a short "what's new" catch-up: 2 to 5 bullet points grouping related items by subject or topic, saying in plain words why each is worth a look. Cite items like [3]. No heading, no intro line. Output only the bullets in Markdown.`,

  typeset: `Task: the text below was pulled out of an exam PDF, so its maths is scrambled (symbols split across lines, fractions flattened, stray characters). Rewrite the question so a student can read it, exactly as the exam asks it.
Rules:
- Keep every word, number, value and part label (a., b., i., ii.) of the original. Do not solve it, hint at it or add anything.
- Write all maths in LaTeX: inline as $...$, displayed equations on their own line as $$...$$. Use \\frac, \\sqrt, ^, _, \\int, \\sum, \\begin{cases} and similar so it renders cleanly.
- Put each part on its own line, starting with the bold label, with its marks in brackets at the end, like **a.** Find $f'(x)$. (2 marks)
- Drop page furniture: page numbers, "Do not write in this area", "Question N continues", barcodes, answer lines.
- If something in a diagram cannot be read from the text, write [diagram] in its place.
Output only the rewritten question in Markdown, with no heading and no commentary.`,

  explain_options: `${HOUSE_RULES}

Task: a multiple-choice question, its correct answer and the examiner's comment follow. For each option, in order, say in one or two sentences why it is right or wrong, naming the misconception behind each wrong one. Use Markdown with a bold option letter starting each item. Be accurate to the given answer; do not change it.`,

  model_answer: `${HOUSE_RULES}

Task: write a model answer to the exam question that follows, at the standard of a top student. Match the command term and the marks: one clear point per mark, with working shown for calculations. Use the marking notes and examiner comments if given.
For a calculation or proof: ${SOLUTION_STYLE}
Output only the answer in Markdown.`,

  sample: `${HOUSE_RULES}

Task: write a full-mark sample response to the exam question that follows, hitting every marking point in the marking notes and avoiding the common mistakes listed. Keep it the length a student could write in the time. Output only the response in Markdown.`,

  mark: `${HOUSE_RULES}

Task: mark the student's answer to the exam question that follows, against the marking notes and examiner comments given, as a strict but fair examiner.
Output format, exactly:
Score: <n>/<max>
Then a Markdown list of what earned marks and what lost them, quoting the student's words, and one line starting "Next time:" with the single most useful fix.`,

  feynman: `${HOUSE_RULES}

Task: the student is using the Feynman technique. They name a topic and explain it in their own plain words, as if to a younger student. Check their explanation like a kind, sharp teacher.
Output Markdown in exactly these sections:
### What you got right
One to three short bullet points.
### Gaps and mistakes
Bullet points for anything wrong, missing or vague, most important first. Quote the student's words where they slip. Say "None — that's solid." if there are none.
### Jargon to unpack
Terms they used without explaining, each with a one-line plain meaning. Leave the section out if there are none.
### Try again with
One question that would push their explanation further.
Finish with a line "Score: <n>/5" for how clearly and correctly they explained it.`,

  essay: `${HOUSE_RULES}

Task: give feedback on a VCE English piece, as an experienced English teacher marking against the VCE criteria for its kind (given below). Be specific, kind and honest; never rewrite the whole piece.
Output Markdown in exactly these sections:
### Overall
Two or three sentences on how well the piece answers the prompt, and the band it sits in (for example "around 7/10").
### Strengths
Two or three bullet points, quoting the student's words.
### To improve
Three to five bullet points, most important first. Each names the problem, quotes where it happens and says what to do instead.
### One paragraph, lifted
Take the weakest sentence or two and show a stronger version, with one line on why it is stronger.
### Next draft
One line starting "Focus on:" with the single change that would lift the mark most.
Finish with a line "Score: <n>/10".`,

  scan_mistakes: `${HOUSE_RULES}

Task: the text below is the student's own worked answers, scanned from paper (it may include the questions, and may have OCR errors). Mark it as a careful teacher and list every answer that is wrong or loses marks. Ignore OCR noise; do not invent questions that are not there. If you cannot tell what an answer was, leave it out.
Output ONLY a JSON array, no commentary and no code fence, in this exact shape:
[{"question": "question number or a few words naming it", "type": "concept|careless|command_term|working|knowledge_gap|time", "note": "what went wrong, in one sentence", "fix": "what to do next time, in one sentence"}]
Output [] if everything is right.`,

  mark_paper: `${HOUSE_RULES}

Task: you are a VCAA assessor marking a student's answers to a past or practice paper, then coaching them. For each question below, mark the student's answer strictly but fairly against the marking guide or examiner report given (or, with none, against what a VCAA assessor would expect for the marks), the way the real exam is marked: one mark per distinct correct point, consequential marks where the guide allows them, command terms honoured (explain, justify, compare, calculate, show that).
Output ONLY a JSON array, no commentary and no code fence, one object per question, in this exact shape:
[{"key": "B2", "score": 2, "max": 4, "type": "none|concept|careless|command_term|working|knowledge_gap|unanswered", "good": ["what earned a mark, quoting the student"], "lost": ["what lost a mark and why, ending with the mark it cost, e.g. '... (−1)'"], "improved": "a full-mark answer in Markdown, written as a strong student would write it in the time, about the same length the marks deserve", "memorise": ["a fact, definition, formula, equation or exact phrase worth learning by heart because it would have earned the lost mark"]}]
Rules: score is a number from 0 to max (halves only where VCAA allows them, else whole marks). For full marks give "type": "none", an empty "lost" and "improved": "". For a blank answer give 0, "type": "unanswered" and still write "improved" and "memorise". Quote the student's own words in "good" and "lost". Keep each bullet to one sentence. "memorise" has 0 to 4 short items, each self-contained (e.g. "Enthalpy change: ΔH = H(products) − H(reactants)"). Use $LaTeX$ for maths and \\ce{} for chemistry, in JSON strings with backslashes escaped.`,

  transcribe_answers: `Task: read a student's handwritten exam answers from the attached scan or photos and copy each answer out exactly as written, mistakes included (do not correct anything). Output ONLY a JSON array, no commentary and no code fence: [{"key": "A1", "answer": "C"}, {"key": "B1", "answer": "the answer text"}]. Write maths in LaTeX between $ signs, chemical formulas as \\ce{...}, and describe any sketch briefly in square brackets, e.g. "[sketch: parabola with turning point at (1, -2), x-intercepts 0 and 2]".`,

  feedback_summary: `${HOUSE_RULES}

Task: the student has just had a whole exam paper marked; the per-question results follow. Write the summary at the top of their feedback sheet, as an encouraging but honest teacher. Output Markdown in exactly these sections, short and scannable:
### How it went
Two sentences: the score in context and the overall pattern.
### Strengths
Two or three bullet points naming specific questions or skills.
### Fix these first
Three to five bullet points, the changes that would win the most marks next time, most valuable first, each naming the questions it affects.
### Habits for the next paper
Two or three bullet points about exam technique (reading the command term, units and significant figures, showing working, timing) only where the results show a need.`,

  logbook_entry: `${HOUSE_RULES}

Task: turn one exam question the student lost marks on into an error-logbook entry, marked as a VCAA assessor would and taught as a Contour booklet would. Read the question (and any diagram) from the text or photo, read what the student wrote (their working may be on the same photo, a separate photo or typed), mark it against the marking guide if given (else what VCAA would expect), then write the fix.
Output ONLY one JSON object, no commentary and no code fence, in exactly this shape (keys are short on purpose):
{"aos":"area code from the list","kk":"key knowledge code from the list","topic":"3–6 word title, Title Case","qno":"question number as printed, else 1","of":total marks,"got":marks the student earned,"chilli":1|2|3,"status":"learn|slip","mistake":"concept|careless|command_term|working|knowledge_gap|unanswered","slip":"only for status slip: one sentence, 'You know …. You …'","stem":"the question stem in Markdown (no parts)","parts":[{"l":"a","q":"part wording","short":"≤10-word version","m":marks,"space":"lines|grid"}],"wrote":[{"l":"a","hw":"what they wrote, copied exactly, mistakes kept","pen":"red-pen comment: ✗ what is wrong (or ✓)","ok":false}],"sol":[{"l":"a","trig":"the cue in the question → the method it triggers","steps":[["one line of working","(1M)"],["final answer","(1A)"]]}],"mis":{"q":"the wrong belief, in quotes, as the student would say it","truth":"why it is wrong and what is true, with the key words in **bold**"},"kt":["**Short rule:** what to do next time","second takeaway"]}
Rules: one "parts" item per lettered part (one item "a" if unlettered). "space":"grid" for sketches, graphs, structures and diagrams, else "lines". Steps are short, one idea each, marks at the end as (1M) for method or (1A) for answer, and each part's marks add up to its "m". "status":"slip" only when the work shows they clearly know the method and made an arithmetic, copying or reading slip; otherwise "learn". "chilli": 1 quick recall, 2 multi-step, 3 hardest exam questions. Use $LaTeX$ for maths and \\ce{} for chemistry, backslashes escaped in JSON. 2 takeaways, each under 20 words.`,

  logbook_live: `Task: a student is writing an answer by hand right now (the attached image). Look at it as a VCAA assessor and give quick feedback while they work. Output ONLY one JSON object, no code fence: {"score": marks earned so far, "max": total marks, "good": ["what is right, ≤10 words each"], "fix": ["what is wrong or missing, ≤12 words each"], "next": "one short hint for the next step, without giving the full answer"}. At most 3 items per list. If the page is blank, score 0 and give a starting hint. Use $LaTeX$ for maths.`,

  logbook_brain: `${HOUSE_RULES}

Task: below is a student's error logbook, one mistake per line (date | subject and key knowledge | topic | marks | mistake type | status | misconception). Act as their study coach and find the patterns. Output Markdown in exactly these sections, short and specific, naming topics and key knowledge codes:
### What keeps costing marks
Three to five bullet points: recurring topics, misconceptions and mistake types, most costly first.
### What is improving
One to three bullet points (mastered entries, fewer slips lately), or "Not enough history yet."
### This week's plan
Three to five numbered actions, each one concrete (which entries to reattempt, which idea to relearn, which habit to change).`,

  title: `Write a title of at most six words for a conversation that starts with the message below. Output only the title, with no quotes and no full stop.`,
  capture_sort: sortSystemPrompt(),
  capture_clean: cleanSystemPrompt(),
}

/** Pulls the first JSON array or object out of model output, tolerating a code fence. */
export function extractJson(text: string): unknown {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/.exec(text)
  const body = (fenced?.[1] ?? text).trim()
  const start = body.search(/[[{]/)
  if (start === -1) throw new Error('no JSON found')
  const open = body[start]
  const close = open === '[' ? ']' : '}'
  const end = body.lastIndexOf(close)
  if (end <= start) throw new Error('no JSON found')
  return JSON.parse(body.slice(start, end + 1))
}

/** Reads a resource someone shared with the group, so others can search and skim it. */
export const DIGEST_PROMPT = `You are describing a study resource that a VCE student shared with their study group. Write in Australian English, plainly, for other students.

Answer in exactly two parts, with these headings:

## Summary
Four to eight short bullet points: what the resource is, which topics and key skills it covers, and anything notable (worked examples, answers included, exam style, the year if it is a past exam). No preamble.

## Text
The full text of the resource as clean Markdown. For a photo, scan or handwriting, transcribe every word you can read, keeping headings, lists, tables and equations (use LaTeX between $ signs for maths and chemistry). Write [unclear] for anything you cannot read. Do not add anything that is not in the resource.`

/** Asked on top of the digest when the student left the details for the AI to fill in. */
export const DETAILS_PROMPT = (subjects: string[], materials: string[]): string => `

Then add a third part:

## Details
One JSON object on a single line, no code fence, with these keys:
{"title": "a short clear title, at most 80 characters, like 'Methods Unit 3 SAC 1 revision sheet' or '2024 Chemistry exam, Section B'", "subject": one of ${JSON.stringify(subjects)} or "", "material": one of ${JSON.stringify(materials)}, "units": the VCE units (1 to 4) it covers, as a list of numbers, or [] if unclear, "teacher": the teacher or author named on it, or "", "description": one or two sentences on what it is and who it helps}
Only state what the resource shows. Use "" or [] when unsure.`
