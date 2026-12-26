import { readFile } from 'node:fs/promises'
import { build } from 'esbuild'
import { join } from 'node:path'
import { cpSync, rmSync } from 'node:fs'
import { binPathFor } from '@vscode/ripgrep-universal'

const out = join(import.meta.dirname, 'out')
const rg = binPathFor({ os: process.platform, arch: process.arch })
cpSync(rg, join(out, 'ripgrep', process.platform === 'win32' ? 'rg.exe' : 'rg'))
rmSync(join(out, 'modules'), { recursive: true, force: true })
await build({
  absWorkingDir: import.meta.dirname,
  entryPoints: {
    host: 'host/bootstrap/main.ts',
    cli: 'client/cli.ts',
    process: 'core/packages/process-host/src/run-process.ts'
  },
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

if (process.platform === 'win32') {
  await import('./scripts/windows-addons.mjs')
}
if (process.argv.includes('--package')) {
  await import('./scripts/package-runtime.mjs')
}
