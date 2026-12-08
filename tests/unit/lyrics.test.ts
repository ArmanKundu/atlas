import { describe, expect, it } from 'vitest'
import {
  DEMO_TRACK,
  estimateWords,
  iconFor,
  parseLrc,
  placeIn,
  positionAt,
  syllables,
} from '../../src/shared/lyrics'

describe('syllables', () => {
  it('counts rough syllables and never returns less than one', () => {
    expect(syllables('moon')).toBe(1)
    expect(syllables('another')).toBe(3)
    expect(syllables('little')).toBe(2)
    expect(syllables('love')).toBe(1)
    expect(syllables('…')).toBe(1)
  })
})

describe('parseLrc', () => {
  const lrc = [
    '[ar:Someone]',
    '[00:10.00]First line here',
    '[00:14.50]Second line',
    '[00:18.00]',
    '[00:30.00]Late',
  ].join('\n')

  it('reads lines in time order and skips tags and blank lines', () => {
    const lyrics = parseLrc(lrc)
    expect(lyrics.lines.map((l) => l.text)).toEqual(['First line here', 'Second line', 'Late'])
    expect(lyrics.lines[0]?.start).toBe(10)
    expect(lyrics.wordSynced).toBe(false)
  })

  it('ends a line where a blank stamp starts, and caps long holds', () => {
    const lyrics = parseLrc(lrc)
    expect(lyrics.lines[1]?.end).toBe(18)
    expect(lyrics.lines[2]?.end).toBe(35)
  })

  it('accepts several stamps on one line', () => {
    const lyrics = parseLrc('[00:05.00][00:20.00]Chorus\n[00:10.00]Verse')
    expect(lyrics.lines.map((l) => [l.text, l.start])).toEqual([
      ['Chorus', 5],
      ['Verse', 10],
      ['Chorus', 20],
    ])
  })

  it('reads enhanced word times as exact', () => {
    const lyrics = parseLrc(
      '[00:10.00]<00:10.00>Hello <00:10.50>big <00:11.25>world\n[00:13.00]<00:13.00>Bye',
    )
    expect(lyrics.wordSynced).toBe(true)
    expect(lyrics.lines[0]?.words.map((w) => [w.text, w.start])).toEqual([
      ['Hello', 10],
      ['big', 10.5],
      ['world', 11.25],
    ])
    expect(lyrics.lines[0]?.words[2]?.end).toBe(13)
  })

  it('returns no lines for text without time stamps', () => {
    expect(parseLrc('just words\nno times').lines).toEqual([])
  })
})

describe('estimateWords', () => {
  it('keeps words in order inside the line', () => {
    const words = estimateWords('Hold my heart', 10, 14)
    expect(words.map((w) => w.text)).toEqual(['Hold', 'my', 'heart'])
    expect(words[0]?.start).toBe(10)
    for (let i = 1; i < words.length; i++) {
      expect(words[i]?.start).toBeCloseTo(words[i - 1]?.end ?? 0)
    }
    expect(words.at(-1)?.end).toBeLessThanOrEqual(14)
  })

  it('gives longer words more time', () => {
    const [short, long] = estimateWords('go another', 0, 10)
    expect((long?.end ?? 0) - (long?.start ?? 0)).toBeGreaterThan(
      (short?.end ?? 0) - (short?.start ?? 0),
    )
  })

  it('does not stretch a few words across a long gap', () => {
    const words = estimateWords('Hey you', 0, 9)
    expect(words.at(-1)?.end).toBeLessThan(2)
  })
})

describe('positionAt', () => {
  const lyrics = parseLrc('[00:10.00]one two three\n[00:20.00]four five')

  it('is before the first line at the start', () => {
    expect(positionAt(lyrics, 3)).toEqual({ line: -1, word: -1 })
  })

  it('finds the line and the word being sung', () => {
    const p = positionAt(lyrics, 10.01)
    expect(p.line).toBe(0)
    expect(p.word).toBe(0)
    expect(positionAt(lyrics, 12).word).toBeGreaterThan(0)
    expect(positionAt(lyrics, 25)).toMatchObject({ line: 1 })
  })

  it('stays on the last line after the song', () => {
    expect(positionAt(lyrics, 999).line).toBe(1)
  })

  it('works on the built-in track', () => {
    expect(DEMO_TRACK.lyrics.lines.length).toBeGreaterThan(8)
    expect(positionAt(DEMO_TRACK.lyrics, 9).line).toBe(2)
  })
})

describe('iconFor and placeIn', () => {
  it('matches whole words and ignores punctuation', () => {
    expect(iconFor('wait')).toBe('hourglass')
    expect(iconFor('Minute,')).toBe('clock')
    expect(iconFor('fire!')).toBe('flame')
    expect(iconFor('moon')).toBe('moon')
    expect(iconFor('another')).toBeNull()
  })

  it('finds a named place', () => {
    expect(placeIn('We drove through Tokyo with the windows down')).toBe('Tokyo, Japan')
    expect(placeIn('A night in New York')).toBe('Times Square, New York')
    expect(placeIn('Rome was not built')).toBe('Colosseum, Rome')
    expect(placeIn('Nothing named here')).toBeNull()
    expect(placeIn('promise a prairie')).toBeNull()
  })
})

describe('emojiFor', () => {
  it('finds an emoji for known words and ignores punctuation', async () => {
    const { emojiFor } = await import('../../src/shared/lyrics')
    expect(emojiFor('Fire,')).toBe('🔥')
    expect(emojiFor('Love')).toBe('❤️')
    expect(emojiFor('the')).toBeNull()
  })
})
