import assert from 'node:assert/strict'
import { createConnection } from 'node:net'
import { test } from 'node:test'

import { routeProblem } from '../scripts/ndev/proof-routes.mjs'
import { serveTools } from '../scripts/ndev/proof-tools.mjs'

const connect = address => {
  const [host, port] = address.split(':')
  return new Promise((resolve, reject) => {
    const socket = createConnection({ host, port: Number(port) }, () => resolve(socket))
    socket.on('error', reject)
  })
}

const reply = socket => new Promise(resolve => {
  let buffer = ''
  socket.setEncoding('utf8')
  socket.on('data', chunk => { buffer += chunk })
  socket.on('close', () => resolve(buffer))
})

test('the tool server closes while a client holds a connection open and sends nothing', { timeout: 20_000 }, async () => {
  const served = await serveTools({ handle: async () => ({}) })
  const socket = await connect(served.address)
  const closed = reply(socket)
  await served.close()
  await closed
})

test('the tool server answers a request with no newline past its size limit, and drops it', { timeout: 20_000 }, async () => {
  const served = await serveTools({ handle: async () => assert.fail('an oversized request reached the handler') })
  try {
    const socket = await connect(served.address)
    const answer = reply(socket)
    socket.write('x'.repeat(70_000))
    assert.match(await answer, /The request is over 65536 bytes/)
  } finally {
    await served.close()
  }
})

test('the tool server refuses a wrong token of any length', { timeout: 20_000 }, async () => {
  const served = await serveTools({ handle: async () => assert.fail('a request with a wrong token reached the handler') })
  try {
    for (const token of ['short', served.address.split(':')[2].replace(/./, c => (c === 'a' ? 'b' : 'a')), 7]) {
      const socket = await connect(served.address)
      const answer = reply(socket)
      socket.write(`${JSON.stringify({ token, request: {} })}\n`)
      assert.match(await answer, /wrong token/)
    }
  } finally {
    await served.close()
  }
})

test('routeProblem refuses routes containing backslashes', () => {
  assert.match(routeProblem('/\\evil.com') ?? '', /backslash/)
  assert.match(routeProblem('/a/..\\b') ?? '', /backslash/)
  assert.equal(routeProblem('/settings'), undefined)
})
