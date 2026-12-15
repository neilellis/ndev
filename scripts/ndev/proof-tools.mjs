import { randomBytes, timingSafeEqual } from 'node:crypto'
import { createConnection, createServer } from 'node:net'
import { join } from 'node:path'

import { CliError } from './common.mjs'
import { devServers } from './dev-servers.mjs'
import { routeProblem } from './proof-routes.mjs'
import { capture, cellsOf } from './proof-snapshots.mjs'
import { slug } from '../../skills/responsive-check/scripts/responsive-lib.mjs'

const REASON_LIMIT = 500
const REQUEST_LIMIT = 65_536
const list = value => typeof value === 'string' ? value.split(',').map(entry => entry.trim()).filter(Boolean) : value

class Refusal extends Error {
  constructor(message, repair) {
    super(message)
    this.repair = repair
  }
}

function checked(request, { root, settings, ledger, budgeted }) {
  let servers
  try {
    servers = devServers(root).servers
  } catch (error) {
    if (!(error instanceof CliError)) throw error
    throw new Refusal(error.message, error.repair)
  }
  if (typeof request.server !== 'string' || !Object.hasOwn(servers, request.server)) {
    throw new Refusal(`No dev server is named ${request.server ?? '(none)'} in .ndev.json. Listed: ${Object.keys(servers).join(', ') || 'none'}.`, 'Pass a listed server with --server <name>; ndev proof routes lists them.')
  }
  const listed = list(request.routes)
  if (!Array.isArray(listed) || listed.length === 0) throw new Refusal('Give the routes to snapshot with --routes /a,/b.', 'ndev proof routes lists the pages of each dev server and the configured routes.')
  const problem = listed.map(routeProblem).find(Boolean)
  if (problem) throw new Refusal(`Refused: ${problem}.`, 'Give concrete paths that the dev server serves; ndev proof routes lists its pages.')
  const routes = [...new Set(listed)]
  const folders = new Map()
  for (const route of routes) {
    const folder = slug(route)
    if (folders.has(folder)) throw new Refusal(`Refused: ${folders.get(folder)} and ${route} would share the image folder ${folder}.`, 'Snapshot one of them in this request, and the other in a request of its own.')
    folders.set(folder, route)
  }
  const reason = typeof request.reason === 'string' ? request.reason.trim() : ''
  if (reason === '') throw new Refusal('Give the reason for this snapshot with --reason "<which changed file shows on these pages>".', 'Add --reason, in one sentence.')
  if (reason.length > REASON_LIMIT) throw new Refusal(`The reason is ${reason.length} characters, and the limit is ${REASON_LIMIT}.`, 'Give the reason in one sentence.')
  let cells
  try {
    cells = cellsOf(settings, { viewports: list(request.viewports), schemes: list(request.schemes) })
  } catch (error) {
    throw new Refusal(error.message, error.repair)
  }
  if (!budgeted) return { server: request.server, routes, reason, cells }
  const budget = settings.snapshots
  const raise = key => `Choose fewer, or raise proof.snapshots.${key} in .ndev.json on the base branch.`
  const ran = ledger.filter(entry => entry.outcome !== 'refused')
  if (ran.length + 1 > budget.maxCalls) throw new Refusal(`This would be snapshot call ${ran.length + 1}, and proof.snapshots.maxCalls is ${budget.maxCalls}.`, `Judge from the snapshots already taken, or raise proof.snapshots.maxCalls in .ndev.json on the base branch.`)
  const distinct = new Set([...ran.flatMap(entry => entry.routes.map(route => `${entry.server} ${route}`)), ...routes.map(route => `${request.server} ${route}`)])
  if (distinct.size > budget.maxRoutes) throw new Refusal(`This would snapshot ${distinct.size} routes, and proof.snapshots.maxRoutes is ${budget.maxRoutes}.`, raise('maxRoutes'))
  const total = ran.reduce((sum, entry) => sum + entry.cells, 0) + routes.length * cells.viewports.length * cells.schemes.length
  if (total > budget.maxCells) throw new Refusal(`This would take ${total} cells in all, and proof.snapshots.maxCells is ${budget.maxCells}.`, `Choose fewer routes, viewports or schemes, or raise proof.snapshots.maxCells in .ndev.json on the base branch.`)
  return { server: request.server, routes, reason, cells }
}

export function snapshotTools({ root, out, base, settings }) {
  const ledger = []
  const cells = []
  const folder = join(out, 'snapshots')
  async function run(request, budgeted) {
    const call = ledger.length + 1
    const shown = {
      server: String(request?.server ?? ''), routes: (Array.isArray(list(request?.routes)) ? list(request.routes) : []).map(String),
      viewports: list(request?.viewports) ?? settings.viewports.map(viewport => viewport.name), schemes: list(request?.schemes) ?? settings.schemes,
      reason: String(request?.reason ?? '').trim().slice(0, REASON_LIMIT),
    }
    let valid
    try {
      valid = checked(request ?? {}, { root, settings, ledger, budgeted })
    } catch (error) {
      if (!(error instanceof Refusal)) throw error
      const entry = { call, ...shown, outcome: 'refused', cells: 0, findings: 0, error: error.message, repair: error.repair }
      ledger.push(entry)
      return entry
    }
    const viewports = valid.cells.viewports.map(viewport => viewport.name)
    const described = { call, server: valid.server, routes: valid.routes, viewports, schemes: valid.cells.schemes, reason: valid.reason }
    try {
      const taken = await capture(root, { servers: [{ name: valid.server, routes: valid.routes }], settings, cells: valid.cells, out: folder, tag: String(call), base })
      cells.push(...taken)
      const entry = { ...described, outcome: 'shot', cells: taken.length, findings: taken.reduce((sum, cell) => sum + cell.findings.length, 0) }
      ledger.push(entry)
      return { ...entry, images: taken.map(cell => ({ route: cell.route, viewport: cell.viewport, scheme: cell.scheme, image: join(folder, cell.image), base: cell.base ? join(folder, cell.base.image) : null, findings: cell.findings })) }
    } catch (error) {
      const entry = { ...described, outcome: 'failed', cells: 0, findings: 0, error: error.message, repair: error.repair ?? 'Run ndev proof snapshots --local with the same server and routes to see the fault.' }
      ledger.push(entry)
      return entry
    }
  }
  return { handle: request => run(request, true), unbudgeted: request => run(request, false), ledger, cells, folder }
}

export async function serveTools(tools) {
  const token = randomBytes(24).toString('hex')
  const expected = Buffer.from(token)
  const sockets = new Set()
  let queue = Promise.resolve()
  const server = createServer(socket => {
    let buffer = ''
    sockets.add(socket)
    socket.on('close', () => sockets.delete(socket))
    socket.setEncoding('utf8')
    socket.on('error', () => socket.destroy())
    socket.on('data', chunk => {
      buffer += chunk
      const end = buffer.indexOf('\n')
      if (end === -1) {
        if (Buffer.byteLength(buffer) > REQUEST_LIMIT) {
          buffer = ''
          socket.end(`${JSON.stringify({ error: `The request is over ${REQUEST_LIMIT} bytes.` })}\n`)
        }
        return
      }
      const line = buffer.slice(0, end)
      buffer = ''
      let message
      try {
        message = JSON.parse(line)
      } catch {
        socket.end(`${JSON.stringify({ error: 'The request is not JSON.' })}\n`)
        return
      }
      const given = Buffer.from(typeof message?.token === 'string' ? message.token : '')
      if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
        socket.end(`${JSON.stringify({ error: 'The request has the wrong token.' })}\n`)
        return
      }
      queue = queue.then(() => tools.handle(message.request)).then(
        answer => socket.end(`${JSON.stringify({ answer })}\n`),
        error => socket.end(`${JSON.stringify({ error: error.message, repair: error.repair })}\n`),
      )
    })
  })
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  const address = `127.0.0.1:${server.address().port}:${token}`
  return {
    address,
    close: () => new Promise(resolve => {
      queue.finally(() => {
        server.close(() => resolve())
        for (const socket of sockets) socket.destroy()
      })
    }),
  }
}

function ask(address, request) {
  const [host, port, token] = address.split(':')
  return new Promise((resolve, reject) => {
    const socket = createConnection({ host, port: Number(port) })
    let buffer = ''
    socket.setEncoding('utf8')
    socket.on('connect', () => socket.write(`${JSON.stringify({ token, request })}\n`))
    socket.on('data', chunk => { buffer += chunk })
    socket.on('error', error => reject(new CliError(1, `The Proof tool server at ${host}:${port} cannot be reached: ${error.message}.`, { repair: 'The run that started this agent has ended; start it again with ndev proof run.' })))
    socket.on('end', () => {
      try {
        resolve(JSON.parse(buffer))
      } catch {
        reject(new CliError(1, `The Proof tool server at ${host}:${port} gave no answer: ${buffer.slice(0, 500) || 'nothing'}.`, { repair: 'Start the run again with ndev proof run.' }))
      }
    })
  })
}

export async function shoot(values) {
  const address = process.env.NDEV_PROOF_TOOLS
  if (!address) throw new CliError(2, 'ndev proof shoot runs only inside the Proof agent of ndev proof run, which serves the tool.', { repair: 'To take snapshots by hand, run ndev proof snapshots --local --out <dir> --routes <list>.' })
  const reply = await ask(address, { server: values.server, routes: values.routes, reason: values.reason, viewports: values.viewports, schemes: values.schemes })
  if (reply.error) throw new CliError(1, `The Proof tool server failed: ${reply.error}`, { repair: reply.repair ?? 'Start the run again with ndev proof run.' })
  const entry = reply.answer
  if (entry.outcome === 'refused') throw new CliError(2, `Snapshot request ${entry.call} refused: ${entry.error}`, { repair: entry.repair, details: entry })
  if (entry.outcome === 'failed') throw new CliError(1, `Snapshot request ${entry.call} failed: ${entry.error}`, { repair: entry.repair, details: entry })
  const lines = entry.images.map(image => `${image.route} ${image.viewport} ${image.scheme}: ${image.image}${image.base ? ` (base: ${image.base})` : ' (not on the base)'}${image.findings.map(finding => `; ${finding.severity} ${finding.check} ${finding.selector ?? ''} ${finding.detail ?? ''}`.trimEnd()).join('')}`)
  return { ...entry, text: [`Snapshot request ${entry.call}: ${entry.cells} cells of ${entry.server} ${entry.routes.join(', ')}, ${entry.findings} findings. Read each image:`, ...lines].join('\n') }
}
