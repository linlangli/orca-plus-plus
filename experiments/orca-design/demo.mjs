import { PNG } from 'pngjs'
import { createHash } from 'node:crypto'
function fills(hex) {
  const [r, g, b] = hex.match(/../g).map((v) => Number.parseInt(v, 16) / 255)
  return [{ type: 'SOLID', color: { r, g, b, a: 1 }, visible: true, opacity: 1 }]
}
function box(id, x, y, width, height, color, radius = 0, parent = 'screen', type = 'RECTANGLE') {
  return {
    id,
    parent,
    type,
    props: { name: id, x, y, width, height, fills: fills(color), cornerRadius: radius }
  }
}
function text(id, value, x, y, size, weight, color, parent = 'screen') {
  const layer = box(
    id,
    x,
    y,
    Math.ceil(value.length * size * 0.75),
    Math.ceil(size * 1.4),
    color,
    0,
    parent,
    'TEXT'
  )
  Object.assign(layer.props, {
    text: value,
    fontFamily: 'Inter',
    fontSize: size,
    fontWeight: weight,
    textAutoResize: 'WIDTH_AND_HEIGHT'
  })
  return layer
}
const cover = new PNG({ width: 280, height: 360 })
for (let y = 0; y < cover.height; y++) {
  for (let x = 0; x < cover.width; x++) {
    let rgb = [234, 164 + (65 * y) / 360, 111 + (52 * y) / 360]
    if (Math.hypot(x - 173, y - 116) < 56) {
      rgb = [255, 244, 187]
    }
    for (let i = 0; i < 6; i++) {
      if (y > 152 + i * 35 + 36 * Math.sin(x / 64 + i * 2) + 10 * Math.sin(x / 26 + i * 0.3)) {
        rgb = [147 - i * 23, 122 - i * 13, 100 - i * 6]
      }
    }
    cover.data.set([...rgb, 255], 4 * (y * cover.width + x))
  }
}
const bytes = PNG.sync.write(cover)
const image = createHash('sha1').update(bytes).digest('hex')
const artwork = box('cover', 532, 88, 280, 360, 'ffffff', 18)
Object.assign(artwork.props.fills[0], { type: 'IMAGE', imageHash: image, imageScaleMode: 'FILL' })
const ink = '1d352e'
export const steps = [
  [
    box('screen', 0, 0, 848, 528, 'faf8f1', 0, null, 'FRAME'),
    text('brand', 'fieldwork.', 36, 24, 24, 700, ink),
    text('nav', 'Journal       Routes       About', 590, 32, 14, 500, ink),
    box('rule', 36, 70, 776, 1, 'd8d9ce')
  ],
  [
    text('series', 'FIELD NOTES     /     07', 38, 120, 13, 600, '62746a'),
    text('title', 'Into the', 34, 160, 64, 600, ink),
    text('place', 'Highlands', 34, 227, 64, 600, ink),
    text('subtitle', 'A slow guide to the western trails.', 38, 324, 19, 400, '62746a')
  ],
  [
    { image, base64: bytes.toString('base64') },
    artwork,
    text('caption', '01    /    The ridge at dusk', 535, 467, 14, 500, ink)
  ],
  [
    box('button', 38, 393, 194, 54, ink, 27, 'screen', 'FRAME'),
    text('action', 'Explore route', 24, 16, 16, 600, 'ffffff', 'button'),
    text('arrow', '>', 158, 14, 19, 600, 'ffffff', 'button')
  ],
  [
    { id: 'place', props: { text: 'Lowlands' } },
    { id: 'button', props: { fills: fills('ad492a') } },
    { id: 'caption', props: { text: '02    /    The valley at dusk' } }
  ]
]
