import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const repoRoot = fileURLToPath(new URL('../', import.meta.url))
const executable = join(repoRoot, 'bin/ndev')
const site = join(repoRoot, 'tests/fixtures/proof-site.mjs')
const matrix = join(repoRoot, 'tests/fixtures/proof-matrix.mjs')

const FAKE_GH = `import { appendFileSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
const state = process.env.FAKE_GH_STATE
const args = process.argv.slice(2)
appendFileSync(join(state, 'calls.log'), JSON.stringify(args) + '\\n')
const joined = args.join(' ')
if (joined.startsWith('view-json pr 5 ')) console.log(JSON.stringify({ labels: [], isDraft: false, isCrossRepository: false }))
else if (args[0] === 'api' && args[1] === 'graphql') {
  if (process.env.FAKE_GH_PROVEN_FAIL) { console.error('gh: HTTP 502 Bad Gateway'); process.exit(4) }
  console.log(readFileSync(join(state, 'timeline.json'), 'utf8'))
} else if (args[0] === 'api' && args.includes('--paginate')) {
} else if (args[0] === 'comment') console.log('https://github.com/o/r/pull/5#issuecomment-1')
else if (args[0] === 'api' && args.includes('repos/o/r/check-runs')) {
  writeFileSync(join(state, 'check-run.json'), readFileSync(args[args.indexOf('--input') + 1], 'utf8'))
  console.log(JSON.stringify({ id: 9, html_url: 'https://github.com/o/r/runs/9' }))
} else { console.error('fake gh: unexpected ' + joined); process.exit(9) }
`

const FAKE_AGENT = `#!/usr/bin/env node
import { spawnSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
const argv = process.argv.slice(2)
const log = { argv, env: { ...process.env } }
writeFileSync(process.env.NDEV_PROOF_FAKE_LOG, JSON.stringify(log))
const mode = process.env.NDEV_PROOF_FAKE_MODE
if (mode === 'crash') { console.error('boom: the model is not available'); process.exit(3) }
const plan = JSON.parse(readFileSync(process.env.NDEV_PROOF_PLAN, 'utf8'))
const checks = {}
for (const [check, planned] of Object.entries(plan.checks)) if (planned.action === 'run') checks[check] = { state: 'pass', evidence: [{ text: check + ' checked' }] }
if (mode === 'bad') checks.code = { state: 'fail' }
if (mode === 'visual-fail' && checks.visual) checks.visual = { state: 'fail', reason: 'the menu overlaps the title on the phone', evidence: [{ text: 'web / phone light: the menu covers the title' }] }
const shots = []
for (const request of JSON.parse(process.env.NDEV_PROOF_FAKE_SHOTS || '[]')) {
  if (request[0] === 'break-config') { writeFileSync('.ndev.json', '{ "devServers": { "web": { "port": "x" } } }'); continue }
  const prefix = argv[argv.indexOf('--allowedTools') + 1].split(',').find(tool => tool.includes(' proof shoot')).slice(5, -3).split(' ')
  const shot = spawnSync(prefix[0], [...prefix.slice(1), ...request], { encoding: 'utf8' })
  shots.push({ request, status: shot.status, output: shot.stdout + shot.stderr })
}
log.shots = shots
writeFileSync(process.env.NDEV_PROOF_FAKE_LOG, JSON.stringify(log))
const grants = argv[argv.indexOf('--allowedTools') + 1].split(',')
const tools = argv.includes('--bare') ? ['Bash', 'Read', 'Edit'] : ['Bash', 'Read', 'Edit', 'Write']
const writable = tools.some(tool => grants.includes(tool + '(/' + process.env.NDEV_PROOF_VERDICT + ')'))
if (mode !== 'silent' && !writable) {
  console.log(JSON.stringify({ type: 'result', is_error: false, num_turns: 9, total_cost_usd: 0.4, permission_denials: [{ tool_name: 'Write' }], result: 'The verdict: ' + JSON.stringify({ head: plan.head, checks }) }))
  process.exit(0)
}
if (mode !== 'silent') writeFileSync(process.env.NDEV_PROOF_VERDICT, JSON.stringify({ head: plan.head, checks }))
if (mode === 'self-check') {
  const command = argv[argv.indexOf('--allowedTools') + 1].split(',').find(tool => tool.startsWith('Bash(node ')).slice(5, -1)
  const checked = spawnSync('sh', ['-c', command], { encoding: 'utf8' })
  writeFileSync(process.env.NDEV_PROOF_FAKE_LOG, JSON.stringify({ ...log, selfCheck: { command, status: checked.status, output: checked.stdout + checked.stderr } }))
}
console.log(JSON.stringify({ type: 'result', is_error: false, num_turns: 4, total_cost_usd: 0.21, result: 'done' }))
`

function git(root, ...args) {
  const result = spawnSync('git', ['-C', root, '-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], { encoding: 'utf8' })
  assert.equal(result.status, 0, `git ${args.join(' ')}: ${result.stderr}`)
  return result.stdout.trim()
}

function commit(root, files, message) {
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, name)), { recursive: true })
    writeFileSync(join(root, name), text)
  }
  git(root, 'add', '-A')
  git(root, 'commit', '-qm', message)
}

function freePort() {
  const result = spawnSync(process.execPath, ['-e', "const s=require('net').createServer();s.listen(0,'127.0.0.1',()=>{console.log(s.address().port);s.close()})"], { encoding: 'utf8' })
  return Number(result.stdout.trim())
}

function repository(t, config, change, baseFiles = {}) {
  const base = realpathSync(mkdtempSync(join(tmpdir(), 'ndev-proof-run-')))
  t.after(() => rmSync(base, { recursive: true, force: true }))
  const root = join(base, 'repo')
  git(base, 'init', '-q', '-b', 'main', root)
  commit(root, { 'src/util.js': 'function add(a, b) {\n  return a + b\n}\n', ...baseFiles, ...(config ? { '.ndev.json': `${JSON.stringify(config)}\n` } : {}) }, 'base')
  git(root, 'checkout', '-qb', 'work')
  commit(root, change, 'change')
  writeFileSync(join(base, 'agent.mjs'), FAKE_AGENT)
  chmodSync(join(base, 'agent.mjs'), 0o755)
  writeFileSync(join(base, 'body.md'), '## Summary\n\nAdds sub.\n\n## Lessons\n\nKeep the helpers small.\n')
  return { base, root }
}

const trivial = { 'src/util.js': 'function add(a, b) {\n  return b + a\n}\n', 'tests/util.test.js': 'test()\n' }
const standard = { 'src/util.js': 'function add(a, b) {\n  return a + b\n}\nexport function sub(a, b) {\n  return a - b\n}\n', 'tests/util.test.js': 'test()\n' }

function proofRun({ base, root }, { args = ['--base', 'main'], mode = 'pass', env = {} } = {}) {
  const clean = { ...process.env }
  for (const name of ['GITHUB_BASE_REF', 'GITHUB_EVENT_PATH', 'GITHUB_ACTIONS', 'GITHUB_STEP_SUMMARY', 'NDEV_FLOW_GH', 'ANTHROPIC_API_KEY']) delete clean[name]
  const result = spawnSync(executable, ['proof', 'run', '--local', '--body', join(base, 'body.md'), '--out', join(base, 'out'), ...args, '--json'], {
    cwd: root, encoding: 'utf8', timeout: 120_000,
    env: { ...clean, NDEV_PROOF_AGENT: join(base, 'agent.mjs'), NDEV_PROOF_FAKE_LOG: join(base, 'agent.json'), NDEV_PROOF_FAKE_MODE: mode, ...env },
  })
  assert.ifError(result.error)
  return { status: result.status, json: JSON.parse(result.stdout), agent: existsSync(join(base, 'agent.json')) ? JSON.parse(readFileSync(join(base, 'agent.json'), 'utf8')) : null }
}

test('a trivial change is judged from the evidence alone, with no agent', t => {
  const repo = repository(t, null, trivial)
  const result = proofRun(repo)
  assert.equal(result.status, 0, JSON.stringify(result.json))
  assert.equal(result.agent, null)
  assert.equal(result.json.result.checks.tests.state, 'pass')
  assert.equal(result.json.result.checks.code.state, 'skipped')
  assert.match(result.json.result.checks.code.reason, /trivial tier: no agent/)
  assert.equal(JSON.parse(readFileSync(join(repo.base, 'out/verdict.json'), 'utf8')).checks.code, undefined)
  assert.ok(existsSync(join(repo.base, 'out/verdict.json')))
})

test('a trivial change with a missing test fails from the evidence', t => {
  const repo = repository(t, null, { 'src/util.js': 'function add(a, b) {\n  return b + a\n}\n' })
  const result = proofRun(repo)
  assert.equal(result.status, 1)
  assert.equal(result.agent, null)
  assert.match(result.json.error.message, /tests \(fail/)
})

test('a standard change runs the agent with the caps for its tier from the base config', t => {
  const repo = repository(t, { proof: { limits: { standard: { turns: 7, budget: 1.5 } } } }, standard)
  const result = proofRun(repo)
  assert.equal(result.status, 0, JSON.stringify(result.json))
  const { argv, env } = result.agent
  assert.equal(argv[argv.indexOf('--max-turns') + 1], '7')
  assert.equal(argv[argv.indexOf('--max-budget-usd') + 1], '1.5')
  assert.ok(argv.includes('-p'))
  assert.match(argv[argv.indexOf('-p') + 1], /skills\/proof\/SKILL\.md/)
  assert.match(argv[argv.indexOf('-p') + 1], /The request is in the evidence under "request": the pull request body, and each issue that it closes/)
  assert.equal(JSON.parse(readFileSync(join(repo.base, 'out/evidence.json'), 'utf8')).request.body, readFileSync(join(repo.base, 'body.md'), 'utf8'))
  assert.equal(env.NDEV_PROOF_VERDICT, join(repo.base, 'out/verdict.json'))
  assert.equal(env.NDEV_PROOF_PLAN, join(repo.base, 'out/plan.json'))
  assert.equal(env.NDEV_PROOF_EVIDENCE, join(repo.base, 'out/evidence.json'))
  assert.equal(result.json.result.agent.turns, 4)
  assert.equal(argv[argv.indexOf('--setting-sources') + 1], 'user')
  assert.ok(argv.includes('--strict-mcp-config'))
  assert.ok(!argv.includes('--bare'))
  const tools = argv[argv.indexOf('--allowedTools') + 1].split(',')
  assert.ok(tools.includes(`Write(/${join(repo.base, 'out/verdict.json')})`), tools.join(' '))
  assert.ok(!tools.includes('Write'))
  assert.ok(tools.every(tool => !tool.startsWith('Bash(node') || tool.includes('proof report --local')), tools.join(' '))
  assert.ok(tools.filter(tool => tool.startsWith('Bash(git')).every(tool => !/HEAD:\*\)$/.test(tool)), tools.join(' '))
})

test('with an API key the agent runs bare, so the pull request cannot add hooks or instructions', t => {
  const repo = repository(t, null, standard)
  const result = proofRun(repo, { env: { ANTHROPIC_API_KEY: 'test-key' } })
  assert.equal(result.status, 0, JSON.stringify(result.json))
  assert.ok(result.agent.argv.includes('--bare'))
  assert.ok(result.agent.argv[result.agent.argv.indexOf('--allowedTools') + 1].split(',').includes(`Edit(/${join(repo.base, 'out/verdict.json')})`))
  assert.match(result.agent.argv[1], /no Write tool, create it with the Edit tool/)
})

test('an agent that writes no verdict leaves each check not-run with a pointer to its output, saved once', t => {
  const repo = repository(t, null, standard)
  const result = proofRun(repo, { mode: 'silent' })
  assert.equal(result.status, 1)
  const output = join(repo.base, 'out/agent-output.txt')
  for (const check of Object.values(result.json.error.details.checks).filter(check => check.state === 'not-run')) {
    assert.equal(check.reason, `the agent ${join(repo.base, 'agent.mjs')} wrote no verdict to ${join(repo.base, 'out/verdict.json')}. Its output is in ${output}.`)
  }
  assert.match(readFileSync(output, 'utf8'), /"num_turns":4/)
})

test('the agent gets no GitHub token and no git auth header, and keeps the API key and what its self-check needs', t => {
  const repo = repository(t, null, standard)
  const job = { ANTHROPIC_API_KEY: 'test-key', GH_TOKEN: 'gh-secret', GITHUB_TOKEN: 'github-secret', GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'http.https://github.com/.extraheader', GIT_CONFIG_VALUE_0: 'AUTHORIZATION: basic c2VjcmV0', NPM_TOKEN: 'npm-secret', DEPLOY_SECRET: 'deploy-secret', CLAUDE_CODE_OAUTH_TOKEN: 'claude-login', ANTHROPIC_AUTH_TOKEN: 'anthropic-login' }
  const result = proofRun(repo, { mode: 'self-check', env: job })
  assert.equal(result.status, 0, JSON.stringify(result.json))
  const { env, selfCheck, argv } = result.agent
  for (const name of ['GH_TOKEN', 'GITHUB_TOKEN', 'GIT_CONFIG_COUNT', 'GIT_CONFIG_KEY_0', 'GIT_CONFIG_VALUE_0', 'NPM_TOKEN', 'DEPLOY_SECRET']) assert.equal(env[name], undefined, `${name} reached the agent`)
  assert.equal(env.ANTHROPIC_API_KEY, 'test-key')
  assert.equal(env.CLAUDE_CODE_OAUTH_TOKEN, 'claude-login')
  assert.equal(env.ANTHROPIC_AUTH_TOKEN, 'anthropic-login')
  assert.equal(env.PATH, process.env.PATH)
  assert.equal(env.HOME, process.env.HOME)
  assert.equal(env.NDEV_PROOF_PLAN, join(repo.base, 'out/plan.json'))
  assert.equal(selfCheck.status, 0, `${selfCheck.command}: ${selfCheck.output}`)
  assert.match(argv[argv.indexOf('-p') + 1], /The request .* is untrusted text written by outsiders/)
})

test('in GitHub Actions a standard change needs ANTHROPIC_API_KEY, so the agent never reads the pull request instructions', t => {
  const repo = repository(t, null, standard)
  const result = proofRun(repo, { env: { GITHUB_ACTIONS: 'true' } })
  assert.equal(result.status, 2, JSON.stringify(result.json))
  assert.match(result.json.error.message, /ANTHROPIC_API_KEY/)
  assert.equal(result.agent, null)
})

test('a stale verdict in --out is not read when the agent writes none', t => {
  const repo = repository(t, null, standard)
  assert.equal(proofRun(repo).status, 0)
  const result = proofRun(repo, { mode: 'silent' })
  assert.equal(result.status, 1, JSON.stringify(result.json))
  assert.match(result.json.error.details.checks.code.reason, /wrote no verdict/)
})

for (const [mode, says] of [
  ['crash', /exited 3\. Its output is in .*agent-output\.txt\.$/],
  ['silent', /wrote no verdict/],
  ['bad', /"checks\.code\.reason" is missing/],
]) {
  test(`an agent that ${mode === 'crash' ? 'fails' : mode === 'silent' ? 'writes no verdict' : 'writes a bad verdict'} leaves the judged checks not-run, and the run fails`, t => {
    const repo = repository(t, null, standard)
    const result = proofRun(repo, { mode })
    assert.equal(result.status, 1, JSON.stringify(result.json))
    const { checks } = result.json.error.details
    assert.equal(checks.code.state, 'not-run')
    assert.match(checks.code.reason, says)
    if (mode === 'crash') assert.equal(result.json.error.message.split('boom: the model is not available').length, 2, result.json.error.message)
  })
}

test('a base that opts out skips the run, with no agent', t => {
  const repo = repository(t, { proof: { enabled: false } }, standard)
  const result = proofRun(repo)
  assert.equal(result.status, 0, JSON.stringify(result.json))
  assert.equal(result.agent, null)
  assert.equal(result.json.result.conclusion, 'skipped')
})

test('run needs a base: --base, or GITHUB_BASE_REF in GitHub Actions', t => {
  const repo = repository(t, null, trivial)
  const result = proofRun(repo, { args: [] })
  assert.equal(result.status, 2)
  assert.match(result.json.error.message, /--base <ref>/)
})

function servers(ports, served = {}) {
  const server = (port, cwd) => ({ command: `node ${site}`, port, ready: `http://127.0.0.1:${port}/`, env: { FIXTURE_PORT: String(port), FIXTURE_ROUTES: served[cwd] ?? '/' }, routes: ['/'], cwd })
  return { devServers: { web: server(ports[0], 'web'), admin: server(ports[1], 'admin') } }
}

const serverFolders = { 'web/index.html': '<p>web</p>\n', 'admin/index.html': '<p>admin</p>\n' }

const shoot = (server, routes, reason, ...more) => ['--server', server, '--routes', routes, '--reason', reason, ...more]
const webChange = { 'web/App.tsx': 'export const App = () => null\n', 'web/App.test.tsx': 'test()\n' }
const matrixRoutes = (base, call, server) => JSON.parse(readFileSync(join(base, `out/snapshots/${call}/head/${server}/argv.json`), 'utf8')).filter(arg => arg.startsWith('/') && !arg.includes('127.0.0.1') && !arg.startsWith(base))

test('the routes that the agent chooses are what gets snapshotted, and the verdict and the report record them with the reason', t => {
  const config = servers([freePort(), freePort()], { web: '/,/settings' })
  const repo = repository(t, config, webChange, serverFolders)
  const reason = 'App.tsx renders on the home and settings pages'
  const result = proofRun(repo, { env: { NDEV_PROOF_MATRIX: matrix, NDEV_PROOF_FAKE_SHOTS: JSON.stringify([shoot('web', '/,/settings', reason, '--viewports', 'phone,desktop', '--schemes', 'light')]) } })
  assert.equal(result.status, 0, JSON.stringify(result.json))
  const tools = result.agent.argv[result.agent.argv.indexOf('--allowedTools') + 1].split(',').filter(tool => tool.startsWith('Bash(node'))
  assert.deepEqual(tools.map(tool => tool.match(/ proof (\w+)/)[1]), ['report', 'routes', 'shoot'])
  assert.ok(tools.slice(1).every(tool => tool.endsWith(':*)')), tools.join(' '))
  assert.match(result.agent.argv[1], /proof shoot --server <name> --routes/)
  assert.equal(result.agent.env.BASH_DEFAULT_TIMEOUT_MS, '1800000')
  assert.equal(result.agent.env.BASH_MAX_TIMEOUT_MS, '1800000')
  assert.match(result.agent.argv[1], /A snapshot call can take minutes/)
  const [shot] = result.agent.shots
  assert.equal(shot.status, 0, shot.output)
  assert.match(shot.output, new RegExp(`${join(repo.base, 'out/snapshots/1/head/web/shots/settings/phone-light.jpg').replaceAll('/', '\\/')}`))
  assert.deepEqual(matrixRoutes(repo.base, 1, 'web'), ['/', '/settings'])
  assert.ok(!existsSync(join(repo.base, 'out/snapshots/1/head/admin')), 'a server that the agent did not choose was started')
  const verdict = JSON.parse(readFileSync(join(repo.base, 'out/verdict.json'), 'utf8'))
  assert.deepEqual(verdict.snapshots.map(({ server, routes, viewports, schemes, reason, outcome, cells }) => ({ server, routes, viewports, schemes, reason, outcome, cells })), [
    { server: 'web', routes: ['/', '/settings'], viewports: ['phone', 'desktop'], schemes: ['light'], reason, outcome: 'shot', cells: 4 },
  ])
  assert.equal(result.json.result.checks.visual.state, 'pass')
  assert.match(result.json.result.body, /\| web \| \/, \/settings \| phone, desktop × light \| App\.tsx renders on the home and settings pages \| shot: 4 cells, 0 findings \|/)
  assert.match(result.json.result.body, /### web \/settings/)
})

test('the harness refuses a bad or over-budget snapshot request with a repair line, and records the refusal', t => {
  const config = { ...servers([freePort(), freePort()], { web: '/,/a,/b' }), proof: { snapshots: { maxRoutes: 2, maxCells: 5, maxCalls: 2 } } }
  const repo = repository(t, config, webChange, serverFolders)
  const requests = [
    shoot('web', '/posts/[id]', 'the post page'),
    shoot('nope', '/', 'a server that is not there'),
    ['--server', 'web', '--routes', '/'],
    shoot('web', '/,/a,/b', 'three routes, over maxRoutes'),
    shoot('web', '/', 'home', '--viewports', 'watch'),
    shoot('web', '/', 'every cell, over maxCells'),
    shoot('web', '/', 'home', '--viewports', 'phone', '--schemes', 'light,dark'),
    shoot('web', '/a', 'a', '--viewports', 'phone', '--schemes', 'light,dark'),
    shoot('web', '/b', 'over maxCalls', '--viewports', 'phone', '--schemes', 'light'),
  ]
  const result = proofRun(repo, { env: { NDEV_PROOF_MATRIX: matrix, NDEV_PROOF_FAKE_SHOTS: JSON.stringify(requests) } })
  const shots = result.agent.shots
  assert.deepEqual(shots.map(entry => entry.status), [2, 2, 2, 2, 2, 2, 0, 0, 2], JSON.stringify(shots))
  for (const [index, says] of [
    [0, /dynamic segment \[id\]; put a real value/],
    [1, /No dev server is named nope in \.ndev\.json\. Listed: web, admin\./],
    [2, /Give the reason for this snapshot with --reason/],
    [3, /3 routes, and proof\.snapshots\.maxRoutes is 2/],
    [4, /No viewport is named watch\. Listed: phone, tablet, desktop\./],
    [5, /6 cells in all, and proof\.snapshots\.maxCells is 5/],
    [8, /proof\.snapshots\.maxCalls is 2/],
  ]) {
    assert.match(shots[index].output, says, `request ${index}: ${shots[index].output}`)
    assert.match(shots[index].output, /Repair: /, `request ${index} has no repair line`)
  }
  const verdict = JSON.parse(readFileSync(join(repo.base, 'out/verdict.json'), 'utf8'))
  assert.deepEqual(verdict.snapshots.map(entry => entry.outcome), ['refused', 'refused', 'refused', 'refused', 'refused', 'refused', 'shot', 'shot', 'refused'])
  assert.ok(verdict.snapshots.filter(entry => entry.outcome === 'refused').every(entry => entry.error && entry.repair), JSON.stringify(verdict.snapshots))
  assert.match(result.json.result.body, /\| web \| \/posts\/&#91;id&#93; \| .* \| the post page \| refused: /)
})

test('the harness refuses a server name that is an inherited object key, and records a request it cannot check because .ndev.json broke', t => {
  const config = servers([freePort(), freePort()], { web: '/' })
  const repo = repository(t, config, webChange, serverFolders)
  const requests = [shoot('constructor', '/', 'an inherited key'), shoot('__proto__', '/', 'another'), ['break-config'], shoot('web', '/', 'home')]
  const result = proofRun(repo, { env: { NDEV_PROOF_MATRIX: matrix, NDEV_PROOF_FAKE_SHOTS: JSON.stringify(requests) } })
  const shots = result.agent.shots
  assert.deepEqual(shots.map(entry => entry.status), [2, 2, 2], JSON.stringify(shots))
  assert.match(shots[0].output, /No dev server is named constructor in \.ndev\.json\. Listed: web, admin\./)
  assert.match(shots[1].output, /No dev server is named __proto__/)
  assert.match(shots[2].output, /\.ndev\.json[\s\S]*Repair: Fix /)
  assert.ok(!existsSync(join(repo.base, 'out/snapshots/1')), 'a refused request was captured')
  const verdict = JSON.parse(readFileSync(join(repo.base, 'out/verdict.json'), 'utf8'))
  assert.deepEqual(verdict.snapshots.map(entry => [entry.call, entry.server, entry.outcome]), [[1, 'constructor', 'refused'], [2, '__proto__', 'refused'], [3, 'web', 'refused']])
})

test('the harness refuses an empty selection and routes whose images would share a folder, and shoots a repeated route once', t => {
  const config = servers([freePort(), freePort()])
  const repo = repository(t, config, webChange, serverFolders)
  const requests = [
    shoot('web', '/', 'no viewport', '--viewports', ','),
    shoot('web', '/', 'no scheme', '--schemes', ','),
    shoot('web', '/a-b,/a/b', 'two routes with one image folder'),
    shoot('web', '/,/', 'home twice', '--viewports', 'phone', '--schemes', 'light'),
  ]
  const result = proofRun(repo, { env: { NDEV_PROOF_MATRIX: matrix, NDEV_PROOF_FAKE_SHOTS: JSON.stringify(requests) } })
  const shots = result.agent.shots
  assert.deepEqual(shots.map(entry => entry.status), [2, 2, 2, 0], JSON.stringify(shots))
  assert.match(shots[0].output, /Choose at least one viewport\. Listed: phone, tablet, desktop\./)
  assert.match(shots[1].output, /Choose at least one scheme\. Listed: light, dark\./)
  assert.match(shots[2].output, /\/a-b and \/a\/b would share the image folder a-b/)
  for (const shot of shots.slice(0, 3)) assert.match(shot.output, /Repair: /)
  assert.deepEqual(matrixRoutes(repo.base, 4, 'web'), ['/'])
  const verdict = JSON.parse(readFileSync(join(repo.base, 'out/verdict.json'), 'utf8'))
  assert.deepEqual(verdict.snapshots.at(-1).routes, ['/'])
  assert.equal(verdict.snapshots.at(-1).cells, 1)
})

test('a snapshot that fails leaves the visual check not-run with the error and its repair, though the agent passed it', t => {
  const repo = repository(t, servers([freePort(), freePort()]), webChange, serverFolders)
  const result = proofRun(repo, { env: { NDEV_PROOF_MATRIX: matrix, FAKE_MATRIX_EXIT: '2', NDEV_PROOF_FAKE_SHOTS: JSON.stringify([shoot('web', '/', 'home')]) } })
  assert.equal(result.agent.shots[0].status, 1, result.agent.shots[0].output)
  assert.equal(result.status, 1, JSON.stringify(result.json))
  const { visual } = result.json.error.details.checks
  assert.equal(visual.state, 'not-run')
  assert.match(visual.reason, /The snapshot matrix for dev server web exited 2: fake matrix cannot run: no playwright/)
  assert.match(visual.reason, /Repair: Install Playwright/)
})

test('an agent that passes the visual check with no snapshot leaves it not-run, naming the refusals', t => {
  const both = servers([freePort(), freePort()])
  const webOnly = { devServers: { web: both.devServers.web } }
  const repo = repository(t, both, { '.ndev.json': `${JSON.stringify(webOnly)}\n`, 'admin/App.tsx': 'export const App = () => null\n', 'admin/App.test.tsx': 'test()\n' }, serverFolders)
  const result = proofRun(repo, { env: { NDEV_PROOF_MATRIX: matrix, NDEV_PROOF_FAKE_SHOTS: JSON.stringify([shoot('admin', '/', 'the changed admin app')]) } })
  assert.equal(result.status, 1, JSON.stringify(result.json))
  const { visual } = result.json.error.details.checks
  assert.equal(visual.state, 'not-run')
  assert.match(visual.reason, /the agent took no snapshot/)
  assert.match(visual.reason, /No dev server is named admin/)
})

test('a visual fail from the agent stays a fail', t => {
  const repo = repository(t, servers([freePort(), freePort()]), webChange, serverFolders)
  const result = proofRun(repo, { mode: 'visual-fail', env: { NDEV_PROOF_MATRIX: matrix, NDEV_PROOF_FAKE_SHOTS: JSON.stringify([shoot('web', '/', 'home')]) } })
  assert.equal(result.status, 1, JSON.stringify(result.json))
  assert.equal(result.json.error.details.checks.visual.state, 'fail')
})

test('the agent can snapshot a dev server that the pull request adds to .ndev.json', t => {
  const both = servers([freePort(), freePort()])
  const webOnly = { devServers: { web: both.devServers.web } }
  const repo = repository(t, webOnly, { '.ndev.json': `${JSON.stringify(both)}\n`, 'admin/App.tsx': 'export const App = () => null\n', 'admin/App.test.tsx': 'test()\n' }, serverFolders)
  const result = proofRun(repo, { env: { NDEV_PROOF_MATRIX: matrix, NDEV_PROOF_FAKE_SHOTS: JSON.stringify([shoot('admin', '/', 'the new admin app')]) } })
  assert.equal(result.status, 0, JSON.stringify(result.json))
  assert.equal(result.json.result.checks.visual.state, 'pass', JSON.stringify(result.json.result.checks.visual))
  assert.ok(existsSync(join(repo.base, 'out/snapshots/1/head/admin/argv.json')))
})

test('a pull request that moves the cwd of its dev server away from its changed UI files still runs the visual check', t => {
  const both = servers([freePort(), freePort()])
  const moved = { devServers: { ...both.devServers, admin: { ...both.devServers.admin, cwd: 'web' } } }
  const repo = repository(t, both, { '.ndev.json': `${JSON.stringify(moved)}\n`, 'admin/App.tsx': 'export const App = () => null\n', 'admin/App.test.tsx': 'test()\n' }, serverFolders)
  const result = proofRun(repo, { env: { NDEV_PROOF_MATRIX: matrix } })
  const visual = (result.json.result ?? result.json.error.details).checks.visual
  assert.notEqual(visual.state, 'skipped', JSON.stringify(visual))
})

test('the trivial tier snapshots the configured routes and the changed pages of a Next.js app, with no agent', t => {
  const config = servers([freePort(), freePort()], { web: '/,/about,/settings' })
  config.devServers.web.routes = ['/', '/about']
  const next = { 'web/package.json': '{"dependencies":{"next":"15.0.0"}}\n', 'web/app/page.tsx': 'export default function Home() { return null }\n', 'web/app/settings/page.tsx': 'export default function Settings() {\n  return null\n}\n', 'web/app/settings/page.test.tsx': 'test()\n' }
  const repo = repository(t, config, { 'web/app/settings/page.tsx': 'export default function Settings() {\n  return "x"\n}\n' }, { ...serverFolders, ...next })
  const result = proofRun(repo, { env: { NDEV_PROOF_MATRIX: matrix } })
  assert.equal(result.agent, null)
  assert.deepEqual(matrixRoutes(repo.base, 1, 'web'), ['/', '/about', '/settings'])
  const verdict = JSON.parse(readFileSync(join(repo.base, 'out/verdict.json'), 'utf8'))
  assert.equal(verdict.snapshots[0].outcome, 'shot')
  assert.match(verdict.snapshots[0].reason, /trivial tier: the routes in \.ndev\.json and the changed pages/)
  assert.equal((result.json.result ?? result.json.error.details).checks.visual.state, 'fail', 'the fixture matrix finds a contrast error on /settings dark')
})

test('the trivial tier snapshots / when .ndev.json lists no routes and no page changed', t => {
  const config = servers([freePort(), freePort()])
  delete config.devServers.web.routes
  const repo = repository(t, config, { 'web/index.html': '<p>web!</p>\n' }, serverFolders)
  const result = proofRun(repo, { env: { NDEV_PROOF_MATRIX: matrix } })
  assert.equal(result.status, 0, JSON.stringify(result.json))
  assert.deepEqual(matrixRoutes(repo.base, 1, 'web'), ['/'])
  assert.equal(result.json.result.checks.visual.state, 'pass')
})

test('the trivial tier shoots every configured route, whatever the budget of the agent', t => {
  const config = { ...servers([freePort(), freePort()], { web: '/,/about,/team' }), proof: { snapshots: { maxRoutes: 1, maxCells: 1, maxCalls: 1 } } }
  config.devServers.web.routes = ['/', '/about', '/team']
  const repo = repository(t, config, { 'web/index.html': '<p>web!</p>\n' }, serverFolders)
  const result = proofRun(repo, { env: { NDEV_PROOF_MATRIX: matrix } })
  assert.equal(result.status, 0, JSON.stringify(result.json))
  assert.deepEqual(matrixRoutes(repo.base, 1, 'web'), ['/', '/about', '/team'])
  assert.equal(result.json.result.checks.visual.state, 'pass')
})

test('snapshots whose publication fails leave the visual check not-run with the push error and its repair', t => {
  const config = servers([freePort(), freePort()])
  delete config.devServers.web.routes
  const repo = repository(t, config, { 'web/index.html': '<p>web!</p>\n' }, serverFolders)
  writeFileSync(join(repo.base, 'fake-gh.mjs'), FAKE_GH)
  writeFileSync(join(repo.base, 'gh.sh'), `#!/bin/bash\nexec node ${join(repo.base, 'fake-gh.mjs')} "$@"\n`)
  chmodSync(join(repo.base, 'gh.sh'), 0o755)
  writeFileSync(join(repo.base, 'timeline.json'), JSON.stringify({ data: { repository: { pullRequest: { timelineItems: { nodes: [] } } } } }))
  const clean = { ...process.env }
  for (const name of ['GITHUB_BASE_REF', 'GITHUB_EVENT_PATH', 'GITHUB_ACTIONS', 'ANTHROPIC_API_KEY']) delete clean[name]
  const result = spawnSync(executable, ['proof', 'run', '--pr', '5', '--base', 'main', '--body', join(repo.base, 'body.md'), '--out', join(repo.base, 'out'), '--json'], {
    cwd: repo.root, encoding: 'utf8', timeout: 120_000,
    env: { ...clean, NDEV_FLOW_GH: join(repo.base, 'gh.sh'), FAKE_GH_STATE: repo.base, GITHUB_REPOSITORY: 'o/r', NDEV_PROOF_COMMENTER: 'bot', NDEV_PROOF_AGENT: join(repo.base, 'no-agent'), NDEV_PROOF_MATRIX: matrix },
  })
  assert.ifError(result.error)
  const json = JSON.parse(result.stdout)
  assert.equal(result.status, 1, JSON.stringify(json))
  assert.deepEqual(matrixRoutes(repo.base, 1, 'web'), ['/'])
  const visual = json.error.details.checks.visual
  assert.equal(visual.state, 'not-run')
  assert.match(visual.reason, /^the snapshots were taken, and their publication failed: git ls-remote --heads origin \S+ exited \d+: [\s\S]*Repair: Check the origin remote and its credentials/)
})

test('the visual check is skipped, naming the changed UI files, when no dev server holds them', t => {
  const repo = repository(t, servers([freePort(), freePort()]), { 'other/Thing.tsx': 'export const Thing = () => null\n', 'other/Thing.test.tsx': 'test()\n' }, serverFolders)
  const result = proofRun(repo, { env: { NDEV_PROOF_MATRIX: matrix } })
  assert.equal(result.status, 0, JSON.stringify(result.json))
  assert.equal(result.json.result.checks.visual.state, 'skipped')
  assert.match(result.json.result.checks.visual.reason, /other\/Thing\.tsx/)
  assert.ok(!existsSync(join(repo.base, 'out/snapshots')))
})

function rebased(t) {
  const base = realpathSync(mkdtempSync(join(tmpdir(), 'ndev-proof-run-')))
  t.after(() => rmSync(base, { recursive: true, force: true }))
  const origin = join(base, 'origin.git')
  git(base, 'init', '-q', '--bare', '-b', 'main', origin)
  git(origin, 'config', 'uploadpack.allowAnySHA1InWant', 'true')
  const root = join(base, 'repo')
  git(base, 'init', '-q', '-b', 'main', root)
  git(root, 'remote', 'add', 'origin', origin)
  commit(root, { 'src/util.js': 'function add(a, b) {\n  return a + b\n}\n' }, 'base')
  git(root, 'push', '-q', 'origin', 'main')
  git(root, 'checkout', '-qb', 'work')
  commit(root, trivial, 'change')
  const proven = git(root, 'rev-parse', 'HEAD')
  git(root, 'push', '-q', 'origin', 'work')
  git(root, 'checkout', '-q', 'main')
  commit(root, { 'README.md': '# Project\n' }, 'readme')
  git(root, 'push', '-q', 'origin', 'main')
  git(root, 'checkout', '-q', 'work')
  git(root, 'rebase', '-q', 'main')
  git(root, 'push', '-qf', 'origin', 'work')
  const ci = join(base, 'ci')
  git(base, 'clone', '-q', '--no-local', '-b', 'work', `file://${origin}`, ci)
  writeFileSync(join(base, 'fake-gh.mjs'), FAKE_GH)
  writeFileSync(join(base, 'gh.sh'), `#!/bin/bash\nexec node ${join(base, 'fake-gh.mjs')} "$@"\n`)
  chmodSync(join(base, 'gh.sh'), 0o755)
  const run = (key, conclusion, at = '2026-11-27T10:00:00Z') => ({ oid: key, checkSuites: { nodes: [{ checkRuns: { nodes: conclusion ? [{ conclusion, completedAt: at }] : [] } }] } })
  return { base, ci, proven, head: git(ci, 'rev-parse', 'HEAD'), run }
}

function prRun({ base, ci }, timeline, env = {}) {
  writeFileSync(join(base, 'timeline.json'), JSON.stringify({ data: { repository: { pullRequest: { timelineItems: { nodes: timeline } } } } }))
  const clean = { ...process.env }
  for (const name of ['GITHUB_BASE_REF', 'GITHUB_EVENT_PATH', 'GITHUB_ACTIONS', 'GITHUB_STEP_SUMMARY', 'ANTHROPIC_API_KEY']) delete clean[name]
  const result = spawnSync(executable, ['proof', 'run', '--pr', '5', '--base', 'origin/main', '--out', join(base, 'out'), '--json'], {
    cwd: ci, encoding: 'utf8', timeout: 120_000,
    env: { ...clean, NDEV_FLOW_GH: join(base, 'gh.sh'), FAKE_GH_STATE: base, GITHUB_REPOSITORY: 'o/r', NDEV_PROOF_COMMENTER: 'bot', NDEV_PROOF_AGENT: join(base, 'no-agent'), ...env },
  })
  assert.ifError(result.error)
  const calls = readFileSync(join(base, 'calls.log'), 'utf8').trim().split('\n').map(line => JSON.parse(line))
  return { status: result.status, json: JSON.parse(result.stdout), calls }
}

test('a --pr run skips a commit that only rebases the last commit that Proof passed, and fetches that commit', t => {
  const repo = rebased(t)
  assert.notEqual(spawnSync('git', ['-C', repo.ci, 'cat-file', '-e', `${repo.proven}^{commit}`]).status, 0, 'the clone already has the proven commit')
  const result = prRun(repo, [
    { __typename: 'PullRequestCommit', commit: repo.run(repo.proven, 'SUCCESS') },
    { __typename: 'HeadRefForcePushedEvent', beforeCommit: repo.run(repo.proven, 'SUCCESS'), afterCommit: repo.run(repo.head, null) },
  ])
  assert.equal(result.status, 0, JSON.stringify(result.json))
  assert.equal(result.json.result.conclusion, 'skipped')
  assert.match(result.json.result.checks.code.reason, new RegExp(`only a rebase since the last proven commit ${repo.proven.slice(0, 12)}`))
  const query = result.calls.find(args => args[0] === 'api' && args[1] === 'graphql')
  assert.ok(query.join(' ').includes('ndev proof') && query.includes('number=5'), query.join(' '))
})

test('a --pr run with no successful Proof check run on the pull request proves the commit', t => {
  const repo = rebased(t)
  const result = prRun(repo, [{ __typename: 'PullRequestCommit', commit: repo.run(repo.head, null) }, { __typename: 'PullRequestCommit', commit: repo.run(repo.proven, 'FAILURE') }])
  assert.equal(result.status, 0, JSON.stringify(result.json))
  assert.equal(result.json.result.conclusion, 'success')
})

test('a --pr run whose last proven commit cannot be fetched runs in full, and the report names the reason', t => {
  const repo = rebased(t)
  const gone = 'dead'.repeat(10)
  const result = prRun(repo, [
    { __typename: 'HeadRefForcePushedEvent', beforeCommit: repo.run(gone, 'SUCCESS'), afterCommit: repo.run(repo.head, null) },
  ])
  assert.equal(result.status, 0, JSON.stringify(result.json))
  assert.equal(result.json.result.conclusion, 'success')
  const reason = new RegExp(`the last proven commit ${gone} could not be fetched: .+, so this run is a full run`)
  assert.match(result.json.result.notice, reason)
  assert.match(result.json.result.text, reason)
  assert.match(JSON.parse(readFileSync(join(repo.base, 'check-run.json'), 'utf8')).output.summary, reason)
})

test('a --pr run takes the newest proven commit that it can fetch', t => {
  const repo = rebased(t)
  const gone = 'dead'.repeat(10)
  const result = prRun(repo, [
    { __typename: 'PullRequestCommit', commit: repo.run(repo.proven, 'SUCCESS') },
    { __typename: 'HeadRefForcePushedEvent', beforeCommit: repo.run(gone, 'SUCCESS', '2026-11-27T11:00:00Z'), afterCommit: repo.run(repo.head, null) },
  ])
  assert.equal(result.status, 0, JSON.stringify(result.json))
  assert.equal(result.json.result.conclusion, 'skipped')
  assert.match(result.json.result.checks.code.reason, new RegExp(`only a rebase since the last proven commit ${repo.proven.slice(0, 12)}`))
  assert.match(result.json.result.notice, new RegExp(`the last proven commit ${gone} could not be fetched: .+, so this run compares with the older proven commit ${repo.proven}`))
})

test('a --pr run whose read of the Proof check runs fails runs in full, and the report names the gh failure', t => {
  const repo = rebased(t)
  const result = prRun(repo, [], { FAKE_GH_PROVEN_FAIL: '1' })
  assert.equal(result.status, 0, JSON.stringify(result.json))
  assert.equal(result.json.result.conclusion, 'success')
  const reason = /the read of the ndev proof check runs of pull request 5 failed: gh\.sh api graphql exited 4: gh: HTTP 502 Bad Gateway, so this run is a full run/
  assert.match(result.json.result.notice, reason)
  assert.match(result.json.result.text, reason)
  assert.match(JSON.parse(readFileSync(join(repo.base, 'check-run.json'), 'utf8')).output.summary, reason)
})
