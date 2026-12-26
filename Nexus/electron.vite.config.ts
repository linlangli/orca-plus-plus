import { packagePty } from './desktop/main/pty-build'
import { resolve } from 'node:path'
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
      alias: { '@renderer': resolve('core/renderer/src'), '@': resolve('core/renderer/src') }
    },
    plugins: [react(), tailwindcss()],
    build: { rollupOptions: { input: resolve('desktop/renderer/index.html') } }
  }
})
