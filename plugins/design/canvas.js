import '@open-pencil/core/runtime-assets/install'
import { createDefaultEditorState, createEditor } from '@open-pencil/core'
import { fontManager } from '@open-pencil/core/text'
import chineseFontUrl from '@expo-google-fonts/noto-sans-sc/400Regular/NotoSansSC_400Regular.ttf?url'
import { pngFormat, svgFormat } from '@open-pencil/core/io'
import { SceneGraph } from '@open-pencil/scene-graph'
import { useCanvas as attachCanvas } from '@open-pencil/vue/canvas/surface'
import { computed, createApp, reactive, ref, shallowRef, h } from 'vue'
import { apply, decode, encode, fontFamilies, hexColor, types } from './scene.js'
import css from './studio.css?inline'

document.head.appendChild(document.createElement('style')).textContent = css
const host = window.orca
const session = await host.document.session({ decode, encode }).catch((error) => {
  document.querySelector('#app').textContent = error.message
  throw error
})
const t = (zh, en) => (host.locale.startsWith('zh') ? zh : en)
const graph = new SceneGraph()
const page = graph.getPages()[0]
const state = reactive(createDefaultEditorState(page.id))
const editor = createEditor({ graph, state })
const scene = shallowRef(session.value)
const selected = ref(null)
const key = ref('')
const status = ref('')
const steps = ref(0)
const connecting = ref(false)
const ready = ref(false)
const canvas = ref()
const past = shallowRef([])
const future = shallowRef([])
let drag
function fail(error) {
  status.value = error.message
}
function button(label, onClick, disabled = false, active = false) {
  return h('button', { onClick, disabled, class: { active } }, label)
}
function select(id) {
  selected.value = id
  editor.select(id ? [id] : [])
  editor.requestRender()
}
function fit() {
  if (graph.getPages()[0].childIds.length) {
    editor.zoomToFit()
  } else {
    Object.assign(state, { panX: 32, panY: 32, zoom: 1 })
  }
  editor.requestRender()
}
let chineseFont
async function loadChineseFont() {
  const response = await fetch(chineseFontUrl)
  if (!response.ok) {
    throw new Error('Cannot load Noto Sans SC')
  }
  await fontManager.markLoaded('Noto Sans SC', 'Regular', await response.arrayBuffer())
  fontManager.setCJKFallbackFamily('Noto Sans SC')
}
// The isolated frame can draw system fonts but cannot read their files into CanvasKit.
const hasPingFang = await new FontFace('OrcaPingFang', 'local("PingFangSC-Regular")').load().then(
  () => true,
  () => false
)
const previews = new WeakMap()
const surface = document.createElement('canvas')
function pingFangPreview(p) {
  if (previews.has(p)) {
    return previews.get(p)
  }
  const scale = 2
  const ctx = surface.getContext('2d')
  const font = `${p.fontWeight} ${p.fontSize}px "PingFang SC"`
  ctx.font = font
  const lines = p.text.split(/\r?\n/)
  const width = Math.ceil(Math.max(1, ...lines.map((line) => ctx.measureText(line).width)))
  const lineHeight = Math.ceil(p.fontSize * 1.4)
  const height = lineHeight * lines.length
  if (width > 4096 || height > 4096 || width * height > 1000000) {
    return null
  }
  surface.width = width * scale
  surface.height = height * scale
  ctx.scale(scale, scale)
  ctx.font = font
  ctx.fillStyle = hexColor(p.fills[0].color)
  ctx.globalAlpha = p.fills[0].color.a
  ctx.textBaseline = 'middle'
  lines.forEach((line, i) => ctx.fillText(line, 0, (i + 0.5) * lineHeight))
  const preview = {
    width,
    height,
    imageHash: crypto.randomUUID(),
    bytes: Uint8Array.fromBase64(surface.toDataURL().split(',')[1])
  }
  previews.set(p, preview)
  return preview
}
async function paint(next, center = false) {
  drag = null
  for (const id of page.childIds.slice()) {
    graph.deleteNode(id)
  }
  graph.images.clear()
  for (const [hash, bytes] of next.images) {
    graph.images.set(hash, bytes)
  }
  let needsChineseFont = false
  const texts = []
  let pixels = 16000000
  for (const n of next.nodes) {
    const props = structuredClone(n.props)
    let type = n.type
    if (type === 'TEXT' && props.fontFamily === 'PingFang SC') {
      const preview =
        hasPingFang && pixels > 0 && props.fills[0].type === 'SOLID' && pingFangPreview(n.props)
      if (preview) {
        const { width, height, bytes, imageHash } = preview
        pixels -= width * height * 4
        graph.images.set(imageHash, bytes)
        type = 'RECTANGLE'
        Object.assign(props, { width, height })
        Object.assign(props.fills[0], { type: 'IMAGE', imageHash, imageScaleMode: 'FILL' })
      } else {
        props.fontFamily = 'Noto Sans SC'
      }
    }
    if (type === 'TEXT') {
      texts.push(n.id)
      needsChineseFont ||=
        props.fontFamily === 'Noto Sans SC' ||
        /[\p{scx=Han}\u3000-\u303f\uff00-\uffef]/u.test(props.text)
    }
    graph.createNodeWithId(n.id, type, n.parent ?? page.id, props)
  }
  scene.value = next
  select(next.nodes.some((n) => n.id === selected.value) ? selected.value : null)
  if (center) {
    fit()
  }
  if (needsChineseFont) {
    chineseFont ??= loadChineseFont().catch((error) => {
      chineseFont = null
      throw error
    })
    await chineseFont
  }
  return editor.loadFontsForNodes(texts).then(() => editor.requestRender())
}
session.onReplace((next) => {
  past.value = []
  future.value = []
  paint(next, true).catch(fail)
})
async function change(ops, direction = 0) {
  if (!ready.value || session.readOnly) {
    throw new Error('Canvas unavailable')
  }
  const old = scene.value
  const source = direction < 0 ? past : future
  const target = direction < 0 ? future : past
  const next = direction ? source.value.at(-1) : apply(old, ops)
  if (!next) {
    return
  }
  status.value = ''
  const drawing = paint(next, !old.nodes.length)
  target.value = [...target.value.slice(-39), old]
  source.value = direction ? source.value.slice(0, -1) : []
  session.change(next)
  await Promise.all([session.flush(), drawing])
}
function edit(ops, direction) {
  change(ops, direction).catch(fail)
}
function add(type) {
  const id = crypto.randomUUID()
  const selectedNode = selected.value ? graph.getNode(selected.value) : null
  const parent = selectedNode?.type === 'FRAME' ? selected.value : null
  const props =
    type === 'FRAME'
      ? { width: 480, height: 320 }
      : type === 'TEXT'
        ? { text: t('标题', 'Title'), height: 32 }
        : { cornerRadius: type === 'RECTANGLE' ? 8 : 0 }
  const offset = (scene.value.nodes.length % 8) * 12
  const pos = parent
    ? { x: 24 + offset, y: 24 + offset }
    : {
        x:
          Math.round(
            (canvas.value.clientWidth / 2 - state.panX) / state.zoom - (props.width ?? 160) / 2
          ) + offset,
        y:
          Math.round(
            (canvas.value.clientHeight / 2 - state.panY) / state.zoom - (props.height ?? 100) / 2
          ) + offset
      }
  edit([{ id, parent, type, props: { ...props, ...pos, name: labels[type] } }])
  if (graph.getNode(id)) {
    select(id)
  }
}
function start(e) {
  canvas.value.setPointerCapture(e.pointerId)
  const node =
    e.button === 1
      ? null
      : graph.hitTestDeep(
          (e.offsetX - state.panX) / state.zoom,
          (e.offsetY - state.panY) / state.zoom,
          page.id
        )
  select(node?.id ?? null)
  drag = {
    id: node?.id,
    x: node?.x ?? state.panX,
    y: node?.y ?? state.panY,
    startX: e.clientX,
    startY: e.clientY
  }
}
function move(e) {
  if (!drag) {
    return
  }
  const scale = drag.id ? state.zoom : 1
  const x = drag.x + (e.clientX - drag.startX) / scale
  const y = drag.y + (e.clientY - drag.startY) / scale
  if (!drag.id) {
    Object.assign(state, { panX: x, panY: y })
  } else if (!session.readOnly) {
    graph.updateNode(drag.id, { x: Math.round(x), y: Math.round(y) })
  }
  editor.requestRender()
}
function finish(cancel) {
  if (drag?.id && !session.readOnly) {
    const { id, x, y } = drag
    const node = graph.getNode(id)
    if (cancel) {
      graph.updateNode(id, { x, y })
    } else if (x !== node.x || y !== node.y) {
      edit([{ id, props: { x: node.x, y: node.y } }])
    }
    editor.requestRender()
  }
  drag = null
}
function wheel(e) {
  e.preventDefault()
  const zoom = Math.min(8, Math.max(0.03, state.zoom * Math.exp(-e.deltaY / 450)))
  const factor = zoom / state.zoom
  state.panX = e.offsetX - (e.offsetX - state.panX) * factor
  state.panY = e.offsetY - (e.offsetY - state.panY) * factor
  state.zoom = zoom
  editor.requestRender()
}
const request = (name, input) => host.plugin.request(`design.${name}`, input, { timeoutMs: 10000 })
async function connect() {
  if (key.value) {
    const previous = key.value
    key.value = ''
    await request('disconnect', { key: previous })
    return
  }
  connecting.value = true
  const token = await request('connect').finally(() => {
    connecting.value = false
  })
  steps.value = 0
  key.value = token
  let reply = null
  try {
    while (key.value === token) {
      const message = await request('next', { key: token, reply })
      reply = null
      if (message.closed || key.value !== token) {
        break
      }
      if (message.idle) {
        continue
      }
      try {
        if (message.operations) {
          await change(message.operations)
          steps.value++
          if (!document.hidden) {
            await new Promise((resolve) => requestAnimationFrame(() => resolve()))
          }
          reply = { layers: scene.value.nodes.length }
        } else {
          reply = { nodes: scene.value.nodes, selected: selected.value }
        }
      } catch (error) {
        reply = { error: error.message }
      }
    }
  } finally {
    if (key.value === token) {
      key.value = ''
    }
  }
}
async function save(format) {
  const renderer = editor.renderer
  const { data, mimeType } = await format.exportContent(
    { graph, target: { scope: 'page', pageId: page.id } },
    {},
    { renderer, canvasKit: renderer.ck }
  )
  await host.files.saveAs({ data, mimeType, suggestedName: `Design.${format.id}` })
}
const labels = {
  FRAME: t('画板', 'Frame'),
  RECTANGLE: t('矩形', 'Rect'),
  ELLIPSE: t('椭圆', 'Ellipse'),
  TEXT: t('文字', 'Text')
}
function inspector(node) {
  if (!node) {
    return h(
      'p',
      t(
        '选择图层以编辑属性。拖动空白处平移，滚轮缩放。',
        'Select a layer to edit. Drag the background to pan, scroll to zoom.'
      )
    )
  }
  const { id, props: p } = node
  function field(name, label, type = 'number') {
    const value = name === 'fill' ? hexColor(p.fills[0].color) : p[name]
    return h('label', [
      label,
      h(
        type === 'select' ? 'select' : 'input',
        {
          key: id + name,
          type: type === 'select' ? undefined : type,
          value,
          disabled: session.readOnly,
          onChange: (e) => {
            const input = e.target
            const v = type === 'number' ? input.valueAsNumber : input.value
            change([{ id, props: { [name]: v } }]).catch((err) => {
              input.value = value
              fail(err)
            })
          }
        },
        type === 'select'
          ? fontFamilies.map((family) => h('option', { value: family }, family))
          : undefined
      )
    ])
  }
  return [
    field('name', t('名称', 'Name'), 'text'),
    h('section', [field('x', 'X'), field('y', 'Y'), field('width', 'W'), field('height', 'H')]),
    field('fill', t('填充', 'Fill'), 'color'),
    node.type === 'TEXT'
      ? [
          field('text', t('文字', 'Text'), 'text'),
          field('fontFamily', t('字体', 'Font'), 'select'),
          field('fontSize', t('字号', 'Size')),
          field('fontWeight', t('字重', 'Weight'))
        ]
      : field('cornerRadius', t('圆角', 'Radius')),
    button(t('删除图层', 'Delete layer'), () => edit([{ id, remove: true }]), session.readOnly)
  ]
}
const children = computed(() => Map.groupBy(scene.value.nodes, (node) => node.parent))
function layers(parent = null) {
  return (children.value.get(parent) ?? []).map((n) =>
    h('div', { key: n.id }, [
      button(
        `${{ FRAME: '▣', RECTANGLE: '□', ELLIPSE: '○', TEXT: 'T' }[n.type]}   ${n.props.name}`,
        () => select(n.id),
        false,
        selected.value === n.id
      ),
      n.type === 'FRAME' ? h('article', layers(n.id)) : null
    ])
  )
}
createApp({
  setup() {
    attachCanvas(canvas, editor, {
      onFailed: fail,
      onReady: async () => {
        await paint(scene.value, true)
        ready.value = true
      }
    })
    return () =>
      h('main', [
        h('header', [
          h('strong', 'Orca Design'),
          ...types.map((type) =>
            button(labels[type], () => add(type), !ready.value || session.readOnly)
          ),
          button(t('撤销', 'Undo'), () => edit([], -1), !past.value.length),
          button(t('重做', 'Redo'), () => edit([], 1), !future.value.length),
          button(`${Math.round(state.zoom * 100)}% · ${t('适应', 'Fit')}`, fit),
          button(
            key.value ? t('断开', 'Disconnect') : t('连接 Agent', 'Link agent'),
            () => connect().catch(fail),
            !ready.value || connecting.value,
            !!key.value
          ),
          ...[pngFormat, svgFormat].map((format) =>
            button(
              format.id.toUpperCase(),
              () => save(format).catch(fail),
              !scene.value.nodes.length
            )
          )
        ]),
        h('aside', [
          steps.value ? h('b', `Agent · ${steps.value} ${t('步', 'steps')}`) : null,
          h('b', `${t('图层', 'Layers')} · ${scene.value.nodes.length}`),
          ...layers()
        ]),
        h('div', { class: 'surface' }, [
          h('canvas', {
            ref: canvas,
            onPointerdown: start,
            onPointermove: move,
            onPointerup: () => finish(false),
            onPointercancel: () => finish(true),
            onWheel: wheel
          }),
          !scene.value.nodes.length
            ? h(
                'span',
                ready.value
                  ? t('添加画板，或连接 Agent 开始设计', 'Add a frame or link an agent to start')
                  : 'OpenPencil…'
              )
            : null
        ]),
        h('aside', { class: 'properties' }, [
          h('b', session.readOnly ? t('只读', 'Read only') : t('属性', 'Properties')),
          inspector(scene.value.nodes.find((n) => n.id === selected.value))
        ]),
        key.value
          ? h('footer', [
              t('复制到本机聊天', 'Copy to local chat'),
              h('input', {
                readOnly: true,
                onClick: (e) => e.target.select(),
                value: `orca_design key=${key.value} · design_read → design_apply${selected.value ? ` · id=${selected.value}` : ''}`
              })
            ])
          : h(
              'footer',
              t(
                '拖动空白处平移 · 滚轮缩放 · 点击缩放比例适应画布',
                'Drag to pan · Scroll to zoom · Click zoom to fit'
              )
            ),
        status.value
          ? h('footer', { role: 'alert' }, [
              status.value,
              button('×', () => {
                status.value = ''
              })
            ])
          : null
      ])
  }
}).mount('#app')
