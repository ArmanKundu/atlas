<p align="center"><img src="docs/logo.png" width="112" alt="Atlas logo"></p>

<h1 align="center">Atlas</h1>

<p align="center">An open-source, local-first AI study buddy for VCE and any other subject.<br>Your files stay on your laptop, and the AI runs on your own plan: Claude, ChatGPT, Gemini, a local model, or your own API key.</p>

<p align="center"><a href="../../releases/latest"><b>Download for Mac or Windows</b></a></p>

![Chat](docs/screenshots/01-home.jpg)

|                                                                            |                                                   |
| -------------------------------------------------------------------------- | ------------------------------------------------- |
| ![Today](docs/screenshots/02-today.jpg)                                    | ![Shared library](docs/screenshots/04-shared.jpg) |
| ![A subject in the shared library](docs/screenshots/05-shared-subject.jpg) | ![Study tools](docs/screenshots/06-study.jpg)     |
| ![Flashcards](docs/screenshots/07-flashcards.jpg)                          | ![Dark mode](docs/screenshots/08-home-dark.jpg)   |

Screenshots use a throwaway sample profile. Make fresh ones with `npm run build && node scripts/screenshots.mjs`.

## Shared library

Sign in with your email (Atlas sends a code) to join the shared library. It has tabs for what you are after:

- **Home**: what is new, with a "Catch me up" summary.
- **Exams**: every VCAA past paper and examiner report, added to your subject in one tap.
- **Friends**: notes, files, flashcards and Explainer lessons your study groups share. Join a group with a code.
- **Subjects**: pick a subject to see its exams, friends' work and linked folders in one place.
- **Drive**: link a Google Drive for desktop folder so everyone sees the same files.
- **Mine**: what you have shared.

One search bar does both: type to search, or press **Ask AI** and your own AI answers from what is shared, with numbered sources. Filters cover type, subject, unit, teacher and sort. Open anything and **Make flashcards**, **Summarise**, **Quiz me** or **Ask about it** in one tap. Share a file without filling anything in and your AI adds the title, subject, units and a summary.

Every AI button has a manual way too: search, filters and tabs work with no AI connected. Places are limited for now; the admin sees who has joined.

## What it does today

- **Profiles.** Each person gets their own profile, database and AI connection, with an optional password.
- **Subjects.** Add anything you study. Each subject has its own workspace: overview, library, notes, flashcards and a tutor.
- **Library.** Import your own PDFs, text and Markdown files (or whole folders). Files are copied onto your laptop, de-duplicated, sorted by type and made searchable. A viewer opens any of them with find and zoom.
- **Chat and agents.** Ask anything from the home screen, or pick an agent (Tutor, Step-by-step solver, Marker, Notes maker, Quizmaster, Calendar helper and more). Chats are saved, and answers cite pages from your own library.
- **Exam.** Every VCAA past paper with its examiner report. Work on a paper with pens, highlighters and boxes, keep an annotated copy, and get marked against the report.
- **Notes** in Markdown with maths, **flashcards** with spaced repetition, a **focus timer** with stats and a yearly heatmap, a **week planner** with a to-do list, and an **exam builder** that writes a practice paper plus solutions and saves both as PDFs.
- **Screen helper.** An icon in the menu bar and ⌃⌥Space over any app: Atlas looks at your screen, points at things, circles and ticks them on the real page, works it out on a floating board or builds a live 3D model, and talks you through it. ⌃⌥S picks part of the screen like Google Lens; answers can be copied, saved to Atlas or shared.
- **Backups.** A daily backup of each profile (14 kept), restore from any of them, and "Export everything".
- **Works without AI.** Everything except the assistant, AI summaries and the exam builder works with no AI connected.

## Privacy

No account needed, no telemetry. The optional shared library is the only online part. Your subjects, files and results stay on your laptop. The only network calls Atlas makes are to the AI provider you connect. API keys are stored in your computer's keychain. Subscription sign-ins go through the provider's own app, and Atlas never sees your password or tokens.

No subject content, textbooks, exams or personal data ever go in this repo. Each user adds their own inside the app.

## Install (for friends)

Download the latest installer from the [Releases](../../releases/latest) page. After that, a small banner tells you when a new version is out. One click installs it, after saving a copy of your data to `Documents/Atlas Backups`; the previous version is kept so you can go back.

**Mac.** Pick the file for your chip (Apple menu → About This Mac): `Atlas-<version>-mac-arm64.dmg` for M1, M2, M3 or M4, or `Atlas-<version>-mac-x64.dmg` for Intel. Open it and drag Atlas to Applications. Atlas is not code-signed yet, so the first time macOS blocks it: open **System Settings → Privacy & Security**, scroll down and click **Open Anyway**. If macOS says the app is damaged, run this once in Terminal:

```bash
xattr -dr com.apple.quarantine /Applications/Atlas.app
```

**Windows.** Run the `.exe`. On the blue SmartScreen window click **More info**, then **Run anyway**.

Installing a newer version over an old one keeps all your data: it lives in your user data folder, never in the app folder.

## Connect AI

Open **Settings → AI** (or the "Connect AI" step when you first open Atlas) and pick one:

| Option                     | What you need                                                                              |
| -------------------------- | ------------------------------------------------------------------------------------------ |
| Claude (Pro or Max plan)   | The official Claude Code app: `npm install -g @anthropic-ai/claude-code`, then **Sign in** |
| ChatGPT (Plus or Pro plan) | The official Codex CLI: `npm install -g @openai/codex`, then **Sign in**                   |
| Gemini (Google account)    | The official Gemini CLI: `npm install -g @google/gemini-cli`, then **Sign in**             |
| Your own API key           | A key from Anthropic, OpenAI, Google AI or OpenRouter                                      |
| A local model              | [Ollama](https://ollama.com) or [LM Studio](https://lmstudio.ai) running on your computer  |

Press **Test** to check it, then **Use this**.

## Development

Needs Node 22.12 or newer.

```bash
npm install
```

```bash
npm run dev
```

| Command                                | What it does                                                                                                                                                                                  |
| -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run check`                        | Lint, typecheck and unit tests. Run before every commit.                                                                                                                                      |
| `npm run e2e`                          | Builds the app and runs the end-to-end tests against it.                                                                                                                                      |
| `npm run dist:mac`                     | Builds the Mac installers (Apple silicon and Intel) into `release/`.                                                                                                                          |
| `npm run dist:win`                     | Builds the Windows installer into `release/` (run on Windows, or let CI do it).                                                                                                               |
| `npm run release`                      | Bumps the version and pushes a tag. GitHub Actions then builds the Mac (Apple silicon and Intel) and Windows installers and publishes the release, which shows the update banner to everyone. |
| `node scripts/ai-smoke.mjs <provider>` | Sends one real request through a provider in the built app. Uses a little of your own plan.                                                                                                   |

See `CONTRIBUTING.md` for how the code is organised, `DECISIONS.md` for the choices made so far, `KNOWN_ISSUES.md` for what is not built yet, `SECURITY.md` for the security model and `PLUGINS.md` for the planned plugin format.

## Code signing (later)

Installers carry only an ad-hoc signature for now (no Apple or Microsoft certificate). To sign them, add these secrets to the GitHub repository and remove `identity: '-'` from `electron-builder.yml`:

- **Mac:** `CSC_LINK` (base64 of a Developer ID Application `.p12`), `CSC_KEY_PASSWORD`, and for notarisation `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_TEAM_ID`.
- **Windows:** `WIN_CSC_LINK` and `WIN_CSC_KEY_PASSWORD` for a code-signing certificate.

## Folders

| Folder            | What goes in it                                                                    |
| ----------------- | ---------------------------------------------------------------------------------- |
| `src/main/`       | Main process: database, profiles, backups, library, AI providers, IPC handlers     |
| `src/preload/`    | The one bridge exposed to the interface                                            |
| `src/renderer/`   | The React interface: shell, routes, design system, features                        |
| `src/shared/`     | Types, zod schemas and constants used by both sides                                |
| `tests/`          | Unit tests (Vitest), end-to-end tests (Playwright) and fixtures we wrote ourselves |
| `BUILD_PROMPT.md` | The full build brief                                                               |
| `random-inspo/`   | Design notes (`NOTES.md`). Reference media stays local and is not committed        |
| `build/`          | App icon files used by the installers                                              |

## Licence

MIT. See `LICENSE`.
