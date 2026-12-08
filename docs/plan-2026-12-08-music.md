# Music (live lyrics) — research and plan, 2026-12-08

Planning only. Nothing is built yet.

## REVISION (Arman's decision): connect to the user's player, no in-app search or playback

Atlas does not play or search songs. Like Verci, it **follows whatever the user is already playing** and shows synced lyrics. This supersedes the YouTube playback and search parts below (ignore "Playback" and "Search"). Lyrics (LRCLIB, interpolated word timing), styles, themes, fullscreen and screensaver parts still stand.

Now-playing sources, in build order:

1. **macOS Spotify + Apple Music via AppleScript** (what Verci does: "Allow Automation when macOS asks"). No login, no API key, gives title, artist, album, duration and exact playback position. Polled from the main process about 4 times a second. Needs the Automation permission prompt and an `NSAppleEventsUsageDescription` entry in the app's Info.plist.
2. **Spotify Web API** (optional, for phone, speaker or Connect playback, and for Windows): OAuth PKCE with no client secret, using the user's own Spotify developer Client ID, tokens in the OS keychain. Poll `currently-playing` every few seconds and interpolate the position in between. Spotify's rules for new developer apps (Premium owner, small user cap) must be re-checked before relying on it.
3. **Windows**: System Media Transport Controls (covers Spotify, Apple Music, browsers). Later, only if needed.
4. **Browser / YouTube Music / other apps**: macOS has no supported way to read these since 15.4. Skipped unless a workaround proves stable.

Same rule as the rest of Atlas: tokens are never logged, and nothing leaves the machine except LRCLIB lookups (title, artist, album, duration only).

## What the reference sites actually are

| Site                                          | What it is                                                                                                                   | How it gets music                                                                                                                                                                                     |
| --------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Verci (verci.xyz)                             | Native Mac/Windows app, $9.99. Overlay on lock screen/desktop, 13 styles (Mac) / 10 (Windows).                               | Does not play songs. Reads what Spotify / Apple Music is already playing, then shows word-by-word lyrics. Lyrics come from "a third-party source" (their FAQ), ~90% coverage.                         |
| Lumn (trylumn.xyz)                            | Same developer. Edge glow around the screen that reacts to the beat + album-art colours, motion artwork, lock-screen player. | Reads system audio (beat) and now-playing info. No lyrics.                                                                                                                                            |
| Lyrilight, VoxelVerse, Needle                 | Verci look-alikes (7 / 31 / 12+ styles). Same model: native app + now-playing.                                               | Spotify, Apple Music, YouTube tab.                                                                                                                                                                    |
| **Lyrical Studio** (lyricalstudio.vercel.app) | **Web app, the closest to what we want.** Search any song, it plays, lyrics animate full screen.                             | Search -> YouTube embed for audio -> `/api/lyrics` from **LRCLIB** (free, open, no key). Styles: Stack, Slide, Zoom, Letters, Scatter, Graph, Flow. Sync nudge `[` `]`, fullscreen, likes, playlists. |

So there is no "loophole": Verci/Lumn never host or play songs. The paid apps piggyback on a player the user already has. Lyrical Studio does the same thing a web app can: YouTube's official embed plays the audio, a lyrics database supplies timings.

## Can we clone it into Atlas? Yes, with one honest caveat

**Playback**: YouTube IFrame Player API (the official embed). Nothing stored or hosted. A new release is playable as soon as it is on YouTube, so "a new song within the hour" works for audio with no work from us.

**Lyrics**: LRCLIB (lrclib.net). Free, open, no key, no AI tokens. Query by title + artist + album + duration. Returns line-synced `.lrc`, sometimes plain text only.

- Caveat 1: line-synced, not word-synced. Verci's per-word timing comes from a licensed word-level source we cannot use. We can fake word timing well: split each line's duration across its words weighted by syllables. It looks right in most songs; it will not match a singer's drawn-out notes.
- Caveat 2: brand-new songs. LRCLIB is community-fed, so a song released today may have no lyrics for hours or days. Fallbacks: show "lyrics coming soon" and retry in the background; let the user paste or import an `.lrc`; optional "tap to time" editor so a user can sync a song themselves and keep it locally.
- Rights: we host nothing. Lyrics are fetched on demand and cached on the user's own machine only.

**Search**: needs a way to turn "blinding lights" into a YouTube video id without an API key. Options, safest first: (a) user's own free YouTube Data API key in Settings (official, 100 searches/day free); (b) a keyless scrape (what Lyrical Studio's `/api/search` seems to do). (b) is fragile and a ToS grey area, so (a) first, (b) only if you want it.

**Lumn-style glow and album-colour light**: feasible later and cheaper than it sounds. Edge glow = a CSS/canvas border light in a fullscreen window; colours from the cover art (canvas palette extraction). True beat reaction needs audio analysis, which the YouTube embed does not expose (cross-origin). So beat-synced glow is not possible with embeds; a "breathing" glow tied to lyric timing is.

## Proposed shape

1. **Own package** `packages/lyrics-engine` (or `src/music/`) with zero Atlas imports: LRCLIB client, `.lrc` parser, word-timing interpolator, style renderers, theme tokens. Atlas wraps it. This keeps it open-sourceable later; a tiny Vite demo page can host it standalone.
2. **Atlas "Music" section** in the sidebar: search, now-playing, queue, liked songs, themes picker, style picker, font and size, sync nudge, fullscreen, and a "screensaver" mode (black background, cursor and chrome hidden, screen kept awake via Electron `powerSaveBlocker`).
3. **Network from the main process** over IPC (fetch LRCLIB + search there), so the renderer CSP stays `connect-src 'self'`. The only CSP change: `frame-src https://www.youtube-nocookie.com` for the player.
4. **Offline/own music later**: local audio file + `.lrc` pairing works with no network at all.

## Styles to build, in order

Start with six that cover the range, all from Verci's own list: Fisheye (3-word lens stack), Ship (3D drifting wall), Codestyle (typed as code), Constellation (stars + web), Native-Design message thread (bubble per line), and a plain Kinetic stack. Then Branches, Web, Money, Notifications. Colour: manual, or "match album cover". Fonts: 7 system faces.

## Phases

1. Engine: LRCLIB client, `.lrc` parser, word-timing, unit tests (no UI).
2. Player + search + lyrics view with 2 styles, fullscreen, nudge.
3. Styles 3 to 6, themes, album-colour matching.
4. Screensaver mode, liked songs/playlists, import `.lrc`, "lyrics coming soon" retry.
5. Standalone demo build, then optional Lumn-style glow.

## Open questions for Arman

- OK to ask for a free YouTube API key in Settings for search (official), or do you want the keyless route?
- Is line-synced with interpolated word timing good enough, or is true word-level a must? (True word-level has no legal free source.)
- Standalone: separate repo now, or a clean folder inside Atlas to extract later?

---

# CLEAN-ROOM SPEC: Verci + Lumn as one module (supersedes the "Styles" and "Lumn glow" notes above)

Sources studied: the public sites, Verci's hero video (10 s, 1600x900) and screenshots, Lumn's hero video (27 s). We do NOT download, run or decompile their apps (paid, signed binaries, licence terms). Everything below is inferred from public behaviour and rebuilt from scratch.

## How Verci works, broken down

1. **Now-playing**: Spotify and Apple Music, with a macOS "Automation" permission prompt (their FAQ). That is AppleScript/ScriptingBridge: title, artist, album, duration, playback position. Windows uses the system media session.
2. **Lyrics data**: word-level timings from "a third-party source", ~90% of tracks. Unknown provider. We have no free legal equivalent (see lyrics risk below).
3. **One timeline, many renderers**: their own words: "The timings underneath never change; only the way the words arrive". So: `tokens[{text,start,end,line}]` + a clock (player position + per-song nudge) -> every style is a pure function `render(tokens, now)`. 13 Mac styles / 10 Windows.
4. **Overlay window**: borderless, transparent, click-through, always on top, one per display, each display can pick its own style. On Mac it also sits over the lock screen (private window level; not possible from Electron).
5. **Per-word icons** (Visual styles): a keyword -> symbol dictionary (hourglass for "wait", clock for "minute", flame for "fire", moon for "moon"). The active word gets a filled highlighter bar, other words in the line are dimmed.
6. **Native Design styles**: the song laid out as an iPhone screen: Messages thread (grey/blue bubbles with tails, words fill in as sung), map cards with a pin and a place name ("Shibuya Crossing, Tokyo", "Marina Bay, Singapore") when a lyric names a place, payments list, lock-screen notifications. Place cards imply a place-name -> coordinates lookup (curated list or lookup per song).
7. **Window**: preview of each style on a built-in demo track (so it works with no music), arrows to step styles, Select / Pin, "All styles" tile grid; top bar Size / Font / Lock Screen / Aesthetics; Spotify and Apple Music status dots with a "why no lyrics" checklist; +/- 1 s nudge per song that resets on the next track.
8. **Aesthetics**: lyric / highlight / secondary colours, or "Match the album cover".

## Styles actually seen (stills/video), vs. only read about

Seen: **Visual** (fisheye stack, icon per word, active word on a filled bar), **Native Design / Messages** (map card with pin + place name, grey and blue bubbles with tails, words fill in), **Constellation** (stars appear per word with a thin line to the previous star, faint background dust, the active word large), **Ship** (a vertical column of words, the sung word in a pasted-paper label with a slight tilt, grain gradient background). The app window's tile grid also shows grainy gradient previews per style (blue-orange, purple-pink, green-yellow, red-orange).
Only described in text, never seen: Fisheye, Fisheye Visual, Codestyle, Codestyle Visual, Branches, Web, Native Design Money / Map / Notifications. These will be built from the one-line descriptions, so they will be our interpretation, not a copy.

## How Lumn works

- A transparent click-through overlay ring on the screen edge: 2-colour gradient (or one), thickness, glow spread, per display. Animation modes: Default, Music Sync, Idle, No animation.
- Colours: pulled from album art, with an override picker.
- **Music Sync = analyses the system audio output** (their FAQ: "reads the sound your computer already plays", no microphone). A beat/energy detector drives the glow.
- Also a player window (album art / motion artwork, skip, scrub, volume), a lock-screen player (Mac only), keep-awake.

## Correction to my earlier note

I said beat-synced glow was impossible. That was only true for a YouTube embed. With system-audio capture it IS possible in Atlas (Electron loopback audio capture, needs the Screen Recording permission on macOS), then an FFT -> bass/energy -> glow. This must be proven with a small spike first (Electron version, macOS version, Intel Mac) before we promise it.

## What Electron can and cannot match

| Feature                                                                   | In Atlas                                                            |
| ------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| All lyric styles (canvas/WebGL/CSS 3D)                                    | Yes                                                                 |
| Fullscreen / screensaver, black out, keep awake                           | Yes                                                                 |
| Transparent click-through desktop overlay, per display, per-display style | Yes (BrowserWindow: transparent, setIgnoreMouseEvents, alwaysOnTop) |
| Spotify + Apple Music now-playing on Mac                                  | Yes (AppleScript from main process)                                 |
| Edge glow ring + album-colour + beat sync                                 | Yes, beat sync pending the audio spike                              |
| **Over the macOS lock screen**                                            | **No.** Needs native code. Out of scope.                            |
| Word-level lyric data                                                     | **The real blocker** (below)                                        |

## Lyrics data, the one hard problem

LRCLIB gives line timing only. Word timing options: (1) estimate from line timing, syllable-weighted (free, good enough, not exact); (2) user-supplied word-level files (`.lrc` enhanced / TTML); (3) a paid or licensed word-level provider, only if we get the right to use it. Atlas should never scrape or reuse Apple/Musixmatch data without a licence. Start with (1)+(2).

## Build order (all inside one `Music` module, engine kept separable)

1. Engine: tokens, clock + nudge, `.lrc`/enhanced-lrc parser, syllable word-timing, demo track.
2. Now-playing (Mac Spotify + Apple Music), status dots + checklist, fullscreen view with 2 styles (Visual/fisheye + a plain stack).
3. Window UI like Verci's: preview carousel, tile grid, Size/Font/Aesthetics, album-colour matching, per-word icons.
4. Remaining kinetic and motion styles: Ship, Codestyle, Branches, Web, Constellation.
5. Native Design styles: Messages first, then Money, Notifications, Map.
6. Lumn: edge-glow overlay window, then audio spike -> Music Sync, then the player/artwork view.
7. Desktop overlay window (click-through, per display).
