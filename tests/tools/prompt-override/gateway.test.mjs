import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { test, onTestFinished } from 'vitest'
import { listen } from '../../../plugins/prompt-override/gateway.mjs'

test('local credentials authorize only their fixed upstream and never reach it', async () => {
  const seen = []
  const upstream = createServer((req, res) => {
    seen.push({ path: req.url, headers: req.headers })
    res.writeHead(302, { location: '/other' })
    res.end()
  })
  upstream.listen(0, '127.0.0.1')
  await once(upstream, 'listening')
  onTestFinished(() => {
    upstream.close()
    upstream.closeAllConnections()
  })
  const gateway = await listen(
    {
      routes: [
        {
          agent: 'codex',
          token: 'local-test',
          key: 'upstream-test',
          baseUrl: `http://127.0.0.1:${upstream.address().port}/private/v1`
        }
      ]
    },
    0
  )
  onTestFinished(() => {
    gateway.close()
    gateway.closeAllConnections()
  })
  const base = `http://127.0.0.1:${gateway.address().port}`
  const headers = { authorization: 'Bearer local-test' }
  assert.equal((await fetch(`${base}/v1/models`)).status, 401)
  assert.equal(
    (await fetch(`${base}/v1/models`, { headers: { ...headers, origin: 'https://example.com' } }))
      .status,
    403
  )
  assert.equal((await fetch(`${base}/admin`, { headers })).status, 404)
  const response = await fetch(`${base}/v1/models?key=local-test`, {
    headers: { ...headers, cookie: 'local-test' },
    redirect: 'manual'
  })
  assert.equal(response.status, 302)
  assert.equal(response.headers.has('location'), false)
  assert.equal(seen.length, 1)
  assert.equal(seen[0].path, '/private/v1/models')
  assert.equal(seen[0].headers.authorization, 'Bearer upstream-test')
  assert.equal(JSON.stringify(seen).includes('local-test'), false)
})
