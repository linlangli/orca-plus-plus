import { readFile } from 'node:fs/promises'
import { build } from 'esbuild'
import { join } from 'node:path'
import { cpSync, mkdirSync, rmSync } from 'node:fs'
import { binPathFor } from '@vscode/ripgrep-universal'

const out = join(import.meta.dirname, 'out')
const rg = binPathFor({ os: process.platform, arch: process.arch })
cpSync(rg, join(out, 'ripgrep', process.platform === 'win32' ? 'rg.exe' : 'rg'))
rmSync(join(out, 'modules'), { recursive: true, force: true })
await build({
  absWorkingDir: import.meta.dirname,
  entryPoints: { host: 'host/bootstrap/main.ts', cli: 'client/cli.ts' },
  outdir: 'out',
  outExtension: { '.js': '.mjs' },
  bundle: true,
  loader: { '.html': 'text' },
  plugins: [
    {
      name: 'phone-script',
      setup(context) {
        context.onLoad({ filter: /[/\\]remote[/\\]phone\.js$/ }, async ({ path }) => ({
          contents: await readFile(path, 'utf8'),
          loader: 'text'
        }))
      }
    }
  ],
  platform: 'node',
  format: 'esm',
  target: 'node24',
  splitting: true,
  chunkNames: 'modules/[name]-[hash]',
  logLevel: 'info',
  banner: {
    js: "import {createRequire as nexusRequire} from 'node:module'; const require=nexusRequire(import.meta.url),__filename=import.meta.filename,__dirname=import.meta.dirname;"
  },
  external: ['bufferutil', 'utf-8-validate']
})

if (process.argv.includes('--package')) {
  const { currentTarget } =
    await import('../config/scripts/orcad-distribution/prebuilds/server-build-target.mjs')
  const { ensurePinnedNodeExecutable, copyPinnedNodeExecutable } =
    await import('../config/scripts/orcad-distribution/prebuilds/pinned-node-downloads.mjs')
  const { nodeRuntimeAsset } = await import('../src/shared/node-runtime/node-runtime-pin.ts')
  const target = currentTarget()
  const destination = join(import.meta.dirname, 'out', 'runtime')
  mkdirSync(destination, { recursive: true })
  const source = await ensurePinnedNodeExecutable({ target })
  const binary = join(destination, process.platform === 'win32' ? 'node.exe' : 'node')
  if (
    !(await copyPinnedNodeExecutable(source, binary, nodeRuntimeAsset(target).executableSha256))
  ) {
    throw new Error('Node runtime verification failed')
  }
}
