import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const ndev = fileURLToPath(new URL('../bin/ndev', import.meta.url))
const HEAD = 'a'.repeat(40)
const run = (name, status, conclusion, startedAt, extra = {}) => ({
  __typename: 'CheckRun', name, workflowName: 'CI', status, conclusion, startedAt, detailsUrl: `https://github.com/o/r/actions/runs/${startedAt.slice(11, 19).replaceAll(':', '')}`, ...extra,
})

function fixture(t, rollups, record = { state: 'ci' }, pr = {}) {
  const root = mkdtempSync(join(tmpdir(), 'ndev-wait-checks-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  assert.equal(spawnSync('git', ['init', '-q', root], { encoding: 'utf8' }).status, 0)
  const bin = join(root, 'bin')
  mkdirSync(bin)
  rollups.forEach((rollup, index) => writeFileSync(join(root, `rollup-${index + 1}.json`), JSON.stringify({ headRefOid: HEAD, statusCheckRollup: rollup, ...pr })))
  const lineage = [HEAD, ...Object.keys(pr.earlier ?? {})]
  lineage.forEach((sha, index) => {
    writeFileSync(join(root, `commit-${sha}.json`), JSON.stringify({ sha, parents: lineage[index + 1] ? [{ sha: lineage[index + 1] }] : [] }))
    const names = pr.earlier?.[sha]
    if (names) writeFileSync(join(root, `api-${sha}.json`), JSON.stringify({ total_count: names.length, check_runs: names.map(([name, conclusion, suiteId]) => ({ name, status: 'completed', conclusion: conclusion.toLowerCase(), ...(suiteId !== undefined ? { check_suite: { id: suiteId } } : {}) })) }))
    const statuses = pr.earlierStatuses?.[sha]
    if (statuses) writeFileSync(join(root, `status-${sha}.json`), JSON.stringify({ statuses: statuses.map(([context, state]) => ({ context, state: state.toLowerCase() })) }))
  })
  writeFileSync(join(bin, 'gh'), `#!/bin/sh
echo "$*" >> "${root}/gh.log"
if [ "$1" = api ]; then
  sha=$(echo "$2" | sed 's|.*/commits/\\([0-9a-f]*\\).*|\\1|')
  case "$2" in
    */check-runs*) cat "${root}/api-$sha.json" 2>/dev/null || echo '{"total_count":0,"check_runs":[]}' ;;
    */status*) cat "${root}/status-$sha.json" 2>/dev/null || echo '{"statuses":[]}' ;;
    *) cat "${root}/commit-$sha.json" ;;
  esac
  exit 0
fi
n=$(cat "${root}/count" 2>/dev/null || echo 0)
n=$((n+1))
echo $n > "${root}/count"
file="${root}/rollup-$n.json"
[ -f "$file" ] || file="${root}/rollup-${rollups.length}.json"
cat "$file"
`)
  chmodSync(join(bin, 'gh'), 0o755)
  const file = join(root, '.neil-dev.issue-12.json')
  writeFileSync(file, JSON.stringify({ version: 1, issue: 12, rounds: [], workflow: { issue: 12, root, pr: 7, prs: [7], state: 'developing', rev: 1, history: [], ...record } }))
  return { root, bin, workflow: () => JSON.parse(readFileSync(file, 'utf8')).workflow, calls: () => readFileSync(join(root, 'gh.log'), 'utf8').trim().split('\n') }
}

function wait(f, args) {
  const result = spawnSync(ndev, ['wait', '--json', ...args], { cwd: f.root, encoding: 'utf8', timeout: 20000, env: { ...process.env, PATH: `${f.bin}:${process.env.PATH}` } })
  assert.ifError(result.error)
  return { ...result, json: result.stdout ? JSON.parse(result.stdout) : undefined }
}

const cancelled = run('checks', 'COMPLETED', 'CANCELLED', '2026-11-24T10:00:00Z')

test('wait checks ignores a cancelled run that a newer run of the same check replaced', t => {
  const f = fixture(t, [[cancelled, run('checks', 'COMPLETED', 'SUCCESS', '2026-11-24T10:05:00Z'), run('lint', 'COMPLETED', 'SUCCESS', '2026-11-24T10:01:00Z')]])
  const result = wait(f, ['checks', '7'])
  assert.equal(result.status, 0, result.stdout || result.stderr)
  const { checks } = result.json.result.last
  assert.deepEqual(checks.map(check => [check.name, check.conclusion]), [['CI/checks', 'SUCCESS'], ['CI/lint', 'SUCCESS']])
  assert.match(checks[0].url, /^https:\/\/github\.com\/o\/r\/actions\/runs\//)
  assert.match(f.calls()[0], /^pr view 7 .*statusCheckRollup/)
})

test('wait checks holds while the replacement run is queued and returns when it succeeds', t => {
  const queued = run('checks', 'QUEUED', '', '2026-11-24T10:05:00Z')
  const f = fixture(t, [[cancelled, queued], [cancelled, run('checks', 'COMPLETED', 'SUCCESS', '2026-11-24T10:05:00Z')]])
  const result = wait(f, ['checks', '7', '--period', '1'])
  assert.equal(result.status, 0, result.stdout || result.stderr)
  assert.equal(result.json.result.attempts, 2)
  assert.deepEqual(result.json.result.last.checks.map(check => check.conclusion), ['SUCCESS'])
})

test('wait checks fails on the newest run that really failed, naming the check and its log URL', t => {
  const failed = run('checks', 'COMPLETED', 'FAILURE', '2026-11-24T10:05:00Z')
  const f = fixture(t, [[run('checks', 'COMPLETED', 'SUCCESS', '2026-11-24T10:00:00Z'), failed, run('lint', 'COMPLETED', 'SUCCESS', '2026-11-24T10:01:00Z')]])
  const result = wait(f, ['checks', '7'])
  assert.equal(result.status, 1, result.stdout || result.stderr)
  const { error } = result.json
  assert.match(error.message, /PR #7/)
  assert.match(error.message, /CI\/checks \(FAILURE\) https:\/\/github\.com\/o\/r\/actions\/runs\/100500/)
  assert.doesNotMatch(error.message, /lint/)
  assert.match(error.repair, /ndev flow checkpoint/)
  assert.match(error.repair, /ndev wait checks 7/)
})

test('wait checks fails on a cancelled run that no newer run replaced', t => {
  const f = fixture(t, [[cancelled]])
  const result = wait(f, ['checks', '7'])
  assert.equal(result.status, 1, result.stdout || result.stderr)
  assert.match(result.json.error.message, /CI\/checks \(CANCELLED\)/)
})

test('wait checks changes no workflow state, and runs for a record whose workflow is off', t => {
  const f = fixture(t, [[run('checks', 'COMPLETED', 'SUCCESS', '2026-11-24T10:05:00Z')]], { off: { at: 1, reason: 'merged' } })
  const result = wait(f, ['checks', '7'])
  assert.equal(result.status, 0, result.stdout || result.stderr)
  assert.equal(f.workflow().state, 'developing')
  assert.equal(f.workflow().wait, undefined)
  assert.equal(f.workflow().rev, 1)
})

test('wait checks accepts a timeout longer than the 1200 seconds that other waits allow', t => {
  const f = fixture(t, [[run('checks', 'COMPLETED', 'SUCCESS', '2026-11-24T10:05:00Z')]])
  assert.equal(wait(f, ['checks', '7', '--timeout', '7200']).status, 0)
  const capped = wait(f, ['seconds', '--timeout', '7200', '0.01'])
  assert.equal(capped.status, 2, capped.stdout || capped.stderr)
})

const skipped = (name = 'Proof') => run(name, 'COMPLETED', 'SKIPPED', '2026-11-24T10:05:00Z')
const green = (name, at = '2026-11-24T10:05:00Z') => run(name, 'COMPLETED', 'SUCCESS', at)

test('wait checks does not pass on a lone skipped check, and keeps waiting until a check really ran', t => {
  const f = fixture(t, [[skipped()], [skipped(), green('lint')]])
  const result = wait(f, ['checks', '7', '--period', '1'])
  assert.equal(result.status, 0, result.stdout || result.stderr)
  assert.equal(result.json.result.attempts, 2)
  assert.deepEqual(result.json.result.last.checks.map(check => check.conclusion), ['SUCCESS', 'SKIPPED'])
})

test('wait checks holds while a queued run, reported with the zero start time, replaces an older green run', t => {
  const queued = run('checks', 'QUEUED', '', '0001-01-01T00:00:00Z')
  const f = fixture(t, [[green('checks', '2026-11-24T10:00:00Z'), queued], [green('checks', '2026-11-24T10:00:00Z'), green('checks', '2026-11-24T10:09:00Z')]])
  const result = wait(f, ['checks', '7', '--period', '1'])
  assert.equal(result.status, 0, result.stdout || result.stderr)
  assert.equal(result.json.result.attempts, 2)
})

test('wait checks reports a conflict when the PR conflicts with its base and no check ran', t => {
  const f = fixture(t, [[]], { state: 'ci' }, { mergeable: 'CONFLICTING' })
  const result = wait(f, ['checks', '7'])
  assert.equal(result.status, 1, result.stdout || result.stderr)
  assert.match(result.json.error.message, /PR #7 conflicts with its base/)
  assert.match(result.json.error.message, /aaaaaaaa/)
  assert.match(result.json.error.repair, /ndev github merge-main --pr 7/)
})

test('wait checks reports a conflict, not a pass, when the only check is skipped', t => {
  const f = fixture(t, [[skipped()]], { state: 'ci' }, { mergeable: 'CONFLICTING' })
  const result = wait(f, ['checks', '7'])
  assert.equal(result.status, 1, result.stdout || result.stderr)
  assert.match(result.json.error.message, /conflicts with its base/)
})

const EARLIER = 'b'.repeat(40)
const earlierRuns = { [EARLIER]: [['test', 'SUCCESS'], ['lint', 'SUCCESS'], ['Proof', 'SKIPPED']] }

test('wait checks waits for the checks that ran on the earlier commit to register on the new head', t => {
  const f = fixture(t, [[green('lint')], [green('lint'), green('test')]], { state: 'ci' }, { earlier: earlierRuns })
  const result = wait(f, ['checks', '7', '--period', '1'])
  assert.equal(result.status, 0, result.stdout || result.stderr)
  assert.equal(result.json.result.attempts, 2)
  assert.ok(f.calls().some(call => call.startsWith(`api repos/{owner}/{repo}/commits/${EARLIER}/check-runs`)), f.calls().join('\n'))
})

test('wait checks passes when every check of the earlier commit that was not skipped is on the head', t => {
  const f = fixture(t, [[green('lint'), green('test')]], { state: 'ci' }, { earlier: earlierRuns })
  const result = wait(f, ['checks', '7'])
  assert.equal(result.status, 0, result.stdout || result.stderr)
  assert.equal(result.json.result.attempts, 1)
})

test('wait checks reports the conflict when the earlier commit checks never registered and the PR conflicts', t => {
  const f = fixture(t, [[green('lint')]], { state: 'ci' }, { earlier: earlierRuns, mergeable: 'CONFLICTING' })
  const result = wait(f, ['checks', '7'])
  assert.equal(result.status, 1, result.stdout || result.stderr)
  assert.match(result.json.error.message, /conflicts with its base/)
  assert.match(result.json.error.message, /test/)
})

test('wait checks matches an earlier check whose name contains a slash', t => {
  const f = fixture(t, [[green('lint')], [green('lint'), green('codecov/patch', '2026-11-24T10:06:00Z')]], { state: 'ci' }, { earlier: { [EARLIER]: [['lint', 'SUCCESS'], ['codecov/patch', 'SUCCESS']] } })
  const result = wait(f, ['checks', '7', '--period', '1'])
  assert.equal(result.status, 0, result.stdout || result.stderr)
  assert.equal(result.json.result.attempts, 2)
})

test('wait checks looks past an earlier commit whose checks were all skipped', t => {
  const older = 'c'.repeat(40)
  const f = fixture(t, [[green('lint')], [green('lint'), green('test')]], { state: 'ci' }, { earlier: { [EARLIER]: [['Proof', 'SKIPPED']], [older]: [['test', 'SUCCESS']] } })
  const result = wait(f, ['checks', '7', '--period', '1'])
  assert.equal(result.status, 0, result.stdout || result.stderr)
  assert.equal(result.json.result.attempts, 2)
})

test('wait checks reads the earlier commits only once the head has no running or failed check', t => {
  const f = fixture(t, [[run('lint', 'QUEUED', '', '2026-11-24T10:05:00Z')], [green('lint')]], { state: 'ci' }, { earlier: { [EARLIER]: [['lint', 'SUCCESS']] } })
  const result = wait(f, ['checks', '7', '--period', '1'])
  assert.equal(result.status, 0, result.stdout || result.stderr)
  assert.deepEqual(f.calls().map(call => call.split(' ')[0]), ['pr', 'pr', 'api', 'api', 'api'])
})

test('wait checks keeps a queued run even if a completed run has a newer startedAt, and keeps StatusContext separate from CheckRun', t => {
  const pendingStatus = { __typename: 'StatusContext', context: 'codecov/patch', state: 'PENDING', targetUrl: 'https://codecov.io/1' }
  const successStatus = { __typename: 'StatusContext', context: 'codecov/patch', state: 'SUCCESS', targetUrl: 'https://codecov.io/1' }
  const f = fixture(t, [
    [
      run('checks', 'QUEUED', '', '2026-11-24T10:00:00Z'),
      run('checks', 'COMPLETED', 'SUCCESS', '2026-11-24T10:05:00Z'),
      pendingStatus,
      run('codecov/patch', 'COMPLETED', 'SUCCESS', '2026-11-24T10:05:00Z', { workflowName: '' }),
    ],
    [
      run('checks', 'COMPLETED', 'SUCCESS', '2026-11-24T10:05:00Z'),
      successStatus,
      run('codecov/patch', 'COMPLETED', 'SUCCESS', '2026-11-24T10:05:00Z', { workflowName: '' }),
    ],
  ])
  const result = wait(f, ['checks', '7', '--period', '1'])
  assert.equal(result.status, 0, result.stdout || result.stderr)
  assert.equal(result.json.result.attempts, 2)
})

test('wait checks waits for StatusContext checks that ran on the earlier commit', t => {
  const statusOk = { __typename: 'StatusContext', context: 'ci/circleci', state: 'SUCCESS', targetUrl: 'https://circleci.com/1' }
  const f = fixture(t, [[green('lint')], [green('lint'), statusOk]], { state: 'ci' }, { earlier: { [EARLIER]: [['lint', 'SUCCESS']] }, earlierStatuses: { [EARLIER]: [['ci/circleci', 'SUCCESS']] } })
  const result = wait(f, ['checks', '7', '--period', '1'])
  assert.equal(result.status, 0, result.stdout || result.stderr)
  assert.equal(result.json.result.attempts, 2)
})

test('wait checks distinguishes same-name CheckRun and StatusContext and multiple workflows on earlier commits', t => {
  const statusOk = { __typename: 'StatusContext', context: 'codecov/patch', state: 'SUCCESS', targetUrl: 'https://codecov.io/1' }
  const runPatch = run('codecov/patch', 'COMPLETED', 'SUCCESS', '2026-11-24T10:05:00Z', { workflowName: '' })
  const buildTest = run('test', 'COMPLETED', 'SUCCESS', '2026-11-24T10:05:00Z', { workflowName: 'Build' })
  const intTest = run('test', 'COMPLETED', 'SUCCESS', '2026-11-24T10:06:00Z', { workflowName: 'Integration' })
  const f = fixture(t, [
    [runPatch, buildTest],
    [runPatch, statusOk, buildTest, intTest],
  ], { state: 'ci' }, {
    earlier: { [EARLIER]: [['codecov/patch', 'SUCCESS', 1], ['test', 'SUCCESS', 2], ['test', 'SUCCESS', 3]] },
    earlierStatuses: { [EARLIER]: [['codecov/patch', 'SUCCESS']] },
  })
  const result = wait(f, ['checks', '7', '--period', '1'])
  assert.equal(result.status, 0, result.stdout || result.stderr)
  assert.equal(result.json.result.attempts, 2)
})
