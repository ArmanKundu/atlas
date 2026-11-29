// Makes sure the native parts Atlas ships exist for both Mac chips before a Mac build.
// npm only installs the current machine's variant (e.g. sharp-darwin-x64 on an Intel Mac), so a
// build for the other chip would silently ship without dictation's image library. This fetches the
// missing variant at the same version as the one installed and unpacks it into node_modules.
// Usage: node scripts/mac-natives.mjs
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const PAIRS = [
  ['@img/sharp-darwin-x64', '@img/sharp-darwin-arm64'],
  ['@img/sharp-libvips-darwin-x64', '@img/sharp-libvips-darwin-arm64'],
  ['@reflink/reflink-darwin-x64', '@reflink/reflink-darwin-arm64'],
]

const versionOf = (name) => {
  const file = join('node_modules', name, 'package.json')
  return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')).version : null
}

const work = mkdtempSync(join(tmpdir(), 'atlas-natives-'))
try {
  for (const pair of PAIRS) {
    const have = pair.find(versionOf)
    if (!have) continue
    const version = versionOf(have)
    for (const name of pair) {
      if (versionOf(name)) continue
      const tgz = execFileSync('npm', ['pack', `${name}@${version}`, '--silent'], {
        cwd: work,
        encoding: 'utf8',
      })
        .trim()
        .split('\n')
        .at(-1)
      const dest = join('node_modules', name)
      mkdirSync(dest, { recursive: true })
      execFileSync('tar', ['-xzf', join(work, tgz), '-C', dest, '--strip-components=1'])
      console.warn(`added ${name}@${version}`)
    }
  }
} finally {
  rmSync(work, { recursive: true, force: true })
}
