/**
 * The sync replays requests recorded while the student browsed Compass. Some bodies need
 * refreshing first: a calendar request carries the dates of the day it was recorded, and list
 * requests carry the page size the Compass page happened to ask for.
 */

const DAY = 86_400_000
const ymd = (ms: number): string => new Date(ms).toISOString().slice(0, 10)

/** Weeks of calendar to ask for: one back (for the daily review), eight ahead. */
export const CALENDAR_BACK_DAYS = 7
export const CALENDAR_AHEAD_DAYS = 56

export function refreshBody(path: string, body: string | null, now: number): string | null {
  if (!body) return body
  let parsed: Record<string, unknown>
  try {
    const value: unknown = JSON.parse(body)
    if (!value || typeof value !== 'object' || Array.isArray(value)) return body
    parsed = value as Record<string, unknown>
  } catch {
    return body
  }
  const isDate = (v: unknown): boolean => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v)
  if (isDate(parsed['startDate']) && isDate(parsed['endDate'])) {
    parsed['startDate'] = ymd(now - CALENDAR_BACK_DAYS * DAY)
    parsed['endDate'] = ymd(now + CALENDAR_AHEAD_DAYS * DAY)
    if (typeof parsed['limit'] === 'number') parsed['limit'] = Math.max(parsed['limit'], 2000)
  }
  // Every learning task, not the first page of them.
  if (/learningtasks/i.test(path) && typeof parsed['limit'] === 'number') {
    parsed['limit'] = Math.max(parsed['limit'], 2000)
    parsed['page'] = 1
    parsed['start'] = 0
  }
  return JSON.stringify(parsed)
}
