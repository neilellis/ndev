import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

import { routeProblem } from '../scripts/ndev/proof-routes.mjs'

const executable = join(fileURLToPath(new URL('../', import.meta.url)), 'bin/ndev')

function git(root, ...args) {
  const result = spawnSync('git', ['-C', root, '-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], { encoding: 'utf8' })
  assert.equal(result.status, 0, `git ${args.join(' ')}: ${result.stderr}`)
  return result.stdout.trim()
}

function write(root, files) {
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, name)), { recursive: true })
    writeFileSync(join(root, name), text)
  }
}

const NEXT_APP = {
  'apps/web/package.json': '{"dependencies":{"next":"15.0.0"}}\n',
  'apps/web/app/page.tsx': 'export default function Home() { return null }\n',
  'apps/web/app/layout.tsx': 'export default function Layout() { return null }\n',
  'apps/web/app/(marketing)/pricing/page.tsx': 'export default function Pricing() { return null }\n',
  'apps/web/app/settings/page.tsx': 'export default function Settings() { return null }\n',
  'apps/web/app/settings/Form.tsx': 'export const Form = () => null\n',
  'apps/web/app/posts/[id]/page.tsx': 'export default function Post() { return null }\n',
  'apps/web/app/_private/page.tsx': 'export default function Hidden() { return null }\n',
  'apps/web/app/@modal/login/page.tsx': 'export default function Login() { return null }\n',
  'apps/web/app/api/items/route.ts': 'export function GET() {}\n',
  'apps/web/src/pages/legacy.tsx': 'export default function Legacy() { return null }\n',
  'apps/web/src/pages/_app.tsx': 'export default function App() { return null }\n',
  'apps/web/src/pages/api/old.ts': 'export default function handler() {}\n',
  'apps/web/src/pages/blog/index.tsx': 'export default function Blog() { return null }\n',
}

function repository(t, config) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'ndev-proof-routes-')))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  git(root, 'init', '-q', '-b', 'main')
  write(root, { ...NEXT_APP, '.ndev.json': `${JSON.stringify(config)}\n` })
  git(root, 'add', '-A')
  git(root, 'commit', '-qm', 'base')
  return root
}

function routes(root, args = []) {
  const result = spawnSync(executable, ['proof', 'routes', ...args, '--json'], { cwd: root, encoding: 'utf8' })
  assert.ifError(result.error)
  return { status: result.status, json: JSON.parse(result.stdout) }
}

const web = { command: 'pnpm run dev', cwd: 'apps/web', port: 3000, ready: 'http://localhost:3000/' }

test('routes lists the pages that a Next.js app defines, with the file of each, and the configured routes as hints', t => {
  const root = repository(t, { devServers: { web: { ...web, routes: ['/', '/about'] } } })
  const result = routes(root)
  assert.equal(result.status, 0, JSON.stringify(result.json))
  const [server] = result.json.result.servers
  assert.equal(server.name, 'web')
  assert.equal(server.framework, 'next')
  assert.deepEqual(server.hints, ['/', '/about'])
  assert.deepEqual(server.pages.map(page => [page.route, page.file, page.dynamic]), [
    ['/', 'apps/web/app/page.tsx', false],
    ['/blog', 'apps/web/src/pages/blog/index.tsx', false],
    ['/legacy', 'apps/web/src/pages/legacy.tsx', false],
    ['/login', 'apps/web/app/@modal/login/page.tsx', false],
    ['/posts/[id]', 'apps/web/app/posts/[id]/page.tsx', true],
    ['/pricing', 'apps/web/app/(marketing)/pricing/page.tsx', false],
    ['/settings', 'apps/web/app/settings/page.tsx', false],
  ])
})

test('routes with --base marks each page whose folder holds a changed file, and lists the changed files', t => {
  const root = repository(t, { devServers: { web } })
  git(root, 'switch', '-q', '-c', 'feature')
  write(root, { 'apps/web/app/settings/Form.tsx': 'export const Form = () => "changed"\n' })
  git(root, 'commit', '-qam', 'change the form')
  const result = routes(root, ['--base', 'main'])
  assert.equal(result.status, 0, JSON.stringify(result.json))
  const [server] = result.json.result.servers
  assert.deepEqual(server.hints, [])
  assert.deepEqual(server.pages.filter(page => page.changed).map(page => page.route), ['/settings'])
  assert.deepEqual(server.changed, ['apps/web/app/settings/Form.tsx'])
})

test('routes refuses a server that .ndev.json does not list', t => {
  const root = repository(t, { devServers: { web } })
  const result = routes(root, ['--servers', 'admin'])
  assert.equal(result.status, 2)
  assert.match(result.json.error.message, /No dev server is named admin in \.ndev\.json\. Listed: web\./)
})

test('a route must be a concrete path on the dev server', () => {
  assert.equal(routeProblem('/settings?tab=team'), undefined)
  assert.equal(routeProblem('/'), undefined)
  for (const [route, says] of [
    ['settings', /start with "\/"/],
    ['//evil.example/', /start with "\/"/],
    ['https://example.com/', /start with "\/"/],
    ['/posts/[id]', /dynamic segment \[id\]/],
    ['/a/../b', /"\.\."/],
    ['/a b', /space or control/],
    ['/a#top', /"#"/],
    [`/${'a'.repeat(300)}`, /longer than 200/],
    [42, /a string/],
  ]) assert.match(routeProblem(route) ?? 'accepted', says, String(route))
})
