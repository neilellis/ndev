import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, posix, relative, resolve } from 'node:path'

import { checked, CliError, releaseRoot, run } from './common.mjs'
import { devServers, start, stopAndWait, tail } from './dev-servers.mjs'
import { routeProblem, serverNames } from './proof-routes.mjs'
import { proofSettingsAt } from './proof-settings.mjs'

const BRANCH = 'ndev-proof-assets'
const FETCHED = 'refs/ndev-proof/assets'
const QUALITY = 60
const PUSH_ATTEMPTS = 3
const PUSH_MS = 300_000
const HOOK_SECONDS = 2700
const REJECTED = /\[rejected\]|non-fast-forward|fetch first|stale info|cannot lock ref/
const AUTHOR = { GIT_AUTHOR_NAME: 'ndev proof', GIT_AUTHOR_EMAIL: 'ndev-proof@users.noreply.github.com', GIT_COMMITTER_NAME: 'ndev proof', GIT_COMMITTER_EMAIL: 'ndev-proof@users.noreply.github.com' }
const matrixScript = () => process.env.NDEV_PROOF_MATRIX || join(releaseRoot, 'skills/responsive-check/scripts/responsive-check.mjs')

const git = (root, args, options = {}) => checked('git', ['-C', root, ...args], { repair: `Run git ${args.join(' ')} in ${root} to see the fault.`, ...options })

export function serving(servers, files) {
  return Object.entries(servers).filter(([, server]) => {
    const folder = posix.normalize(server.cwd ?? '.').replace(/\/+$/, '')
    return folder === '.' || files.some(file => file.startsWith(`${folder}/`))
  }).map(([name]) => name)
}

export function proofServers(root, base) {
  return { ...devServers(root).servers, ...proofSettingsAt(root, base).devServers }
}

export function cellsOf(settings, { viewports, schemes } = {}) {
  const pick = (kind, listed, wanted) => {
    if (!wanted) return listed
    const names = listed.map(entry => entry.name ?? entry)
    if (wanted.length === 0) throw new CliError(2, `Choose at least one ${kind}. Listed: ${names.join(', ')}.`, { repair: `Pass --${kind}s with listed names, or leave it out for all of them.` })
    const unknown = wanted.filter(name => !names.includes(name))
    if (unknown.length > 0) throw new CliError(2, `No ${kind} is named ${unknown.join(', ')}. Listed: ${names.join(', ')}.`, { repair: `Pass listed ${kind}s, or add them to "proof.${kind}s" in .ndev.json on the base branch.` })
    return listed.filter(entry => wanted.includes(entry.name ?? entry))
  }
  return { viewports: pick('viewport', settings.viewports, viewports), schemes: pick('scheme', settings.schemes, schemes) }
}

function matrix({ name, started, routes, cells, out, base }) {
  rmSync(out, { recursive: true, force: true })
  const args = [
    matrixScript(), '--base', new URL(started.url).origin, '--out', out,
    '--viewports', cells.viewports.map(v => `${v.name}:${v.width}x${v.height}`).join(','),
    '--schemes', cells.schemes.join(','), '--scale', '1', '--jpeg', String(QUALITY), '--web-dir', started.cwd, ...routes,
  ]
  const command = `node ${args.join(' ')}`
  const result = run(process.execPath, args, { cwd: started.cwd, timeout: 1_800_000 })
  const output = `${result.stdout}${result.stderr}`.trim()
  const report = join(out, 'report.json')
  if ((result.status !== 0 && result.status !== 1) || !existsSync(report)) {
    const how = result.status === null ? 'was stopped' : `exited ${result.status}${result.status <= 1 ? ' and wrote no report' : ''}`
    throw new CliError(1, `The snapshot matrix for dev server ${name}${base ? ` at the base ${base}` : ''} ${how}: ${output || 'no output'}`, {
      repair: `Install Playwright where the server runs (npm i -D playwright in ${started.cwd}, then npx playwright install chromium), and run ${command} to see the fault.`,
      details: { command, exitCode: result.status, output },
    })
  }
  const shot = JSON.parse(readFileSync(report, 'utf8')).cells
  if (base) return shot.filter(cell => !cell.error)
  const dead = shot.find(cell => cell.error)
  if (dead) {
    throw new CliError(1, `Dev server ${name}: ${dead.route} did not load at ${dead.viewport} ${dead.scheme}: ${dead.error}. The end of its log ${started.log}:\n${tail(started.log)}`, {
      repair: `Open ${new URL(dead.route, started.url)} and fix the page, or choose a route that the server serves.`,
      details: { name, route: dead.route, log: started.log },
    })
  }
  return shot
}

async function shoot(tree, name, routes, cells, out, base) {
  const started = await start(tree, name, { record: false })
  try {
    return matrix({ name, started, routes, cells, out, base })
  } finally {
    await stopAndWait(started.pid)
  }
}

function baseTree(root, ref, servers) {
  const sha = git(root, ['rev-parse', '--verify', `${ref}^{commit}`], { repair: `git -C ${root} fetch origin ${ref}` })
  const folder = mkdtempSync(join(tmpdir(), 'ndev-proof-base-'))
  const tree = join(folder, 'tree')
  const remove = () => {
    try {
      if (existsSync(tree)) git(root, ['worktree', 'remove', '--force', tree])
    } finally {
      rmSync(folder, { recursive: true, force: true })
      run('git', ['-C', root, 'worktree', 'prune'])
    }
  }
  try {
    git(root, ['worktree', 'add', '--detach', '--quiet', tree, sha])
    for (const cwd of new Set(['.', ...Object.values(servers).map(server => server.cwd ?? '.')])) {
      const modules = join(root, cwd, 'node_modules')
      if (existsSync(modules) && existsSync(join(tree, cwd)) && !existsSync(join(tree, cwd, 'node_modules'))) symlinkSync(modules, join(tree, cwd, 'node_modules'))
    }
  } catch (error) {
    remove()
    throw error
  }
  return { tree, remove }
}

async function inBaseTree(base, work) {
  let failure
  try {
    return await work()
  } catch (error) {
    failure = error
    throw error
  } finally {
    try {
      base.remove()
    } catch (error) {
      if (!failure) throw error
      failure.message = `${failure.message}\nThe base worktree ${base.tree} was not removed either: ${error.message}`
    }
  }
}

export function repository() {
  if (process.env.GITHUB_REPOSITORY) return process.env.GITHUB_REPOSITORY
  const url = run('git', ['remote', 'get-url', 'origin']).stdout.trim()
  const match = url.match(/github\.com[:/]([^/]+\/[^/]+?)(\.git)?$/)
  if (!match) throw new CliError(1, `The origin remote ${url || '(none)'} is not a GitHub repository, so the images cannot be linked.`, { repair: 'Set GITHUB_REPOSITORY=<owner>/<repo>, or use --local.' })
  return match[1]
}

function prePushHook(root) {
  const read = run('git', ['-C', root, 'config', '--get', 'guard.timeoutSeconds'])
  if (read.status > 1) throw new CliError(1, `git config --get guard.timeoutSeconds exited ${read.status} in ${root}: ${`${read.stdout}${read.stderr}`.trim()}. Nothing was pushed.`)
  const value = read.stdout.trim()
  if (read.status === 0 && !/^\d+$/.test(value)) throw new CliError(1, `guard.timeoutSeconds is '${value}', not a whole number of seconds, so ndev proof snapshots cannot tell how long the pre-push hook may run. Nothing was pushed.`, { repair: `git -C ${root} config guard.timeoutSeconds ${HOOK_SECONDS}` })
  const seconds = read.status === 0 ? Number(value) : HOOK_SECONDS
  const allowance = process.env.NDEV_PROOF_PUSH_MS ? Number(process.env.NDEV_PROOF_PUSH_MS) : PUSH_MS
  if (!Number.isInteger(allowance) || allowance <= 0) throw new CliError(1, `NDEV_PROOF_PUSH_MS is '${process.env.NDEV_PROOF_PUSH_MS}', not a whole number of milliseconds above 0.`, { repair: 'Unset NDEV_PROOF_PUSH_MS, or set it to a whole number of milliseconds.' })
  const path = resolve(root, git(root, ['rev-parse', '--git-path', 'hooks/pre-push']))
  return { path, seconds, limitMs: seconds * 1000 + allowance }
}

function pushAssets(root, prefix, files, message) {
  const hook = prePushHook(root)
  for (let attempt = 1; ; attempt++) {
    const remote = run('git', ['-C', root, 'ls-remote', '--heads', 'origin', BRANCH])
    if (remote.status !== 0) throw new CliError(1, `git ls-remote --heads origin ${BRANCH} exited ${remote.status}: ${`${remote.stdout}${remote.stderr}`.trim()}`, { repair: `Check the origin remote and its credentials: git -C ${root} remote -v` })
    const exists = remote.stdout.trim() !== ''
    if (exists) git(root, ['fetch', '--quiet', '--no-tags', 'origin', `+refs/heads/${BRANCH}:${FETCHED}`])
    const parent = exists ? git(root, ['rev-parse', FETCHED]) : undefined
    const folder = mkdtempSync(join(tmpdir(), 'ndev-proof-index-'))
    try {
      const env = { ...process.env, GIT_INDEX_FILE: join(folder, 'index') }
      git(root, ['read-tree', ...(parent ? [parent] : ['--empty'])], { env })
      const blobs = git(root, ['hash-object', '-w', '--stdin-paths'], { input: files.map(file => file.source).join('\n') }).split('\n')
      git(root, ['update-index', '--add', '--index-info'], { env, input: files.map((file, index) => `100644 blob ${blobs[index]}\t${prefix}${file.path}`).join('\n') })
      const tree = git(root, ['write-tree'], { env })
      const commit = git(root, ['commit-tree', tree, ...(parent ? ['-p', parent] : []), '-m', message], { env: { ...process.env, ...AUTHOR } })
      const push = run('git', ['-C', root, 'push', '--quiet', 'origin', `${commit}:refs/heads/${BRANCH}`], { timeout: hook.limitMs })
      if (push.status === 0) return commit
      if (push.status === 124) throw new CliError(1, `git push origin ${commit}:refs/heads/${BRANCH} was stopped after ${hook.limitMs / 1000} s. ${existsSync(hook.path) ? `The pre-push hook ${hook.path} may run for guard.timeoutSeconds ${hook.seconds} s, and the push had ${hook.limitMs / 1000 - hook.seconds} s more for the network.` : `There is no pre-push hook at ${hook.path}, so the push itself did not finish.`} Its output: ${`${push.stdout}${push.stderr}`.trim() || '(none)'}`, { repair: `If the hook needs longer on this machine, raise git -C ${root} config guard.timeoutSeconds. Stop any process of the hook that still runs, then run ndev proof snapshots again.` })
      const output = `${push.stdout}${push.stderr}`.trim()
      if (attempt < PUSH_ATTEMPTS && REJECTED.test(output)) continue
      throw new CliError(1, `git push origin ${commit}:refs/heads/${BRANCH} exited ${push.status} (attempt ${attempt} of ${PUSH_ATTEMPTS}): ${output}`, {
        repair: `The job needs contents: write to push ${BRANCH}. Check the token, then run ndev proof snapshots again.`,
      })
    } finally {
      rmSync(folder, { recursive: true, force: true })
    }
  }
}

function findingsText(findings) {
  if (findings.length === 0) return ''
  const errors = findings.filter(finding => finding.severity === 'error').length
  const warnings = findings.length - errors
  const counts = [errors && `${errors} error${errors === 1 ? '' : 's'}`, warnings && `${warnings} warning${warnings === 1 ? '' : 's'}`].filter(Boolean).join(', ')
  return `<br>${counts}: ${findings[0].check} ${findings[0].selector}`
}

function gridOf(cells, settings, link, heading) {
  const lines = [heading]
  const groups = [...new Set(cells.map(cell => `${cell.server} ${cell.route}`))]
  for (const group of groups) {
    const rows = cells.filter(cell => `${cell.server} ${cell.route}` === group)
    const hasBase = rows.some(cell => cell.base)
    const schemes = settings.schemes.filter(scheme => rows.some(row => row.scheme === scheme))
    const viewports = settings.viewports.filter(viewport => rows.some(row => row.viewport === viewport.name))
    const columns = schemes.flatMap(scheme => hasBase ? [`${scheme} before`, `${scheme} after`] : [scheme])
    lines.push('', `### ${group}`, '', `| | ${columns.join(' | ')} |`, `|---|${columns.map(() => '---').join('|')}|`)
    for (const viewport of viewports) {
      const entries = schemes.flatMap(scheme => {
        const cell = rows.find(row => row.viewport === viewport.name && row.scheme === scheme)
        if (!cell) return hasBase ? ['not taken', 'not taken'] : ['not taken']
        const alt = `${cell.route} ${viewport.name} ${scheme}`
        const after = `![${alt}](${link(cell.image)})${findingsText(cell.findings)}`
        if (!hasBase) return [after]
        return [cell.base ? `![${alt} before](${link(cell.base.image)})${findingsText(cell.base.findings)}` : 'not on the base', after]
      })
      lines.push(`| ${viewport.name} ${viewport.width}×${viewport.height} | ${entries.join(' | ')} |`)
    }
  }
  return `${lines.join('\n')}\n`
}

export async function capture(root, { servers, settings, cells: wanted, out, tag = '', base }) {
  const cells = []
  for (const server of servers) {
    for (const cell of await shoot(root, server.name, server.routes, wanted, join(out, tag, 'head', server.name))) {
      cells.push({ server: server.name, route: cell.route, viewport: cell.viewport, scheme: cell.scheme, image: relative(out, cell.screenshot), findings: cell.findings, base: null })
    }
  }
  const onBase = base ? servers.filter(server => settings.devServers[server.name]) : []
  if (onBase.length > 0) {
    const tree = baseTree(root, base, settings.devServers)
    await inBaseTree(tree, async () => {
      for (const server of onBase) {
        for (const shot of await shoot(tree.tree, server.name, server.routes, wanted, join(out, tag, 'base', server.name), base)) {
          const cell = cells.find(entry => entry.server === server.name && entry.route === shot.route && entry.viewport === shot.viewport && entry.scheme === shot.scheme)
          if (cell) cell.base = { image: relative(out, shot.screenshot), findings: shot.findings }
        }
      }
    })
  }
  return cells
}

export function publish(root, { cells, settings, out, pr, head, base }) {
  const images = cells.flatMap(cell => [cell.image, cell.base?.image].filter(Boolean))
  let assets = null
  let link = image => image
  if (pr) {
    const prefix = `pr-${pr}/${head}/`
    const slug = repository()
    const commit = pushAssets(root, prefix, images.map(image => ({ path: image, source: join(out, image) })), `Proof snapshots for pull request ${pr} at ${head}`)
    assets = { branch: BRANCH, prefix, commit }
    link = image => `https://github.com/${slug}/blob/${commit}/${`${prefix}${image}`.split('/').map(encodeURIComponent).join('/')}?raw=true`
  }
  const heading = `Snapshots of ${head.slice(0, 12)}${base ? ` against ${base}` : ''}, at device scale 1 and JPEG quality ${QUALITY}.`
  const grid = join(out, 'grid.md')
  mkdirSync(dirname(grid), { recursive: true })
  writeFileSync(grid, gridOf(cells, settings, link, heading))
  return { grid, assets }
}

const list = value => value?.split(',').map(entry => entry.trim()).filter(Boolean)

export async function snapshots(root, values) {
  if (!values.pr && !values.local) throw new CliError(2, 'Give --pr <n> to push the images, or --local to keep them in --out.', { repair: 'ndev proof snapshots --help' })
  if (values.pr && !/^[1-9]\d*$/.test(values.pr)) throw new CliError(2, `--pr ${JSON.stringify(values.pr)} is not a pull request number.`, { repair: 'ndev proof snapshots --help' })
  if (!values.out) throw new CliError(2, 'Give the output folder with --out <dir>.', { repair: 'ndev proof snapshots --help' })
  const out = resolve(values.out)
  const head = git(root, ['rev-parse', 'HEAD'])
  if (!values.local && git(root, ['status', '--porcelain', '--untracked-files=no']) !== '') {
    throw new CliError(1, `The worktree ${root} has changes, so images pushed for ${head.slice(0, 12)} would not show that commit.`, { repair: 'Commit or stash the changes, or use --local.' })
  }
  const settings = proofSettingsAt(root, values.base ?? 'HEAD')
  const wanted = list(values.routes)
  const problem = wanted?.map(routeProblem).find(Boolean)
  if (problem) throw new CliError(2, `--routes refused: ${problem}.`, { repair: 'ndev proof routes lists the pages of each dev server.' })
  const configured = devServers(root).servers
  if (Object.keys(configured).length === 0) throw new CliError(1, 'There are no devServers in .ndev.json, so there is nothing to snapshot.', { repair: 'Add the servers under "devServers" to .ndev.json.' })
  const names = serverNames(configured, list(values.servers))
  if (wanted && names.length > 1) throw new CliError(2, `--routes names pages of one dev server, and ${names.join(', ')} are selected.`, { repair: 'Give the server with --servers <name>.' })
  const servers = names.map(name => ({ name, routes: wanted ?? configured[name].routes ?? ['/'] }))
  const chosen = cellsOf(settings, { viewports: list(values.viewports), schemes: list(values.schemes) })
  const cells = await capture(root, { servers, settings, cells: chosen, out, base: values.base })
  const { grid, assets } = publish(root, { cells, settings, out, pr: values.local ? null : values.pr, head, base: values.base })
  const findings = cells.reduce((sum, cell) => sum + cell.findings.length, 0)
  const text = `${cells.length} snapshot cells on ${new Set(cells.map(cell => `${cell.server} ${cell.route}`)).size} routes, ${findings} findings. Grid: ${grid}${assets ? `. Images: ${BRANCH} ${assets.commit.slice(0, 12)} under ${assets.prefix}` : '. Nothing was pushed (--local)'}.`
  return { head, base: values.base ?? null, servers: names, cells, assets, grid, text }
}
