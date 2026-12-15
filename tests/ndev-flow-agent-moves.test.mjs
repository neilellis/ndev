import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { chmodSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const ndev = fileURLToPath(new URL('../bin/ndev', import.meta.url))

function fixture(t, workflow) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'ndev-flow-agent-moves-')))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const run = (...args) => {
    const r = spawnSync(args[0], args.slice(1), { cwd: root, encoding: 'utf8' })
    assert.equal(r.status, 0, `${args.join(' ')}: ${r.stderr}`)
  }
  run('git', 'init', '-q', root)
  run('git', '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '--allow-empty', '-m', 'base')
  writeFileSync(join(root, '.neil-dev.json'), JSON.stringify({ mode: 'light', steering: 'interactive', github: { repo: 'o/r' } }))
  const gh = join(root, 'fake-gh.sh')
  const calls = join(root, 'gh-calls.txt')
  writeFileSync(gh, `#!/bin/sh
echo "$*" >> ${calls}
case "$1" in
  issue-read) echo '{"title":"Fix the thing","state":"open","body":""}' ;;
  default-branch) echo '{"default_branch":"main"}' ;;
  pr-read) echo '{"number":5,"state":"open","merged":false,"mergeable":true,"draft":false}' ;;
  comment) echo '{}' ;;
  *) echo "fake gh.sh: unexpected $*" >&2; exit 9 ;;
esac
`)
  chmodSync(gh, 0o755)
  const record = join(root, '.neil-dev.issue-12.json')
  writeFileSync(record, JSON.stringify({ version: 1, issue: 12, rounds: [], workflow: { issue: 12, root, repo: 'o/r', base: 'main', branch: 'b', prs: [5], evidence: {}, history: [], followUps: [], migrations: [], attempts: 0, nudges: { count: 0 }, rev: 1, mode: 'light', steering: 'interactive', ...workflow } }))
  const flow = (...args) => {
    const r = spawnSync(ndev, ['flow', ...args, '--issue', '12'], { cwd: root, encoding: 'utf8', env: { ...process.env, NDEV_FLOW_GH: gh } })
    assert.ifError(r.error)
    return r
  }
  return { root, flow, state: () => JSON.parse(readFileSync(record, 'utf8')).workflow, ghCalls: () => { try { return readFileSync(calls, 'utf8') } catch { return '' } } }
}

test('an agent moves the workflow with goto and no human, and the PR records who moved it', t => {
  const held = fixture(t, { state: 'developing' })
  const r = held.flow('goto', 'planning', 'the change needs a plan after all')
  assert.equal(r.status, 0, r.stdout + r.stderr)
  assert.equal(held.state().state, 'planning')
  assert.doesNotMatch(r.stdout, /confirm goto/)
  assert.match(held.ghCalls(), /comment 5 .*The agent ran .*goto "planning" from "developing".*the change needs a plan after all/s)
})

test('an agent skips the checks with a reason, and done sees the skip as the agent\'s', t => {
  const held = fixture(t, { state: 'ci' })
  const r = held.flow('skip', 'the runner is down')
  assert.equal(r.status, 0, r.stdout + r.stderr)
  assert.equal(held.state().state, 'finishing')
  assert.equal(held.state().evidence.checks.text, 'skipped by the agent: the runner is down')
})

test('an agent skip needs a reason', t => {
  const held = fixture(t, { state: 'ci' })
  const r = held.flow('skip')
  assert.notEqual(r.status, 0)
  assert.match(r.stderr, /reason/)
  assert.equal(held.state().state, 'ci')
})

test('a tool that does not fit the state names the way to move on', t => {
  const held = fixture(t, { state: 'developing' })
  const r = held.flow('finished-revision')
  assert.notEqual(r.status, 0)
  assert.match(r.stderr, /ndev flow goto/)
  assert.match(r.stderr, /ndev flow skip/)
})

test('an agent goto done refuses a commit that is not pushed, and changes nothing', t => {
  const held = fixture(t, { state: 'ci' })
  const r = held.flow('goto', 'done', 'the work is finished')
  assert.notEqual(r.status, 0)
  assert.match(r.stderr, /not pushed/)
  assert.equal(held.state().state, 'ci')
})

test('an agent goto needs a reason', t => {
  const held = fixture(t, { state: 'developing' })
  const r = held.flow('goto', 'planning')
  assert.notEqual(r.status, 0)
  assert.match(r.stderr, /reason/)
  assert.equal(held.state().state, 'developing')
})

test('a skip before the draft PR opens queues the move reason for when the PR opens', t => {
  const held = fixture(t, { state: 'interviewing', prs: [], prTitle: 'Fix the thing' })
  const r = held.flow('skip', 'requirements already clear')
  assert.equal(r.status, 0, r.stdout + r.stderr)
  assert.equal(held.state().state, 'developing')
  assert.equal(held.state().pendingMoves?.length, 1)
  assert.match(held.state().pendingMoves[0], /skip "interviewing".*requirements already clear/)
})

test('one issue cannot goto past development alone while its PR carries another', t => {
  const held = fixture(t, { state: 'developing' })
  writeFileSync(join(held.root, '.neil-dev.issue-13.json'), JSON.stringify({ version: 1, issue: 13, rounds: [], workflow: { issue: 13, root: held.root, repo: 'o/r', base: 'main', branch: 'b', prs: [5], evidence: {}, history: [], followUps: [], migrations: [], attempts: 0, nudges: { count: 0 }, rev: 1, mode: 'light', steering: 'interactive', state: 'developing' } }))
  const r = held.flow('goto', 'finishing', 'all done')
  assert.notEqual(r.status, 0)
  assert.match(r.stderr, /also carries #13/)
  assert.match(r.stderr, /ndev flow goto/)
  assert.equal(held.state().state, 'developing')
})

test('a skip before the draft PR opens queues the move reason for when the PR opens', t => {
  const held = fixture(t, { state: 'interviewing', prs: [], prTitle: 'Fix the thing' })
  const r = held.flow('skip', 'requirements already clear')
  assert.equal(r.status, 0, r.stdout + r.stderr)
  assert.equal(held.state().state, 'developing')
  assert.equal(held.state().pendingMoves?.length, 1)
  assert.match(held.state().pendingMoves[0], /skip "interviewing".*requirements already clear/)
})

for (const [state, args] of [['ci', ['finished-interview']], ['developing', ['interview']], ['blocked', ['add-migration', 'add_col']], ['developing', ['authorise-review', '--head', 'abc1234', '--reason', 'extra']]]) {
  test(`${args[0]} in the state ${state} is refused, and the refusal names skip and goto`, t => {
    const held = fixture(t, { state, ...(state === 'blocked' ? { previous: 'developing', blocked: { message: 'm', at: 1 } } : {}) })
    const r = held.flow(...args)
    assert.notEqual(r.status, 0)
    assert.match(r.stderr, /ndev flow skip/)
    assert.match(r.stderr, /ndev flow goto/)
    assert.equal(held.state().state, state)
  })
}

test('done before the review is refused, and the refusal names skip and goto', t => {
  const held = fixture(t, { state: 'developing' })
  const r = held.flow('done', '--message', 'finished')
  assert.notEqual(r.status, 0)
  assert.match(r.stderr, /ndev flow skip/)
  assert.match(r.stderr, /ndev flow goto/)
  assert.equal(held.state().state, 'developing')
})

test('a skip before the draft PR opens queues the move reason for when the PR opens', t => {
  const held = fixture(t, { state: 'interviewing', prs: [], prTitle: 'Fix the thing' })
  const r = held.flow('skip', 'requirements already clear')
  assert.equal(r.status, 0, r.stdout + r.stderr)
  assert.equal(held.state().state, 'developing')
  assert.equal(held.state().pendingMoves?.length, 1)
  assert.match(held.state().pendingMoves[0], /skip "interviewing".*requirements already clear/)
})

test('checkpoint before the base check is refused, and the refusal names skip and goto', t => {
  const held = fixture(t, { state: 'developing' })
  writeFileSync(join(held.root, 'a.txt'), 'a\n')
  const r = held.flow('checkpoint', '--message', 'a', '--file', 'a.txt')
  assert.notEqual(r.status, 0)
  assert.match(r.stderr, /finished-interview/)
  assert.match(r.stderr, /ndev flow skip/)
  assert.equal(held.state().state, 'developing')
})

test('a skip before the draft PR opens queues the move reason for when the PR opens', t => {
  const held = fixture(t, { state: 'interviewing', prs: [], prTitle: 'Fix the thing' })
  const r = held.flow('skip', 'requirements already clear')
  assert.equal(r.status, 0, r.stdout + r.stderr)
  assert.equal(held.state().state, 'developing')
  assert.equal(held.state().pendingMoves?.length, 1)
  assert.match(held.state().pendingMoves[0], /skip "interviewing".*requirements already clear/)
})
