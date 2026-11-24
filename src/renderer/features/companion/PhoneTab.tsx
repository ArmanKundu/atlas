import { useEffect, useState } from 'react'
import type { CompanionStatus } from '@shared/companion'
import { Button } from '@/design/Button'
import { Card, Row, Section } from '@/design/Page'
import { ErrorState } from '@/design/States'
import { useToast } from '@/design/Toast'
import { useAction } from '@/lib/api'
import { call } from '@/lib/ipc'

const STEPS: { title: string; body: string }[] = [
  {
    title: 'Join the same Wi-Fi',
    body: 'Your iPhone or iPad and this computer need to be on the same network.',
  },
  {
    title: 'Scan the code',
    body: 'Open the Camera app, point it at the code and tap the link that appears. Atlas opens in Safari.',
  },
  {
    title: 'Add it to your home screen',
    body: 'In Safari, tap Share, then Add to Home Screen. Atlas then opens full screen, like an app.',
  },
]

/** Settings → Phone and iPad: turn on Atlas for phones and pair one with a QR code. */
export function PhoneTab() {
  const toast = useToast()
  const [status, setStatus] = useState<CompanionStatus | null>(null)
  useEffect(() => {
    let live = true
    const load = (): void => {
      void call('companion:status').then(
        (s) => live && setStatus(s),
        () => undefined,
      )
    }
    load()
    const timer = setInterval(load, 4000)
    return () => {
      live = false
      clearInterval(timer)
    }
  }, [])
  const start = useAction(async () => setStatus(await call('companion:start')))
  const stop = useAction(async () => setStatus(await call('companion:stop')))
  const forget = useAction(async () => {
    setStatus(await call('companion:forget'))
    toast({ title: 'Phones forgotten', description: 'Scan the new code to pair a phone again.' })
  })
  const on = status?.on === true
  const error = start.error ?? stop.error ?? forget.error

  return (
    <>
      <Section
        title="Use Atlas on your phone or iPad"
        description="Open Atlas on your iPhone or iPad over your home Wi-Fi. Everything still runs on, and is saved on, this computer; nothing goes through the internet. Atlas must be open here while you use it."
      >
        <Card>
          <Row
            label="Phones and iPads"
            hint={
              on
                ? status.phones > 0
                  ? `On · ${status.phones} connected now`
                  : 'On · waiting for a phone'
                : 'Off'
            }
          >
            {on ? (
              <Button disabled={stop.pending} onClick={() => void stop.run()}>
                Turn off
              </Button>
            ) : (
              <Button
                variant="primary"
                disabled={start.pending || status === null}
                onClick={() => void start.run()}
              >
                {start.pending ? 'Turning on…' : 'Turn on'}
              </Button>
            )}
          </Row>
        </Card>
        {error ? (
          <ErrorState title="That did not work" className="mt-3">
            {error}
          </ErrorState>
        ) : null}
      </Section>

      {on && status.qr ? (
        <Section title="Pair a phone">
          <Card className="flex flex-col gap-6 p-5 sm:flex-row sm:items-start">
            <img
              src={status.qr}
              alt="QR code that opens Atlas on your phone"
              className="size-[184px] shrink-0 rounded-md bg-white p-2 ring-1 ring-line"
            />
            <ol className="min-w-0 space-y-4">
              {STEPS.map((step, i) => (
                <li key={step.title} className="flex gap-3">
                  <span className="grid size-6 shrink-0 place-items-center rounded-full bg-accent text-2xs font-semibold text-accent-fg">
                    {i + 1}
                  </span>
                  <div>
                    <div className="font-medium text-ink">{step.title}</div>
                    <div className="mt-0.5 text-ink-2">{step.body}</div>
                  </div>
                </li>
              ))}
              <li className="text-2xs text-ink-3">
                Already paired? On the phone, open{' '}
                <span className="font-mono text-ink-2 select-all">{status.url}</span>
              </li>
            </ol>
          </Card>
        </Section>
      ) : null}

      {on ? (
        <Section title="Good to know">
          <Card>
            <Row
              label="Speaking to Atlas"
              hint="Phones only allow the microphone on secure web pages, so on the phone you type, or use the keyboard's dictation button. Voice replies still play."
            />
            <Row
              label="Not on this computer's Wi-Fi?"
              hint="Atlas won't load away from home. A way to reach it from anywhere is coming."
            />
            <Row
              label="Forget paired phones"
              hint="Every phone has to scan a new code. Do this if you lose a phone."
            >
              <Button disabled={forget.pending} onClick={() => void forget.run()}>
                Forget phones
              </Button>
            </Row>
          </Card>
        </Section>
      ) : null}
    </>
  )
}
