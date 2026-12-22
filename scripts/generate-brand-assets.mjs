// Builds every logo file from the one drawing below. Run: node scripts/generate-brand-assets.mjs
//
// The mark: a marigold "G" drawn like the face of a weight plate, its crossbar leading in to
// a dot at the centre (the coach guiding you to the goal). Colours are the design tokens'
// dark canvas and marigold action fill (src/design/tokens.ts), so the mark looks the same in
// light and dark mode.
//
// Uses sharp, which Next.js already installs for image optimisation.
import { writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const IRON = '#0E1518'
const MARIGOLD = '#FFB224'
const INK = '#11201F'

// Drawn on a 64 x 64 grid, centred on (32, 32).
const glyph = (scale = 1) => {
  const t = scale === 1 ? '' : ` transform="translate(32 32) scale(${scale}) translate(-32 -32)"`
  return `<g${t}>
    <path d="M44.4 20.6A16 16 0 1 0 48 32H38" fill="none" stroke="${MARIGOLD}" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="30" cy="32" r="3.5" fill="${MARIGOLD}"/>
  </g>`
}

/** tile: 'rounded' for screens, 'square' for app stores that round the corners themselves, 'none' for Android's adaptive foreground. */
const markSvg = ({ tile = 'rounded', scale = 1, size = 256 } = {}) => {
  const bg =
    tile === 'none' ? '' : `<rect width="64" height="64"${tile === 'rounded' ? ' rx="14"' : ''} fill="${IRON}"/>`
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 64 64" role="img" aria-label="GuideMeCoach">
  ${bg}
  ${glyph(scale)}
</svg>
`
}

// Mark plus name. The name is text in the app's display face; pages show the name as live text next to the mark instead.
const logoSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="200" viewBox="0 0 900 200" role="img" aria-label="GuideMeCoach">
  <svg x="20" y="20" width="160" height="160" viewBox="0 0 64 64">
    <rect width="64" height="64" rx="14" fill="${IRON}"/>
    ${glyph()}
  </svg>
  <text x="212" y="128" font-family="Archivo, system-ui, -apple-system, 'Segoe UI', sans-serif" font-size="76" font-weight="700" letter-spacing="-1" fill="${INK}">GuideMeCoach</text>
</svg>
`

const png = (svg, size) => sharp(Buffer.from(svg), { density: 1200 }).resize(size, size).png().toBuffer()
// Apple rejects app icons with an alpha channel.
const opaquePng = (svg, size) =>
  sharp(Buffer.from(svg), { density: 1200 }).resize(size, size).flatten({ background: IRON }).png().toBuffer()

// A .ico that holds one PNG image (supported by every current browser).
const ico = (pngBuffer, size) => {
  const header = Buffer.alloc(22)
  header.writeUInt16LE(0, 0) // reserved
  header.writeUInt16LE(1, 2) // type: icon
  header.writeUInt16LE(1, 4) // one image
  header.writeUInt8(size, 6)
  header.writeUInt8(size, 7)
  header.writeUInt8(0, 8) // no palette
  header.writeUInt8(0, 9)
  header.writeUInt16LE(1, 10) // colour planes
  header.writeUInt16LE(32, 12) // bits per pixel
  header.writeUInt32LE(pngBuffer.length, 14)
  header.writeUInt32LE(22, 18) // image data starts after this header
  return Buffer.concat([header, pngBuffer])
}

const out = (rel, data) => writeFile(path.join(root, rel), data)

await Promise.all([
  out('public/brand/guidemecoach-mark.svg', markSvg()),
  out('public/brand/guidemecoach-logo.svg', logoSvg),
  out('src/app/icon.svg', markSvg()),
  // For places that need a bitmap, such as the Razorpay checkout header.
  out('public/brand/guidemecoach-mark.png', await png(markSvg(), 512)),
  out('src/app/favicon.ico', ico(await png(markSvg(), 32), 32)),
  out('src/app/apple-icon.png', await opaquePng(markSvg({ tile: 'square' }), 180)),
  // App stores mask the corners, so the store icon is a full square.
  out('mobile/assets/icon.png', await opaquePng(markSvg({ tile: 'square' }), 1024)),
  // Android crops the foreground to a circle about 66% of its width; the glyph is shrunk to sit inside it.
  out('mobile/assets/adaptive-icon.png', await png(markSvg({ tile: 'none', scale: 0.78 }), 1024)),
  // Shown inside the app (sign-in and sign-up).
  out('mobile/assets/brand-mark.png', await png(markSvg(), 256)),
])

console.log('Brand assets written.')
