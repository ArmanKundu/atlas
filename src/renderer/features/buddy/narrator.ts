import { clip, lessonAudio, voiceLevel } from '@/features/explainer/audio'

/**
 * The screen helper's voice. It always talks: with Atlas's on-device voice (Kokoro) when it has
 * been downloaded, and otherwise with the Mac's own built-in voice, so there is never silence
 * while Atlas waits for a download.
 */
export interface Spoken {
  /** How long the line lasts, in milliseconds (an estimate for the built-in voice). */
  ms: number
  done: Promise<void>
  stop: () => void
  /** How loud the voice is now, 0 to 1, for the mascot's mouth. */
  level: () => number
}

const WORDS_PER_SECOND = 2.7

function estimateMs(text: string): number {
  const words = text.split(/\s+/).filter(Boolean).length
  return Math.max(900, (words / WORDS_PER_SECOND) * 1000 + 300)
}

/** Speech that keeps maths readable aloud ("x^2" as "x squared"). */
export function speakable(text: string): string {
  return text
    .replace(/\$([^$]+)\$/g, '$1')
    .replace(/\^2\b/g, ' squared')
    .replace(/\^3\b/g, ' cubed')
    .replace(/\\frac\{([^}]*)\}\{([^}]*)\}/g, '$1 over $2')
    .replace(/\\times/g, ' times ')
    .replace(/\\[a-zA-Z]+/g, ' ')
    .replace(/[{}]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

let systemVoice: SpeechSynthesisVoice | null | undefined

/** A pleasant English voice the Mac already has (an enhanced one when installed). */
function pickSystemVoice(): SpeechSynthesisVoice | null {
  if (systemVoice !== undefined) return systemVoice
  const voices = window.speechSynthesis?.getVoices() ?? []
  if (!voices.length) return null
  const english = voices.filter((v) => /^en[-_]/i.test(v.lang))
  const prefer = [/premium/i, /enhanced/i, /Ava/, /Samantha/, /Karen/, /Daniel/, /Serena/]
  systemVoice =
    prefer.map((re) => english.find((v) => re.test(v.name))).find(Boolean) ??
    english.find((v) => v.localService) ??
    english[0] ??
    null
  return systemVoice
}

/** Makes the on-device voice for a line ahead of time (null when it is not available). */
export function prepare(
  text: string,
  kokoro: boolean,
  voiceId: string,
): Promise<AudioBuffer | null> {
  if (!kokoro || !text.trim()) return Promise.resolve(null)
  return clip(speakable(text), voiceId).catch(() => null)
}

export async function speak(
  text: string,
  options: { kokoro: boolean; voiceId: string; on: boolean },
): Promise<Spoken> {
  const silent = (): Spoken => {
    let timer = 0
    const done = new Promise<void>((resolve) => {
      timer = window.setTimeout(resolve, estimateMs(text))
    })
    return { ms: estimateMs(text), done, stop: () => window.clearTimeout(timer), level: () => 0 }
  }
  if (!options.on || !text.trim()) return silent()

  const buf = await prepare(text, options.kokoro, options.voiceId)
  if (buf) {
    const { ctx, meter } = lessonAudio()
    if (ctx.state === 'suspended') await ctx.resume().catch(() => undefined)
    const node = ctx.createBufferSource()
    node.buffer = buf
    node.connect(ctx.destination)
    node.connect(meter)
    const done = new Promise<void>((resolve) => {
      node.onended = () => resolve()
    })
    node.start()
    return {
      ms: buf.duration * 1000,
      done,
      stop: () => {
        try {
          node.stop()
        } catch {
          // already stopped
        }
      },
      level: voiceLevel,
    }
  }

  // The Mac's own voice.
  const synth = window.speechSynthesis
  if (!synth) return silent()
  synth.cancel()
  const utter = new SpeechSynthesisUtterance(speakable(text))
  const voice = pickSystemVoice()
  if (voice) utter.voice = voice
  utter.rate = 1.04
  let speaking = true
  const began = performance.now()
  const done = new Promise<void>((resolve) => {
    utter.onend = () => {
      speaking = false
      resolve()
    }
    utter.onerror = () => {
      speaking = false
      resolve()
    }
  })
  synth.speak(utter)
  return {
    ms: estimateMs(text),
    done,
    stop: () => {
      speaking = false
      synth.cancel()
    },
    // No level from the system voice, so the mouth moves in a talking rhythm.
    level: () => (speaking ? 0.35 + 0.3 * Math.abs(Math.sin((performance.now() - began) / 90)) : 0),
  }
}

/** Voices load lazily in Chromium; ask once early so the first line is not delayed. */
export function warmVoices(): void {
  try {
    window.speechSynthesis?.getVoices()
    window.speechSynthesis?.addEventListener?.('voiceschanged', () => {
      systemVoice = undefined
      pickSystemVoice()
    })
  } catch {
    // no speech synthesis here
  }
}
