import { describe, expect, it } from 'vitest'
import { decodeFromPhone, encodeForPhone, phoneMayCall } from '../../src/main/companion-wire'

describe('phone companion', () => {
  it('lets a phone chat and study but not touch files, keys or profiles', () => {
    expect(phoneMayCall('ai:messages')).toBe(true)
    expect(phoneMayCall('voice:speak')).toBe(true)
    expect(phoneMayCall('ai:setKey')).toBe(false)
    expect(phoneMayCall('ai:login')).toBe(false)
    expect(phoneMayCall('profile:exportAll')).toBe(false)
    expect(phoneMayCall('library:importPaths')).toBe(false)
    expect(phoneMayCall('companion:forget')).toBe(false)
    expect(phoneMayCall('not:aChannel')).toBe(false)
    expect(phoneMayCall('__proto__')).toBe(false)
  })

  it('carries typed arrays through JSON intact', () => {
    const value = {
      pcm: new Float32Array([0.5, -0.25, 1]),
      bytes: new Uint8Array([1, 2, 255]),
      list: [{ inner: new Uint8Array([7]) }],
      text: 'hi',
    }
    const back = decodeFromPhone(JSON.parse(JSON.stringify(encodeForPhone(value)))) as typeof value
    expect(back.pcm).toBeInstanceOf(Float32Array)
    expect(Array.from(back.pcm)).toEqual([0.5, -0.25, 1])
    expect(Array.from(back.bytes)).toEqual([1, 2, 255])
    expect(Array.from(back.list[0]?.inner ?? [])).toEqual([7])
    expect(back.text).toBe('hi')
  })
})
