import { fetchMapTile, findLyrics, readNowPlaying, setKeepAwake } from '../../music'
import type { IpcRegistry } from '../registry'

export function registerMusicHandlers({ registry }: { registry: IpcRegistry }): void {
  registry.handle('music:nowPlaying', () => readNowPlaying())
  registry.handle('music:lyrics', (query) => findLyrics(query))
  registry.handle('music:mapTile', async ({ z, x, y }) => ({ url: await fetchMapTile(z, x, y) }))
  registry.handle('music:keepAwake', ({ on }) => setKeepAwake(on))
}
