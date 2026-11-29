// Draws the Atlas app icon (a blue squircle tile with the white Atlas character) and writes
// build/icon.png, build/icon.icns and build/icon.ico. Run: node scripts/make-icon.mjs
import { execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import sharp from 'sharp'

// The character body: the same squircle as src/renderer/mascot/shape.ts.
function squircle(cx, cy, a, b, n = 3.6, samples = 240) {
  const pts = []
  for (let i = 0; i < samples; i++) {
    const t = (i / samples) * 2 * Math.PI
    const below = Math.cos(t) < 0
    const r =
      (Math.abs(Math.sin(t) / a) ** n + Math.abs(Math.cos(t) / (below ? b * 1.04 : b)) ** n) **
      (-1 / n)
    pts.push(`${(cx + r * Math.sin(t)).toFixed(1)} ${(cy - r * Math.cos(t)).toFixed(1)}`)
  }
  return `M${pts.join('L')}Z`
}

const body = squircle(512, 548, 252, 240)
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
  <defs>
    <linearGradient id="tile" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#5aa6ff"/>
      <stop offset="1" stop-color="#1c5fe0"/>
    </linearGradient>
    <linearGradient id="shine" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#fff" stop-opacity="0.22"/>
      <stop offset="0.5" stop-color="#fff" stop-opacity="0"/>
    </linearGradient>
    <filter id="drop" x="-20%" y="-20%" width="140%" height="150%">
      <feDropShadow dx="0" dy="18" stdDeviation="22" flood-color="#0b2f80" flood-opacity="0.35"/>
    </filter>
  </defs>
  <rect x="100" y="100" width="824" height="824" rx="186" fill="url(#tile)"/>
  <rect x="100" y="100" width="824" height="824" rx="186" fill="url(#shine)"/>
  <path d="${body}" fill="#ffffff" filter="url(#drop)"/>
  <ellipse cx="440" cy="512" rx="34" ry="54" fill="#12307a"/>
  <ellipse cx="584" cy="512" rx="34" ry="54" fill="#12307a"/>
</svg>`

const png = (size) => sharp(Buffer.from(svg)).resize(size, size).png().toBuffer()

await writeFile('build/icon.png', await png(1024))

// macOS .icns through iconutil.
const dir = await mkdtemp(join(tmpdir(), 'atlas-icon-'))
const set = join(dir, 'icon.iconset')
await mkdir(set)
for (const s of [16, 32, 128, 256, 512]) {
  await writeFile(join(set, `icon_${s}x${s}.png`), await png(s))
  await writeFile(join(set, `icon_${s}x${s}@2x.png`), await png(s * 2))
}
execFileSync('iconutil', ['-c', 'icns', set, '-o', 'build/icon.icns'])
await rm(dir, { recursive: true, force: true })

// Windows .ico with PNG entries.
const sizes = [16, 24, 32, 48, 64, 128, 256]
const images = await Promise.all(sizes.map(png))
const header = Buffer.alloc(6 + 16 * sizes.length)
header.writeUInt16LE(0, 0)
header.writeUInt16LE(1, 2)
header.writeUInt16LE(sizes.length, 4)
let offset = header.length
sizes.forEach((s, i) => {
  const e = 6 + 16 * i
  header.writeUInt8(s >= 256 ? 0 : s, e)
  header.writeUInt8(s >= 256 ? 0 : s, e + 1)
  header.writeUInt16LE(1, e + 4)
  header.writeUInt16LE(32, e + 6)
  header.writeUInt32LE(images[i].length, e + 8)
  header.writeUInt32LE(offset, e + 12)
  offset += images[i].length
})
await writeFile('build/icon.ico', Buffer.concat([header, ...images]))
process.stdout.write('wrote build/icon.png, icon.icns, icon.ico\n')
