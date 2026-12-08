import { useCallback, useEffect, useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { shortcutLabel } from '@shared/buddy'
import {
  DEFAULT_REMINDER_TIMES,
  acceleratorFrom,
  type CaptureTag,
  type ReminderTimes,
} from '@shared/captures'
import { Button, IconButton } from '@/design/Button'
import { Input } from '@/design/Form'
import { Card, Row, Section } from '@/design/Page'
import { Segmented } from '@/design/Segmented'
import { useAppState } from '@/lib/app-state'
import { call } from '@/lib/ipc'
import { useLiveSetting } from '@/lib/settings'
import { DEFAULT_AUTO_PLANNER, DEFAULT_LOOK, useAutoPlanner, useLook, useTags } from './capture-api'
import { TagChip, Toggle } from './ui'

const DEFAULT_SHORTCUT = 'Control+Alt+N'

type Status = Awaited<ReturnType<typeof statusCall>>
const statusCall = (): Promise<{
  shortcut: string
  registered: boolean
  openStickies: string[]
  pill: boolean
}> => call('capture:status')

/** Settings → Capture: the shortcut, tags, reminders, how stickies look, and the timer pill. */
export function CaptureSettings() {
  const { prefs, setPrefs } = useAppState()
  const [tags, setTags] = useTags()
  const [autoPlanner, setAutoPlanner] = useAutoPlanner()
  const [look, setLook] = useLook()
  const [remind, setRemind] = useLiveSetting<boolean>('capture.remind', true)
  const [times, setTimes] = useLiveSetting<ReminderTimes>(
    'capture.remindTimes',
    DEFAULT_REMINDER_TIMES,
  )
  const [digest, setDigest] = useLiveSetting<boolean>('capture.digest', false)
  const [status, setStatus] = useState<Status | null>(null)
  const [recording, setRecording] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const mac = window.atlas?.platform === 'darwin'

  const refresh = useCallback(() => {
    void statusCall()
      .then(setStatus)
      .catch(() => undefined)
  }, [])
  useEffect(refresh, [refresh])

  // Recording: the next key combination becomes the shortcut.
  useEffect(() => {
    if (!recording) return
    const onKey = (e: KeyboardEvent): void => {
      e.preventDefault()
      e.stopPropagation()
      if (e.key === 'Escape') {
        setRecording(false)
        return
      }
      const accelerator = acceleratorFrom(e, mac)
      if (!accelerator) {
        setMessage('Use at least one of Ctrl, Alt, Shift or ⌘ with a key.')
        return
      }
      setRecording(false)
      void call('capture:setShortcut', { accelerator })
        .then(({ registered }) => {
          setMessage(
            registered
              ? null
              : `${shortcutLabel(accelerator, mac)} is used by another app, so the old shortcut stays.`,
          )
          refresh()
        })
        .catch(() => setMessage('That shortcut was not saved. Try again.'))
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [recording, mac, refresh])

  const toggleSticky = (tag: string, open: boolean): void => {
    void call('capture:sticky', { tag, open }).then(() => setTimeout(refresh, 250))
  }
  const editTag = (id: string, patch: Partial<CaptureTag>): void =>
    setTags(tags.map((t) => (t.id === id ? { ...t, ...patch } : t)))
  const addTag = (): void => {
    const base = 'tag'
    let n = tags.length + 1
    while (tags.some((t) => t.id === `${base}${n}`)) n++
    setTags([...tags, { id: `${base}${n}`, label: `Tag ${n}`, colour: '#34a98f' }])
  }

  return (
    <>
      <Section
        title="Quick capture"
        description="Press a key anywhere, even with Atlas closed, type a rough note and press Return. Atlas sorts it into a card, reads the date, and can put it on your planner."
      >
        <Card>
          <Row
            label="Shortcut"
            hint={
              status && !status.registered
                ? 'Another app already uses this key. Pick a different one.'
                : 'Opens the capture card over whatever you are doing.'
            }
          >
            <div className="flex items-center gap-2">
              <kbd className="flex h-8 min-w-24 items-center justify-center rounded-md bg-sunken px-3 font-mono text-ui">
                {recording
                  ? 'Press keys…'
                  : shortcutLabel(status?.shortcut ?? DEFAULT_SHORTCUT, mac)}
              </kbd>
              <Button onClick={() => setRecording((r) => !r)}>
                {recording ? 'Cancel' : 'Change'}
              </Button>
              {status && status.shortcut !== DEFAULT_SHORTCUT ? (
                <Button
                  variant="ghost"
                  onClick={() =>
                    void call('capture:setShortcut', { accelerator: DEFAULT_SHORTCUT }).then(
                      refresh,
                    )
                  }
                >
                  Reset
                </Button>
              ) : null}
            </div>
          </Row>
          {message ? (
            <p className="border-b border-line px-4 py-2 text-2xs text-danger">{message}</p>
          ) : null}
          <Row
            label="Keep working with Atlas closed"
            hint="Start Atlas with your computer, quietly in the menu bar, so the shortcut, stickies and reminders are always there."
          >
            <Toggle
              label="Start with my computer"
              checked={prefs.openAtLogin}
              onChange={(next) => void setPrefs({ openAtLogin: next })}
            />
          </Row>
        </Card>
      </Section>

      <Section
        title="Tags"
        description="Atlas sorts every note into one of these. Rename them, recolour them or add your own. 'On planner' means dated cards of that tag go on the planner by themselves (you can always switch one off)."
      >
        <Card>
          {tags.map((tag) => (
            <div
              key={tag.id}
              className="flex items-center gap-3 border-b border-line px-4 py-2.5 last:border-b-0"
            >
              <input
                type="color"
                aria-label={`Colour of ${tag.label}`}
                value={tag.colour}
                onChange={(e) => editTag(tag.id, { colour: e.target.value })}
                className="size-7 cursor-pointer rounded-full border-0 bg-transparent p-0"
              />
              <Input
                aria-label={`Name of ${tag.label}`}
                value={tag.label}
                maxLength={30}
                onChange={(e) => editTag(tag.id, { label: e.target.value })}
                className="max-w-52"
              />
              <TagChip tag={tag} />
              <span className="ml-auto flex items-center gap-2 text-ink-2">
                On planner
                <Toggle
                  label={`Put dated ${tag.label} cards on the planner`}
                  checked={autoPlanner.includes(tag.id)}
                  onChange={(on) =>
                    setAutoPlanner(
                      on ? [...autoPlanner, tag.id] : autoPlanner.filter((id) => id !== tag.id),
                    )
                  }
                />
              </span>
              {tag.id !== 'other' && tags.length > 1 ? (
                <IconButton
                  label={`Delete ${tag.label}`}
                  size="sm"
                  onClick={() => {
                    setTags(tags.filter((t) => t.id !== tag.id))
                    setAutoPlanner(autoPlanner.filter((id) => id !== tag.id))
                  }}
                >
                  <Trash2 className="size-3.5" aria-hidden />
                </IconButton>
              ) : (
                <span className="size-7" />
              )}
            </div>
          ))}
          <div className="flex gap-2 px-4 py-2.5">
            <Button
              icon={<Plus className="size-3.5" aria-hidden />}
              onClick={addTag}
              disabled={tags.length >= 12}
            >
              Add a tag
            </Button>
            <Button
              variant="ghost"
              onClick={() => setAutoPlanner(DEFAULT_AUTO_PLANNER)}
              title="Homework, exams and tuition"
            >
              Reset planner defaults
            </Button>
          </div>
        </Card>
      </Section>

      <Section
        title="Reminders"
        description="Atlas never schedules your study for you. It only reminds you what is due."
      >
        <Card>
          <Row
            label="Remind me about due cards"
            hint="A notification the evening before and the morning it is due."
          >
            <Toggle label="Reminders" checked={remind} onChange={setRemind} />
          </Row>
          <Row label="Evening before">
            <Input
              type="time"
              aria-label="Evening reminder time"
              value={times.evening}
              disabled={!remind}
              onChange={(e) => e.target.value && setTimes({ ...times, evening: e.target.value })}
              className="w-28"
            />
          </Row>
          <Row label="Morning of">
            <Input
              type="time"
              aria-label="Morning reminder time"
              value={times.morning}
              disabled={!remind}
              onChange={(e) => e.target.value && setTimes({ ...times, morning: e.target.value })}
              className="w-28"
            />
          </Row>
          <Row
            label="Morning summary"
            hint="One line each morning: what is overdue, due today and due tomorrow."
          >
            <Toggle
              label="Morning summary"
              checked={digest}
              disabled={!remind}
              onChange={setDigest}
            />
          </Row>
        </Card>
      </Section>

      <Section
        title="Stickies"
        description="Small frosted notes you keep on your screen, one for each tag."
      >
        <Card>
          {tags.map((tag) => (
            <Row key={tag.id} label={<TagChip tag={tag} />}>
              <Button onClick={() => toggleSticky(tag.id, !status?.openStickies.includes(tag.id))}>
                {status?.openStickies.includes(tag.id) ? 'Close' : 'Open'}
              </Button>
            </Row>
          ))}
          <Row
            label="Stay above other windows"
            hint="Off makes a sticky behave like an ordinary window. Applies to stickies opened from now on."
          >
            <Toggle
              label="Stay above other windows"
              checked={look.float}
              onChange={(float) => setLook({ ...look, float })}
            />
          </Row>
          <Row label="Tint with the tag's colour">
            <Toggle
              label="Tint with the tag colour"
              checked={look.tinted}
              onChange={(tinted) => setLook({ ...look, tinted })}
            />
          </Row>
          <Row
            label="Glass"
            hint="How clear the stickies and the capture card are. Right is more solid."
          >
            <input
              type="range"
              min={0}
              max={100}
              aria-label="Glass strength"
              value={look.glass}
              onChange={(e) => setLook({ ...look, glass: Number(e.target.value) })}
              className="w-40 accent-[var(--atlas-accent)]"
            />
          </Row>
          <Row label="Font">
            <Segmented
              label="Font"
              value={look.font}
              onChange={(font) => setLook({ ...look, font })}
              options={[
                { value: 'sans', label: 'Clean' },
                { value: 'serif', label: 'Serif' },
                { value: 'mono', label: 'Mono' },
                { value: 'hand', label: 'Handwritten' },
              ]}
            />
          </Row>
          <Row label="Text size">
            <Segmented
              label="Text size"
              value={look.size}
              onChange={(size) => setLook({ ...look, size })}
              options={[
                { value: 's', label: 'Small' },
                { value: 'm', label: 'Medium' },
                { value: 'l', label: 'Large' },
              ]}
            />
          </Row>
          <div className="px-4 py-2.5">
            <Button variant="ghost" onClick={() => setLook(DEFAULT_LOOK)}>
              Reset the look
            </Button>
          </div>
        </Card>
      </Section>

      <Section
        title="Timer pill"
        description="The study timer as a small pill over your other apps."
      >
        <Card>
          <Row
            label="Show the timer pill"
            hint="Drag it anywhere. It also lives in the menu bar menu."
          >
            <Toggle
              label="Show the timer pill"
              checked={status?.pill ?? false}
              onChange={(open) =>
                void call('pill:set', { open }).then(() => setTimeout(refresh, 250))
              }
            />
          </Row>
        </Card>
      </Section>
    </>
  )
}
