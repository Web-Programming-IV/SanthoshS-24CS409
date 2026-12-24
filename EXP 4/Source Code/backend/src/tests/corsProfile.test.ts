import 'dotenv/config'
import assert from 'node:assert/strict'
import test from 'node:test'
import { createServer } from 'node:http'
import app from '../app.js'

async function withServer<T>(run: (url: string) => Promise<T>): Promise<T> {
  const server = createServer(app)
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  assert.ok(address && typeof address !== 'string')
  try { return await run(`http://127.0.0.1:${address.port}`) }
  finally { await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())) }
}

test('localhost Vite preflight permits profile GET/PATCH and auth/content-type headers', async () => {
  await withServer(async url => {
    const origin = 'http://localhost:5173'
    const response = await fetch(`${url}/api/profile`, {
      method: 'OPTIONS',
      headers: {
        Origin: origin,
        'Access-Control-Request-Method': 'PATCH',
        'Access-Control-Request-Headers': 'authorization,content-type',
      },
    })
    assert.equal(response.status, 204)
    assert.equal(response.headers.get('access-control-allow-origin'), origin)
    const methods = (response.headers.get('access-control-allow-methods') ?? '').toUpperCase().split(',').map(value => value.trim())
    assert.ok(methods.includes('GET'))
    assert.ok(methods.includes('PATCH'))
    const allowedHeaders = (response.headers.get('access-control-allow-headers') ?? '').toLowerCase()
    assert.match(allowedHeaders, /authorization/)
    assert.match(allowedHeaders, /content-type/)
    assert.notEqual(response.headers.get('access-control-allow-origin'), '*')
  })
})

test('mounted profile GET rejects a missing Firebase token with 401', async () => {
  await withServer(async url => {
    const response = await fetch(`${url}/api/profile`, { headers: { Origin: 'http://localhost:5173' } })
    assert.equal(response.status, 401)
    assert.equal((await response.json()).code, 'AUTH_TOKEN_REQUIRED')
  })
})

test('mounted profile GET rejects a malformed Firebase token with 401', async () => {
  await withServer(async url => {
    const response = await fetch(`${url}/api/profile`, {
      headers: { Origin: 'http://localhost:5173', Authorization: 'Bearer synthetic.invalid.token' },
    })
    assert.equal(response.status, 401)
    assert.equal((await response.json()).code, 'AUTH_TOKEN_INVALID')
  })
})
