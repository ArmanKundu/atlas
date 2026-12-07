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

## Build order

1. `tasks` table, runner and IPC, with one task kind: **Transcribe a paper**.
2. The Tasks page (queue, run, cancel, progress, results).
3. "Do this with AI" on booklets and papers, and the suggestions list.
4. Solve, Mark my copy, Summarise and Flashcards.
5. Daily limits, the "plugged in only" setting and the second set of task kinds.

Each step ships on its own, with tests for chunking, resume and status changes.

## Open questions for Arman

- Should solutions be written by AI for booklets that already have the tutor's annotations, or
  only for ones without?
- Since tasks only run when you press Run, is a daily cap still wanted? (Suggested: off by
  default, optional in Settings → Tasks.)
- Should Tasks be its own sidebar item, or live inside Exam?
