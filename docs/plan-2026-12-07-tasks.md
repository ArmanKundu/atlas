# Plan: Tasks, the AI work queue that runs on your own Claude plan

Status: **plan only, nothing built yet** (2026-12-07). Updated with Arman's answers the same day.

## Decided

- **Only you start tasks.** Atlas may suggest, but nothing runs until you press Run on a task.
  There is no auto-run and no schedule.
- **It keeps running in the background.** The runner lives in Atlas's main process, not in a
  window, so closing the window or switching to another page doesn't stop it: Atlas stays in the
  menu bar and carries on. It stops only if you quit Atlas (⌘Q) or the Mac sleeps; next time
  Atlas opens, the task shows as paused at its last finished page, with a Resume button (it
  never resumes by itself). A notification says when a task finishes or fails.

## What it is

A **Tasks** page (in the sidebar, under Settings → Tasks as a shortcut) that lists the big AI jobs
Atlas could do for you, such as transcribing a paper, writing worked solutions or reading a GoodNotes
booklet. You decide which to run, and they run in the background with the AI account you already
connected. Nothing runs until you click.

Atlas already talks to Claude through the official **Claude Code** sign-in
(`src/main/ai/adapters/claude-code/cli.ts`). The work counts against your Claude plan, and Atlas
never sees a key or token. Tasks reuses that, so there is nothing new to sign in to.

## What a task can be (first set)

| Task                      | Input                                  | Output in Atlas                                                                        | Reuses                                                   |
| ------------------------- | -------------------------------------- | -------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| Transcribe a paper        | an exam or booklet PDF                 | every question as typed text with its marks, attached to the boxes Atlas already found | `transcribe_answers`, question boxes from the OCR finder |
| Solve a paper             | a transcribed paper                    | a worked solution per question in Contour house style, shown on the Solutions tab      | `model_answer`, `SOLUTION_STYLE`                         |
| Mark my copy              | "Mine" vs. the tutor or solutions copy | marks and feedback per question, plus logbook suggestions for what you got wrong       | `mark_paper`, `logbook_entry`                            |
| Summarise a week          | a week's booklets                      | one page of notes in Contour notes style                                               | `summary`, `NOTES_STYLE`                                 |
| Flashcards from a booklet | a booklet                              | a deck in Flashcards                                                                   | `flashcards`                                             |

More task kinds (second set):

| Task                             | Input                             | Output in Atlas                                               |
| -------------------------------- | --------------------------------- | ------------------------------------------------------------- |
| Extract questions                | a transcribed paper               | each question in the question bank, tagged by topic and marks |
| Practice exam from my weak spots | logbook entries and question bank | a new paper made of similar questions, with solutions         |
| Explain my logbook errors        | open logbook entries              | a short "why it went wrong and how to fix it" for each        |
| Read a GoodNotes booklet         | the "Mine" copy                   | your handwriting as text, so search and marking can use it    |
| Daily review quiz                | this week's booklets              | 10 questions for today's review                               |

Later: whole-subject runs ("transcribe every 2015–2025 Chemistry exam").

## How it looks

1. **Queue**: a list of cards. Each shows the task, the file, an estimate ("about 40 pages, roughly
   5 minutes, medium use of your plan"), and Run, Skip or Remove. Run is the only way a task
   starts; "Run all" runs the queue in order, one at a time.
2. **Suggestions**: Atlas proposes tasks it can see are missing, e.g. "Week 2 class booklet has no
   transcription". You add them to the queue with one click; it never runs them itself.
3. **Running**: one task at a time, with a progress bar per page or question, and pause or cancel.
   You can keep using Atlas meanwhile. Results appear as they finish.
4. **Done**: each result links to where it landed (the paper's tabs, Flashcards, Notes) with Undo.
5. **Limits**: a setting "Run at most N tasks a day" and "Only when my Mac is plugged in". If
   Claude says the plan limit is reached, the queue pauses and says when to try again.

The entry points are the Tasks page, a "Do this with AI" button on a booklet or paper (adds to the
queue), and Settings → Tasks for the limits.

## Under the hood

- **Table `tasks`**: id, kind, target (source or paper id), status (queued / running / done /
  failed / cancelled), progress, result refs, error, created / finished times, provider used.
  Created through the usual `db.create`, so it is backed up and exported like everything else.
- **Runner in the main process** (`src/main/tasks.ts`): picks the next queued task, splits it into
  page or question chunks, and calls `AiService.complete(task, …)` per chunk, so a crash resumes
  from the last finished chunk. It broadcasts progress over IPC (`tasks:changed`).
- **Provider**: whatever is set in Settings → AI, with Claude (Claude Code sign-in) as the default.
  Uses a cheaper model for transcription and the strongest one for solutions and marking.
- **Privacy**: unchanged. Files go only to the AI provider you connected, and only when you run a
  task. No Atlas server, no telemetry. Contour material is not stored anywhere new.
- **Estimates**: page count × a per-task factor. Shown as a range, never as a promise.

## Friends run tasks on their own plan (the shared board)

Arman plans the work; a friend with Atlas presses **Do this** and it runs on the friend's own
Claude sign-in (their plan, their usage). Nothing runs on anyone's account without them pressing
the button. This merges the earlier "shared task board" note (2026-12-06) into this plan.

**How it looks.** The Tasks page gets two tabs:

- **Mine**: the local queue above (runs on my own plan, my own files).
- **Board**: tasks Arman posted for everyone. Each card shows the title, a short plan, the size
  ("about 30 pages, roughly 20 minutes"), who is doing it, and **Do this**. Done cards just say
  "Done" with the log (no names, decided 2026-12-08). Friends see a small "3 tasks need help" badge in the sidebar.

**Arman posts tasks** two ways: in a Claude Code session ("put this on the board", which writes
the plan and adds the row), or a **New task** form in Atlas (pick a kind, a subject and the
papers; Atlas fills in the plan from a template). He can add a whole batch at once, e.g. "one
task per Chemistry exam 2002–2015".

**A friend runs one.** Do this → the task is claimed (no one else can take it) → Atlas runs it in
the background with the same runner as Mine → progress on the card → the result is saved to the
shared library → the card turns Done for everyone. If they quit Atlas mid-way, it is paused at
the last finished page; Release gives it back to the board; a claim nobody touches for a day goes
back on its own.

**What friends can do (and what they can't).** Only work on material everyone already shares:
VCAA papers and examiner reports (public), the shared question bank, explanations and topic tags.
Arman's Contour booklets, his GoodNotes copies and anything personal never leave his Mac, so
those tasks stay in **Mine**. The board never sends a friend a private file.

**Under the hood.**

- Supabase table `board_tasks`: id, title, kind, plan, payload (subject, year, step), model,
  status (pending / claimed / done / failed), claimed_by/at, done_by/at, log, created_by/at.
- Row rules: approved accounts read everything; only Arman inserts; status changes only through
  three functions: `task_claim` (atomic, so two people never take one task), `task_finish`
  (done, or failed → back to pending) and `task_release`.
- Results are written through narrow functions per kind (like the existing `vcaa_fill_ai`) that
  only fill empty fields, so a friend can never overwrite or delete anything. No admin keys are
  handed out; each friend uses their own Atlas sign-in.
- The runner is the same one as Mine; the board only decides where the input comes from (shared
  papers, downloaded with the friend's own session) and where the result goes.
- Claude runs only through the friend's own Claude Code sign-in; Atlas never sees their key.

**Checking results (decided 2026-12-08: straight in, double-checked, reportable).** A friend's
result goes into the shared library straight away (it can only fill empty fields). Finishing a
task adds a **Double-check** task to the board, which a different friend runs on their own plan:
their AI compares the result with the original paper. If they agree, the item is marked
"Checked"; if not, it gets a "Needs a look" flag rather than being changed silently, and anyone
can settle it in one click. Every shared question also has a **Report a mistake** button for
anything both missed; reports become board tasks too.

**First board tasks.** Transcribe the VCAA exams not done yet (Chemistry 2002–2015; Methods,
Specialist, General Maths, Biology, Accounting, English), then write option explanations and
topic tags for them.

## Build order

1. `tasks` table, runner and IPC, with one task kind: **Transcribe a paper**.
2. The Tasks page (queue, run, cancel, progress, results).
3. "Do this with AI" on booklets and papers, and the suggestions list.
4. Solve, Mark my copy, Summarise and Flashcards.
5. Daily limits, the "plugged in only" setting and the second set of task kinds.
6. The Board: `board_tasks` table and its three functions, the Board tab (read, claim,
   release), then Do this with the same runner; then the New task form and batch posting.
7. A one-page guide for friends: install Atlas, sign in to Claude, open Tasks › Board, press
   Do this.

Each step ships on its own, with tests for chunking, resume and status changes.

## Open questions for Arman

- Should solutions be written by AI for booklets that already have the tutor's annotations, or
  only for ones without?
- Since tasks only run when you press Run, is a daily cap still wanted? (Suggested: off by
  default, optional in Settings → Tasks.)
- Should Tasks be its own sidebar item, or live inside Exam?
