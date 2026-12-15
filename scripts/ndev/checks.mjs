import { CliError } from './common.mjs'

const waiting = new Set(['PENDING', 'EXPECTED'])
const passing = new Set(['SUCCESS', 'NEUTRAL', 'SKIPPED'])

const isRunning = item => item.__typename === 'StatusContext' || item.context ? waiting.has(item.state) : item.status !== 'COMPLETED'

export function newestRuns(items) {
  const latest = new Map()
  for (const item of items) {
    const label = item.name || item.context
    if (!label) throw new CliError(1, `A check in the rollup has no name: ${JSON.stringify(item)}.`, { repair: 'Run gh pr checks <pr> and inspect the rollup.' })
    const kind = item.__typename === 'StatusContext' || item.context ? 'status' : 'run'
    const key = `${kind}\0${item.workflowName ?? ''}\0${label}`
    const known = item.startedAt && !item.startedAt.startsWith('0001-') ? item.startedAt : ''
    const started = known || (item.status === 'COMPLETED' || item.state ? '' : '9999')
    const running = isRunning(item)
    const seen = latest.get(key)
    const wins = !seen || (running && !seen.running) || (running === seen.running && started >= seen.started)
    if (wins) latest.set(key, { started, running, item, label })
  }
  return [...latest.values()]
}

function newest(items) {
  return newestRuns(items).map(({ item, label, running }) => ({
    kind: item.__typename === 'StatusContext' || item.context ? 'status' : 'run',
    label,
    name: [item.workflowName, label].filter(Boolean).join('/'),
    conclusion: item.conclusion || item.state || item.status || '',
    running,
    url: item.detailsUrl || item.targetUrl || '',
  }))
}

export function settleChecks(number, pr, earlierNames = []) {
  if (typeof pr.headRefOid !== 'string' || !pr.headRefOid || !Array.isArray(pr.statusCheckRollup)) {
    throw new CliError(1, `PR #${number} has no head SHA or check rollup from gh: ${JSON.stringify(pr)}.`, { repair: 'Run gh auth status and retry.' })
  }
  const all = newest(pr.statusCheckRollup).sort((a, b) => a.name.localeCompare(b.name))
  const running = all.filter(check => check.running)
  const failed = all.filter(check => !check.running && !passing.has(check.conclusion))
  const checks = all.map(({ running: unused, label: alsoUnused, kind: unusedKind, ...check }) => check)
  const sha = pr.headRefOid
  const short = sha.slice(0, 8)
  const list = items => items.map(check => `${check.name} (${check.conclusion})${check.url ? ` ${check.url}` : ''}`).join(', ')
  const unsettled = detail => ({ satisfied: false, pr: number, sha, checks, detail })
  if (running.length) return unsettled(`Still running on ${short}: ${list(running)}.`)
  if (failed.length) {
    throw new CliError(1, `Checks failed on PR #${number} at ${short}: ${list(failed)}.`, {
      repair: `Read each log URL, fix the failure, commit with ndev flow checkpoint, then run ndev wait checks ${number}.`,
      details: { pr: number, sha, checks },
    })
  }
  const registeredByKind = new Map()
  const registeredAny = new Map()
  for (const check of all) {
    if (check.conclusion === 'SKIPPED') continue
    const k = `${check.kind}\0${check.label}`
    registeredByKind.set(k, (registeredByKind.get(k) ?? 0) + 1)
    registeredAny.set(check.label, (registeredAny.get(check.label) ?? 0) + 1)
  }
  const missingSet = new Set()
  for (const entry of earlierNames) {
    const expected = typeof entry === 'string' ? { kind: 'any', label: entry, count: 1 } : entry
    const have = expected.kind === 'any'
      ? (registeredAny.get(expected.label) ?? 0)
      : (registeredByKind.get(`${expected.kind}\0${expected.label}`) ?? 0)
    if (have < (expected.count ?? 1)) missingSet.add(expected.label)
  }
  const missing = [...missingSet].sort()
  const ran = all.filter(check => check.conclusion !== 'SKIPPED')
  const problem = !all.length ? `No check has started yet on ${short}.`
    : !ran.length ? `Only skipped checks are on ${short}: ${list(all)}. Waiting for a check that ran.`
      : missing.length ? `Checks that ran on an earlier commit have not started on ${short}: ${missing.join(', ')}. Stop the wait if the PR no longer runs them.`
        : ''
  if (problem && pr.mergeable === 'CONFLICTING') {
    throw new CliError(1, `PR #${number} conflicts with its base, so GitHub started no workflow for its checks on ${short}. ${problem}`, {
      repair: `Run ndev github merge-main --pr ${number}, resolve the conflicts, push, then run ndev wait checks ${number}.`,
      details: { pr: number, sha, checks, missing },
    })
  }
  if (problem) return unsettled(problem)
  return { satisfied: true, pr: number, sha, checks, detail: `Checks passed on ${short}: ${list(checks)}.` }
}

export const earlierCheckNames = (sha, found, statusFound) => {
  if (!Array.isArray(found?.check_runs) || !Number.isInteger(found.total_count) || found.total_count > found.check_runs.length) {
    throw new CliError(1, `gh api returned an unusable check-runs list for earlier commit ${sha}: ${JSON.stringify(found).slice(0, 300)}.`, { repair: 'Run gh auth status and retry.' })
  }
  if (statusFound !== undefined && !Array.isArray(statusFound?.statuses)) {
    throw new CliError(1, `gh api returned an unusable commit status list for earlier commit ${sha}: ${JSON.stringify(statusFound).slice(0, 300)}.`, { repair: 'Run gh auth status and retry.' })
  }
  const runSuites = new Map()
  for (const run of found.check_runs) {
    if (run.conclusion === 'skipped' || !run.name) continue
    const suites = runSuites.get(run.name) ?? new Set()
    suites.add(run.check_suite?.id ?? '')
    runSuites.set(run.name, suites)
  }
  const expected = [...runSuites.entries()].map(([label, suites]) => ({ kind: 'run', label, count: suites.size }))
  const statusContexts = new Set((statusFound?.statuses ?? []).map(status => status.context).filter(Boolean))
  for (const label of statusContexts) expected.push({ kind: 'status', label, count: 1 })
  return expected
}

const newerRun = (a, b) => a.createdAt === b.createdAt ? a.databaseId > b.databaseId : a.createdAt > b.createdAt

export function settleBranch(branch, sha, runs) {
  if (!Array.isArray(runs)) throw new CliError(1, `gh run list for ${branch} at ${sha} printed no list: ${JSON.stringify(runs)}.`, { repair: 'Run gh auth status and retry.' })
  const latest = new Map()
  for (const run of runs) {
    if (!run.workflowName) throw new CliError(1, `A run on ${branch} at ${sha} has no workflow name: ${JSON.stringify(run)}.`, { repair: `Run gh run list --branch ${branch} --commit ${sha} and inspect the runs.` })
    const seen = latest.get(run.workflowName)
    if (!seen || newerRun(run, seen)) latest.set(run.workflowName, run)
  }
  const all = [...latest.values()].sort((a, b) => a.workflowName.localeCompare(b.workflowName))
    .map(run => ({ name: run.workflowName, conclusion: (run.status === 'completed' ? run.conclusion : run.status).toUpperCase(), url: run.url ?? '', running: run.status !== 'completed' }))
  const workflows = all.map(({ running: unused, ...workflow }) => workflow)
  const at = `${branch} at ${sha.slice(0, 8)}`
  const list = items => items.map(item => `${item.name} (${item.conclusion})${item.url ? ` ${item.url}` : ''}`).join(', ')
  const running = all.filter(item => item.running)
  const failed = all.filter(item => !item.running && !passing.has(item.conclusion))
  if (!all.length) return { settled: false, branch, sha, workflows, detail: `No workflow run has started yet on ${at}.` }
  if (running.length) return { settled: false, branch, sha, workflows, detail: `Still running on ${at}: ${list(running)}.` }
  return { settled: true, failed, branch, sha, workflows, detail: failed.length ? `Workflows failed on ${at}: ${list(failed)}.` : `Workflows passed on ${at}: ${list(workflows)}.` }
}
