# Atlas roadmap

The build checklist. `[x]` done and tested, `[~]` working foundation (more to do), `[ ]` not started.
Phases follow `BUILD_PROMPT.md` §14; extra work the owner asked for is listed after them.

## Now

**Group library for up to five friends (owner's plan, 23 Nov).** Atlas becomes one shared, public library for six subjects, with the exam system and AI on top. Done: scanner, whiteboard, subjects, shared library, in-app web links, packaged-app test, the Explainer (video lessons from any question, MP4 download, shared to the group). Next: shared VCAA exams (waiting on the owner's go-ahead to download), timetables in the Planner, subject tools.

## Group library (owner's plan, 23 Nov)

- [x] **Six subjects only:** English, Mathematical Methods, General Mathematics, Chemistry, Biology, Accounting. Each has Units 1, 2, 3 and 4.
- [x] **Public by default:** everything people add is shared with the group. Only grades, results and private settings stay on your laptop.
- [x] **Upload form:** title, short description, subject, units (1–4), type (PDF, PowerPoint, image, video, audio, notes, link, exam, timetable), and the teacher who made it.
- [~] **AI summary, on by default:** the uploader's own AI reads the file (handwriting too), writes a text version and a summary, and both are shared. Can be turned off per upload. _Done for PDF, PowerPoint, Word, notes, photos and scans. Not yet: video and audio transcription; not yet tried against a real AI end to end._
- [~] **Teachers:** tag who made a resource and filter by teacher; later the assistant and exam builder can prefer a teacher's material. _Tagging and filtering done; the assistant preference is still to do._
- [x] **Web links that open inside Atlas:** Google Drive, Docs, Slides and other sites in an in-app browser tab.
- [ ] **Shared exams in Supabase:** VCAA and other past papers stored once in the cloud for everyone, with their reports. The VCAA site is down, so papers may come from the Wayback Machine (needs the owner's go-ahead).
- [~] **Timetables:** a place to upload class and exam timetables, shared with the group, used later for "what's coming up". _Uploading as type Timetable works; reading it into the Planner is still to do._
- [x] **Phone scanner like Genius Scan:** automatic page edges and crop, straightened pages, page-by-page capture, filters, better design; scans can go straight to the shared library.
- [~] **Whiteboard for maths, chemistry and biology:** live "drafting" view while the AI works, accurate shapes (squares, right angles, labels outside lines), diagrams for each subject. _Shapes and the drafting view are done; not yet tried with a live AI stream._
- [x] **Test the packaged app,** not only the development build. _macOS Intel build tested (setup, PDF import and reading, scanner). Apple silicon and Windows builds are made but not run here._
- [~] **Later: subject tools.** Graphing calculator (Maths), scientific calculator, data booklet and periodic table (Chemistry). The owner will send inspiration. Done: Calculator page (scientific with data-book constants, DEG/RAD, history; grapher for four functions) and the Periodic table. Data book done (D-047). Still to do: a CAS-style grapher (intersections, tables).

## Phases

- [x] **1. Scaffold.** Electron, React, TypeScript, Tailwind, secure IPC, design tokens, shell, command palette, CI.
- [x] **2. Data.** SQLite, migrations, profiles (create, unlock, switch), backups, settings.
- [x] **3. Onboarding.** Steps 1–3 and 7–8, subject catalogue, study buddy.
- [x] **4. Library.** Import, text extraction, search, paper viewer.
- [x] **5. Manual question editor.** Draw a box around a question; number, marks and text read from it; solution and examiner comments; multi-page questions.
- [x] **6. AI providers.** Claude, ChatGPT and Gemini sign-ins through their own apps, API keys, local models, routing.
- [ ] **7. AI reading of papers (stage B).** Study design → topic tree; exam → questions; report → answers and mistakes; tagging; review queue.
- [x] **8. Practice.** Questions page, practice sessions (weakest first), self-marking, mistakes log. _Spaced review of mistakes (D-048) and mastery per topic (D-052) done._
- [x] **9. Flashcards and notes.** Spaced repetition, Markdown notes with maths. _Formula sheet (Methods, General) and Chemistry data book done (D-047, D-051)._
- [~] **10. Timer and stats.** Focus timer, streaks, study goal. _Hours-vs-results chart done (D-050, on Results). Still to do: menu-bar timer._
- [x] **11. Today.** Ask box, progress, next exam, shortcuts. _"Study next" ranking done (D-048)._
- [~] **12. Assistant.** 26 helpers, answers grounded in your files with sources. _Still to do: attachments, share as image, per-chat AI choice._
- [~] **13. Exam builder.** Practice papers in each subject's official 2025 layout (Chemistry, Biology, Methods 1/2, Specialist 1/2, General 1/2, Accounting, English), PDF export, maths and chemistry notation, past questions from the bank mixed with new AI questions, topic/concept/difficulty/length filters, weak-topic weighting, Shared library de-duplication, sit or mark it in the paper workspace. _Still to do: .tex export, CAS checks, Accounting answer-book templates (journals, ledgers), the owner's crash course._
- [~] **14. Subject specifics.** Essay workspace (English), LaTeX answers and CAS check (Maths), data book (Chemistry), ledgers and statements (Accounting). Done: Accounting workbook (general journal, ledger with running balances, trial balance, income statement and balance sheet), the English essay workspace (plan, timed write, quick checks, tutor feedback) the Chemistry data book (constants, units, formulas, electrochemical series with a cell builder, indicators, IR and NMR data) and a tools row on each subject's Overview. Still to do: LaTeX/CAS.
- [~] **15. Packs and sharing.** Shared library for your group (Supabase, invite code, share, remix). _Still to do: export and import subject packs; large files over 50 MB._
- [~] **16. Updates and releases.** Tag-triggered Mac and Windows installers on GitHub, README. In-app update bar with a data copy first. _Still to do: signing._
- [~] **17. Compass.** Calendar sync from the iCal link. Connect Compass: sign in yourself, Atlas maps and syncs your pages (D-055). _Still to do: turning synced data into the calendar, grades, lesson plans and news; local MCP server._
- [~] **18. Planner.** Calendar, to-dos, school events. "Plan my week" auto-plans study blocks by need. Reminders before study blocks, SACs and exams (D-054). _Still to do: exam mode in the planner._
- [ ] **19. Annotations and marking.** Annotate PDFs and notes; submit a written paper; auto-crop answers; AI marking overlay; paper history.
- [ ] **20. Assistant that acts.** Tools with approval (make flashcards, start a timer, plan a week), memory, daily briefing, weekly review.
- [x] **21. Results.** Grade tracker with what-if: weighted marks per subject, what-if sliders on what is left, a goal and the average needed.
- [ ] **22. Media studio.** Diagrams and images, then narrated videos with subtitles.
- [ ] **23. Plugins.** Manifest, permissions, install from GitHub, three examples.
- [x] **24. Focus and learning science.** Focus mode (⌘⇧F: just the page and a focus timer, Esc to leave), mistake replay (Questions → Mistakes), command-term drills and "Explain it simply" (Feynman) on the Drills page.
- [ ] **25. Polish.** Empty states, shortcuts, reduced motion, dark mode audit, full test pass.

## Exam system (Operon clone)

- [x] Papers table; each exam paired automatically with its report (official file names understood)
- [x] Question fields: report boxes, multiple choice with state percentages, command terms, type, report quotes, parts with mark tables
- [x] Annotations stored as page fractions, with undo and redo
- [x] Exam home: find a question (fuzzy and by reference, e.g. "2019 B4"), more practice, paper library with Report / Sit it / Open
- [x] Paper workspace: header, two-row PDF toolbar, pages with text selection, question boxes, thumbnails, find, zoom, split view
- [x] Question navigator: sections, topic / status / command filters, keyboard
- [x] Inspector: Overview (crop, chips, command terms, hidden solution), Practice (answer boxes, instant check, self-mark, mark with AI), More (similar questions)
- [x] Ask drawer on a question
- [~] Sit it: timed exam mode with reading time, autosave and resume, warnings, submit to marking
- [x] Keyboard: 1–4 views, [ ] questions, R reveal, A answer
- [~] Playwright tests for the brief's "done means" list (paper, boxes, keys, practice, deep link done; sit-it test still to add)
- [ ] Side-by-side comparison with Operon (needs the reference screenshots and code, not found on disk yet)

## Added on request

- [x] Account cap with an approved waitlist, admin screen
- [x] Bug reports and ideas with a screenshot or screen recording
- [x] Auto helper picker and grouped helpers
- [x] Whiteboard explainer with an on-device voice (Kokoro)
- [x] Atlas built-in AI (Qwen3 via node-llama-cpp)
- [x] Scan with your phone (QR, PDF or photos, Check my work)
- [~] Scanner: mistakes found in a scan go straight into the review loop and study plan without asking in chat. _Done (D-049): "Find my mistakes" logs them for spaced review. Not yet tried with a live AI and phone._

## Next (owner's requests, 24 Nov)

- [x] Voice keeps up: faster model, one line at a time, the open lesson first
- [x] A lesson keeps generating when you switch to another page
- [x] Chemistry house style: energy profile diagrams, analogy, simulation and mind-map boxes
- [x] **Explainer styles**, picked from a dropdown with thumbnails: live-tutor whiteboard (drawn as it speaks, captions word by word), 3D, cartoon, plain graphs and diagrams, and exam walkthrough (step by step, with where each mark is earned).
- [x] **Point and ask.** Draw a box or circle around any part of a lesson ("laser pointer"), then ask about it; raise your hand to interrupt and talk; "Your turn" checks with "I'm not sure, show me".
- [~] **Exam walkthrough with a tutor character** who works through a paper with you and asks you questions. Done (D-039): whole-paper walkthrough from the paper workspace, the tutor points at the marked-up page. Still to do: a full-body character, and the tutor pausing to ask you first.
- [x] **A better chat**: visible thinking steps that fold into "Worked for 12s", source chips with previews, a voice composer with a live waveform, a calmer empty state.
- [x] **App redesign**: the chat is home and docks beside any page (D-036). Next: the docked chat reads the page beside it.
- [x] **iPhone and iPad without the App Store.** Settings → Phone and iPad: Atlas on the computer serves itself on the home Wi-Fi, paired by QR; add it to the home screen.
- [ ] **Phone: speak and reach it away from home.** The phone mic needs a secure (https) page; an optional private network such as Tailscale would give both. Nothing goes through a server of ours.
- [x] **Explain my question, marked up.** The tutor circles, underlines and notes on the student's own photo or PDF, walks through a whole paper question by question, points at what it explains, and lessons can have sliders to drag ("what if a was 3?").
- [ ] **AR (later).** Look at a 3D model on your desk and walk around it: on iPhone with Apple's built-in AR Quick Look (a USDZ file, no app needed), on Android with WebXR; then ask questions and talk to the tutor while it is in the room.

## Later (owner's requests)

- [ ] **Full Compass connection.** You follow in-app steps and sign in to Compass yourself; Atlas then reads your calendar, learning tasks, results, resources, lesson plans and the newsfeed. Your own AI subscription can then answer "what's due this week", sort grades and set reminders. Possibly also as an MCP server.
- [~] **Study design answers.** Ask "is this in the Methods study design?" and get an answer from the official study design you imported, with the dot point quoted. Done in the chat: such questions pull the imported study design pages first and the tutor must quote the dot point, or say no study design is imported. Not yet tried with a real study design and a live AI.
- [ ] **Exam formatting from the owner's crash course.**
- [ ] **Business readiness.** Signed installers, licence key or one-off purchase, privacy policy, website.
- [ ] **Official VCAA past papers.** Using the Internet Archive's copies of the VCAA site (around July 2026, if the live site is down), gather every exam, NHT exam, examiner report and study design, plus other resources, for Accounting, Mathematical Methods, Specialist Mathematics, General Mathematics, Chemistry and Biology. Store them in the shared library database so they show up in the Exam section. Check VCAA's terms on copying first. Exam files are never committed to this repo.
- [ ] **Cloud rendering for 3D.** Render richer 3D models and mock-ups (Blender) on a rented cloud machine, such as Google Cloud, instead of the laptop. Needs a plan for cost, sign-in and keeping it optional.
- [~] **Chemistry explorer** inspired by zperiod.app: an interactive periodic table with element details, trends and 3D atoms and molecules. Done: the table (family, electronegativity, state, block), search, configurations with the exceptions, an animated shell diagram, "Ask about it". Still to do: 3D atoms and molecules, more trends (radius, ionisation energy).
- [x] **Google Drive folders, phase 1.** Link a folder that Google Drive for desktop syncs (Settings → Linked folders, or the Shared library home). Atlas watches it, imports new and edited PDFs and notes, marks deleted ones, waits for online-only files until you download them, and saves annotated copies back into it. No Google sign-in in Atlas (D-065).
- [ ] **Google Drive folders, phase 2: connect to Drive directly.** For people without Drive for desktop (school laptops, Windows without the app). Sign in with Google's official OAuth flow in the system browser (loopback redirect, PKCE), asking only for the `drive.file` scope, so Atlas sees just the files and folders the student picks in Google's own Picker, never the rest of their Drive. Atlas then lists and downloads those files through the Drive API, polls the Changes feed for new ones, and uploads annotated copies into the picked folder. Tokens stay in the OS keychain through Electron's safeStorage and are never logged. Needs a Google Cloud project, a verified OAuth consent screen and a privacy policy; it reuses phase 1's linked-folder model (`link_id`, `origin_path`), with a Drive file id in place of a path.
- [ ] **Work on things together in the Shared library.** Collaborative documents and whiteboards (like Google Docs or Notion templates), and shared exams: sit a paper together, solve it, walk through it, ask questions, and combine everyone's notes.
