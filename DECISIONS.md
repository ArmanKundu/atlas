# Decisions

Choices made while building Atlas from `BUILD_PROMPT.md`, newest phase last. Each entry says what was chosen and why.

## Phase 1: scaffold, shell, design system

### D-001 Design direction: "quiet ink on soft grey"

One system with two registers that share tokens (full notes in `random-inspo/NOTES.md`):

- **Working app:** Inter, light grey canvas, white surfaces, hairline borders, pill controls, soft shadows only on floating things.
- **Editorial moments** (onboarding, welcome/empty states, weekly review): warm paper, Newsreader headings, JetBrains Mono labels, hairline rules.
- **Accent:** ink (near-black, taken from the app icon). It inverts to off-white in the dark theme. The brief asks for "neutral greys plus one accent"; the icon and every reference are monochrome, so the accent is ink rather than a hue.
- **Focus ring:** the light blue from the code-input reference, the only hue in the chrome. Subject colours show only as dots and thin strips.

### D-002 Build tooling: electron-vite

`electron-vite` builds main, preload and renderer from one config and gives hot reload in dev. Output goes to `out/`; installers go to `release/`.

### D-003 Versions

Latest stable of everything on 2026-11-16, with two deliberate holds:

- **React 18.3** because the brief names React 18.
- **TypeScript 6.0** rather than 7.0, because `typescript-eslint` 8 supports TypeScript below 6.1 and the brief requires lint with zero warnings.

### D-004 CommonJS output for main and preload

`package.json` has no `"type": "module"`, so the main process and preload build to CommonJS. A sandboxed preload must be CommonJS, and this keeps both bundles on one module system. Config files that need ESM use `.mjs`/`.ts`.

### D-005 Renderer is served from a custom `atlas://` scheme

In production the renderer loads from `atlas://app/…` (a privileged, standard scheme handled in the main process) instead of `file://`. That gives the page a real origin so the CSP can say `'self'`, and the handler refuses any path outside the built renderer folder.

### D-006 Content Security Policy

- **Production:** `default-src 'none'`; scripts, styles, fonts, images and connections from `'self'` only (plus `data:`/`blob:` for images and fonts). KaTeX fonts are bundled, so they count as `'self'`.
- **Inline styles are allowed (`style-src 'self' 'unsafe-inline'`)** because Radix dialogs inject a small `<style>` to lock scrolling and KaTeX writes inline `style` attributes. The end-to-end tests caught the stricter policy breaking the command palette. Inline and remote scripts stay blocked.
- **Development only:** the Vite dev server needs inline scripts/styles and a WebSocket for hot reload, so dev uses a relaxed policy limited to the local dev server origin.
- The renderer cannot navigate away, open windows, or request permissions; external links open in the system browser from the main process after an `https:` check.

### D-007 IPC contract

- One contract file (`src/shared/ipc.ts`) lists every channel with a zod schema for the request and the response.
- The preload exposes only `atlas.invoke(channel, payload)` and `atlas.on(event, listener)`, and rejects channel names that are not in the contract.
- The main process validates the sender (must be the app's own page), the request and the response. Handlers return a result envelope (`ok` + data, or `ok: false` + a typed error) so the renderer never sees a raw exception.

### D-008 App-level preferences live in a JSON file, not SQLite

`userData/prefs.json` holds the few things needed before a profile is unlocked: theme, sidebar state, window bounds, last profile. Writes are atomic (temp file + rename). Everything profile-specific goes in that profile's SQLite database from phase 2.

### D-009 Fonts are bundled

Inter, Newsreader and JetBrains Mono ship inside the app through `@fontsource-variable/*`. No font is fetched from the network, which keeps the "only these network calls" rule intact.

### D-010 Reference videos stay out of git

`random-inspo/**` media files (videos and frame sheets) are ignored by git. They are recordings of other companies' products and the repo is public; the written notes (`NOTES.md`, `REFERENCES.md`) are committed instead.

### D-011 No GitHub remote yet

The repo is initialised locally and commits are made after each phase. Creating the public GitHub repository and pushing is left to the owner; `electron-builder` and the updater read the repo from `package.json` `repository` once it is set.

### D-012 Sidebar scope

The sidebar starts with the brief's list (Today, subjects, Exam builder, Timer, Library, Settings). Planner, Results, Studio and the assistant are added to the navigation in the phase that builds them, so nothing in the shell leads to a dead end.

## Phases 2 to 13 (working app pass)

### D-013 Built-in SQLite instead of better-sqlite3 and Drizzle

The database uses Node's built-in `node:sqlite` (shipped in Electron 45, with FTS5) through a small typed repository (`src/main/db/`), not `better-sqlite3` + Drizzle as the brief names. A native module would need rebuilding for every Electron version and architecture, and one Mac could not build both Apple silicon and Intel installers. The schema, versioned migrations, transactions and FTS5 search are the same; swapping the driver later only touches `src/main/db/database.ts`.

### D-014 PDF text is extracted in the interface

pdf.js runs in the renderer (where it is designed to run) for both viewing and text extraction; the extracted text is sent to the main process and stored. Imports are queued in the database, so a quit mid-import resumes on the next launch.

### D-015 AI adapters

- Subscription sign-ins run the provider's own CLI (`claude`, `codex`, `gemini`) in an empty temp folder with a minimal environment. Atlas never reads their credential files. The Claude path is verified live; the Codex and Gemini paths are written from their documented interfaces and not yet run against a real install.
- API keys use the official SDKs: `@anthropic-ai/sdk` for Anthropic (default model `claude-opus-5-5`, server-side refusal fallback on), and the `openai` SDK for OpenAI, OpenRouter, Google's OpenAI-compatible endpoint, Ollama and LM Studio.
- Keys are encrypted with Electron `safeStorage` in `userData/secrets.json`, per profile, and never returned to the interface.
- Profile passwords are hashed with scrypt (Node built-in) rather than argon2, to avoid a native module. The password gates the profile; it does not encrypt the database file.

### D-016 Generic, schema-checked data channels

Instead of one IPC channel per operation per table, `db:list/get/create/update/remove` take an entity name from a fixed list and validate values against that entity's zod schema. Table and column names never come from the interface.

### D-017 Look revised toward Apple and ChatGPT

At the owner's request the look moved away from the warm editorial paper: cool neutral greys (`#f5f5f7`), the system font (San Francisco on Mac, Segoe UI on Windows, Inter as the bundled fallback) for both body and headings, a plain grey pill for the selected sidebar item, and Apple blue for focus. Ink stays the accent. The token names are unchanged, so a fuller redesign from the owner's reference screenshots only needs new values.

### D-018 More helpers, school calendar, exam layout

- **Helpers:** 26 assistants grouped by purpose, with subject-specific ones (English, Maths, Science, Accounting, Languages) shown first inside a matching subject.
- **School calendar:** read-only sync from an iCal subscription link (Compass and other portals), hourly, with events matched to subjects by name or code. The link is kept in the keychain. Times with a named time zone are read as this computer's local time.
- **Exam layout:** practice papers follow the layout of a current written examination, measured from a 2025 paper the owner supplied: the cover (label box, grouped student-number boxes, a colour band in the subject's colour, contents lines), a running header with page numbers, left-aligned section headings with instructions and a rule, parts with marks in a right-hand column, 8.5 mm answer lines, and a "Do not write in this area" strip that swaps sides on left and right pages (drawn with CSS page-margin boxes). Only the layout is copied: no examining body's name, logo or official wording appears, and the cover says it is an AI-written practice paper. Maths subjects get blank working space instead of lines; essay subjects get more lines.

### D-019 Redesign: white, grey sidebar, black buttons, blue for selection

The owner asked for a look closer to their earlier app (the Operon screenshot kept locally as `random-inspo/references/06-operon-exam-viewer.webp`) and to Apple, ChatGPT, Codex and Claude. This replaces the warm editorial register and the all-pill controls (D-001, D-017):

- **Colour:** white content, a `#f7f7f8` sidebar with a hairline edge, zinc greys, solid black primary buttons, and one blue for selection, links, focus, the active tool and tags.
- **Type and shape:** system font at 14 px, semibold headings; 8 px controls, 12 px cards, 16 px dialogs. The brief's 10/14/20 radii and pill buttons are retired; pills remain only for count badges.
- **Shell:** the sidebar has the app and study system at the top, search, the main places, subjects, a quieter group of study tools, and the study buddy with the next-exam countdown at the bottom. The top bar shows the page name, AI status with a dot, search, the timer, an Ask button and the profile.
- **Today:** opens with an ask box and one-tap helpers (ChatGPT-style), then today's progress, the next exam and shortcuts.
- A reply in progress now keeps its text in the main process, so a chat opened from another screen mid-reply shows what has streamed so far.

### D-020 Exam system modelled on the owner's earlier exam viewer

The owner's brief asks for an exam home, a three-pane paper workspace (questions, the paper, an inspector) and an exam-conditions mode, for every subject. The reference screenshots and code it names (`reference/operon-exam/`, `EXAM_SYSTEM_PROMPT.md`) were not on this computer, so the layout follows the written brief and `random-inspo/references/06-operon-exam-viewer.webp`.

- **Papers** are their own table. Exam files in the library become papers automatically, paired with their examiner report and solutions by file name; papers from before the current study design are grouped apart.
- **Questions** keep page-fraction boxes on the paper and on the report, multiple-choice state percentages, command terms, parts with mark tables, and the report's comments on common mistakes.
- **Question boxes do not block text selection.** The PDF pane reports pointer positions as page fractions and the workspace hit-tests them, so the text layer stays selectable underneath.
- **Solutions stay hidden** behind a blurred cover until revealed; a reveal is remembered.
- **Answers per subject:** maths shows a LaTeX preview, accounting a ledger grid with running totals, English a word count and time.
- **Three ways to check an answer:** an instant check with no AI (command term, length against marks, key words from the solution), ticking the report's marking points, or marking by the connected AI ("Score: n/max").
- **Exam mode** runs outside the app frame, with reading time that locks answers, warnings, autosave and resume.
- Small UI state (open panes, revealed answers, drafts, notes) lives in the settings table, not in new tables.

### D-021 In-app updates from GitHub releases

The owner wants a banner when a new version is published, with one button that installs it, and a copy of everyone's data made first.

- **Source:** the "latest" published release of `ArmanKundu/atlas`. Drafts are ignored, so a version reaches people only when the owner clicks Publish on the draft that CI makes.
- **When:** 15 seconds after launch, then every 6 hours, in packaged builds only. The request carries no personal data.
- **Look:** a slim bar under the top bar ("Atlas 0.2.0 is ready. What's new · Later · Update now"). Later hides it until the next version.
- **Before installing:** every profile is copied to `Documents/Atlas Backups/Atlas-before-v<version>-<time>/` (the open database through SQLite, others as folders, without the rolling backups), and the open profile also gets a `pre-update` snapshot. Data lives in the user-data folder, which installs never touch, so this copy is a second safety net.
- **Checked download:** the installer's SHA-512 must match the release's `latest.yml` / `latest-mac.yml`.
- **Mac:** builds are ad-hoc signed, which Electron's built-in Squirrel updater rejects. The new `Atlas.app` is unzipped and a small script swaps it in after Atlas quits, then reopens it; on failure the old app is put back. When Atlas runs from the disk image or a folder it cannot write to, the bar shows Download instead.
- **Windows:** the NSIS installer runs silently over the current install and starts Atlas again.

### D-022 Shared library on Supabase

The owner wants a small, invite-only library where about ten friends share and remix notes and resources, with the most features and storage on a free plan.

- **Host:** one free Supabase project ("Atlas Library", Sydney). It covers sign-in, Postgres with full-text search, file storage and row-level security. Google Drive offers more space but none of these features. Schema, rules and storage live in `supabase/library.sql`.
- **Exception to local-first:** this is the only feature that goes online, and only after the person signs in on the Shared screen. Nothing from their profile leaves the laptop unless they press Share on it.
- **Who gets in:** an email-and-password account, then a library code. The code is stored hashed, and `join_library` checks it. Without membership, row-level security returns nothing. Email confirmation is off, because Supabase's free email only reaches team members.
- **Session:** the sign-in session is stored encrypted with the OS keychain (`safeStorage`), next to the AI keys. All calls run in the main process; the renderer's CSP allows no outside requests.
- **Limits:** on the free plan, files can be up to 50 MB each, with 1 GB of storage in total. A file shared by several people is stored once (by SHA-256). Anything bigger is shared as a link. A meter shows space used.
- **Remix:** a note becomes your own note, with credit at the bottom. A file goes into your Library. A deck becomes flashcards in the matching subject. "Share my version" posts a remix linked to the original.
- **Look:** cards by default, with a list view (the owner asked for both), and a preview panel on the right. The screen sits under Library in the sidebar as "Shared".

### D-023 Built-in AI model and phone scanner

The owner wants AI that works on weak laptops with no account or limits, and a way to scan paper work from a phone.

- **Built-in model:** `node-llama-cpp` runs a GGUF model in the main process. Two choices: Qwen3 1.7B (Q4_K_M, about 1 GB, 4 GB RAM) and Qwen3 4B Instruct 2507 (Q4_K_M, about 2.3 GB, 8 GB RAM). Models download once from Hugging Face into the user data folder; nothing else goes online. It is a normal provider (`atlas-local`), so every AI feature can use it, and it gets the same context (notes, resources) as other providers. Thinking is discouraged so short answers stay fast.
- **Phone scanner:** a one-time link on the home network, shown as a QR code. Atlas serves a small page from a local HTTP server that accepts only private-network addresses, needs a random token and closes after 30 minutes or when the dialog closes. No relay server and no app to install.
- **Camera:** phones only allow a live camera on https pages, and a self-signed certificate would show a scary warning. So the page uses the phone's own camera (flash and flip work there) and adds live auto-capture only where the browser allows it.
- **Files:** the library reads PDFs, so pages become one multi-page PDF, or in photos mode one single-page PDF each. They are filed as class notes in the chosen subject.

### D-024 One group library, read by the uploader's own AI

- **Context:** the owner's group (up to five accounts) wants one public library for six subjects, with summaries of every upload. Atlas has no backend and never pays for AI.
- **Decision:** a space flagged `is_group` that every profile joins as an editor on sign-up; the share form defaults to it. Items carry `units` (1–4), `material`, `teacher`, `ai_summary`, `ai_text`, `ai_by`. After a share, the uploader's Atlas extracts the text in the main process (pdf.js, a small zip reader for PowerPoint and Word) and asks the uploader's AI for "## Summary" and "## Text"; photos and scanned PDFs go to a provider that can see files (Claude API, Claude Code with the Read tool on that folder only, Codex with `--image`). The result is saved to the item.
- **Why:** the cost stays with whoever shares, nothing runs on a server, and everyone gets searchable text even for handwriting. Grades never leave the laptop.
- **Trade-offs:** if the uploader has no AI or closes Atlas straight away, the item has no summary (it can be added later). Video and audio are skipped for now.

### D-025 Web pages in a sandboxed Atlas window

- **Decision:** `shell:openWeb` opens https pages in a separate BrowserWindow with no preload, sandboxed, and its own persistent cookie partition. The user agent drops "Electron" so Google sign-in works. Drive and Docs links anywhere in Atlas open there; other sites still open in the browser.
- **Why:** shared Drive folders stay inside the app without giving any site access to Atlas or its data.

### D-026 The Explainer: lessons as scene JSON, videos drawn offscreen

- **Context:** the owner wants VideoTutor-style narrated video lessons for any question, from any subject, made with the student's own AI, and downloadable.
- **Decision:** the AI writes a lesson as JSON scenes (narration, a working column, diagram items) in a fenced `atlas-lesson` block. Atlas does every calculation itself (curves, areas, intersections, tangents) and renders the scenes in the app with SVG and KaTeX, timed to the Kokoro voice. Scenes play as soon as each one is complete in the stream. Lessons live in a `lessons` table (migration 4) and are shared to the group as a new `lesson` item kind, with the JSON as the body.
- **Video:** a hidden offscreen window draws the lesson one frame at a time; the main process copies each frame (`capturePage`) and the window encodes them with WebCodecs (H.264, AAC narration mixed with an OfflineAudioContext) into MP4 with `mp4-muxer`. No screen recording, so no macOS Screen Recording permission.
- **Why not real video generation:** pictures drawn from data stay exact (a wrong graph is worse than none), cost nothing beyond the text tokens and work offline once written.
- **Trade-offs:** making a video takes about five times the lesson's length on an older Intel Mac.

### D-027 One open library, details filled in by the uploader's AI

- **Context:** the owner wants a single library everyone can see, with no private spaces, invites or codes, and less typing when sharing.
- **Decision:** the Shared page shows only the group library (`spaces.is_group`, which every profile joins on creation); the spaces sidebar, create/join, invites and people dialogs are gone from the app. The account cap stays at 5 (`app_settings.max_accounts`); the access table records each account's email.
- **AI fill:** a share can go up with nothing but the file. It is stored at once with a fallback title and an `ai-pending` tag; the uploader's own AI then reads it (the existing digest pass plus a `## Details` JSON line) and fills only the fields the student left blank, then drops the tag. If the AI cannot read it, the tag is dropped anyway; cards stop showing "pending" after 30 minutes regardless.
- **Voice:** the spoken "Talk it through" mode was removed at the owner's request; on-device dictation (Whisper) stays as a mic button in the Explainer.

### D-028 The Explainer plays as one handwritten video, checked for overlaps

- **Context:** the owner found lessons felt like a slideshow, and words and boxes sometimes landed on top of each other.
- **Decision:** the board is written live in a handwriting font (Kalam, KaTeX restyled to match) with a pen tip following the stroke; the working column scrolls like a notebook instead of jumping. The player has one scrubber and short subtitles, and the side rail is a plain transcript.
- **Overlaps:** labels are placed by `LabelPlacer` (`src/shared/label-layout.ts`), which tries nearby spots and avoids other labels, curves, the working column and the subtitles, drawing a leader line when it moves one. After each lesson is written, `auditLesson` measures boxes, icons, atoms and labels; if anything overlaps, doesn't fit or is off the board, the AI gets one pass to fix just those, and the fix is kept only if it has fewer problems.
- **Sharing:** finished lessons still auto-share to the library; a Share button beside Download does it by hand.

### D-029 A tutor you can interrupt, quick checks and 3D models

- **Tutor:** the mascot sits in the corner of the board and its mouth follows the voice's loudness (an analyser on the lesson audio). It says check-in questions and feedback aloud.
- **Interrupt:** "Ask" pauses the lesson; the student types or speaks (on-device Whisper, sent as soon as it is heard). The answer is a short follow-up lesson played on the same board; when it ends the original lesson resumes at the scene where it stopped.
- **Quick checks:** a scene may carry `check` (question, 2 to 4 options, answer, why). The lesson waits for an answer and the tutor reads the explanation.
- **3D:** a scene may carry `model`, a list of primitives (spheres, boxes, arrows, planes, surfaces z = f(x, y), parametric curves, molecules coloured by element, axes). three.js renders it on the diagram side; drag to orbit, scroll to zoom, grab a part to move it. Labels are placed each frame with `LabelPlacer`, so they never overlap. Coordinates are z-up to match maths.

## D-030 Per-person features and removed accounts (2026-11-23)

- The admin can switch features on or off for each person (`access.features` in Supabase):
  Explainer, Live tutor, 3D models, Assistant. Defaults live in `src/shared/features.ts`; the
  admin always has everything, and people who are not signed in (or not let in) get only the
  features marked `open`, so signing out is not a way round a switch.
- The app re-checks access every 5 minutes, so a change reaches copies that are already
  installed and open. The check also records last seen and the app version, which is all the
  admin sees about activity; nothing about what people study is sent (no telemetry, per
  CLAUDE.md).
- Removing someone keeps their row as `removed` instead of deleting it, so they cannot sign in
  again and take a free place. "Allow back" puts them on the waitlist.
- Switches are enforced in the app (the UI hides the feature and the prompt stops asking the AI
  for it). Someone who rebuilds the app from source could get round that; the shared library and
  reports stay protected server-side by row-level security.

## D-031 Exam walkthroughs and the lesson rail (2026-11-23)

- Inspired by Onlock Learning (see random-inspo/NOTES.md): a lesson can pin its `question`
  across the top of the board, mark `chapter` starts ("Understanding the question", "Part (a)")
  and give `key` results. The rail beside the player shows chapters (click to jump), key results
  (KaTeX) and a clickable transcript.
- "Walkthrough" in the Explainer (and "Walk me through it" on a practice question) asks for a
  chapter per part, in depth, up to 60 scenes. "Quiz me" turns the tutor's quick checks on or off.
- If an AI reply cannot be read as a lesson, Atlas asks once more for a clean block; an empty
  reply is reported as a connection problem instead of a vague failure.

## D-032 Talk mode, Fun/Serious tutor and the local model by default (2026-11-23)

- "Talk" in the lesson player turns on hands-free conversation: Atlas listens (Whisper, local),
  answers with a short follow-up lesson on the same board (redrawing with changed numbers when
  asked "what if…"), then listens again. Silence after a lesson ends the conversation.
- Style is now Fun or Serious. Fun is a Gen Z hype-man that teases to motivate but is never
  mean, personal or crude, and keeps the maths rigorous. Serious is calm exam-style teaching.
- On first run Atlas downloads the small local model (Qwen3 1.7B, about 1.1 GB) in the
  background once (pref `localAiAuto`). It is used for quick jobs even when Claude is connected:
  file and chat titles. It is the fallback when no other AI is set up. It is too small for
  lesson JSON, so lessons still prefer a connected provider.

## D-033 Directed 3D lessons (2026-11-24)

- A 3D lesson is now one continuous model with directions per scene, so the camera can travel
  like a documentary instead of cutting to a new model every scene: `shot` (camera and look
  point, glided over the scene), `show`/`hide` (ids, optionally `id@seconds`), `move` (glide a
  part to a point), `glow` (light the part being talked about) and `clearText` (fresh working
  without losing the model). Models gain `hidden` and `look`; new objects `flow` (particles
  along a path, for electrons and ions) and cone `down`.
- Everything is driven from the lesson clock rather than wall time, so the exported video and
  the live player show exactly the same motion.
- Rendering moved to ACES tone mapping, soft shadows, an environment map and a rim light.
- `docs/explainer-3d-recipe.md` is the formula and checklist; its "Lessons learned" grows with
  each render audit. `scripts/render-lesson.mjs` renders a lesson JSON to MP4 with the built
  app for audits.

## D-034 Lesson sound, full screen and card pictures

- The voice counts as ready at launch when its model file is already downloaded; before, every
  lesson played silent until something else warmed the voice up.
- The player has a full screen button (and double-click on the board). Full screen is the only
  permission Atlas's pages get besides the microphone.
- Lesson cards show a real still of the lesson: a hidden offscreen window draws one moment (the
  first 3D model, or a well-filled board), Atlas keeps it as a small JPEG in the profile's files
  folder, keyed by a hash of the lesson, and draws one lesson at a time.

## D-035 A house style for generated notes, exams and solutions (2026-11-24)

Generated notes and papers read like chat replies. Studied three professionally made VCE booklets
page by page (176 pages) and an interactive maths component library, and wrote the patterns down
in `docs/house-style.md` (layout only, no content). Atlas now follows them:

- Notes, booklets and summaries use labelled boxes (`> [!definition] Heading`), rendered with a
  colour bar, rounded corner and pill; key results as centred display maths; rounded tables.
- A ` ```graph ` JSON block draws graphs: blue first curve, green second, pink labelled
  points, dashed orange asymptotes, open circles, π ticks. The formula compiler learned sec, cosec,
  cot and arcsin/arccos/arctan.
- Exam questions carry a difficulty (flames) and maths parts get ruled lines, three per mark.
  Solutions use Trigger / Solve with (1M)/(1A) marks in a red-outlined box.
- Notes gain "Write a booklet with AI" (the note's title is the topic, its text the material).
- The Explainer prompt follows the same teaching beats and graph colour language.

## D-036 The chat is home (2026-11-24)

The owner chose a chat-centred layout over subject workspaces or a Today feed. Home (`/`) is the
chat, with a greeting, "What's on your mind?" and helper chips under the message box; New chat
(⌘J) and the latest chats lead the sidebar, so the chat page lost its own history column. Today
moved to `/today`, and `/assistant` links redirect home with their question. The Ask button in
the top bar docks the chat beside any page (remembered per profile), so a student can keep
talking while using the exam, notes or explainer. Replies show "Thinking" with a running clock,
then "Worked for Ns · used N of your resources", and sources open a preview on hover. These are
only real facts; Atlas does not invent thinking steps it does not have. The docked chat does not
yet read the page beside it; that is the next step.

## D-037 Lesson looks and point-and-ask (2026-11-24)

The Explainer's look is picked from a dropdown of drawn thumbnails: Auto, Live tutor (paper
whiteboard, handwritten), Graphs and diagrams (Khan Academy style), 3D model, Cartoon story and
Exam walkthrough (which replaced the Walkthrough tick box). Each look adds one directing rule to
the lesson prompt (`src/shared/lesson-looks.ts`); everything is still drawn live by the existing
board, so no new renderer was needed. "Cartoon story" is story-led with icons and bright colours,
not Pixar-quality animation, which the board cannot draw. The player gained Point: circle any
part of the board with a laser pen and ask; the question goes to the tutor with where you
pointed and the words written inside the circle (read from the board's own text, so it works for
graphs and working; 3D models only give the position).

## D-038 Atlas on a phone or iPad, without an app store (2026-11-25)

Settings → Phone and iPad turns on a small server on the home network (port 47900 when free, so
a home-screen link keeps working). It serves Atlas's own screens, with a stand-in for the desktop
bridge: each call goes to `POST /rpc` and runs through the same checked handlers as the desktop
window (`IpcRegistry.call`), and live events (replies as they stream, lessons, settings) arrive
over one EventSource. A phone pairs once by scanning a QR code that sets a long random key in an
HttpOnly cookie; only private network addresses may connect, and "Forget phones" changes the key.
Phones may not open dialogs or windows on the computer, read or write files by path, change AI
keys or sign-ins, switch or export profiles, or turn the companion off (`companion-wire.ts`).
Under 768 px the sidebar becomes a slide-over menu and the top bar keeps only the menu, page name,
search and settings; iPads get the full layout. Limits: the computer must be on with Atlas open,
and phone browsers allow the microphone only on https pages, so on the phone you type or use the
keyboard's dictation; reaching Atlas away from home (and so the mic) waits for a private network
such as Tailscale. No App Store app: that needs a paid developer account and review, and the
phone would still need the computer for AI sign-ins and the library.

## D-039 Marking up the student's own question, whole-paper walkthroughs, a pointing tutor, sliders (2026-11-25)

A photo, screenshot or PDF attached in the Explainer becomes "sheets" on the board (up to 8
pages, rendered in the renderer with pdf.js). The AI gets a copy of each page with a faint
labelled 10% grid and places hand-drawn marks (circle, box, underline, highlight, arrow, tick,
cross, bracket, with short handwritten notes) and zooms in page percent; Atlas draws them stroke by
stroke on the clean page. A question from the bank shows its own box from the paper. Several pages
switch the prompt to a whole-test walkthrough, one chapter per question, and the board turns to
the page being marked. Exam papers gained "Walk me through the paper". Lessons that show the
student's pages are never auto-shared. The tutor (the mascot) now walks to whatever is being drawn
and points at it with a stick, standing beside the page rather than on it; scenes can set its
mood. Lessons can add sliders: one-letter parameters used in curves, which redraw live as the
student drags, with "Why does it change?" sending the change to the tutor. Point-and-ask now has a
microphone. Not done: a full-body animated character like Unlock's (the mascot is a head), and
sliders for 3D models.

## D-040 Results: a grade tracker with what-if (2026-11-25)

The existing `assessments` table gains a `weight` column (migration 5): the assessment's share of
the subject's final result, in any unit (the tracker normalises). A missing weight counts as 1, so a
plain list of tests still averages. The maths lives in `src/shared/results.ts` (tested): the
weighted mark so far, a projection that uses a what-if percentage for each unmarked item (or the
current average when none is set), and the average needed on what is left to reach a goal, with
"locked in" and "out of reach" cases. Goals and what-ifs are UI memory in the settings table, not
data. No official VCAA weightings are built in: they differ per subject and school, so the student
types their own.

## D-041 Chemistry explorer: the periodic table (2026-11-25)

A Periodic table page (`/periodic-table`) built from `src/shared/elements.ts`: 118 elements with
standard atomic mass, Pauling electronegativity, family and state at 25 °C; the table position is
computed from the atomic number, and configurations follow the Aufbau order with the known
exceptions (Cr, Cu, Mo, Ag, Pd, Au, Pt, some lanthanides and actinides). Configurations are written
the VCE way, in shell order (… 3d⁶ 4s²). The table colours by family, electronegativity, state or
block; the selected element sits large in the gap above the transition metals, and below it a shell
diagram (electrons circling slowly, still under reduced motion) and "Ask about it" into the chat.
Data is typed in, not fetched: no network. 3D atoms and molecules and more trends are still to come.

## D-042 Calculator: scientific and a simple grapher (2026-11-25)

A Calculator page with its own small parser (`src/shared/calculator.ts`, tested), separate from the
whiteboard formula parser because a calculator needs degrees, `!`, `%`, nCr/nPr, two-argument
`log(x, base)`, "Ans", a leading operator carrying on from the last answer, and scientific notation
(`6.02E23`). Nothing typed runs as code. Exact zeros for sin 180° and friends; tan 90° is an error.
Constants are the VCE Chemistry data book's (NA, R, F, Vm at SLC, Kw, c of water). History, angle
mode and the grapher's functions are kept as UI memory. The grapher reuses the house `GraphBlock`
(up to four functions, radians). `useSetting` now keeps a change made before its first read
finishes instead of overwriting it with the stored value.

## D-043 Drills: command terms and "explain it simply" (2026-11-25)

A Drills page. The command-term drill uses the existing command-term definitions: four options per
question, distractors drawn from the terms students mix up (describe/explain/outline…), and a
Leitner box per term (a miss goes back to box 0 and comes up eight times as often as a known term).
"find" and "write" are left out as too close to "determine" and "state". Progress is UI memory in
settings. "Explain it simply" is the Feynman technique: the student explains a topic in plain words
and a new `feynman` AI task returns what is right, the gaps, jargon to unpack, a follow-up question
and a score out of 5. Mistake replay already lives in Questions → Mistakes; the page links to it.

Focus mode (same entry): ⌘⇧F or the command palette hides the sidebar, top bar and docked chat and
shows only a small pill with the minutes focused and Exit. Esc leaves it when nothing else has the
key (a dialog or a field). It is not remembered across launches on purpose: the app always opens
with its navigation.

## D-044 Study design answers in the chat (2026-11-25)

A chat message that asks what the course covers ("is X in the study design", "do I need to know",
"examinable", "dot point") also searches the pages of sources detected as a Study design, ahead of
the usual library search; those pages lead the cited sources. The system prompt then tells the
tutor to answer yes or no first, quote the dot point word for word with its unit and area of study,
and say "not in the imported study design" rather than guess. With no study design imported it
says so, points to the Library, and marks its answer as unchecked. Detection is a simple pattern
(tested); no extra AI call.

## D-045 Accounting workbook (2026-11-25)

Accounting students journal transactions (one debit, one credit, an amount) and Atlas posts them:
general ledger with cross-references and running balances on each account's normal side, a trial
balance (a balance on the wrong side, such as an overdraft, moves to the other column), an income
statement and a classified balance sheet for a sole trader (equity = capital + profit − drawings).
Contra accounts (Drawings, Accumulated depreciation) carry the opposite normal balance. Money is
written the Accounting way: commas, no cents unless needed, negatives in brackets. The chart of
accounts starts with twenty common accounts and can be added to. The workbook is UI memory in
settings, not a DB entity: it is practice working, not study content, so it stays on this computer.
The example month is invented. Each subject's Overview now shows a row of its tools (workbook,
periodic table, calculator, results). The page is reached from there and the command palette, to
keep the sidebar from growing.

## D-046 Essay workspace (2026-11-25)

English gets a three-step workspace: Plan (title, kind of piece, prompt, contention, up to five
body paragraphs with point and evidence), Write (the draft beside the plan, word count and an
optional 20/40/60/90-minute clock) and Feedback. Feedback first runs quick checks with no AI:
length, paragraph count, number of quotes, average sentence length, first person (not for creative
pieces) and lower-case words used four or more times (names are skipped). They are worded as
signals, not marks. "Get feedback" sends the plan and draft to a new `essay` AI task that marks
against the VCE criteria for that kind of piece and returns strengths, improvements with quotes,
one paragraph lifted, a next step and a score out of 10; the last feedback is kept with the essay.
Essays live in settings on this computer (students' own drafts, never shared), saved 0.6 s after
typing stops. Reached from the English Overview and the command palette.

## D-047 Chemistry data book (2026-11-25)

A data book page with five sections: constants and units, the electrochemical series, formulas,
indicators and spectroscopy (IR, ¹H and ¹³C NMR ranges). Values are standard textbook data at 25 °C,
typed in by hand (no copying from a VCAA data book); the page says to use the exam's own data book
when values differ. Two interactive pieces: clicking two half-equations builds a galvanic cell
(higher E° is reduced at the cathode, E°cell = E°cathode − E°anode), and entering the pH at
equivalence highlights indicators whose range is within 0.5 of it. Reached from the Chemistry
Overview, the Periodic table header and the palette.

## D-048 Spaced review of mistakes, and "Study next" on Today (2026-11-25)

Mistakes get a review count (migration v6, `mistakes.review_count`). A logged mistake is due after
3 days as before; when it is due the Mistakes tab offers "Got it right" and "Still wrong". Right
moves it to 7 days, then 21; right a third time marks it fixed. Wrong resets it to tomorrow.
"Fixed" stays for mistakes not yet due.

Today gains a "Study next" card: up to four suggestions, ranked by a simple tested score. Due
mistakes rank highest, then SACs and exams in the next 14 days (sooner is higher), then subjects
with an exam within 60 days (sooner, and less studied this week, is higher), then due flashcards,
then subjects with little study this week. Each row says why and links to the place to do it. The
card is hidden when there is nothing to suggest.

## D-049 Scanned work goes straight into the review loop (2026-11-25)

Each scan that arrives in the scan dialog now has "Find my mistakes" instead of sending the student
to the chat. Atlas waits up to a minute for the page text, sends it to a new `scan_mistakes` AI
task that returns a JSON list (question, mistake type, what went wrong, the fix), and logs each as
a mistake due for review in three days, filed in the scan's subject. The reply is parsed
tolerantly and bad entries are dropped (tested). If the pages have no readable text, it falls back
to the tutor chat, which can look at the images. Mistakes then show in Today's "Study next" when due.

## D-050 Time and results (2026-11-25)

Results opens with a "Time and results" card once there is at least one mark and some study time:
each subject's total hours studied (from the timer's sessions) beside its weighted result so far.
When a subject has both a below-average result and below-average hours, one plain line names it as
the likeliest place for extra time to pay off. No line when nothing stands out, or with fewer
than two marked subjects. Paired bars rather than a scatter plot: with six subjects at most, bars
are easier to read and to compare.

## D-051 Maths formula sheet (2026-11-25)

A formula sheet page for Mathematical Methods (mensuration, calculus, probability) and General
Mathematics (data analysis, recursion and finance, matrices, networks and geometry), each result
set as display maths with KaTeX in a card with its name and any condition. Typed from standard
mathematics, not copied from the official sheet; the page says to use VCAA's sheet in the exam. A
test renders every formula with KaTeX so a typo can't ship. Reached from Maths subjects' Overview
and the palette.

## D-052 Mastery per topic (2026-11-25)

Each topic on a subject's Overview shows how practice is going: a small bar and a word (Learning,
Getting there, Mastered). It uses the latest marked attempt on each question tagged with that topic.
Mastered needs at least three questions done and an average of 80% or more; under 50% is Learning.
Hovering shows how many questions are done and the average. Topics with no tagged questions show
nothing, so a new subject stays clean. Also fixed in passing: some new pages used a `warning`
colour class that does not exist (the token is `warn`), so amber highlights were invisible.

## D-053 Plan my week (2026-11-25)

The Planner has a "Plan my week" button. It fills free time in the rest of the shown week with
45-minute study blocks: two on weekday evenings (4 to 8 pm) and three on weekends (10 am to 5 pm),
skipping anything already booked. Subjects get blocks by need: a nearer exam or SAC, and less study
so far this week, both mean more. The same subject never runs twice in a row on one day. Blocks are
marked as auto-planned, so "Replan week" and "Clear plan" only touch those that have not happened
yet, never study blocks you added yourself. The logic is in `src/shared/auto-plan.ts` with tests.

## D-054 Reminders (2026-11-25)

Atlas sends a system notification ten minutes before a study block, lesson or other timed event,
the day before something is due, and both the day before and an hour before a SAC or exam.
All-day and finished events get none. The main process checks every 30 seconds and only fires
reminders that fell due since the last check, capped at five minutes back, so waking the laptop
never releases a pile of old ones. Clicking a notification opens the Planner. There is an on/off
switch under Settings, Calendar. Atlas has to be open for reminders to arrive. The rules are in
`src/shared/reminders.ts` with tests.

## D-055 Connect Compass (2026-11-25)

Settings, School calendar has a Connect Compass section. You type your school's Compass address
and Atlas opens the real Compass page in its own window, with a cookie store kept apart for each
profile. You sign in there yourself; Atlas never sees or saves the password, only the signed-in
session. Once you are in, the same window maps your Compass: as you open a class, Learning Tasks,
Resources and the News Feed, Atlas notes which data requests each page makes and keeps a sample
answer. It only notes requests whose names do not start with a verb that changes something (save,
update, delete, submit and so on), and it starts only after sign-in. When the window closes, and
every 30 minutes after that, Atlas asks Compass again for everything on the map and keeps the
latest answers. If Compass has signed you out, it says so and asks you to reconnect. The map and
the data stay in the profile folder, never in the repo. Turning the answers into the calendar,
grades table, lesson plans and news is the next step, built against the real map from a first
sign-in. Compass has no official student API, so this can break when Compass changes its site.

## D-056 Weekly classes (2026-11-25)

The Planner has a Weekly classes button for tutoring and anything else on the same day and time
each week between two dates. When the time changes next term you add a second row with its own
dates, which keeps the model simple (no rules like "every second week"). Saving writes each week's
class into the calendar as a normal lesson event marked `weekly:<id>:<date>`, so the Planner,
Today, reminders and Plan my week all see it with no special code. Editing or removing a class
only replaces or removes the weeks still to come; past weeks stay as a record. Classes are kept in
the profile's settings, never in the repo.

## D-057 School page: Compass learning tasks and feedback (2026-11-29)

Compass keeps grades inside the learning-tasks answer: each result points at a grading item by id
(`taskGradingItemId` → `gradingItems[].id`), and comment items have `commentType` set. A pure parser
(`src/shared/compass-tasks.ts`) joins them into what the Feedback tab shows: every grading item and
its value ("Grade out of 44 → 41"), teacher comments, teacher response files and the student's
submissions. One number stands for each task: a "Total" item first, then the item out of the most
marks, then the primary grade, so part marks don't skew averages. Submission status follows Compass's
codes (1 pending, 2 overdue, 3 on time, 4 late). The new School page shows per-subject averages
(assessment tasks first), a filterable task list and the feedback panel. The parsing runs in the main
process over `compass-data.json` (`compass:tasks`); nothing leaves the profile folder. The sync now
refreshes recorded bodies before replaying them: calendar ranges move to one week back and eight
ahead, and learning-task lists ask for every task rather than the first page. The Results pill
counts the learning-tasks request, since that is where results live. Files stay in Compass; the page
opens the Compass window for them.

## D-058 Chat knows the school day; lessons and lesson plans for every class (2026-11-29)

Chat replies now get a short school briefing in their system prompt: today's and tomorrow's
classes (room, teacher, lesson plan text when read), Planner items for those days, learning tasks
due in the next week, overdue work and the last few results with the teacher's first comment. It
goes to chat only, not to marking or explainers, and is built in the main process from the profile's
synced files (`compass-lessons.json`, `compass-plans.json`, `compass-data.json`). Lessons are synced
for every class listed in `GetMyToolbarClasses`, two weeks back and four ahead, instead of replaying
the one class seen while mapping. Lesson plans are files: Atlas tries Compass's usual download
addresses, and learns the real one when the student opens a plan in the Compass window (including
pop-ups and downloads). After three misses it stops trying and the School page asks the student to
open one plan. Plan text is kept only for lessons still in the window.

Compass signs in with session cookies, so each restart of Atlas signed the student out. Atlas now
gives Compass's own cookies a 30-day expiry in the profile's private cookie store (like "remember
me"); the server can still end the session, and then the sync says so. Compass answers a signed-out
request with HTTP 500 and `{"denied":true}`; that now counts as signed out only for requests every
student can make (classes, learning tasks, calendar), so a request refused to students isn't
mistaken for a sign-out.

## D-059: Chat-first redesign, the Atlas team and actions (2026-11-29)

- **Shell.** The sidebar holds four places (Today, Calendar, School, Study), then subjects and
  recent chats. Every other tool moved into the new Study hub (`/study`), grouped as Practise,
  Learn, Subject tools, and Library and progress. Nothing was removed, and the command palette
  still finds every tool. Planner is now called Calendar; `/calendar` redirects to it.
- **Apple look.** Following the apple-design skill: system blue for primary buttons, Apple
  greys, and a real macOS sidebar material (window vibrancy) with an opaque fallback under
  reduced transparency. Buttons that matter act on pointer-down.
- **The team.** Nine original characters (`src/shared/characters.ts`), each a flat shape with
  two white oval eyes: Atlas routes, and Tutor, Maths, Examiner, Planner, Writer, Memory, Lab and
  Ledger each own a set of helpers. Chats show who is answering, and specialists hand off to each
  other.
- **Actions.** The assistant can do things through an `atlas-action` block: add or move a
  calendar event, add a to-do, save a note, make flashcards, or hand off. Each shows as a card
  that runs only when the student taps it, and every change can be undone. Reminders come from
  calendar events, so "remind me" becomes an event.
- **Icon and buddy.** The new icon is a blue squircle tile with the white Atlas character,
  drawn by `scripts/make-icon.mjs`. The study buddy now uses the same squircle body.
- **Assistant beside pages.** "Ask" opens chat on the right with the specialist for that page:
  Planner beside the calendar, Examiner beside exams, and so on.
- **School notifications.** Each Compass class gets a "starts in 10 minutes" reminder. A newly
  posted lesson plan or released result raises a notification, and results come with a tip
  drawn from the teacher's comment. The first sync stays quiet. Seen items are kept in the
  profile's `compass-seen.json`.

## D-060 Start-from-scratch restyle (2026-11-29)

- **Look.** Neutral greys like ChatGPT and Claude (canvas #f9f9f9, surface white, dark #181818),
  system blue accent, 10–24 px radii, and almost no borders. On macOS the sidebar uses the
  native sidebar vibrancy.
- **Characters.** The team was redrawn as flat, solid shapes with two slanted white tick eyes
  (an original take on the Grok-style bot, not a copy). Each specialist has its own colour and
  shape. Atlas is a lowercase "a", and the app icon and study buddy use the same shape.
- **Sidebar.** ChatGPT-style: New chat and Search, the four places, a row of agent faces that
  start a chat, collapsible Subjects, Recents with faces, and the student at the bottom.
- **Chat.** An empty chat is centred: face, greeting, a large rounded composer and four
  starter cards. Replies are plain text beside a small face; your messages are soft grey
  bubbles.
- **Study and Calendar.** Study groups wear their specialist's colour, Khan/Brilliant-style.
  The calendar shows day names over numbers (today in a red circle) and a red current-time line.

## D-061 VCAA exams on the Exam page (2026-11-29)

- **Where they live.** Official exams, examiner reports, specifications, sample exams, formula
  sheets, data books and study designs for English, Chemistry, Mathematical Methods, Specialist
  Maths, General Maths, Accounting and Biology sit in the private `vcaa` bucket of the shared
  Supabase project, with an index in `vcaa_documents`. Only approved accounts can read them.
  Nothing is committed to the repo.
- **Scope.** The current and previous study designs (Accounting from 2013). The older "Archive"
  years were left out.
- **Word reports.** Most reports are Word files. They were converted to PDF once, so they open in
  the paper viewer. Reports full of MathType equations (mostly maths) are not converted yet; for
  now they open in the computer's own app.
- **Exam page.** A "VCAA exams and reports" panel lists every year. One tap, or "Add all",
  downloads the PDFs into the library under official-style names, so each paper pairs with its
  report. General Maths is now a recognised subject.

## D-062 Shared library home and automatic VCAA papers (2026-11-29)

- **Sidebar.** The Shared library joins the sidebar as a fifth place, with the inbox badge. It stays
  in Study as well.
- **Home.** With no search or filter, the page shows a home: VCAA exams and reports by subject (each
  card says how many are already in your library and opens that subject's years), Newest, Most
  helpful and Your spaces. Search and filters stay at the top. Typing, filtering, "See all" or a
  space switches to the full list, with "Library home" to go back. Sort and View only show then.
- **Auto-add.** Once per launch, when signed in, every exam and report PDF for each of your
  subjects that VCAA covers is downloaded into your library and paired into papers. A checkbox
  on the home turns it off (`vcaa.autoAdd`). Subjects you do not take still open from the home.
- **Maths reports.** The MathType Word reports were converted with LibreOffice (headless, run
  once on the maintainer's machine), which draws the equations faithfully, so every report now
  has a PDF.

## D-063 Automatic question finding, Exam in the sidebar, Specialist Maths (2026-11-29)

- Opening a paper with no questions reads its text layer (`src/shared/autopaper.ts`, no AI, offline):
  every "Question n (m marks)" heading, its parts and options, boxed across pages. The paired
  examiner report is read too: MC answer and percentages, mark table per part, the examiners'
  comments and sample answer, common mistakes, state average. Runs once per paper and report
  (`paper.autoMarked` setting); "Find questions automatically" reruns it by hand.
- Questions the student boxed themselves are kept; they only gain report details.
- Reports from 2020 and earlier shade the right MC answer instead of printing it, so those show
  the percentages without an answer rather than a guess.
- The 2024 papers were scans; their copies in the shared library now carry an OCR text layer.
- Exam is its own sidebar place. Specialist Mathematics joins the group subjects (seven).

## D-064 PDF annotation tools, annotated copies, typed-out maths (2026-11-29)

- **Tools.** The paper toolbar gains strike-out, a highlighter pen, a ruler (a straight line that shows its length in cm, A4 width; Shift snaps to 15°), arrow, rectangle, circle, text box and an eraser that removes any of your marks it touches. Pens, shapes and text have three sizes; nine colours plus a picker. Tools sit in four bars that wrap on a narrow window, so none is ever hidden off-screen.
- **Storage.** New annotation kinds (`strike`, `line`, `arrow`, `rect`, `ellipse`, `text`) and a `width` column (migration 7), in 1/1000ths of the page width so marks scale with zoom. The PDF file itself is never changed.
- **Annotated copy.** "Save annotated copy" draws your marks into a new PDF with pdf-lib, in the renderer, and saves it where you pick. The original in the library stays clean, so you can keep several marked-up copies.
- **Typed out.** PDF text scrambles maths, so the Overview has a "Type it out" card: a new `typeset` AI task rewrites the question word for word as Markdown with KaTeX. It is saved per question (`typed.<id>`), so it runs once. The question list cleans its previews and gains a difficulty filter.
- **Scrolling.** The PDF pane's root needed `h-full min-h-0`; without it the scroller grew to the full document height, so neither the wheel nor the page box could scroll.
- **Also:** Specialist Maths formula sheet; Year 11 subjects can be hidden from Compass (`compass.hiddenSubjects`); onboarding asks for teachers' names and requires Compass; the Exam page uses subject tabs instead of a drop-down.

## D-065 Google Drive shared folders through Drive for desktop (2026-11-29)

- **Why this way.** Friends share notes in a Google Drive folder and open them in Atlas. Google blocks
  sign-in inside an embedded webview, and an embedded drive.google.com would only be the website.
  Google Drive for desktop already keeps a copy of the folder at
  `~/Library/CloudStorage/GoogleDrive-*/…`, so Atlas links that folder: no Google sign-in, no
  tokens, nothing new online. Atlas stays local-first. Any other folder works the same way.
- **Linking.** Settings → Linked folders, or "Google Drive folders" on the Shared library home. The
  picker opens in Google Drive when Drive for desktop is installed. Each link sends its files to one
  subject or to the Shared library (no subject). Links are per profile (`folderLinks` setting).
  Atlas's own data folder, and folders inside or around another link, are refused.
- **Syncing** (`src/main/folder-links.ts`). A recursive `fs.watch` per folder, debounced 1.2 s, plus a
  full rescan every two minutes and on profile open. New files go through `importPaths`, so they
  are copied, hashed and de-duplicated like any import. Migration 8 adds `link_id`, `origin_path`,
  `origin_mtime` and `origin_missing` to `sources`. An edited file replaces the stored copy in place
  (`replaceSourceFile`), keeping its id, so annotations, questions and papers stay attached.
- **Deletions.** A file deleted from the folder stays in Atlas with a "Deleted from folder" badge. If
  the folder itself cannot be reached (Drive not running), nothing is marked deleted. A file the
  student removes in Atlas is remembered and not imported again; Atlas never deletes from the folder.
- **Online-only files.** Drive for desktop leaves these "dataless": a size but no blocks on disk.
  Atlas counts them instead of importing an empty file, and "Download n" reads each one to the end,
  which makes Drive fetch it (one at a time, three-minute limit each); the next sync imports them.
- **Saving back.** "Save annotated copy" offers the folder the PDF came from, then folders linked to
  its subject or the Shared library, then "Somewhere else…". The copy is written into the folder
  (never overwriting: "Name 2.pdf"), Drive uploads it, and the watcher imports it.
- **Unlinking** stops watching and keeps the imported files, no longer linked.
- **Phase 2** (connect to Drive directly with Google's sign-in, Picker and the `drive.file` scope) is
  written up in the roadmap, not built.
- **Tests.** `tests/unit/folder-links.test.ts`; `tests/e2e/folders.spec.ts` drives the real app
  against a temporary folder (a sparse file stands in for an online-only one). That spec skips
  onboarding through IPC, because onboarding now needs a Compass sign-in, and the shared
  `launchReady` helper and the first-run test no longer get past it.

## D-066 Updates without losing anything; installers for both Mac chips (2026-11-30)

- **Banner.** Updates arrive as a floating capsule at the top of the window (translucent, springs in
  and out along the same path, opacity only with reduced motion): "Atlas x is here", Later / Update,
  then "Saving a copy of your data", a progress bar, and "Atlas reopens in a moment".
- **Nothing is lost.** Before installing, Atlas copies all data to Documents/Atlas Backups and then
  deletes older `Atlas-before-v…` copies, so the newest one is always kept. The Mac swap moves the
  running app to `Previous version/Atlas <old>.app` in the app's data folder (one copy, replaced
  each update) instead of deleting it, and puts it back if the swap fails. Leftover
  `atlas-update-*` downloads in the temp folder are removed at start-up.
- **Releases are published.** CI used to leave each release as a draft, which the updater (GitHub's
  "latest release") never sees. A `publish` job now marks the release as latest once every build
  has uploaded.
- **Both chips.** npm only installs the native packages (sharp, libvips, reflink) for the machine it
  runs on, so a build for the other chip shipped without them. `scripts/mac-natives.mjs` fetches the
  missing variant at the same version before every Mac build, locally and in CI. Two DMGs, not one
  universal app: universal would be about 1.4 GB because of the local AI runtimes.
- **For friends.** "Atlas for Mac.zip" holds both DMGs and "Start Here.html", an offline,
  one-screen-at-a-time setup guide (guesses the chip, shows drag-to-Applications and Open Anyway,
  lists what to have ready, explains updates) with a Handbook sheet for every button and fix. The
  guide is built outside the repo; it carries no school address.

## D-067 Shared library reorganised; AI helpers with manual fallbacks; setup lives in the app (2026-11-30)

- **Tabs.** The library page was one long scroll with three filter rows. It is now a search-or-ask
  bar, a row of quick buttons (What's new, Past exams, Share something, Join with a code, Link a
  Drive folder) and six tabs: Home (What's new, newest, your spaces), Exams (the VCAA shelf),
  Friends (everything shared, by space), Subjects (one page per subject: suggested questions, its
  VCAA papers, friends' items grouped by type, its Drive folders), Drive and Mine. Every filter
  (type, subject, unit, sort, material, teacher) sits behind one Filter button with a count.
  "Most helpful" became a sort option instead of a second shelf.
- **AI, always optional.** "Ask AI" answers from the shared items most related to the question
  (ranked locally by shared words, then sent as a numbered list) and cites them as clickable
  sources; typing alone still searches. "Catch me up" summarises the newest items above the plain
  newest list. The item preview adds Make flashcards, Summarise, Quiz me and Ask about it next to
  the existing Save button. Sharing already lets the AI fill in the details, with "Fill in myself".
  If the AI fails or is not connected, each helper says so and points at the manual way.
- **Setup in the app.** Friends' "Start Here.html" is now one install card (pick your Mac, open the
  installer, drag to Applications, Open Anyway). Everything after install happens in Atlas's own
  onboarding, whose Shared library step now explains sending your @username, and whose last step
  is a map of the app (places, updates, help, shortcuts, importing your own files).

## D-068 Screen helper in the menu bar (2026-11-30)

- **What.** A menu bar buddy that works over any app (Classroom, Compass, YouTube, Docs, PDFs),
  modelled on what Clicky does (github.com/farzaa/clicky, MIT) but in Atlas's own name, mascot and
  look. A shortcut or the menu bar icon takes a screenshot of the screen under the mouse, then a
  side panel asks what you want (typed, spoken or a quick action: Explain, Solve, Check my working,
  Show it in 3D, Summarise, Copy the text, Translate, Quiz me). The answer plays on the real
  screen: the mascot pointer flies along curves to each thing being explained, marks (circles,
  underlines, ticks, crosses, arrows, highlights, handwritten notes) are drawn over the real page,
  and a draggable board card shows working, graphs and live 3D models while the on-device voice
  narrates. A written answer in the panel can be copied; follow-ups keep the conversation.
- **Shortcuts.** ⌃⌥Space ask, ⌃⌥V ask out loud, ⌃⌥S pick an area (Lens-style drag), ⌃⌥E explain at
  once, Esc closes. Control+Option avoids the common app and browser keys; ones another app has
  taken are listed in Settings → Screen helper. Clicky's hold-to-talk needs a key-up event that
  Electron's global shortcuts do not give, so voice stops on its own when you pause.
- **One window.** A transparent, always-on-top, click-through panel window per display. It lets
  clicks through except over its panel and card (hit-tested in the page), stays out of its own
  screenshots and screen shares (content protection), and shows on full-screen spaces too.
- **Same lesson format.** The AI writes an Explainer lesson with a "screen helper" rule: marks and
  a per-scene `point` in percent of the screenshot (read off the same 10% grid as question pages),
  plus `answer` and `followUps`. So the board card is the Explainer's own Player, saved answers
  replay in the Explainer with the screenshot as their page, and 3D models are the same live
  three.js models (written as JSON by the AI and drawn on the laptop; nothing pre-rendered, no
  cloud). The card grows when a model shows. 3D still follows the admin's feature switch.
- **Privacy.** It only looks when asked. The screenshot goes only to the user's own AI. Saving is a
  button; sharing to the Shared library is a separate choice each time, with a confirmation, and
  shares only what the tutor said and drew, never the screenshot. The phone link cannot call any
  helper channel. Screen Recording permission is explained in the panel when macOS refuses.

## D-069 The screen helper draws on the screen itself (2026-11-30)

- **No card, no window.** The board card and the Explainer player are gone from the helper. One
  transparent canvas over the screen does everything: marks are traced onto the real page, working
  and diagrams are handwritten on a borderless sheet of paper, 3D models are drawn see-through over
  the object (or empty space) with no buttons around them.
- **A real pen.** `src/shared/pen` turns every mark, line of text and diagram into strokes
  (handwriting from the Hershey single-stroke font, MIT). The mascot pointer is the pen: it flies
  to each stroke and draws it at a pace set by the voice. Typeset maths is wiped in under the pen.
- **Paper goes where the screen is empty.** Atlas reads a coarse "busy" map of the screenshot
  (edges per cell) and lays the paper over the emptiest spot clear of marks, pointer targets and
  the panel. It is placed once, when the first written scene arrives, so it never jumps.
- **Always talks.** Atlas's on-device voice when downloaded, otherwise the Mac's built-in voice.
- **Show me where to click.** For "how do I…" questions the AI returns a `guide`; the last scene
  points at the control with `click: true` and a pulsing ring. Atlas then glances at the screen
  every 0.7 s (it never captures itself) and when more than about 1% of it changes, it takes a new
  screenshot and asks for the next step, up to 8 steps. "Next step" skips the wait.
- **Quick or in depth.** A switch in the panel (and Settings → Screen helper). Quick asks for 1 to
  4 short scenes and uses a faster model with Claude Code or the Anthropic API; In depth keeps the
  student's model and asks for full working, diagrams and 3D.
- **Out of the way.** While Atlas explains, the panel folds into a caption pill; both can be
  dragged by their top bar.

## D-070 Exam builder in each subject's official layout (2026-12-01)

- **Formats.** `src/shared/vcaa-format.ts` describes each current written paper, measured from the
  2025 papers (layout and standard instructions only, no questions): Chemistry (30 MC + 90 marks,
  Data Book), Biology (40 MC + 80), Methods 1 (tech-free, 40) and 2 (20 MC + 60), Specialist 1
  (40) and 2 (20 MC + 60), General 1 (40 MC, Multiple-Choice Question Book) and 2 (60), Accounting
  (Question Book + Answer Book, 100) and English (Task Book + Answer Book, three 20-mark sections,
  assessment criteria). Each has its books, times, approved and supplied materials, section names,
  printed instructions, MC option count (A–D or A–E), answer-space style and area headings (General
  Maths groups by area of study).
- **Rendering.** The paper view follows the format: cover with the right book name, materials and
  "Section A (30 questions, 30 marks)" contents, the section's own instructions, "End of Section A",
  "End of Question and Answer Book" (or Task Book, Question Book…), area headings, and a separate
  Answer Book with lined space per part or per essay where the real paper has one. Difficulty
  flames are hidden on format papers because real papers have none. **Never copied:** VCAA's crest,
  "Victorian Certificate of Education", the copyright line or a real exam date; the cover and
  footer say "A practice paper made in Atlas. Not an official VCAA examination." This keeps D-018's
  rule (no look of an official document) while matching the layout one to one, and matters more
  now that exams are shared with other students.
- **Sources.** "Both" fills about half of each section from the question bank (past VCAA papers
  and any trial or external papers the student imported, found by the paper workspace's question
  finder) and asks the AI for the rest in the same format; "Past papers" uses only the bank (and
  says when it ran short); "New (AI)" writes it all. Past questions keep their source in the
  marking guide. `src/shared/exam-compose.ts` merges them section by section, numbered from 1 in
  each section as VCAA does.
- **Filters.** Topics (the study design's areas and their first level), free-text concepts,
  length (full, half or custom), difficulty (easier, exam level, harder) and writing time (scaled
  with the marks). "Weight to my weak topics" puts untried and low-scoring questions and topics
  first and tells the AI which topics are weakest.
- **Shared library and de-duplication.** Every spec has a fingerprint (FNV hash of the format,
  sorted topics, concepts, difficulty, sources, sizes and time). Before generating, Atlas looks for
  the same fingerprint in this profile and then in the Shared library (`exam:findShared`, tag
  `examfp-…`) and offers "Open it" or "Make a new one". New exams are shared to the group space
  automatically (a switch turns it off). They travel as a readable note (paper, then solutions,
  material "exam", tag `atlas-exam`) with the exact exam embedded in a base64 comment, so no
  Supabase schema change was needed.
- **AI features.** "Sit or mark it" prints the paper and marking guide into the library and makes
  a paper (`exam:toPaper`) with the guide as its solutions. The paper workspace then finds the
  questions from the PDF's text, so sit mode, marking, the explainer, model answers and Ask work
  as they do on official papers. Solutions now end each written question with an "Examiner's
  comment" box (new `examiner` callout).
- **Not yet.** Accounting answer-book templates (pre-ruled journals and ledgers) are lined space
  for now; Data Book and Formula Sheet are referred to, not reproduced.

### D-070a Closer to the VCAA wording (2026-12-01)

The owner asked for papers closer to VCAA's. Format papers now say "VCE Practice Examination –
Tuesday 1 December 2026" on the cover, use the real running header ("2026 VCE Mathematical
Methods Examination 2 (practice)"), and come with a Multiple-Choice Answer Sheet page (Atlas's own
oval grid, A–D or A–E) when the real paper has one. The long disclaimer became one small line where
the copyright line sits: "Atlas practice exam · not a VCAA examination". Still never copied:
VCAA's crest, "Victorian Certificate of Education", "© VCAA", or the Data Book and Formula Sheet.
These papers are shared with other students, so none of them should pass for a real VCAA document.

### D-070b Figures, past questions as printed, real distractors, flames (2026-12-01)

The owner found the multiple-choice options "obviously AI" and wanted VCAA-style diagrams.

- **Figures.** The AI can now draw `chart` (line, scatter with least-squares line, bar, column,
  histogram), `network` (weighted or directed, General Mathematics) and `diagram` (SVG for
  apparatus, cells, pathways) blocks, beside the existing `graph` and `energy`. Charts and networks
  are JSON checked by zod (`src/shared/figures.ts`); SVG goes through an allow-list of elements and
  attributes, with scripts, events and outside links dropped. In papers they print in black ink.
- **Past questions as printed.** Bank text is often scrambled and loses its diagrams, so a past
  question with page regions is shown as crops of the original VCAA pages (`crop` block), with the
  old "Question n" line trimmed because the practice paper renumbers it. The PDF print waits for
  the crops (30 s at most). The crops come from the student's own library and are never shared.
- **Distractor rules.** The exam prompt now asks for distractors that each come from one specific
  mistake, alike in form and length, numeric options ascending, no "all/none of the above", and
  correct letters spread out; about a third of questions should carry a figure.
- **Flames on every paper.** Every question heading carries [easy]/[medium]/[hard] (MC included).
  Past questions take theirs from the examiner report: share correct (MC) or average as a
  percentage of the marks; at least 70% is easy, at least 45% medium, below that hard.

### D-070c Units, Contour-style marking guides, Year 12 booklet patterns (2026-12-01)

- **Units.** Each subject has a Units choice (Units 1 & 2, Units 3 & 4, Units 1–4), stored in the
  existing `unitRange` column (`src/shared/units.ts`). The AI's student context names the units
  and keeps to their content. The exam builder takes the subject's units (and can change them per
  paper): a Units 1 & 2 paper uses the Units 3 & 4 layout titled "… Units 1 & 2", the way tutoring
  companies set Year 11 mocks, and is all new questions because past VCAA papers are Units 3 & 4;
  Units 1–4 puts about a quarter of the marks on Units 1 & 2. Specs without units keep their old
  fingerprints.
- **Marking guides.** After studying the owner's tutoring booklets (their exams copy the VCAA
  layout; their marking guides are the real strength), solutions for parts of 2+ marks now add a
  Mark | Marking point table, allowable variations, common errors with the mark lost, and the
  CAS command on tech-active papers, before the examiner's comment.
- **Year 12 booklets.** A second batch of Units 3 & 4 booklets added: practice grouped as skill
  building by learning objective → application → combined → extension, difficulty on every
  practice question, "Inspired by VCAA …" only when true, and a `tech` callout ("Calculator
  commands") for TI-Nspire and ClassPad steps followed by a tech-active question. Patterns only,
  in `docs/house-style.md`; no booklet content is in the repo.

### D-070d Low-ink margin, page breaks and a full audit of sample papers (2026-12-01)

- **Low-ink margin.** The solid black "Do not write in this area" strip used too much ink. It is
  now a 0.25 mm grey hairline with the same small grey caption (`MARGIN_INK` in
  `ExamPaper.tsx`); the strip's black corner fills are gone.
- **Page breaks that hold.** Questions were splitting from their options and figures because
  Chromium drops `break-inside: avoid` when an ancestor has `height: 100%` (the base layer sets it
  on `html, body, #root`) or when a child has `break-after: avoid`. Print now resets those heights,
  and multiple-choice children override the stem's `break-after`. A question stem stays with its
  first part; solution headings stay with their working.
- **Figures belong to their part.** A figure written straight after a part ("Sketch … on the axes
  below.") is drawn above that part's answer space instead of after the lines, and a sketch or
  plot part on given axes gets no lines: the axes are the answer space.
- **Network labels.** Edge-label backgrounds are sized to the label ("A, 3" was struck through by
  its edge) and vertex labels get a white halo.
- **English.** Essay papers show no "Question 1" heading or flames (one task per section, as in
  the real paper), and a bold numbered text heading starts its own block so it sits above its
  i./ii. prompts, not inside the previous one.
- **Prompt.** From auditing eleven hand-written sample papers printed through the real print path:
  MC solutions name the mistake behind each tempting wrong option, distractor rules no longer
  assume four options, sketch parts put empty axes straight after the part, money is written
  `\$1 200` and never inside maths (a bare `$` before a number starts maths), and English text
  choices use bold numbered headings.
- **Graph labels (from a real Methods Exam 1 built in the app).** Point and curve labels now pick
  the nearby spot that crosses the fewest curve samples and earlier labels, instead of always
  sitting up and to the right (which put "(e, 1)" on the tangent through it). Curve labels sit
  beside their own curve. Labels and ticks have a white halo, and label text prints `log_e` as
  logₑ, `^2` as ², `pi` as π. The exam prompt now shows `"piTicks": true` for trig graphs.

## D-071 QR code on the exam cover, phone page on GitHub Pages (2026-12-01)

- **What.** Saving a practice paper as a PDF also puts the paper and its marking guide online, and
  the cover gets a QR code to a phone page with both (tabs, page-by-page pdf.js view, Open and
  Download). Custom exams work the same way: every exported paper gets its own page.
- **Where.** Files go to the public Supabase bucket `exam-pages` under a random 16-character
  folder (12 random bytes), with a small `meta.json` (title, subject, minutes). There is no
  listing, so a folder is only found from its QR code. Only approved accounts upload; only the
  uploader can replace or delete (`supabase/exam-pages.sql`). The slug is kept in the exam's
  config, so saving again updates the same page and the printed code keeps working.
- **The page** is static (`site/e/index.html`), published by `.github/workflows/pages.yml` to
  `https://armankundu.github.io/atlas/e/#<slug>`. The slug sits after `#`, so it never reaches
  the web host. pdf.js and the icon are copied in at deploy time (gitignored locally).
- **Signed out or offline:** the PDF saves exactly as before, without a QR code; the toast says
  why. This is the first thing Atlas puts online without an explicit "Share": it only holds
  AI-made exams, never personal data, and it only happens for signed-in Shared-library users.
- **The code.** `ExamQr` draws liquid dots that melt into their neighbours, a navy-violet-plum
  sweep, softly rounded corner targets and the mascot in the middle, with error correction Q.
  Strongly rounded corner targets looked better but OpenCV's detector stopped reading them, so
  the targets keep a 1-module corner radius. Checked by decoding renders with OpenCV.

## D-072 The app icon's character everywhere (2026-12-01)

- **Look.** The mascot and the Atlas team now look like the app icon: a white body lit from
  inside by a soft core of the character's colour (`design/glow.ts`), white slanted eyes, a faint
  rim in the same hue and a tinted shadow so the white edge still reads on a white page. Small
  avatars keep more colour so their shapes read at a glance.
- **Default.** The saved colour id `ink` now means Atlas blue (`#1f7bff`), so every existing
  profile gets the brand character without a migration. The black "Ink" mascot is gone. The
  mascot tile uses the icon's blue gradient.
- **QR and site.** The cover QR uses Atlas blue (dark enough to scan and photocopy) with the app
  icon as its centre badge. The phone page follows Apple's patterns: a segmented control with a
  sliding thumb, a frosted floating toolbar (Share, Download), skeleton pages, dark mode, scroll
  kept per tab, and reduced-motion and reduced-transparency fallbacks. The site root is a
  download page that picks the right installer (Apple chip, Intel Mac, Windows) from the latest
  GitHub release.
- **Name.** Kept "Atlas"; a rename was offered but not needed.

## D-073 Email + password sign-in, no emails sent (2026-12-05)

- **Problem:** sign-in sent a one-time code by email, but Supabase's default template sent a link to
  `localhost:3000`, which fails, and Supabase's built-in mailer only reaches project team members at a
  few emails an hour. Real users could not get in, so the exam library and 3D (both behind sign-in)
  never appeared for them.
- **Decision:** email + password with "Confirm email" off in Supabase. Atlas sends no email at all. The
  admin's waitlist approval is the real gate, so an unverified address gets nothing until approved.
  Forgotten passwords are reset by the admin (`admin_set_password`, security definer, admin only, in
  `supabase/admin-passwords.sql`); people change their own in Settings.
- **Rejected:** Resend or another SMTP provider (needs a sending domain the owner wants to keep
  personal); keeping codes on Supabase's mailer (team members only).
- **Admin portal:** overview numbers, search, reset password (generates a readable one and copies it),
  delete account (`admin_delete_account`; every table cascades from `auth.users`), an outdated-version
  badge, and "all on / all off" per feature.
- **3D:** on by default for approved accounts, and the lesson prompt now counts motion through space
  (a swinging ball, projectiles, orbits) as a reason to build a 3D model.

## D-074 Phase 1 of the December feedback: chat files and delete, flat team, a shorter Study (2026-12-05)

- **Attach files on any chat**, including a new one: paperclip, drag and drop, or paste. Files are
  copied into the profile (`attachments/`, `ai:attach`) so a chat keeps them; documents go to the
  model as text, images and scanned PDFs as files. At most 8 per message, 40 MB each.
- **Delete chats from Recents**: a ⋯ menu per chat (pin to top, rename, select several, delete).
  A delete waits six seconds with Undo before the chat is removed; "Select several" deletes many at
  once. Recents shows 15, then "Show all chats".
- **The team is flat again**: coloured shapes with white eyes. Only Atlas keeps the glowing app-icon
  look of D-072.
- **Study keeps what gets used**: Drills, Notes and every subject tool (calculator, periodic table,
  data book, formula sheet, essay workspace, accounting workbook) are deleted, code and all. Old links
  go to Study. Notes already saved stay in the database but have no screen; the agents no longer offer
  to make notes.
- **Password** is now a clear row under Settings → You → Account, not a small link.

## D-075 Repeating planner events: groundwork (2026-12-05)

- One row per repeating event with a rule (`recurrence`: daily, weekly on chosen days, monthly, every
  N, until a date or a count), skipped dates (`exdates`) and changed single dates as their own rows
  (`series_id`, `original_date`), as iCalendar does. Occurrences are worked out on read
  (`src/shared/recurrence.ts`). Schema v9. The planner screens for it come in Phase 2.

## D-076 The chat searches the library only when it helps (2026-12-05)

- Timetable, planner, Compass and app questions skip the library search, and only the pages an
  answer actually cites stay as its source chips (`src/shared/retrieval.ts`). Before, a question about
  tuition times came back with chips for unrelated exams.

## D-077 Phase 2 of the December feedback: the planner (2026-12-05)

- **Repeats on screen.** The event editor sets daily, weekly on chosen days, monthly, every N, and an
  end date. Editing or deleting a repeat asks: this one, this and later, or all of them (D-075 rows).
  The planner, Today, reminders and the assistant's briefing all expand repeats on read
  (`src/main/calendar/events.ts` in the main process). The old "Weekly classes" dialog, which made one
  row per week, is gone.
- **Where.** An event has an online link (`url`, http/https only) and an address (`location`). The
  popup shows "Join online" and opens the address in Maps. Classes with either get reminders 30 and
  10 minutes before, and macOS shows "Join online" on the notification (https links only).
- **Colour.** An event wears its subject's sidebar colour. Without a subject: SACs and exams are
  red, study blocks blue, and everything else (tuition, piano, sport) gets its own colour from those
  no subject uses, assigned by title (`src/shared/event-colour.ts`). Blocks are stronger tints with a
  coloured edge.
- **A popup, not a form.** Clicking an event opens its details: time, repeat, Join, address, notes,
  and, for a Compass class, the teacher's lesson plan inline. Edit opens the editor.
- The week's heading names the month most of the week falls in.

## D-078 Lessons cost less: lighter writer, scene-only repairs, measured usage

- The post-lesson layout repair used to send the whole lesson back and have the AI rewrite all
  of it, roughly doubling a lesson's cost. Atlas now fixes unknown 3D ids and off-board items
  itself and asks the AI for only the scenes with problems (capped at 6k tokens).
- Visual lessons are written by the lighter model (Sonnet) unless the student picks "My chosen
  model" under AI → Lesson writer. Opus tells the story a little better, so the choice stays.
- Each lesson reports the tokens it took (from the provider's own usage numbers), kept on the
  device only, so savings are measured rather than guessed.

## D-079 Video mode for 3D lessons, kits, readable labels (2026-12-06)

- One lesson script plays two ways: **Video** (the lesson directs the camera like a short
  science film) and **Explore 3D** (the student drives, with Reset and Turn). Generating a
  separate video would double the cost, so it is one script. Pausing a video lets the student
  drag to look around; play glides back to the shot.
- The AI names shots ("wide", "side", "close:ball", "follow:ball", "cut": true) and motions
  (`arc`, `bounce`, `curve`, `swing`, `orbit`, `spin`, `trail`); Atlas computes the framing and
  every frame. Cheaper to write and better looking than coordinates.
- Kits replace hand-built props in one line. The 3D rules are only sent when the request could
  use 3D, a 3D lesson is capped at 10 scenes (6 when quick), and follow-up questions send only
  the board in play instead of the whole lesson.
- 3D labels are dark chips with a colour dot (the old near-black labels vanished on dark
  backdrops), the model never covers the screen helper's written card, controls are small icons
  kept clear of labels, the tutor parks under the working column, and the working scrolls by
  whole lines.
- I disagreed with moving the card around during narration (hard to read while it moves); it
  stays put and reveals points with the voice.

## D-080 Exams: solutions under each question, name on the cover, more builder choices, exams from chat (2026-12-06)

- **Solutions booklet in the tutors' layout.** The marking guide now prints the paper's questions
  (heading, flames, stem, parts, no answer space) with the worked solution boxed in red under each
  part when the solution is split by part ("**a.**"), otherwise under the question. Labels get small
  icons (Trigger, Solve, Allowable variations, Common errors, CAS, Examiner's comment) and the
  cover carries a key to them and the flames. Multiple-choice sections open with an answer key and
  each answer box shows the letter. Empty answer axes are left out of the guide.
- **Name on the cover.** The profile name prints on the cover ("Student name", or "Prepared for"
  on the guide) and on the multiple-choice answer sheet.
- **Calmer QR panel.** White card with a thin grey border, the same height as the label box, an
  eyebrow, a title, one line of instructions and the site address for anyone who can't scan.
- **Section timing.** Each section of a multi-section paper shows its marks and a suggested time.
- **Builder.** Preset tiles (quick quiz, half, full, tough revision), topics grouped by area of study
  with one-tap select-all and search, diagrams and graphs (like the exam, more, none) and question
  styles; the last two are in the spec and the fingerprint only when set, so older shared exams
  still match.
- **Exams from chat.** A new `exam.create` action: the assistant proposes an exam, the student taps
  "Make it", and the builder opens filled in from the link (`?topics=…&go=1`) and builds it with
  the usual past-question and AI pipeline, solutions included.
- **Phone page on iPad and computers.** Pages redraw sharply when the width changes (rotation,
  split view, window size); wider screens get roomier pages, zoom buttons, keyboard shortcuts
  (1, 2, 3, +, −) and a side-by-side view of the paper and its solutions (from 1000 px wide).

## D-081 Exams written in parallel pieces; study design topics shared from Supabase (2026-12-06)

- **Why.** A half Chemistry paper was one AI call writing the paper and its whole marking guide.
  On the default (deepest) Claude model it ran past the 5-minute limit and showed "Stopped.".
- **Pieces in parallel.** `exam-batches.ts` splits the AI's share into pieces of at most 10
  multiple-choice questions or about 20 written marks. A quick outline call (`exam_outline`)
  first gives every question its own sub-topic and context; each piece is told its lines and
  what the others cover, so no two questions test the same idea or reuse a reaction, function or
  scenario. Up to 4 pieces run at once; a failed piece is tried once more and the paper is made
  from the rest, naming what is missing. Measured: a half Chemistry paper (15 MC + 45 marks) in
  2 min 46 s, where one call had failed after 5 minutes.
- **Faster model for exams.** With no model chosen in Settings, Claude Code writes exams and
  outlines with Sonnet, as chat already did. A model the student picks still wins.
- **Progress panel.** While building, the paper area shows the mascot over drifting pages, a
  timer, one bar segment and one row per piece (queued, writing, written, skipped), and tips.
- **Study design topics.** New Supabase table `vcaa_topics` (supabase/vcaa-topics.sql), read by
  approved accounts: per subject, each area of study by unit with its topics and dot points,
  extracted once from the VCAA study designs already in the 'vcaa' bucket (Methods 3–4 dot points
  get short names because their symbols do not survive as text). At start-up, and when the exam
  builder opens a subject with no topics, Atlas adds the areas for the subject's units as topics,
  dot points as notes. Chosen topics' dot points go into the exam prompt so questions stay on
  the course. The topic text lives only in Supabase, never in this repo.

## D-082 Exam pages in the builder, clean PDFs (2026-12-06)

- **Pages, not one long sheet.** The builder previews a paper as the PDF it prints: the print
  route is laid out in a hidden window (`exam:previewPdf`) and each A4 page is drawn on its own
  sheet with a gap and "Page n of N" under it, so page breaks, running headers and answer lines
  look exactly as printed. The long HTML sheet shows while the pages are laid out, and if that
  fails.
- **White paper in every theme.** Print routes get `html.atlas-print` (light colour scheme,
  white canvas). In dark mode Chromium had painted the page margins dark, which printed as black
  borders around every page after the cover.
- **Bare chemistry renders.** A `\ce{…}` or `\pu{…}` written outside dollar signs is wrapped
  before KaTeX sees it (`src/shared/bare-chem.ts`).
- **Closer to the real paper.** Multiple-choice options have a hanging indent under their text;
  sub-parts (i., ii.) are indented under their letter; the suggested-time pill is screen-only.

## D-083 One shared VCAA question bank; difficulty from the examiner reports (2026-12-06)

- **Stored once, for everyone.** Every past-paper question lives in Supabase `vcaa_questions`
  (one row per doc, section and number), with the stem and a full-mark sample response in
  Markdown + LaTeX, Unit 3/4 topics, keywords and a full-text `search` column. Exams and reports
  sit in the `vcaa` bucket. Nothing of it is committed to the repo.
- **Two scripted stages, resumable.** `scripts/vcaa/stage-a.mjs` reads each paper and its
  examiner report with the autopaper parser and upserts the numbers (marks, MC answer and %,
  averages, part stats). Old reports that shade the right answer are read from the page image.
  `scripts/vcaa/stage-b.mjs` sends rendered pages to Claude Code (`claude -p`, Read tool only)
  to transcribe rows whose `stem_md` is still empty, a few questions at a time. Both skip what is
  already done, so a stopped run picks up where it left off. Work goes newest first, subject by
  subject: 2016+ (main and NHT), then back to 2002.
- **Difficulty formula** (`scripts/vcaa/difficulty.mjs`). Multiple choice: score = % who chose
  the right answer. Written: score = 50 × average/max + 0.5 × % on full marks (parts weighted by
  marks). Score ≥ 70 is _easy_ ("must be able to do"), below 40 is _hard_ ("genuinely hard"),
  in between _medium_ ("most will be expected to get"). NHT reports publish no statistics, so
  their difficulty is an AI estimate marked `difficulty_source = 'ai'` and shown as "estimated".
- **Find a question** reads the bank (`vcaa:questions`) instead of local papers, which fixes
  "0 questions" when papers were not imported. Forgiving search (prefixes, one typo,
  `src/shared/fuzzy.ts`), "2019 B4"-style references, difficulty flames, type and sitting
  switches, topic chips and a live "students on full marks" range.

## D-084 Explanations written once, shared with everyone; papers fixed and shown as a gallery (2026-12-06)

- **Shared, not per student.** "Every option explained" and the "AI model answer" live in the
  shared bank (`vcaa_questions.options_md`, `model_md`; the full-mark `sample_md` from stage B
  doubles as the model answer for written questions). The paper view shows the shared copy first,
  marked "Shared · written once for everyone". When a student asks for one that is missing,
  their copy is saved back through `vcaa_fill_ai`, which only fills an empty field. So the
  library grows as people study, and nobody pays for the same explanation twice.
- **Backfilled where it matters.** `scripts/vcaa/stage-c.mjs` pre-writes the option explanations
  for every transcribed multiple-choice question (Chemistry first). "Explain in more depth" stays
  a per-student button for when the short version is not enough.
- **Copies of papers.** The paper sync read the page's cached list, which still held the previous
  subject's papers, so each switch of subject copied every paper again (11 copies of each
  Chemistry paper). It now reads fresh and removes extra copies of the same official file.
- **New VCAA papers arrive by themselves.** The library list adds anything new without the
  "Add all" tap; the button stays only when automatic adding is turned off.
- **Find a question** opens the question as printed (a crop of the paper) or typed out, and can
  be answered there with the same marking as the paper view; "Save my score" decides whether it
  counts. Full-marks filtering is five plain choices instead of a two-thumb slider.
- **Papers as a gallery** of front covers (drawn as they scroll into view), with a list view, and
  one search box for exams ("2023 NHT") and questions ("titration").

## D-085 Mark a paper sat by hand, with a feedback sheet; builder fixes (2026-12-06)

- **Mark my paper** (`/mark/:paperId`, from a paper card's "Mark", the builder's "Mark my answers",
  or after "Submit" in a sitting): the paper on the left, every question on the right. Type in what
  was written on paper, word for word, or upload a scan/photos and the AI reads them in
  (`transcribe_answers`) for the student to check. Unopened papers get their questions found first.
- **Marking**: multiple choice with a known key is marked locally; everything else goes to the AI
  (`mark_paper`) in batches of at most 20 marks or 6 questions, 3 at once, against the local marking
  guide or examiner report plus the shared bank's transcription and report. Every marked answer is
  saved as an attempt with the answer word for word.
- **Feedback sheet**: marks table and where the marks went (mistake types), an AI summary
  (`feedback_summary`), then per question the answer, what earned and lost marks, an improved
  response and what to memorise, ending in a memorise sheet. Kept in settings
  (`feedback.list`, `feedback.sheet.<id>`), reopenable from the marking screen, saved as an A4 PDF
  through `/print/feedback/:id`. Works for every subject; nothing is shared.
- **Scans to the AI**: `ai:complete` takes `files`, limited to files Atlas stashed itself.
- **Builder**: questions on papers Atlas made are no longer "past" questions; multiple-choice
  solutions prefer the shared option explanations and skip over-long report text; report text is
  laid out as per-mark bullets; source lines name the paper and section; the preview scrolls in its
  own pane with Fit/Large; a `spectrum` figure (IR, ¹H/¹³C NMR, mass) and stronger diagram and
  readable-solution rules in the prompts. The Exam page gets "Build a practice exam" at the top.

## D-086 Error logbook in the app, printed like a Contour booklet; Contour booklets in the notes (2026-12-07)

- **What**: an Error logbook per subject (Methods, Specialist, General, Chemistry, Biology; others
  show "Not added yet"). The pages follow the print template from
  `~/Downloads/Atlas Error Logbooks/template`: cover, contents, then per Area of Study a divider and
  an entry log, then each entry as a front (question, what I wrote, Your Turn) and a back
  (solutions, misconception, key takeaways), so a double-sided print puts the solution behind the
  question.
- **Adding**: drop, pick or paste photos (several at once). Each is queued and built in the
  background, so you keep adding until you print. You can also search a past VCAA question in the
  shared bank, or type one, and give the working as a photo, a drawing (live AI marking after
  each pause) or typed text.
- **Token-light format**: one `logbook_entry` call returns compact JSON (`aos`, `kk`, `topic`,
  `parts`, `wrote`, `sol`, `mis`, `kt`). The prompt carries only the subject's area and key
  knowledge codes. `readEntry` clamps anything off-list rather than asking again. Live marking
  (`logbook_live`) is capped at 600 tokens. Page layout is pure code (`planBook`, `renderPages`),
  never AI.
- **Printing**: choose pages by range ("1-2, 5-9"), New only, All or None, with or without the
  cover. Each page has a content hash, so the dialog tags pages New, Updated or Printed and
  reminds you what you already printed and when, without blocking a reprint. PDFs come from the
  `/print/logbook/:subject` route.
- **Rendering**: pages render inside a shadow root (the CSP blocks iframes), so the template's CSS
  and the app's CSS stay apart. The Contour artwork is read at run time from a local folder
  (Settings key, defaulting to the template's `assets`). Nothing from Contour is in the repo; when
  the folder is missing the pages fall back to drawn icons.
- **Privacy**: entries and question photos live in the profile's settings on this computer. The
  Private/Public toggle publishes the whole logbook as a PDF to the group's shared space, or takes
  it down.
- **Second brain**: a radial map of subject → area → key knowledge, weekly counts, mistake types
  and repeat offenders, all computed locally. "Coach's read" sends only a short digest
  (`logbook_brain`).
- **Contour booklets**: files named like `CH34 [1.2] - Title - Homework - Solutions.pdf` are paired
  blank ↔ solved per week and kind (`pairBooklets`). They become `booklet` papers that open in
  the paper workspace with the solutions view, and are listed week by week on the subject page.

## D-087 Contour booklets as week folders; box a question into the logbook; logbook covers (2026-12-07)

- **Week folders**: Contour's Drive folder is flat, so Atlas builds the weeks from the file names
  (`weekFolders`). Class booklet, class annotations and homework solutions are numbered [1.N];
  that week's workshop and workshop annotations are [0.N]; together they make "Week N - Title".
  The [0.x] welcome workbook is Week 0, and later blocks keep their number ("Week 2.1"). Names
  starting "VCE-" or "Copy of", and "[1.x] … Workbook Annotations" (the class annotations under
  another name), are recognised too.
- **On the subject page**: the booklets section is full width and works like Drive: week
  folders with a 5-slot fill bar; inside, one card per slot with the PDF's first page as its
  cover, empty slots dashed. Blank copies open on the paper tab and solved copies on the
  Solutions tab of the same paper. "Link folder" links a folder to the subject from right there.
- **Sorting on disk**: the downloaded booklets on the user's Mac were moved into the same
  `Week N - Title` folders with a one-off script (`bookletWeek`'s rule). Nothing from Contour is
  in the repo.
- **Box to logbook**: a new PDF tool ("Box a question for the error logbook") renders the boxed
  area as a sharp JPEG (`regionImage`) and reads its text. It opens "Add a mistake" already
  filled in, with the source ("Contour [1.2] … · p. 14") and "Write it here" chosen for the
  working. The boxed text goes along with the picture, so the AI reads it reliably.
- **Logbook hub**: each subject is a little book showing its real printed cover (spine shade,
  page edges, a red badge for entries still to fix). Subjects without a logbook show a dashed
  "Not added yet" book.

## D-088 Contour library: Unit › Week › Class notes/Workshops › Blank/Annotated (2026-12-07)

- **Tree**: the booklets section is now a small library, laid out like Drive. At the top are
  Unit 3, Unit 4, Data book and Notes. Each unit holds week folders; each week holds Class notes
  and Workshops; each of those holds Blank and Annotated. `contourPlace` reads the place from
  the file name:
  - blocks 1–2 are Unit 3 and blocks 3 and up are Unit 4 (an assumption: Move fixes it);
  - solved copies and homework solutions go to Annotated;
  - names containing "data book" go to Data book, and anything unrecognised goes to Notes.
- **Sync, no AI**: sync goes through the existing linked-folder watcher, so with Google Drive for
  desktop installed, new Drive files appear in seconds at zero tokens. The originals in Drive are
  never touched.
- **Sorted copy in Drive**: after each change Atlas copies the sorted tree to a sibling folder,
  "<linked folder> (sorted by Atlas)", using `contour:mirror` (main process; it skips files of the
  same size). It sits beside the linked folder, so the watcher never re-imports it. Drive for
  desktop uploads it like any other folder.
- **Fixing mistakes**:
  - drag PDFs onto any folder to file them there;
  - each card has Move…, Replace… (the new file takes the old one's place) and Remove;
  - corrections are stored per subject in `contour.overrides.<subject>`.
- **Search**: one box matches file names and the full text of every booklet. It reuses the local
  FTS index, which already covers questions, so no AI is needed. Hits open the PDF at that page
  (new `?page=` on `/paper/:id`). Snippets render as text with React marks, never as HTML.
- **Private for now**: sharing through Supabase (public/private toggles, no download or
  screenshot for others, an admin dashboard) is deferred. The free tier is nearly full, and the
  user wants the library private for now. Everything stays on this Mac.

## D-089 Capture: a quick-note card, stickies and a floating timer that work outside Atlas (2026-12-07)

Replaces macOS Stickies. Built while the user was at tuition; everything is unreleased and uncommitted.

- **Capture card**: a global shortcut (default Control+Alt+N (Alt+Space was already taken on the test Mac), changeable in Settings → Capture) opens a
  small frosted window over any app. Enter saves, Shift+Enter is a new line, ⌘↩ saves and opens
  Atlas, Esc hides. A draft survives hiding. Atlas needs to be running (menu bar), so Settings has
  "Start with my computer".
- **Sorting**: the note is saved at once with an offline rule-based sort (`fallbackSort`), then a
  small fast model refines it (Haiku, forced for the `capture_sort` / `capture_clean` tasks even if
  the student picked another model, no student context, 45 s timeout). If the AI is signed out or
  slow the note is still there. Tags: homework, tuition, exam, other; editable (names, colours,
  extra tags).
- **No auto-scheduling**: Atlas only records "homework due Saturday". It never picks study times.
  Dates are day-first (Australian); a day with no time is stored at local noon as all-day.
- **Planner**: per-tag "On planner" defaults (homework, exam, tuition). Each card also has a toggle
  with undo. On = a `todos` row plus an all-day `calendarEvents` row linked by `todoId` / `eventId`;
  off removes only those. The planner grid gained an all-day strip so these do not sit on the hours.
- **Reminders** (main process, so they work with the window closed): evening before (18:00),
  morning of (07:30), optional morning digest. Cards are archived instead of deleted, so removal is
  undoable.
- **Stickies**: per-tag frosted windows (Homework, Tuition, …) that stay on screen, remember their
  position, and can optionally stop floating. Glass strength, tint, font and size are in settings.
- **Timer**: state lives in settings (`timer.state`, timestamp-based) so the page, the floating pill
  and the menu bar agree. The main process shows the countdown or elapsed time beside the menu
  bar icon and notifies on focus completion and on first crossing the daily goal.
- **Cross-window sync**: main broadcasts `data:changed {keys}` after db and settings writes; every
  window turns it into the local change bus, so stickies and the pill refresh without polling.
- **Chat**: the AI's student context now lists open and today's captured notes, so "what homework do
  I have today?" is answered from them.
- **Timer page (YPT-style)**: today's total against the daily goal, per-subject time, a 24 hour
  timeline, day/week/month stats with change on the previous period, D-day countdowns from subject
  exam dates, a note saved with each session, manual "Add time", switching subject mid-session
  (closes the segment and carries on), a button to float the pill. Maths lives in
  `src/shared/study-log.ts` (tested).
- **Not verified visually**: Electron windows can't be driven from tests. See the manual checklist
  in `docs/plan-2026-12-07-capture.md`.

## D-090 Contour booklets: four copies as tabs, flat week folders, add/update/delete by hand (2026-12-07)

- **Why**: Arman gets each class booklet as four PDFs (blank, homework solutions, the tutor's
  annotations, his own re-annotated GoodNotes copy) and each workshop as three. Google Drive for
  desktop was slow and unreliable (online-only files, a computer backup of 40,000 files clogging
  the queue), so adding by hand has to be first-class, and the Blank/Annotated subfolders were too
  much clicking.
- **Copies by name**: `copyFromName` reads the end of the file name: `(Arman)` or "Copy of …" is
  Mine, "Solutions" Homework solutions, "Annotations"/"Mastery" Tutor, nothing extra Blank.
  `.pdf.pdf` from renames is tolerated. v0.5.14's stored `annotated` overrides and Drive
  "Annotated" folders resolve through the name (plain names count as Mine).
- **Booklets**: `groupBooklets` groups a unit/week/section by Contour number ([1.2]); a file with no
  number (added by hand to a row) joins the booklet missing that copy. Each booklet is one paper:
  `paperSourceId` = Blank (or the first copy there is), `solutionsSourceId` = Homework,
  `aidSourceId` = Tutor (not `reportSourceId`, so report auto-linking never runs on annotations),
  and Mine in the existing `paper.mine` setting. Booklet papers now come only from the Contour
  library; the old name-only pairing on the Exam page is gone.
- **Workspace**: booklets show Blank · Homework solutions · Tutor · Mine (workshops: Blank · Tutor ·
  Mine); keys 1–n follow the visible tabs; a missing Blank opens the first copy there is.
- **Library**: Contour › Unit › Week › a card per booklet with a row per copy: Open, Update (pick or
  drop a newer PDF; the paper is repointed before the old file goes, so the tab stays), Delete
  (asks first; Drive and Mac files untouched), Move, or Add. "New week folder" makes an empty week
  (kept in `contour.weeks.<subject>`), deletable while empty. Dropping anywhere files by name into
  the open week. Drive sync is optional ("Google Drive" menu: link, stop syncing); linked files are
  remembered as overrides so nothing disappears on unlink. The "sorted by Atlas" mirror beside the
  Drive folder is no longer written.
- **Cloud copy declined for now**: Atlas already copies every imported PDF into its own library, so
  originals can be deleted from the Mac. Uploading booklets to Supabase would break local-first
  (and put Contour's material on a server); left as an open question for Arman.
- **OCR** (from the previous session's work): picture-only PDFs are read on-device with macOS Vision
  in the background (`src/main/ocr.ts`), made searchable, and their questions boxed by
  `src/shared/question-finder.ts`.
- **Not verified visually**: checked by unit tests and typecheck; see the manual checklist given to
  Arman with v0.5.15.
- **Add a week at once (v0.5.16)**: "Add a week's PDFs" (and dropping files on the library) opens three steps: pick Unit and Week, drop or choose every PDF, check where each goes (sorted by `slotFromName`, editable, clashes flagged) before anything is added. Booklet rows are larger with a visible Add button; the Drive line now says files are waiting on Drive rather than "Downloading". The Tasks queue (Claude on the user's own plan) is planned in `docs/plan-2026-12-07-tasks.md`, not built.
- **Drag in from Finder or Google Drive (v0.5.17)**: opened from inside a week, "Add a week's PDFs" goes straight to the drop box. Drop from Finder (including the Google Drive folder) or click for the Mac file picker. A drop from a browser tab has no file on the Mac, so it gets a plain message instead of failing silently. Each file imports on its own: one failure (e.g. an online-only Drive file while Drive is paused) no longer loses the rest, and the failures are named. The Tasks plan records the answers: tasks start only on Run, run in the main process (closing the window does not stop them), never resume by themselves after a quit.

## D-091 Pick from Google Drive through Atlas's own Drive window (2026-12-07)

- **Why**: Drive for desktop was paused and slow (it was also backing up ~40k files), and a file
  dragged out of the Drive website in Chrome carries no file, only a link that needs Chrome's
  Google sign-in.
- **What**: "Pick from Google Drive" in the Add dialog opens Google Drive in Atlas's existing web
  window (`persist:atlas-web`, signed in once, kept apart from Atlas). While the dialog waits, any
  download there goes to a private temp folder (`drive-capture.ts`, `will-download`) instead of
  asking where to save. Drive zips a folder or several files into one download; that is unpacked
  (`ditto` on macOS, `tar` on Windows), so right-clicking a whole week folder › Download adds the
  week. The dialog collects files once a second (`drive:take`) into its review step, and the temp
  folder is deleted when the dialog closes (`drive:stop`). Outside the dialog, downloads in that
  window behave as before.
- **Update (v0.5.19)**: Google refuses sign-in inside app windows ("This browser or app may not
  be secure"), and Atlas does not disguise itself to get past that. So Drive now opens in the
  user's own browser, where they are already signed in, and while the dialog waits Atlas watches
  the Downloads folder: each new PDF or zip (after its size settles; partial `.crdownload` files
  are counted as "downloading") is moved into the temp folder, unzipped and handed to the dialog.
  Files already in Downloads before the dialog started are never touched. Downloads in Atlas's own
  web window are still caught directly.
- **v0.5.20**: (1) a stuck Drive read ties up one of Node's four file threads until macOS gives
  up, and the linked-folder downloader queued one per online-only file, so the Downloads watcher
  stalled; it now stops after the first failure and leaves that folder alone for 15 minutes.
  (2) Closing the dialog without adding had deleted the moved downloads; originals are now kept
  and go back to Downloads unless the files were added (also on the next start after a crash).
  (3) Once Drive files arrive the dialog jumps to the check step. (4) Zips dropped or picked in
  the dialog are unpacked (`drive:unzip`); the zip itself is left where it is.
- **Not chosen**: "Connect Google Drive" with the Drive API and Picker. It needs a Google Cloud
  project, an OAuth client and Google's verification for Drive scopes, and Atlas would hold Google
  tokens. The web window reaches the same files and folders with none of that.
- **Not verified in the app**: typecheck, lint and tests only; manual checklist given with v0.5.18.

## D-092 Tasks: friends fill the VCAA question bank on their own Claude plan (2026-12-08)

- **Why**: about 3,000 VCAA questions still need transcribing (and multiple-choice options
  explaining). Running `scripts/vcaa/stage-b.mjs` and `stage-c.mjs` on one plan is slow; approved
  friends offered their own Claude usage.
- **What**: a Tasks page (Study › Library and progress, and the palette). The admin opens
  _campaigns_: a kind of work (transcribe or explain) for one subject and a year range, with a
  note, an order and open/closed (`supabase/board.sql`: `board_campaigns`, seeded with every
  subject × both kinds). Each card shows progress, a bulk button ("Transcribe all Chemistry"), and
  an expandable list of every exam with its own button; each section has "Do everything".
- **How it runs**: `src/main/board.ts` (main process, so it keeps going with the window closed
  and Atlas in the menu bar). It claims one exam at a time (`board_claim`, an advisory lock, a
  45-minute claim, exams that failed this run skipped), downloads the PDF from the `vcaa` bucket
  with the user's own shared-library session into `userData/board-cache`, and sends batches (up
  to 6 questions over 6 pages, two at a time) to the official `claude` binary with Sonnet and only
  the Read tool, which opens the PDF page range directly (no pdftoppm). Prompts are stage B and
  C's. Results go through `board_save_transcription` / `board_save_explanations`, security-definer
  functions that only fill empty fields (same difficulty rules as stage B). A Claude usage limit
  (or the board offline) pauses it and it retries every 15 minutes while Atlas is open; the queue
  is saved and comes back paused after a quit, with Resume.
- **Privacy**: Atlas never reads Claude credentials; friends only ever touch the shared VCAA
  material, never anyone's own files. Done cards say "Done" with no names.
- **Later (planned in docs/plan-2026-12-07-tasks.md)**: a double-check kind run by a different
  friend, "Report a mistake", more kinds (exam papers, other materials).
- **Not verified in the app**: typecheck, lint and unit tests; the board functions were checked
  in the database. A friend's real run needs their signed-in app.

## D-093 Music: live lyrics that follow Spotify and Apple Music (2026-12-08)

- **What**: a Music place in the sidebar. It follows whatever is playing in Spotify or Apple Music
  on a Mac and draws its lyrics full screen, lit word by word. Atlas never searches or plays songs.
  Inspired by two paid apps (Verci, Lumn); rebuilt clean-room from their public pages, videos and
  screenshots, nothing downloaded or decompiled. Plan and spec: `docs/plan-2026-12-08-music.md`.
- **Now playing**: AppleScript from the main process (`src/main/music.ts`), once a second; the page
  counts the position forward between reads and re-syncs on a jump over 0.25 s. No sign-in, no keys.
  macOS asks once for Automation permission (`NSAppleEventsUsageDescription` added to the build).
- **Lyrics**: LRCLIB (free, open) by title, artist, album and length, fetched in the main process
  (the renderer CSP is unchanged), cached in memory. It only has line timing, so word timing is
  estimated by syllable count (`src/shared/lyrics.ts`). Enhanced `.lrc` word times are read exactly.
  No licensed word-level source, no scraping of Apple or Musixmatch.
- **One timeline, many styles**: `parseLrc` -> lines of timed words; a style is a function of
  (lyrics, time). Built so far: Visual (fisheye stack with word icons), Messages (bubbles, map
  cards from a place list), Constellation, Ship. These four were checked against screenshots; the
  rest of Verci's styles were only described, so they are not built yet.
- **Per song nudge** resets on the next track. A built-in preview track (original words) lets every
  style be watched with nothing playing.
- **Not done / not verified**: the real Spotify/Music read has not been run in the app (no
  Automation prompt tested), full screen and keep-awake were not tried by hand. Not built: Lumn's
  edge glow and beat sync (needs a system-audio capture spike), the desktop overlay window, album
  colour matching, more styles, lock-screen overlay (not possible from Electron).
- **Update (same day, after trying it)**: Spotify showed "nothing playing" because the AppleScript
  used `st` as a variable, a reserved word, so it never compiled; fixed, and a failed read now shows
  its reason on the stage. Messages was rebuilt from the hero video (smeared streak arrival that
  springs into a bubble with a ring, word pop, spring scroll with vertical smear, map card that
  tilts when scrolled). The map card is now a real street map: OpenStreetMap tiles fetched in the
  main process (`music:mapTile`, light use, generic User-Agent, cached; darkened on the page), with
  a route, pin and a dot that travels as the line is sung. CARTO's free tiles now need a key, so
  they are not used. Offline the card keeps a dark base with the route. Ship got a camera swing and
  a hand-held tremble, inferred from a description since there is no Ship footage.
- **Update 2 (Music)**: six more styles from the Verci/VoxelVerse videos and pages (Reel, Mosaic,
  Follow Focus, Highlighter, Script, Poster), an edge glow (Lumn's idea, no audio capture: it
  flashes on each word's start, or breathes, or holds), also as a see-through click-through window
  over the whole screen (`src/main/music-glow.ts`, page `#/glow/...`), and an optional muted
  backdrop: a picked video file, or a YouTube link in YouTube's privacy player. The last one is the
  only outside host the renderer may load (`frame-src https://www.youtube-nocookie.com`, the CSP
  test now allows exactly that). Not verified in the app: YouTube may refuse to play inside the
  app's own origin; the glow window and the real Spotify read need a hand test.
- **Update 3 (Music)**: the first glow ring was dropped from the page (code left, switched off) and
  the random tremble removed after testing; the Messages blur was a stuck filter, now a short
  timed smear. Added Fisheye Visual and Stack, per-line colour changes, emoji beside words, play,
  pause and skip (AppleScript to the playing app), a button that opens Spotify's own search (Atlas
  cannot search or play Spotify songs without a Spotify developer key), and an optional automatic
  music-video backdrop found by a plain YouTube search of the song name (best effort; unsynced).

### D-093 Update 4: styles audited against the VoxelVerse colour clips

- Studied all 12 style clips (and the three the user attached) as contact sheets. Common look: dark blob centre, colour glowing in from the edges, heavy grain; now the shared Music backdrop, with ten background presets that set the edge colours.
- Kept the styles that read well and removed Rush, Torque, Flex, Recoil and Typeset (too small or too close to Highlighter). Added Iris, Warp, Stomp, Clippings and Collage; Fisheye now bows its letters like a lens and Stack is neon.
- Messages: older bubbles no longer smear; typing sinks and pops each letter like stepping on a cloud.
- Music screen simplified: compact style tiles, one Look panel, one Video control (Off, Find it for me, YouTube link, My file).

### D-093 Update 5: Rush rebuilt from the monitor reference

- Rush is the favourite style: the word smears in from the left and settles, a fan of soft light rays rises from the bottom edge on every change, the next two words wait tiny above, in a high-contrast serif with a white glow at the bottom corners.
- Clippings now matches the laptop screen in the same clip: a pale serif page with the sung line marked in pink and the live word bold.
- Fixed a bug where the backdrop edge colours followed the highlight instead of the chosen background.
- Frames were checked by pausing the CSS animations at set times in headless Chrome and comparing with frames from the reference clip.

## D-094 The AI does what the student asks: no homework refusals (2026-12-08)

- **Why**: the Marker refused to answer a holiday booklet or write an answer guide for work the
  student had already done, and lectured about handing work in. Atlas runs on the student's own
  computer and plan; how they study is their call.
- **What**: the house rule "Honesty" (do not write work they will submit; coach instead) is
  replaced by "Helpfulness": do what they ask, fully, first time (every question in a booklet,
  answer guides, worked solutions, model essays and paragraphs), with no refusing, lecturing or
  swapping in coaching; at most one short suggestion at the end. The Examiner works on any
  question (not only past papers); the Marker gives the full corrected answer when asked and
  estimates a missing mark allocation instead of stopping to ask; the Essay coach, Text analyst
  and Argument analyst write paragraphs and analyses when asked. `PROMPT_VERSION` 3.
- **Kept**: the AI provider's own safety policies (Atlas can't change those), never inventing
  quotes, page numbers or mark allocations, and the shared library's copyright rules for uploads.

## D-095 Updates always install in place; the natural voice is a download in Settings (2026-12-08)

- **Why**: a friend's Update button opened the GitHub page instead of installing. The banner fell
  back to GitHub whenever `canInstall` was false, which happened when (1) Atlas checked while a
  release was still uploading (the release shows on GitHub about ten minutes before its files)
  and then kept that answer for six hours; (2) Atlas was opened from the disk image or straight
  from Downloads (macOS App Translocation runs a read-only copy); (3) the account can't write to
  Applications.
- **What**: the status now says why it can't install (`blocker`): `uploading` shows "on its way"
  and checks again every 3 minutes by itself; `move` offers a Move button
  (`app.moveToApplicationsFolder`, then Atlas reopens from Applications). A non-writable
  Applications folder no longer blocks: macOS asks for an administrator password in its own
  dialog and the swap runs with those rights, reopening Atlas as the person. Update re-checks
  GitHub first when its status is stale. Only a platform Atlas can't update itself on (not Mac or
  Windows) still opens the release page.
- **Voice**: Settings › AI has a "Natural voice" card: download Kokoro (about 90 MB, on-device)
  with progress, pick from nine English voices, Play sample. Until it's downloaded the whiteboard
  and screen helper use the Mac's robotic voice, so friends now get the good one up front.
- **Note**: versions before this one still have the old banner. A friend on one of those can
  restart Atlas (it re-checks 15 s after opening) or install this version once from the release
  page; after that the banner installs in place.
