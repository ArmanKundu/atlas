# Capture, stickies, timer pill, YPT-style timer (2026-12-07)

- [x] Pure logic and tests: `src/shared/captures.ts`, `src/shared/study-log.ts`
- [x] DB migration v10 (`captures`), IPC contract, cross-window `data:changed`
- [x] Capture card, stickies, timer pill windows (`src/main/capture-windows.ts`)
- [x] Haiku sorting and Clean up with offline fallback
- [x] Reminders (evening, morning, digest)
- [x] Capture page, Settings → Capture and stickies, nav entry
- [x] Planner all-day strip
- [x] Timer page: goal, timeline, stats, D-days, add time, note
- [x] Chat knows the captured notes
- [ ] Release (not done: the working tree also holds another session's Contour changes)
- [ ] Photo to cards, voice capture, break-down helper (ideas, not built)

## Manual checks

1. Press ⌃⌥N in another app: the card appears; type "specialist ch 4-6 due thurs", Enter.
2. It becomes a homework card with a date; the planner (this week) shows it in the all-day row.
3. Flip "On planner" off then on; Undo works; the planner item disappears and returns.
4. Menu bar icon → open the Homework sticky; drag it, quit and reopen Atlas: it comes back.
5. Settings → Capture and stickies: change the shortcut; change glass, font; tint toggle.
6. Timer page: start, switch subject after a minute, stop; see it in today's timeline and stats.
7. Float over other apps: the pill follows start/pause from the page and back.
8. With the AI signed in: Clean up on a messy note; ask chat "what homework do I have today?".
