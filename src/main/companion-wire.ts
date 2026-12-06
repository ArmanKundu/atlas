/** How a phone's calls are checked and carried; no Electron, so it can be tested on its own. */
import { ipcContract, type IpcChannel } from '@shared/ipc'

/**
 * Actions a phone may not take: anything that opens a window or dialog on the computer, reads or
 * writes files by path, changes AI sign-ins or keys, switches or exports profiles, or is for the
 * admin. Everything else runs on the computer exactly as it does for the desktop window.
 */
const DENIED = new Set<string>([
  'buddy:hide',
  'buddy:interactive',
  'buddy:focus',
  'buddy:capture',
  'buddy:openPermission',
  'buddy:copy',
  'buddy:openMain',
  'buddy:shortcuts',
  'buddy:try',
  'shell:openExternal',
  'shell:openWeb',
  'update:install',
  'update:revealBackup',
  'profile:create',
  'profile:unlock',
  'profile:lock',
  'profile:exportAll',
  'backup:restore',
  'ai:setKey',
  'ai:clearKey',
  'ai:login',
  'ai:setConfig',
  'library:pickAndImport',
  'library:importPaths',
  'files:saveBytes',
  'folders:pick',
  'folders:link',
  'folders:unlink',
  'folders:download',
  'folders:saveInto',
  'feedback:capture',
  'feedback:saveAs',
  'feedback:copyImage',
  'shared:pickFile',
  'shared:describeFile',
  'calendar:connect',
  'calendar:disconnect',
  'explainer:exportVideo',
  'explainer:captureFrame',
  'explainer:thumbnail',
  'scanner:start',
  'scanner:stop',
  'localai:download',
  'localai:remove',
  'exam:exportPdf',
  'exam:previewPdf',
  'companion:start',
  'companion:stop',
  'companion:forget',
])

export function phoneMayCall(channel: string): channel is IpcChannel {
  return (
    Object.hasOwn(ipcContract, channel) && !DENIED.has(channel) && !channel.startsWith('admin:')
  )
}

/** Typed arrays travel as base64 in JSON: {"$b": "...", "$t": "u8" | "f32"}. */
export function encodeForPhone(value: unknown): unknown {
  if (value instanceof Float32Array)
    return {
      $b: Buffer.from(value.buffer, value.byteOffset, value.byteLength).toString('base64'),
      $t: 'f32',
    }
  if (value instanceof Uint8Array) return { $b: Buffer.from(value).toString('base64'), $t: 'u8' }
  if (Array.isArray(value)) return value.map(encodeForPhone)
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(value)) out[k] = encodeForPhone(v)
    return out
  }
  return value
}

export function decodeFromPhone(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(decodeFromPhone)
  if (value && typeof value === 'object') {
    const tagged = value as { $b?: unknown; $t?: unknown }
    if (typeof tagged.$b === 'string' && (tagged.$t === 'u8' || tagged.$t === 'f32')) {
      const bytes = Buffer.from(tagged.$b, 'base64')
      const copy = new Uint8Array(bytes.byteLength)
      copy.set(bytes)
      return tagged.$t === 'u8' ? copy : new Float32Array(copy.buffer, 0, copy.byteLength >> 2)
    }
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(value)) out[k] = decodeFromPhone(v)
    return out
  }
  return value
}
