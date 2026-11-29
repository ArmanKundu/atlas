// Draws the Atlas app icon (a blue squircle tile with the white Atlas character) and writes
// build/icon.png, build/icon.icns and build/icon.ico. Run: node scripts/make-icon.mjs
import { execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import sharp from 'sharp'

// The Atlas character, a lowercase "a" (src/shared/characters.ts), drawn white with a blue glow.
const A =
  'M30 14H66C80 14 90 24 90 38V80C90 87.5 84.5 93 77 93C71.5 93 67.5 90 65.5 85.5C59.5 90.5 51.5 93 43 93C25 93 11 80 11 62C11 51 16 42.5 23.5 37.5C16.5 35.5 12 30 12 24C12 18 19 14 30 14Z'
const eye = (x, y, L, t) =>
  `<line x1="${x - t * L}" y1="${y + L / 2}" x2="${x + t * L}" y2="${y - L / 2}" stroke="#fff" stroke-width="${L * 0.6}" stroke-linecap="round"/>`
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
  <defs>
    <linearGradient id="tile" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#3ab8ff"/>
      <stop offset="1" stop-color="#0a66f2"/>
    </linearGradient>
    <radialGradient id="glow" cx="0.5" cy="0.58" r="0.55">
      <stop offset="0" stop-color="#0d9cf0"/>
      <stop offset="0.55" stop-color="#3fb0ff"/>
      <stop offset="1" stop-color="#ffffff"/>
    </radialGradient>
    <filter id="soft" x="-10%" y="-10%" width="120%" height="120%">
      <feGaussianBlur stdDeviation="1.6"/>
    </filter>
    <filter id="drop" x="-20%" y="-20%" width="140%" height="150%">
      <feDropShadow dx="0" dy="3" stdDeviation="4" flood-color="#06307a" flood-opacity="0.35"/>
    </filter>
    <clipPath id="a"><path d="${A}"/></clipPath>
  </defs>
  <rect x="100" y="100" width="824" height="824" rx="186" fill="url(#tile)"/>
  <g transform="translate(212 200) scale(6)">
    <path d="${A}" fill="#fff" filter="url(#drop)"/>
    <g clip-path="url(#a)"><path d="${A}" fill="url(#glow)" filter="url(#soft)" transform="translate(50 54) scale(0.86) translate(-50 -54)"/></g>
    ${eye(55, 44, 13, -0.2)}${eye(71, 41, 13, -0.14)}
  </g>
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
