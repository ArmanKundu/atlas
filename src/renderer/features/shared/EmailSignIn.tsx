import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import {
  ArrowRight,
  AtSign,
  Check,
  Eye,
  EyeOff,
  Hourglass,
  Lock,
  Mail,
  RefreshCw,
  X,
} from 'lucide-react'
import {
  SPACE_COLORS,
  USERNAME_PATTERN,
  type CommunityStatus,
  type SpaceColor,
} from '@shared/community'
import { Button } from '@/design/Button'
import { Field, Input } from '@/design/Form'
import { Segmented } from '@/design/Segmented'
import { changed, useAction, useLive } from '@/lib/api'
import { cn } from '@/lib/cn'
import { call } from '@/lib/ipc'
import { Avatar } from './SpaceBits'
import { tint } from './spaceStyle'

function suggestUsername(name: string): string {
  return name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 20)
}

/**
 * Sign in to the shared library with email and password, then pick a name and @username so
 * friends can find you. Used in onboarding, on the Shared page and in Settings.
 */
export function EmailSignIn({ status, onDone }: { status: CommunityStatus; onDone?: () => void }) {
  if (status.signedIn && status.access !== null && status.access !== 'approved')
    return <Waitlisted status={status} />
  if (status.signedIn && !status.profile) return <ProfileSetup status={status} onDone={onDone} />
  if (status.signedIn && status.profile) {
    return (
      <div className="flex flex-col gap-2">
        <div className="flex items-center gap-3 rounded-xl bg-success-soft px-4 py-3">
          <Avatar profile={status.profile} size={34} />
          <div className="min-w-0 flex-1">
            <p className="font-medium text-ink">{status.profile.displayName}</p>
            <p className="truncate text-2xs text-ink-2">
              @{status.profile.username} · {status.email}
            </p>
          </div>
          <Check className="size-4 text-success" aria-hidden />
        </div>
        <ChangePassword />
      </div>
    )
  }
  return <PasswordSignIn />
}

/**
 * Atlas keeps a small number of places so it stays among friends. When they are all taken,
 * signing in puts you on the waitlist until the admin lets you in.
 */
function Waitlisted({ status }: { status: CommunityStatus }) {
  const recheck = useAction(async () => {
    await call('shared:recheckAccess')
    changed('shared', 'shared-status')
  })
  const leave = useAction(async () => {
    await call('shared:signOut')
    changed('shared', 'shared-status')
  })
  const again = recheck.run
  useEffect(() => {
    const timer = window.setInterval(() => void again(), 30_000)
    return () => window.clearInterval(timer)
  }, [again])
  return (
    <div className="flex flex-col items-center gap-3 py-2 text-center">
      <motion.div
        className="grid size-12 place-items-center rounded-full bg-warn-soft text-warn"
        animate={{ rotate: [0, 180, 180, 360] }}
        transition={{ duration: 3, repeat: Infinity, times: [0, 0.3, 0.7, 1], ease: 'easeInOut' }}
      >
        <Hourglass className="size-5" aria-hidden />
      </motion.div>
      <div>
        <p className="font-semibold text-ink">
          {status.access === 'removed' ? 'Your access was removed' : 'You are on the waitlist'}
        </p>
        <p className="mt-1 max-w-[38ch] text-ink-2">
          {status.access === 'removed'
            ? 'The Atlas admin took this account out of the shared library. Everything on this computer is still yours. If the admin lets you back in, this screen updates by itself.'
            : `Atlas is at capacity: ${status.used} of ${status.capacity} places are taken. The admin will let you in when a place opens, and this screen updates by itself.`}
        </p>
      </div>
      <p className="rounded-full bg-sunken px-3 py-1 text-2xs text-ink-2">{status.email}</p>
      <div className="flex gap-1">
        <Button
          size="sm"
          variant="secondary"
          disabled={recheck.pending}
          icon={
            <RefreshCw className={cn('size-3.5', recheck.pending && 'animate-spin')} aria-hidden />
          }
          onClick={() => void recheck.run()}
        >
          Check again
        </Button>
        <Button size="sm" variant="ghost" disabled={leave.pending} onClick={() => void leave.run()}>
          Use another email
        </Button>
      </div>
    </div>
  )
}

type Mode = 'signin' | 'create'

/** Email and password. No emails are sent; a forgotten password is reset by the admin. */
function PasswordSignIn() {
  const capacity = useLive(['shared-status'], () => call('shared:capacity').catch(() => null))
  const full = !!capacity.data && capacity.data.used >= capacity.data.capacity
  const [mode, setMode] = useState<Mode>('create')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [show, setShow] = useState(false)
  const submit = useAction(async () => {
    await call('shared:signIn', {
      email: email.trim().toLowerCase(),
      password,
      create: mode === 'create',
    })
    changed('shared', 'shared-status')
  })
  const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
  const ok = validEmail && password.length >= 8
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault()
        if (ok) void submit.run()
      }}
    >
      <Segmented
        label="Account"
        value={mode}
        onChange={(m) => {
          setMode(m)
          submit.clear()
        }}
        options={[
          { value: 'create', label: 'New account' },
          { value: 'signin', label: 'I have an account' },
        ]}
        className="self-start"
      />
      {full && mode === 'create' ? (
        <div className="flex items-start gap-2.5 rounded-lg bg-warn-soft px-3 py-2.5 text-2xs text-ink-2">
          <Hourglass className="mt-0.5 size-3.5 shrink-0 text-warn" aria-hidden />
          <span>
            <span className="font-medium text-ink">Atlas is at capacity.</span> All{' '}
            {capacity.data?.capacity} places are taken. Make an account to join the waitlist, and
            you will be let in when a place opens.
          </span>
        </div>
      ) : null}
      <Field label="Email">
        <label className="flex h-9 items-center gap-2 rounded-md bg-surface px-2.5 ring-1 ring-line-strong ring-inset focus-within:ring-2 focus-within:ring-focus">
          <Mail className="size-4 text-ink-3" aria-hidden />
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            autoComplete="email"
            className="min-w-0 flex-1 bg-transparent text-ink outline-none placeholder:text-ink-3"
          />
        </label>
      </Field>
      <Field
        label="Password"
        hint={
          mode === 'create'
            ? 'At least 8 characters. Atlas sends no emails, so keep it somewhere safe.'
            : 'Forgot it? Ask the Atlas admin to reset it for you.'
        }
      >
        <label className="flex h-9 items-center gap-2 rounded-md bg-surface px-2.5 ring-1 ring-line-strong ring-inset focus-within:ring-2 focus-within:ring-focus">
          <Lock className="size-4 text-ink-3" aria-hidden />
          <input
            type={show ? 'text' : 'password'}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={mode === 'create' ? 'Make a password' : 'Your password'}
            autoComplete={mode === 'create' ? 'new-password' : 'current-password'}
            className="min-w-0 flex-1 bg-transparent text-ink outline-none placeholder:text-ink-3"
          />
          <button
            type="button"
            onClick={() => setShow((v) => !v)}
            aria-label={show ? 'Hide password' : 'Show password'}
            className="text-ink-3 hover:text-ink"
          >
            {show ? (
              <EyeOff className="size-4" aria-hidden />
            ) : (
              <Eye className="size-4" aria-hidden />
            )}
          </button>
        </label>
      </Field>
      {submit.error ? <p className="text-2xs text-danger">{submit.error}</p> : null}
      <Button
        type="submit"
        variant="primary"
        className="h-9 self-end"
        disabled={!ok || submit.pending}
        trailingIcon={<ArrowRight className="size-3.5" aria-hidden />}
      >
        {submit.pending
          ? mode === 'create'
            ? 'Making your account…'
            : 'Signing in…'
          : mode === 'create'
            ? full
              ? 'Join waitlist'
              : 'Make account'
            : 'Sign in'}
      </Button>
    </form>
  )
}

/** Set or change the password, for people who signed in before passwords existed too. */
function ChangePassword() {
  const [open, setOpen] = useState(false)
  const [password, setPassword] = useState('')
  const [done, setDone] = useState(false)
  const save = useAction(async () => {
    await call('shared:setPassword', { password })
    setPassword('')
    setOpen(false)
    setDone(true)
  })
  if (!open)
    return (
      <div className="flex flex-wrap items-center gap-3 rounded-xl px-4 py-3 ring-1 ring-line ring-inset">
        <Lock className="size-4 shrink-0 text-ink-3" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="font-medium text-ink">Password</p>
          <p className="text-2xs text-ink-3">
            {done
              ? 'Saved. Use it with your email to sign in on any computer.'
              : 'Use it with your email to sign in. Forgot it? The Atlas admin can reset it.'}
          </p>
        </div>
        <Button size="sm" onClick={() => setOpen(true)}>
          {done ? 'Change password' : 'Set or change password'}
        </Button>
      </div>
    )
  return (
    <form
      className="flex items-start gap-2 rounded-xl px-4 py-3 ring-1 ring-line ring-inset"
      onSubmit={(e) => {
        e.preventDefault()
        if (password.length >= 8) void save.run()
      }}
    >
      <div className="flex-1">
        <Input
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="New password (8+ characters)"
          autoComplete="new-password"
          autoFocus
        />
        {save.error ? <p className="mt-1 text-2xs text-danger">{save.error}</p> : null}
      </div>
      <Button
        type="submit"
        size="sm"
        variant="primary"
        disabled={password.length < 8 || save.pending}
      >
        {save.pending ? 'Saving…' : 'Save'}
      </Button>
      <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>
        Cancel
      </Button>
    </form>
  )
}

function ProfileSetup({ status, onDone }: { status: CommunityStatus; onDone?: () => void }) {
  const [name, setName] = useState('')
  const [username, setUsername] = useState('')
  const [touched, setTouched] = useState(false)
  const [color, setColor] = useState<SpaceColor>('blue')
  const handle = touched ? username : suggestUsername(name)
  const valid = USERNAME_PATTERN.test(handle)
  const free = useLive(
    [],
    () =>
      valid
        ? call('shared:usernameFree', { username: handle })
        : Promise.resolve<boolean | null>(null),
    [handle, valid],
  )
  const save = useAction(async () => {
    await call('shared:saveProfile', {
      displayName: name.trim(),
      username: handle,
      avatarColor: color,
    })
    changed('shared')
    onDone?.()
  })
  const ok = name.trim().length > 0 && valid && free.data === true

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault()
        if (ok) void save.run()
      }}
    >
      <p className="text-ink-2">
        Signed in as <span className="font-medium text-ink">{status.email}</span>. How should
        friends find you?
      </p>
      <div className="flex items-start gap-4">
        <Avatar profile={{ displayName: name || '?', avatarColor: color }} size={52} />
        <div className="grid flex-1 grid-cols-2 gap-3">
          <Field label="Your name">
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={60}
              placeholder="Alex Chen"
              autoFocus
            />
          </Field>
          <Field
            label="Username"
            error={
              handle && !valid
                ? '3 to 24 letters, numbers or _'
                : free.data === false
                  ? 'That one is taken'
                  : null
            }
            hint={free.data === true ? 'Available' : 'Friends can search for this'}
          >
            <label className="flex h-8 items-center gap-1.5 rounded-md bg-surface px-2.5 ring-1 ring-line-strong ring-inset focus-within:ring-2 focus-within:ring-focus">
              <AtSign className="size-3.5 text-ink-3" aria-hidden />
              <input
                value={handle}
                onChange={(e) => {
                  setTouched(true)
                  setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))
                }}
                maxLength={24}
                placeholder="alex_chen"
                className="min-w-0 flex-1 bg-transparent text-ink outline-none placeholder:text-ink-3"
              />
              {free.data === true ? (
                <Check className="size-3.5 text-success" aria-hidden />
              ) : free.data === false ? (
                <X className="size-3.5 text-danger" aria-hidden />
              ) : null}
            </label>
          </Field>
        </div>
      </div>
      <div>
        <p className="mb-2 font-medium text-ink">Colour</p>
        <div className="flex gap-2">
          {SPACE_COLORS.map((c) => (
            <button
              key={c}
              type="button"
              aria-label={c}
              aria-pressed={color === c}
              onClick={() => setColor(c)}
              className={cn(
                'size-7 rounded-full ring-2 ring-transparent ring-offset-2 ring-offset-surface',
                color === c && 'ring-ink',
              )}
              style={{ background: tint(c)[1] }}
            />
          ))}
        </div>
      </div>
      {save.error ? <p className="text-danger">{save.error}</p> : null}
      <div className="flex justify-end">
        <Button type="submit" variant="primary" disabled={!ok || save.pending}>
          {save.pending ? 'Saving…' : 'Save profile'}
        </Button>
      </div>
    </form>
  )
}
