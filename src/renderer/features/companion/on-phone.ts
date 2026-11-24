/** True when this copy of Atlas is the one running in a phone's browser. */
export const onPhone = (): boolean =>
  typeof window !== 'undefined' && (window.atlas as { phone?: boolean } | undefined)?.phone === true
