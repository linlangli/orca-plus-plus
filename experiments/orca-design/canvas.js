import '@open-pencil/core/runtime-assets/install'
import { createDefaultEditorState, createEditor } from '@open-pencil/core'
import { SceneGraph } from '@open-pencil/scene-graph'
import { useCanvas as attachCanvas } from '@open-pencil/vue/canvas/surface'
import { createApp, reactive, ref, h } from 'vue'
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'

const graph = new SceneGraph()
const page = graph.getPages()[0]
const doc = await window.orca.document.get()
const fields = [
  'name',
  'x',
  'y',
  'width',
  'height',
  'fills',
  'cornerRadius',
  'text',
  'fontFamily',
  'fontSize',
  'fontWeight',
  'textAutoResize'
]
function snapshot() {
  const nodes = []
  function visit(parent) {
    for (const id of parent.childIds) {
      const node = graph.getNode(id)
      nodes.push({
        id,
        type: node.type,
        parent: parent === page ? null : parent.id,
        props: Object.fromEntries(fields.map((key) => [key, node[key]]))
      })
      visit(node)
    }
  }
  visit(page)
  return { version: 1, nodes }
}
function encode() {
  const files = { 'document.json': strToU8(JSON.stringify(snapshot())) }
  for (const [key, bytes] of graph.images) {
    files[`assets/${key}`] = bytes
  }
  return zipSync(files).buffer
}
function insert({ id, type, parent, props }) {
  if (graph.getNode(id) || !graph.getNode(parent ?? page.id)) {
    throw new Error('Invalid layer identity')
  }
  graph.createNodeWithId(id, type, parent ?? page.id, props)
}
if (doc.content.bytes.byteLength) {
  const files = unzipSync(new Uint8Array(doc.content.bytes))
  const data = JSON.parse(strFromU8(files['document.json']))
  if (data.version !== 1) {
    throw new Error('Unsupported design version')
  }
  for (const [key, bytes] of Object.entries(files)) {
    if (key.startsWith('assets/')) {
      graph.images.set(key.slice(7), bytes)
    }
  }
  data.nodes.forEach(insert)
}
const state = reactive(createDefaultEditorState(page.id))
const editor = createEditor({ graph, state })
const tick = () => new Promise((resolve) => requestAnimationFrame(resolve))
async function draw(surface) {
  await editor.loadFontsForNodes(
    snapshot()
      .nodes.filter((n) => n.type === 'TEXT')
      .map((n) => n.id)
  )
  editor.requestRender()
  await tick()
  surface.renderNow()
  await tick()
}
createApp({
  setup() {
    const canvas = ref()
    const surface = attachCanvas(canvas, editor, {
      onFailed: console.error,
      onReady: async () => {
        Object.assign(state, { panX: 56, panY: 60, zoom: 1 })
        await draw(surface)
        window.orca.plugin.on('design.apply', async ({ operations, revision }) => {
          for (const op of operations) {
            if (op.image) {
              graph.images.set(op.image, Uint8Array.fromBase64(op.base64))
            } else if (op.type) {
              insert(op)
            } else if (graph.getNode(op.id)) {
              editor.updateNode(op.id, op.props)
            } else {
              throw new Error('Unknown node')
            }
          }
          await draw(surface)
          await window.orca.document.applyEdit({
            baseVersion: doc.version,
            content: { kind: 'bytes', bytes: encode() }
          })
          window.checkpoint = { revision, scene: snapshot() }
        })
        window.checkpoint = { revision: 0, scene: snapshot() }
      }
    })
    return () => h('canvas', { ref: canvas, style: 'width:100vw;height:100vh;display:block' })
  }
}).mount('#app')
