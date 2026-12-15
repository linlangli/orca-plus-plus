import { build } from 'vite'
import { join, resolve } from 'node:path'
import { copyFile, readFile, readdir, stat, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const {
  buildPluginGuestShellHtml,
  PLUGIN_GUEST_CSP
} = require('../../src/shared/plugins/frames/plugin-panel-shell.ts')
const {
  PLUGIN_FRAME_CUSTOM_SCHEME
} = require('../../src/main/plugins/panels/guest-isolation/plugin-frame-scheme.ts')
const {
  pluginFrameContentType,
  isCheckedPluginFrameType
} = require('../../src/main/plugins/panels/frame-serving/plugin-frame-content-types.ts')
const limits = require('../../src/shared/plugins/frames/plugin-frame-entry-limits.ts')
const root = resolve(process.argv[2])
for (const name of ['index.html', 'canvas.js', 'scene.js', 'studio.css']) {
  await copyFile(join(import.meta.dirname, name), join(root, name))
}
let patchedPreviews = false
await build({
  root,
  base: './',
  configFile: false,
  plugins: [
    {
      name: 'orca-design-preview-budget',
      transform(code, id) {
        if (!id.endsWith('/@open-pencil/core/dist/canvas/images/previews.js')) {
          return
        }
        // Keep the 64 MiB budget, but avoid evicting small previews on every frame.
        if (!code.includes('maxEntries: 256,')) {
          throw new Error('Review OpenPencil preview cache limits')
        }
        patchedPreviews = true
        return code.replace('maxEntries: 256,', '')
      }
    }
  ],
  // The optional JSX evaluator compiles strings, which Orca's isolated guest forbids.
  resolve: {
    alias: [
      {
        find: /^\.\.\/design-jsx\/renderer\.js$/,
        replacement: join(import.meta.dirname, 'no-jsx.mjs')
      }
    ]
  },
  logLevel: 'error',
  build: { target: 'esnext', modulePreload: false }
})
if (!patchedPreviews) {
  throw new Error('OpenPencil preview module not found')
}
const dir = join(root, 'dist')
await copyFile(
  join(root, 'node_modules/@expo-google-fonts/noto-sans-sc/LICENSE_FONT'),
  join(dir, 'NotoSansSC-OFL.txt')
)
const html = await readFile(join(dir, 'index.html'), 'utf8')
const script = html.match(/src="([^"]+\.js)"/)[1]
const manifest = JSON.parse(await readFile(join(import.meta.dirname, 'orca-plugin.json'), 'utf8'))
const outfile = join(dir, 'mcp.cjs')
manifest.contributes.mcpServers[0].args = [outfile]
await writeFile(join(dir, 'orca-plugin.json'), JSON.stringify(manifest, null, 2))
for (const name of ['worker.mjs', 'endpoint.mjs']) {
  await copyFile(join(import.meta.dirname, name), join(dir, name))
}
await require('esbuild').build({
  entryPoints: [join(import.meta.dirname, 'mcp.mjs')],
  bundle: true,
  platform: 'node',
  outfile,
  minify: true
})
const entry = `<body style="margin:0"><div id="app"></div><script type="module" src="${
  script
}"></script></body></html>`
await writeFile(join(dir, 'index.html'), entry)
await writeFile(join(root, 'shell.html'), buildPluginGuestShellHtml(entry, 'editor'))
const types = {}
let total = 0
for (const path of await readdir(dir, { recursive: true })) {
  const info = await stat(join(dir, path))
  if (!info.isFile()) {
    continue
  }
  const type = pluginFrameContentType(path)
  if (
    info.size >
    (isCheckedPluginFrameType(type)
      ? limits.PLUGIN_FRAME_CHECKED_MAX_BYTES
      : limits.PLUGIN_FRAME_ASSET_MAX_BYTES)
  ) {
    throw new Error(`Oversize ${path}`)
  }
  total += info.size
  types[`/${path.replaceAll('\\', '/')}`] = type
}
console.log('Built', Object.keys(types).length, 'files', total, 'bytes')
await writeFile(
  join(root, 'guest.json'),
  JSON.stringify({ types, scheme: PLUGIN_FRAME_CUSTOM_SCHEME, csp: PLUGIN_GUEST_CSP })
)
