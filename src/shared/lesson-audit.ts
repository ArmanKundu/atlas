import {
  compileFormula,
  jsonPart,
  unknownDirectionIds,
  type Lesson,
  type LessonItem,
} from './lesson'
import { overlap, textWidth, type Box } from './label-layout'

/**
 * Looks over a finished lesson the way a careful teacher would before showing it: boxes on top of
 * each other, words that do not fit their box, things drawn off the board, formulas that cannot be
 * drawn. Each problem names the scene and the items so the AI can fix just those.
 * Measurements match the board: 1600 × 900, a 700 px diagram beside the working, 1280 px alone.
 */
export function auditLesson(lesson: Lesson): string[] {
  const issues: string[] = []
  let shown: { item: LessonItem; scene: number }[] = []
  let graph = false
  let split = false

  lesson.scenes.forEach((scene, i) => {
    const n = i + 1
    if (scene.clear || i === 0) {
      shown = []
      // Work out the layout for this stretch the way the board does.
      const stretch = lesson.scenes.slice(i)
      const end = stretch.findIndex((s, k) => k > 0 && s.clear)
      const part = end > 0 ? stretch.slice(0, end) : stretch
      split =
        part.some((s) => s.items.some((it) => it.t === 'text' || it.t === 'math')) &&
        part.some((s) => s.graph || s.items.some((it) => it.t !== 'text' && it.t !== 'math'))
    }
    if (scene.graph) graph = true
    for (const item of scene.items) {
      if (item.t === 'remove') shown = shown.filter((s) => s.item.id !== item.id)
      else if (item.t !== 'focus') shown.push({ item, scene: n })
      if (item.t === 'curve' && !compileFormula(item.fn))
        issues.push(
          `Scene ${n}: the curve "${item.fn}" cannot be drawn; write it as a plain formula in x.`,
        )
    }
    if (graph) return

    // Without a graph, diagram coordinates are a 0–100 square.
    const unit = (split ? 700 : 1280) / 100
    const boxes: { name: string; box: Box; scene: number }[] = []
    for (const { item, scene: from } of shown) {
      // Items from earlier scenes still count for overlaps, but are only reported once.
      if (item.t === 'box') {
        const box = {
          x: (item.at[0] - item.w / 2) * unit,
          y: (item.at[1] - item.h / 2) * unit,
          w: item.w * unit,
          h: item.h * unit,
        }
        const lines = Math.max(1, Math.floor((box.h - 16) / 32))
        if (textWidth(item.text, 26) > (box.w - 20) * lines)
          issues.push(
            `Scene ${from}: the words "${item.text}" do not fit their box; make the box wider or taller, or use fewer words.`,
          )
        boxes.push({ name: `box "${item.text}"`, box, scene: from })
      } else if (item.t === 'icon' || item.t === 'atom') {
        const s = item.size * unit
        boxes.push({
          name: item.t === 'icon' ? `icon "${item.label || item.name}"` : `atom ${item.symbol}`,
          box: { x: item.at[0] * unit - s / 2, y: item.at[1] * unit - s / 2, w: s, h: s },
          scene: from,
        })
      } else if (item.t === 'label' && item.text) {
        const w = textWidth(item.text, 28 * item.size)
        boxes.push({
          name: `label "${item.text}"`,
          box: { x: item.at[0] * unit - w / 2, y: item.at[1] * unit - 18, w, h: 36 },
          scene: from,
        })
      }
      const at = 'at' in item ? item.at : null
      if (at && (at[0] < -2 || at[0] > 102 || at[1] < -2 || at[1] > 102) && from === n)
        issues.push(
          `Scene ${n}: an item at (${at[0]}, ${at[1]}) is off the board; keep x and y between 0 and 100.`,
        )
    }
    for (let a = 0; a < boxes.length; a++) {
      for (let b = a + 1; b < boxes.length; b++) {
        const A = boxes[a]
        const B = boxes[b]
        if (!A || !B || (A.scene !== n && B.scene !== n)) continue
        const area = overlap(A.box, B.box)
        const smaller = Math.min(A.box.w * A.box.h, B.box.w * B.box.h)
        if (smaller > 0 && area / smaller > 0.08)
          issues.push(`Scene ${n}: ${A.name} overlaps ${B.name}; move them apart.`)
      }
    }
  })
  // 3D directions that name a part the model does not have silently do nothing.
  for (const miss of unknownDirectionIds(lesson))
    issues.push(`${miss.replace(/^scene/, 'Scene')} is not the id of any part in the 3D model`)
  return [...new Set(issues)].slice(0, 20)
}

type Raw = Record<string, unknown>
const isObj = (v: unknown): v is Raw => typeof v === 'object' && v !== null && !Array.isArray(v)
const fenced = (raw: unknown): string => `\`\`\`atlas-lesson\n${JSON.stringify(raw)}\n\`\`\``

/**
 * Fixes what Atlas can fix by itself, so the AI is not asked to resend a whole lesson for it:
 * directions naming a 3D part that does not exist are dropped, and items placed off the board
 * are pulled back on. Returns the lesson text unchanged when it is not a lesson.
 */
export function tidyLessonText(text: string): string {
  let raw: unknown
  try {
    raw = JSON.parse(jsonPart(text))
  } catch {
    return text
  }
  if (!isObj(raw) || !Array.isArray(raw['scenes'])) return text
  let known = new Set<string>()
  let changed = false
  for (const scene of raw['scenes']) {
    if (!isObj(scene)) continue
    const model = scene['model']
    if (isObj(model) && Array.isArray(model['objects'])) {
      known = new Set(
        model['objects'].flatMap((o) => (isObj(o) && typeof o['id'] === 'string' ? [o['id']] : [])),
      )
      if (Array.isArray(model['hidden'])) {
        const kept = model['hidden'].filter((id) => typeof id === 'string' && known.has(id))
        if (kept.length !== model['hidden'].length) changed = true
        model['hidden'] = kept
      }
    }
    for (const key of ['show', 'hide', 'glow']) {
      const list = scene[key]
      if (!Array.isArray(list)) continue
      const kept = list.filter((e) => typeof e === 'string' && known.has(e.split('@')[0] ?? ''))
      if (kept.length !== list.length) changed = true
      scene[key] = kept
    }
    if (Array.isArray(scene['move'])) {
      const kept = scene['move'].filter(
        (m) => isObj(m) && typeof m['id'] === 'string' && known.has(m['id']),
      )
      if (kept.length !== scene['move'].length) changed = true
      scene['move'] = kept
    }
    if (!scene['graph'] && Array.isArray(scene['items'])) {
      for (const item of scene['items']) {
        const at = isObj(item) ? item['at'] : null
        if (!Array.isArray(at) || at.length !== 2) continue
        const fixed = at.map((v) => (typeof v === 'number' ? Math.max(2, Math.min(98, v)) : v))
        if (fixed.some((v, i) => v !== at[i])) {
          ;(item as Raw)['at'] = fixed
          changed = true
        }
      }
    }
  }
  return changed ? fenced(raw) : text
}

/** The scene numbers (1-based) that audit issues name. */
export function issueScenes(issues: string[]): number[] {
  const out = new Set<number>()
  for (const issue of issues) {
    const m = /^Scene (\d+)/i.exec(issue)
    if (m) out.add(Number(m[1]))
  }
  return [...out].sort((a, b) => a - b)
}

/** The raw JSON of the given scenes (1-based), for asking the AI to fix only those. */
export function scenesText(text: string, scenes: number[]): string | null {
  try {
    const raw = JSON.parse(jsonPart(text)) as Raw
    const list = raw['scenes']
    if (!Array.isArray(list)) return null
    const picked: Raw = {}
    for (const n of scenes) if (list[n - 1] !== undefined) picked[String(n)] = list[n - 1]
    return JSON.stringify({ scenes: picked })
  } catch {
    return null
  }
}

/**
 * Puts fixed scenes back into a lesson: `patch` is the AI's reply, `{"scenes": {"3": {...}}}`
 * keyed by 1-based scene number. Returns the new lesson text, or null if the patch is unusable.
 */
export function applyScenePatch(text: string, patch: string): string | null {
  try {
    const raw = JSON.parse(jsonPart(text)) as Raw
    const fix = JSON.parse(jsonPart(patch)) as Raw
    const list = raw['scenes']
    const scenes = isObj(fix['scenes']) ? fix['scenes'] : null
    if (!Array.isArray(list) || !scenes) return null
    let applied = 0
    for (const [key, scene] of Object.entries(scenes)) {
      const i = Number(key) - 1
      if (Number.isInteger(i) && i >= 0 && i < list.length && isObj(scene)) {
        list[i] = scene
        applied++
      }
    }
    return applied ? fenced(raw) : null
  } catch {
    return null
  }
}

/**
 * What a paused-on lesson looks like to the AI answering a question about it: the scenes on the
 * board now (from the last cleared board, and the 3D model in play) in full, and only the
 * narration of the scenes before. Scenes after the pause are left out. Much shorter than the
 * whole lesson, which was sent with every question before.
 */
export function followUpContext(text: string, scene: number): string {
  let raw: unknown
  try {
    raw = JSON.parse(jsonPart(text))
  } catch {
    return text
  }
  if (!isObj(raw) || !Array.isArray(raw['scenes'])) return text
  const scenes = raw['scenes'] as unknown[]
  const at = Math.max(0, Math.min(scenes.length - 1, scene))
  let start = at
  const cleared = (i: number): boolean => {
    const s = scenes[i]
    return isObj(s) && Boolean(s['clear'])
  }
  while (start > 0 && !cleared(start)) start--
  let modelAt = -1
  for (let i = at; i >= 0; i--) {
    const s = scenes[i]
    if (isObj(s) && isObj(s['model'])) {
      modelAt = i
      break
    }
    // A cleared board takes the model away with it.
    if (isObj(s) && s['clear']) break
  }
  const out = scenes
    .slice(0, at + 1)
    .map((s, i) => (i >= start || i === modelAt || !isObj(s) ? s : { say: s['say'] ?? '' }))
  const { sheets: _sheets, ...rest } = raw
  return fenced({ ...rest, scenes: out })
}
