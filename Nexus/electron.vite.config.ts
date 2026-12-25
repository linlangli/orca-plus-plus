import { packagePty } from './desktop/main/pty-build'
import { resolve } from 'node:path'
import { readFileSync } from 'node:fs'
import { defineConfig } from 'electron-vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

function entry(source: string) {
  return {
    build: {
      externalizeDeps: false,
      rollupOptions: {
        input: resolve(source),
        output: { format: 'cjs' as const, entryFileNames: 'index.cjs' }
      }
    }
  }
}
export default defineConfig({
  main: {
    ...entry('desktop/main/index.ts'),
    plugins: [{ name: 'nexus-pty', closeBundle: packagePty }]
  },
  preload: entry('desktop/preload/index.ts'),
  renderer: {
    root: resolve('desktop/renderer'),
    base: './',
    resolve: {
      alias: { '@renderer': resolve('../src/renderer/src'), '@': resolve('../src/renderer/src') }
    },
    plugins: [
      react(),
      {
        name: 'nexus-theme',
        enforce: 'pre',
        transform(source, id) {
          if (!id.endsWith('/workbench.css')) {
            return
          }
          const file = resolve('../src/renderer/src/assets/main.css')
          this.addWatchFile(file)
          const tokens = readFileSync(file, 'utf8').match(
            /^(?:@theme(?: inline)?|:root|\.dark)(?:,[^{]+)? \{[^{}]*\}/gm
          )
          if (!tokens?.length) {
            throw new Error('Missing Orca theme tokens')
          }
          return `${source}\n${tokens.join('\n')}`
        }
      },
      tailwindcss()
    ],
    build: { rollupOptions: { input: resolve('desktop/renderer/index.html') } }
  }
})
