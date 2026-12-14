import assert from 'node:assert/strict'
import { join, resolve } from 'node:path'
import { mkdtemp, readFile, copyFile, writeFile } from 'node:fs/promises'
import { _electron as electron } from 'playwright'
import { PNG } from 'pngjs'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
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

  const client = new Client({ name: 'scripted-agent', version: '1' })
  try {
    const page = await app.firstWindow({ timeout: 15000 })
    page.on('pageerror', (e) => console.error(e))
    const cdp = await page.context().newCDPSession(page)
    page.setDefaultTimeout(8000)
    await client.connect(
      new StdioClientTransport({ command: process.execPath, args: [join(root, 'dist', 'mcp.cjs')] })
    )
    const click = (name) => page.getByRole('button', { name, exact: true }).click()
    await click('连接 Agent')
    const key = (await page.locator('footer input').inputValue()).match(/[a-f0-9]{48}/)[0]
    async function tool(name, params = {}) {
      const result = await client.callTool({ name, arguments: { key, ...params } })
      assert.ok(!result.isError, result.content[0].text)
      return JSON.parse(result.content[0].text)
    }
    assert.equal(
      await app.evaluate(({ BrowserWindow }) =>
        BrowserWindow.getAllWindows().some((w) => w.isVisible())
      ),
      false
    )
    let revision = 0
    async function capture(label) {
      const scene = await tool('design_read')
      await page.evaluate(
        () =>
          new Promise((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
          )
      )
      const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' })
      const png = Buffer.from(data, 'base64')
      await writeFile(join(out, `${label}.png`), png)
      const { width, height } = PNG.sync.read(png)
      assert.deepEqual([width, height], [960, 640])
      const clip = await page.locator('canvas').boundingBox()
      const shot = await cdp.send('Page.captureScreenshot', {
        format: 'png',
        clip: { ...clip, scale: 1 }
      })
      const canvasPixels = PNG.sync.read(Buffer.from(shot.data, 'base64')).data
      const same = previous?.equals(canvasPixels)
      previous = canvasPixels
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
    for (const operations of changes) {
      const start = performance.now()
      await tool('design_apply', { operations })
      current = await capture(name + ++revision)
      report.at(-1).ms = Math.round(performance.now() - start)
      assert.equal(current.same, false)
    }
    if (name === 'A') {
      for (const format of ['PNG', 'SVG']) {
        const saved = app.waitForEvent('console', {
          predicate: (message) => message.text() === `Saved Design.${format.toLowerCase()}`,
          timeout: 5000
        })
        await click(format)
        await saved
      }
      await click('断开')
      for (const suffix of ['png', 'svg']) {
        const path = join(profile, `Design.${suffix}`)
        const data = await readFile(path)
        if (suffix === 'png') {
          assert.ok(PNG.sync.read(data).width > 0)
        } else {
          assert.match(data.toString(), /<svg/)
        }
        await copyFile(path, join(out, `Design.${suffix}`))
      }
    } else {
      await click('断开')
    }
    const target = join(out, `${name}.orcadesign`)
    await copyFile(file, target)
    return { file: target, scene: current.scene }
  } finally {
    await client.close()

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
