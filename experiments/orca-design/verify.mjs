import assert from 'node:assert/strict'
import { join, resolve } from 'node:path'
import { mkdtemp, copyFile, writeFile } from 'node:fs/promises'
import { _electron as electron } from 'playwright'
import { PNG } from 'pngjs'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { z } from 'zod'
import { steps } from './demo.mjs'

const root = resolve(process.argv[2])
const out = await mkdtemp(join(root, 'proof-'))
console.log(out)
const report = []
let previous
async function run(name, from, changes) {
  const profile = await mkdtemp(join(root, `device-${name}-`))
  const file = join(profile, 'sample.orcadesign')
  if (from) {
    await copyFile(from.file, file)
  }
  const app = await electron.launch({
    args: [join(import.meta.dirname, 'host.cjs'), '--force-device-scale-factor=1'],
    env: {
      ...process.env,
      ORCA_BACKGROUND_LAUNCH: '1',
      ORCA_DESIGN_PROBE: JSON.stringify({ root, profile })
    }
  })
  app.process().stderr.on('data', (chunk) => console.error(chunk.toString().slice(0, 600)))
  const server = new McpServer({ name: 'design-probe', version: '1' })
  const client = new Client({ name: 'scripted-agent', version: '1' })
  try {
    const page = await app.firstWindow({ timeout: 15000 })
    page.on('pageerror', (e) => console.error(e))
    const cdp = await page.context().newCDPSession(page)
    await page.waitForFunction(() => window.checkpoint?.revision === 0, null, { timeout: 20000 })
    assert.equal(
      await app.evaluate(({ BrowserWindow }) =>
        BrowserWindow.getAllWindows().some((w) => w.isVisible())
      ),
      false
    )
    let revision = 0
    async function capture(label) {
      const { scene } = await page.evaluate(() => window.checkpoint)
      const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' })
      const png = Buffer.from(data, 'base64')
      await writeFile(join(out, `${label}.png`), png)
      const { data: pixels, width, height } = PNG.sync.read(png)
      assert.deepEqual([width, height], [960, 640])
      const same = previous?.equals(pixels)
      previous = pixels
      console.log(
        label,
        scene.nodes.length,
        'layers',
        png.length,
        'bytes',
        same ? 'identical' : 'changed'
      )
      report.push({ label, layers: scene.nodes.length, same })
      return { scene, same }
    }
    let current = await capture(`${name}0`)
    if (from) {
      assert.deepEqual(current.scene, from.scene)
      assert.equal(current.same, true)
    }
    server.registerTool(
      'design_apply',
      { inputSchema: { operations: z.array(z.record(z.string(), z.unknown())) } },
      async ({ operations }) => {
        const start = performance.now()
        revision++
        await app.evaluate(
          ({ BrowserWindow }, payload) =>
            BrowserWindow.getAllWindows()[0].webContents.send('design-probe', {
              orca: 1,
              kind: 'evt',
              event: 'plugin.push',
              payload: { kind: 'message', event: 'design.apply', payload }
            }),
          { operations, revision }
        )
        await page.waitForFunction((r) => window.checkpoint?.revision === r, revision, {
          timeout: 10000
        })
        const ms = Math.round(performance.now() - start)
        current = await capture(name + revision)
        report.at(-1).ms = ms
        assert.equal(current.same, false)
        return { content: [{ type: 'text', text: JSON.stringify({ ms, revision }) }] }
      }
    )
    const [a, b] = InMemoryTransport.createLinkedPair()
    await server.connect(b)
    await client.connect(a)
    for (const operations of changes) {
      const result = await client.callTool({ name: 'design_apply', arguments: { operations } })
      console.log(result.content[0].text)
      assert.ok(!result.isError)
    }
    const target = join(out, `${name}.orcadesign`)
    await copyFile(file, target)
    return { file: target, scene: current.scene }
  } finally {
    await client.close()
    await server.close()
    await app.close()
  }
}
const first = await run('A', null, steps.slice(0, 4))
const second = await run('B', first, steps.slice(4))
const third = await run('C', second, [])
assert.equal(first.scene.nodes.length, 13)
assert.equal(third.scene.nodes.find((n) => n.id === 'place').props.text, 'Lowlands')
assert.equal(third.scene.nodes.find((n) => n.id === 'action').parent, 'button')
await writeFile(join(out, 'report.json'), JSON.stringify(report, null, 2))
console.log('PASS')
