import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ powerSaveBlocker: { start: vi.fn(), stop: vi.fn() } }))

const { parsePlayers } = await import('../../src/main/music')

describe('parsePlayers', () => {
  it('reads a playing Spotify track (milliseconds) and marks Music as not running', () => {
    const out = 'spotify\tplaying\tBlinding Lights\tThe Weeknd\tAfter Hours\t200040\t12,5\n'
    const state = parsePlayers(out)
    expect(state.track).toMatchObject({
      app: 'spotify',
      title: 'Blinding Lights',
      artist: 'The Weeknd',
      album: 'After Hours',
      playing: true,
    })
    expect(state.track?.duration).toBeCloseTo(200.04)
    expect(state.track?.position).toBeCloseTo(12.5)
    expect(state.players).toEqual([
      { app: 'spotify', running: true, state: 'playing' },
      { app: 'music', running: false, state: 'stopped' },
    ])
  })

  it('prefers the player that is playing over one that is paused', () => {
    const out =
      'spotify\tpaused\tA\tB\tC\t100000\t5\nmusic\tplaying\tSong\tArtist\tAlbum\t180.5\t42\n'
    const state = parsePlayers(out)
    expect(state.track).toMatchObject({
      app: 'music',
      title: 'Song',
      duration: 180.5,
      position: 42,
    })
  })

  it('reports no track when players are open but stopped', () => {
    const state = parsePlayers('spotify\tstopped\n')
    expect(state.track).toBeNull()
    expect(state.players[0]).toEqual({ app: 'spotify', running: true, state: 'stopped' })
  })

  it('handles empty output', () => {
    const state = parsePlayers('')
    expect(state.track).toBeNull()
    expect(state.players.every((p) => !p.running)).toBe(true)
  })
})
