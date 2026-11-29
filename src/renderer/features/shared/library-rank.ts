import type { SharedCard } from '@shared/community'
import { KIND_LABEL } from './kinds'

/** Picks and lists shared items for the library's AI helpers (LibraryAI.tsx). */

const WORD = /[a-z0-9]{3,}/g
const STOP = new Set(
  'the and for with that this what how why are was were from into about which when does can you your'.split(
    ' ',
  ),
)

function words(text: string): string[] {
  return (text.toLowerCase().match(WORD) ?? []).filter((w) => !STOP.has(w))
}

/** The items that best match a question, by shared words in their title, subject and summary. */
export function rankFor(question: string, items: SharedCard[], max = 12): SharedCard[] {
  const asked = new Set(words(question))
  if (asked.size === 0) return items.slice(0, max)
  return items
    .map((item) => {
      const title = words(`${item.title} ${item.subject} ${item.tags.join(' ')}`)
      const body = words(`${item.description} ${item.aiSummary}`)
      const score =
        title.filter((w) => asked.has(w)).length * 3 + body.filter((w) => asked.has(w)).length
      return { item, score }
    })
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score || b.item.ups - a.item.ups)
    .slice(0, max)
    .map((r) => r.item)
}

/** A numbered list the AI can cite: [1] Title (subject · kind · author), then a short summary. */
export function numbered(items: SharedCard[]): string {
  return items
    .map((item, i) => {
      const about = (item.description || item.aiSummary).replace(/\s+/g, ' ').trim().slice(0, 500)
      const meta = [item.subject, KIND_LABEL[item.kind], item.author].filter(Boolean).join(' · ')
      return `[${i + 1}] ${item.title} (${meta})${about ? `\n${about}` : ''}`
    })
    .join('\n\n')
}
