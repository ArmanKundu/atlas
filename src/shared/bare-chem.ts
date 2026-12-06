/**
 * Models sometimes write chemistry as a bare `\ce{KNO3(aq)}` in running text, outside `$ … $`.
 * Markdown maths only reads what sits between dollar signs, so those printed as raw code. This
 * wraps every bare `\ce{…}` and `\pu{…}` (braces balanced) in dollars, leaving code and maths that
 * is already delimited alone.
 */

/** Code fences, inline code and maths that is already delimited: left exactly as written. */
const PROTECTED =
  /```[\s\S]*?```|`[^`\n]*`|\$\$[\s\S]*?\$\$|\\\[[\s\S]*?\\\]|\\\([\s\S]*?\\\)|(?<![\\$])\$(?!\s)(?:\\.|[^$\\\n])+?\$/g

const COMMAND = /\\(?:ce|pu)\{/g

function wrapText(text: string): string {
  let out = ''
  let last = 0
  COMMAND.lastIndex = 0
  for (let match = COMMAND.exec(text); match; match = COMMAND.exec(text)) {
    let depth = 0
    let end = -1
    for (let i = match.index + match[0].length - 1; i < text.length; i++) {
      const ch = text[i]
      if (ch === '\\') {
        i++
        continue
      }
      if (ch === '{') depth++
      else if (ch === '}' && --depth === 0) {
        end = i + 1
        break
      }
    }
    if (end === -1) break
    out += `${text.slice(last, match.index)}$${text.slice(match.index, end)}$`
    last = end
    COMMAND.lastIndex = end
  }
  return out + text.slice(last)
}

export function wrapBareChem(source: string): string {
  if (!source.includes('\\ce{') && !source.includes('\\pu{')) return source
  let out = ''
  let last = 0
  for (const match of source.matchAll(PROTECTED)) {
    out += wrapText(source.slice(last, match.index)) + match[0]
    last = match.index + match[0].length
  }
  return out + wrapText(source.slice(last))
}
