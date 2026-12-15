import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'

export const fontFamilies = ['Inter', 'PingFang SC']
export const types = ['FRAME', 'RECTANGLE', 'ELLIPSE', 'TEXT']
const fields = new Set([
  'name',
  'x',
  'y',
  'width',
  'height',
  'cornerRadius',
  'fills',
  'text',
  'fontFamily',
  'fontWeight',
  'fontSize',
  'textAutoResize'
])
function check(ok) {
  if (!ok) {
    throw new Error('Invalid or unsupported Orca Design data')
  }
}
function number(v, min = -100000, max = 100000) {
  check(Number.isFinite(v) && v >= min && v <= max)
}
function solid(hex) {
  check(typeof hex === 'string' && /^#[a-f0-9]{6}$/i.test(hex))
  const [r, g, b] = hex
    .slice(1)
    .match(/../g)
    .map((v) => Number.parseInt(v, 16) / 255)
  return [{ type: 'SOLID', color: { r, g, b, a: 1 }, visible: true, opacity: 1 }]
}
export function hexColor({ r, g, b }) {
  return `#${[r, g, b]
    .map((c) =>
      Math.round(c * 255)
        .toString(16)
        .padStart(2, '0')
    )
    .join('')}`
}
function validate(scene) {
  const ids = new Map()
  check(scene.nodes.length <= 5000)
  for (const { id, parent, type, props: p } of scene.nodes) {
    check(
      typeof id === 'string' &&
        /^[a-zA-Z0-9_-]{1,80}$/.test(id) &&
        !ids.has(id) &&
        types.includes(type)
    )
    check(parent === null || ids.get(parent)?.type === 'FRAME')
    const depth = parent === null ? 0 : ids.get(parent).depth + 1
    check(depth < 32)
    ids.set(id, { depth, type })
    check(Object.keys(p).every((k) => fields.has(k)))
    number(p.x)
    number(p.y)
    number(p.width, 0)
    number(p.height, 0)
    number(p.cornerRadius, 0)
    check(typeof p.name === 'string' && p.name.length <= 256)
    if (type === 'TEXT') {
      check(
        typeof p.text === 'string' &&
          p.text.length <= 8192 &&
          fontFamilies.includes(p.fontFamily) &&
          p.textAutoResize === 'WIDTH_AND_HEIGHT'
      )
      number(p.fontWeight, 100, 900)
      number(p.fontSize, 1, 1024)
    }
    check(Array.isArray(p.fills) && p.fills.length === 1)
    const f = p.fills[0]
    check(
      f.type === 'SOLID' ||
        (f.type === 'IMAGE' && scene.images.has(f.imageHash) && f.imageScaleMode === 'FILL')
    )
    for (const c of ['r', 'g', 'b', 'a']) {
      number(f.color[c], 0, 1)
    }
    number(f.opacity, 0, 1)
  }
  const size = strToU8(JSON.stringify({ version: 1, nodes: scene.nodes })).length
  check(size <= 2000000)
  let remaining = 16000000 - size
  for (const bytes of scene.images.values()) {
    remaining -= bytes.length
  }
  check(remaining >= 0)
  return scene
}
function addAsset(images, key, bytes) {
  check(/^[a-f0-9]{40}$/.test(key) && !images.has(key) && bytes.length >= 24)
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  check(
    view.getUint32(0) === 0x89504e47 &&
      view.getUint32(4) === 0x0d0a1a0a &&
      view.getUint32(16) * view.getUint32(20) <= 16000000
  )
  images.set(key, bytes)
}
export function decode({ bytes }) {
  const images = new Map()
  if (!bytes.byteLength) {
    return { nodes: [], images }
  }
  let remaining = 16000000
  const files = unzipSync(new Uint8Array(bytes), {
    filter: (entry) => {
      remaining -= entry.originalSize
      check(remaining >= 0 && /^(document\.json|assets\/[a-f0-9]{40})$/.test(entry.name))
      return true
    }
  })
  const { version, nodes } = JSON.parse(strFromU8(files['document.json']))
  check(version === 1 && Array.isArray(nodes))
  for (const [name, data] of Object.entries(files)) {
    if (name.startsWith('assets/')) {
      addAsset(images, name.slice(7), data)
    }
  }
  return validate({ nodes, images })
}
export function encode({ nodes, images }) {
  const files = { 'document.json': strToU8(JSON.stringify({ version: 1, nodes })) }
  for (const [key, data] of images) {
    files[`assets/${key}`] = data
  }
  return { kind: 'bytes', bytes: zipSync(files, { level: 1 }).buffer }
}
export function apply(scene, operations) {
  let nodes = scene.nodes.slice()
  const images = new Map(scene.images)
  for (const op of operations) {
    if (op.image) {
      addAsset(images, op.image, Uint8Array.fromBase64(op.base64))
      continue
    }
    const { id, type, parent = null } = op
    const i = nodes.findIndex((n) => n.id === id)
    if (op.remove === true) {
      check(i !== -1)
      const removed = new Set([id])
      nodes = nodes.filter((n) => {
        if (removed.has(n.parent)) {
          removed.add(n.id)
        }
        return !removed.has(n.id)
      })
      continue
    }
    const { fill, ...patch } = op.props ?? {}
    if (fill !== undefined) {
      patch.fills = solid(fill)
    }
    if (type) {
      check(i === -1)
      const props = {
        name: id,
        x: 0,
        y: 0,
        width: 160,
        height: 100,
        cornerRadius: 0,
        fills: solid(type === 'FRAME' ? '#ffffff' : '#5369ca')
      }
      if (type === 'TEXT') {
        Object.assign(props, {
          text: 'Text',
          fontSize: 24,
          fontFamily: 'Inter',
          fontWeight: 500,
          textAutoResize: 'WIDTH_AND_HEIGHT',
          fills: solid('#242831')
        })
      }
      nodes.push({ id, type, parent, props: { ...props, ...patch } })
    } else {
      check(i !== -1 && op.props)
      nodes[i] = { ...nodes[i], props: { ...nodes[i].props, ...patch } }
    }
  }
  const used = new Set(nodes.map((n) => n.props.fills[0].imageHash))
  let remaining = 15000000
  for (const [key, data] of images) {
    if (!used.has(key)) {
      images.delete(key)
    } else {
      remaining -= data.length
    }
  }
  check(remaining >= 0)
  return validate({ nodes, images })
}
