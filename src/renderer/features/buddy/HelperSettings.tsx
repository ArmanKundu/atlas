import { useEffect, useState } from 'react'
import { BUDDY_SHORTCUTS, shortcutLabel, type BuddyShortcut } from '@shared/buddy'
import { Button } from '@/design/Button'
import { Kbd } from '@/design/Kbd'
import { Card, Row, Section } from '@/design/Page'
import { Segmented } from '@/design/Segmented'
import { ErrorState } from '@/design/States'
import { useAppState } from '@/lib/app-state'
import { call } from '@/lib/ipc'
import { useSetting } from '@/lib/settings'

const WHAT: Record<BuddyShortcut, string> = {
  ask: 'Look at my screen and ask',
  voice: 'Look at my screen and ask out loud',
  select: 'Pick part of the screen (like Google Lens)',
  explain: 'Explain my screen straight away',
}

const ON_OFF = [
  { value: 'on', label: 'On' },
  { value: 'off', label: 'Off' },
] as const

/** Settings → Screen helper: turn it on, see its shortcuts, start with the computer, try it. */
export function HelperSettings() {
  const { prefs, setPrefs } = useAppState()
  const [voice, setVoice] = useSetting('whiteboard.voice', true)
  const [depth, setDepth] = useSetting<'quick' | 'deep'>('helper.depth', 'deep')
  const [error, setError] = useState<string | null>(null)
  const [failed, setFailed] = useState<string[]>([])
  const mac = window.atlas?.platform === 'darwin'

  useEffect(() => {
    if (!prefs.buddyEnabled) return
    void call('buddy:shortcuts')
      .then((s) => setFailed(s.failed))
      .catch(() => undefined)
  }, [prefs.buddyEnabled])

  const change = (patch: Parameters<typeof setPrefs>[0]): void => {
    setError(null)
    setPrefs(patch).catch(() => setError('That setting was not saved. Try again.'))
  }

  return (
    <>
      <Section title="Screen helper">
        <p className="mb-3 text-ink-2">
          Atlas sits in the menu bar and helps with whatever is on your screen: a question in Google
          Classroom, a video, a PDF or a website. It points at things, draws on your screen, works
          it out on a board or builds a 3D model, and talks you through it. It only looks when you
          press a shortcut or the menu bar icon.
        </p>
        <Card>
          <Row label="Menu bar helper" hint="The icon in the menu bar and the shortcuts below.">
            <Segmented
              label="Menu bar helper"
              value={prefs.buddyEnabled ? 'on' : 'off'}
              onChange={(v) => change({ buddyEnabled: v === 'on' })}
              options={[...ON_OFF]}
            />
          </Row>
          <Row
            label="Talk me through it"
            hint="Read explanations aloud with Atlas's on-device voice."
          >
            <Segmented
              label="Talk me through it"
              value={voice ? 'on' : 'off'}
              onChange={(v) => setVoice(v === 'on')}
              options={[...ON_OFF]}
            />
          </Row>
          <Row
            label="Answers"
            hint="Quick comes back in seconds with a short answer. In depth works it out step by step with diagrams and 3D models, and takes longer."
          >
            <Segmented
              label="Answers"
              value={depth}
              onChange={(v) => setDepth(v)}
              options={[
                { value: 'quick', label: 'Quick' },
                { value: 'deep', label: 'In depth' },
              ]}
            />
          </Row>
          <Row label="Open at login" hint="Start Atlas quietly in the menu bar when you log in.">
            <Segmented
              label="Open at login"
              value={prefs.openAtLogin ? 'on' : 'off'}
              onChange={(v) => change({ openAtLogin: v === 'on' })}
              options={[...ON_OFF]}
            />
          </Row>
          <Row label="Try it" hint="Opens the helper on this screen.">
            <Button
              disabled={!prefs.buddyEnabled}
              onClick={() => void call('buddy:try', { mode: 'ask' })}
            >
              Open the helper
            </Button>
          </Row>
        </Card>
        {error ? (
          <ErrorState title="Not saved" className="mt-3">
            {error}
          </ErrorState>
        ) : null}
      </Section>
      <Section title="Shortcuts">
        <Card>
          {(Object.keys(BUDDY_SHORTCUTS) as BuddyShortcut[]).map((key) => {
            const accel = BUDDY_SHORTCUTS[key]
            const taken = failed.includes(accel)
            return (
              <Row
                key={key}
                label={WHAT[key]}
                hint={
                  taken
                    ? 'Another app already uses this shortcut, so use the menu bar icon instead.'
                    : undefined
                }
              >
                <Kbd>{shortcutLabel(accel, mac)}</Kbd>
              </Row>
            )
          })}
          <Row label="Close the helper">
            <Kbd>Esc</Kbd>
          </Row>
        </Card>
      </Section>
      {mac ? (
        <Section title="Permissions">
          <Card>
            <Row
              label="Screen Recording"
              hint="macOS asks once. Turn on Atlas under Privacy & Security → Screen & System Audio Recording, then reopen Atlas."
            >
              <Button onClick={() => void call('buddy:openPermission')}>
                Open System Settings
              </Button>
            </Row>
          </Card>
        </Section>
      ) : null}
    </>
  )
}
