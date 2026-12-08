import { useEffect, useRef, useState } from 'react'
import { Check, Download, Play, Volume2 } from 'lucide-react'
import { Button } from '@/design/Button'
import { Badge, Select } from '@/design/Form'
import { changed, useAction, useLive } from '@/lib/api'
import { call, subscribe } from '@/lib/ipc'
import { useSetting } from '@/lib/settings'

/** Kokoro's clearest English voices (American and British). */
const VOICES: { id: string; name: string }[] = [
  { id: 'af_heart', name: 'Heart · warm, American' },
  { id: 'af_bella', name: 'Bella · bright, American' },
  { id: 'af_nicole', name: 'Nicole · soft, American' },
  { id: 'am_michael', name: 'Michael · calm, American' },
  { id: 'am_fenrir', name: 'Fenrir · deep, American' },
  { id: 'bf_emma', name: 'Emma · clear, British' },
  { id: 'bf_isabella', name: 'Isabella · gentle, British' },
  { id: 'bm_george', name: 'George · steady, British' },
  { id: 'bm_fable', name: 'Fable · storyteller, British' },
]

const SAMPLE = 'Hi, I’m Atlas. Let’s work through this one together, one step at a time.'

/**
 * The natural voice (Kokoro, open source, about 90 MB) as a download. Until it is downloaded the
 * whiteboard and the screen helper fall back to the Mac's built-in voice, which sounds robotic.
 * Runs on this computer; nothing spoken is sent anywhere.
 */
export function VoiceModel() {
  const status = useLive(['voice'], () => call('voice:status'))
  const [voiceId, setVoiceId] = useSetting<string>('whiteboard.voiceId', 'af_heart')
  const [progress, setProgress] = useState<number | null>(null)
  const audio = useRef<HTMLAudioElement | null>(null)

  useEffect(
    () =>
      subscribe('models:progress', (p) => {
        if (p.id !== 'voice') return
        if (p.state === 'downloading' && p.total) {
          setProgress(Math.round((p.loaded / p.total) * 100))
        } else {
          setProgress(null)
          changed('voice')
        }
      }),
    [],
  )
  useEffect(() => () => audio.current?.pause(), [])

  const download = useAction(async () => {
    setProgress(0)
    await call('voice:prepare')
    setProgress(null)
    changed('voice')
  })
  const sample = useAction(async (id: string) => {
    const { wav } = await call('voice:speak', { text: SAMPLE, voice: id, speed: 1 })
    audio.current?.pause()
    const url = URL.createObjectURL(new Blob([wav], { type: 'audio/wav' }))
    const player = new Audio(url)
    audio.current = player
    player.onended = () => URL.revokeObjectURL(url)
    await player.play()
  })

  const ready = status.data === 'ready'
  const busy = progress !== null || status.data === 'downloading' || download.pending

  return (
    <section className="rounded-xl p-4 ring-1 ring-line">
      <div className="flex items-start gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-accent text-accent-fg">
          <Volume2 className="size-4" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h3 className="font-semibold text-ink">Natural voice</h3>
            {ready ? <Badge tone="success">Downloaded</Badge> : null}
          </div>
          <p className="text-ink-2">
            A human-sounding voice for whiteboard lessons and the screen helper. Without it Atlas
            uses the Mac’s built-in voice, which sounds robotic. About 90 MB, runs on this computer,
            works offline.
          </p>
        </div>
      </div>
      <div className="relative mt-3 flex items-center gap-2 overflow-hidden rounded-lg bg-sunken px-3 py-2.5">
        {progress !== null ? (
          <span
            className="absolute inset-y-0 left-0 bg-blue-soft transition-[width]"
            style={{ width: `${progress}%` }}
            aria-hidden
          />
        ) : null}
        <div className="relative min-w-0 flex-1">
          {ready ? (
            <Select
              aria-label="Voice"
              value={voiceId}
              onChange={(e) => setVoiceId(e.target.value)}
              className="max-w-[260px]"
            >
              {VOICES.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                </option>
              ))}
            </Select>
          ) : (
            <p className="text-2xs text-ink-3">
              {busy
                ? `Downloading… ${progress ?? 0}%`
                : status.data === 'error'
                  ? 'The download didn’t finish. Check the internet and try again.'
                  : 'Not downloaded yet'}
            </p>
          )}
        </div>
        <div className="relative flex items-center gap-1">
          {ready ? (
            <>
              <Button
                size="sm"
                variant="ghost"
                icon={<Play className="size-3.5" aria-hidden />}
                disabled={sample.pending}
                onClick={() => void sample.run(voiceId)}
              >
                {sample.pending ? 'Speaking…' : 'Play sample'}
              </Button>
              <span className="flex items-center gap-1 px-1 text-2xs font-medium text-success">
                <Check className="size-3.5" aria-hidden /> Ready
              </span>
            </>
          ) : (
            <Button
              size="sm"
              variant="primary"
              icon={<Download className="size-3.5" aria-hidden />}
              disabled={busy}
              onClick={() => void download.run()}
            >
              Download
            </Button>
          )}
        </div>
      </div>
      {download.error || sample.error ? (
        <p className="mt-2 text-danger">{download.error ?? sample.error}</p>
      ) : null}
    </section>
  )
}
