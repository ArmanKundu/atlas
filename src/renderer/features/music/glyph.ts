import { emojiFor, iconFor } from '@shared/lyrics'

export type IconMode = 'icons' | 'emoji' | 'off'

/** True when a word has a picture in the chosen mode. */
export const hasGlyph = (word: string, mode: IconMode): boolean =>
  mode === 'off' ? false : mode === 'emoji' ? emojiFor(word) !== null : iconFor(word) !== null
