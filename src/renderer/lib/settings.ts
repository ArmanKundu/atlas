import { useCallback, useEffect, useState } from 'react'
import { useLive } from './api'
import { call } from './ipc'

/**
 * A value kept in the profile's settings table (remembered views, revealed solutions). Reads once,
 * writes through. Use for small UI memory only; real data belongs in its own table.
 */
export function useSetting<T>(key: string, fallback: T): [T, (next: T) => void, boolean] {
  const [state, setState] = useState<{ key: string; value: T; loaded: boolean }>({
    key,
    value: fallback,
    loaded: false,
  })
  useEffect(() => {
    let cancelled = false
    void call('settings:get', { key })
      .then((value) => {
        // A change made before the first read finished wins over the stored value.
        if (!cancelled)
          setState((prev) =>
            prev.key === key && prev.loaded
              ? prev
              : { key, value: (value ?? fallback) as T, loaded: true },
          )
      })
      .catch(() => {
        if (!cancelled)
          setState((prev) =>
            prev.key === key && prev.loaded ? prev : { key, value: fallback, loaded: true },
          )
      })
    return () => {
      cancelled = true
    }
    // The fallback is a default for the first read only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  const set = useCallback(
    (next: T) => {
      setState({ key, value: next, loaded: true })
      void call('settings:set', { key, value: next }).catch(() => undefined)
    },
    [key],
  )
  const current = state.key === key ? state : { value: fallback, loaded: false }
  return [current.value, set, current.loaded]
}

/**
 * Like `useSetting`, but follows changes made in any window (the main app, a sticky, the pill),
 * because the main process announces every settings write. Use for values shown in more than
 * one window.
 */
export function useLiveSetting<T>(key: string, fallback: T): [T, (next: T) => void, boolean] {
  const live = useLive([`setting:${key}`], () => call('settings:get', { key }), [key])
  // A value just written wins until a fresh read replaces the data it was written over.
  const [local, setLocal] = useState<{ key: string; value: T; base: unknown } | null>(null)
  const set = useCallback(
    (next: T) => {
      setLocal({ key, value: next, base: live.data })
      void call('settings:set', { key, value: next }).catch(() => undefined)
    },
    [key, live.data],
  )
  const fresh = local !== null && local.key === key && local.base === live.data
  const value = fresh ? local.value : ((live.data ?? fallback) as T)
  return [value, set, !live.loading]
}
