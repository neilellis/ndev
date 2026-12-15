// Workflow tests: the agent moves the workflow itself, with skip and goto, and is never left for a human to move. The shared harness is in tests/workflow-harness.ts.
import { expect, test } from './sdk-testing'
import { CHECKS, SHA, engine, start, tool } from './workflow-harness'

test('the agent skips a phase with the skip tool, and the PR records the agent and the reason', async ($, on) => {
  const w = engine(on)
  await start($, w)
  const r = await tool($, 'skip', { reason: 'a one-line typo needs no development stage' })
  expect(r.isError).toBe(false)
  expect(w.state()?.state).toBe('reviewing')
  expect(r.text).toContain('State: reviewing')
  expect(w.prompts).toEqual([])
  expect(w.gh.some(c => c.includes('comment 12') && c.includes('The agent') && c.includes('a one-line typo needs no development stage'))).toBe(true)
})

test('the agent goes to any state with the goto tool', async ($, on) => {
  const w = engine(on)
  await start($, w)
  const r = await tool($, 'goto', { state: 'planning', reason: 'the change needs a plan after all' })
  expect(r.isError).toBe(false)
  expect(w.state()?.state).toBe('planning')
})

test('the agent skip of ci leaves evidence marked as the agent\'s, for that commit', async ($, on) => {
  const w = engine(on, { wf: { state: 'ci' }, checks: CHECKS({ name: 'flaky', conclusion: 'failure' }) })
  await start($, w)
  await tool($, 'skip', { reason: 'the runner is down' })
  expect(w.state()?.state).toBe('finishing')
  expect(w.state()?.evidence.checks?.text).toBe('skipped by the agent: the runner is down')
  expect(w.state()?.evidence.checks?.sha).toBe(SHA)
})

test('skip and goto need a reason, and goto a known state', async ($, on) => {
  const w = engine(on)
  await start($, w)
  expect((await tool($, 'skip', {})).isError).toBe(true)
  expect((await tool($, 'goto', { state: 'reviewing' })).isError).toBe(true)
  expect((await tool($, 'goto', { state: 'nowhere', reason: 'x' })).isError).toBe(true)
  expect(w.state()?.state).toBe('developing')
})

test('red checks past the attempt limit stay in ci, and the refusal names the ways on', async ($, on) => {
  const w = engine(on, { wf: { state: 'ci' }, checks: CHECKS({ name: 'flaky', conclusion: 'failure' }) })
  await start($, w)
  let r = { text: '', isError: false }
  for (let i = 0; i < 4; i += 1) r = await tool($, 'finishedChecks')
  expect(r.isError).toBe(true)
  expect(w.state()?.state).toBe('ci')
  expect(w.alerts).toEqual([])
  expect(r.text).toContain('skip')
  expect(r.text).toContain('followUp')
})

test('a required smoke test refuses skipped, and names the skip tool for the agent', async ($, on) => {
  const w = engine(on, { wf: { state: 'smoke', changeTypes: ['web'] } })
  await start($, w)
  const r = await tool($, 'finishedSmoke', { skipped: 'no preview' })
  expect(r.isError).toBe(true)
  expect(r.text).not.toContain('Only a human')
  expect(r.text).toContain('call skip')
  expect((await tool($, 'skip', { reason: 'no preview deploys for this repository' })).isError).toBe(false)
  expect(w.state()?.state).toBe('finishing')
  expect(w.state()?.evidence.smoke?.text).toBe('skipped by the agent: no preview deploys for this repository')
})

test('a refusal of a tool in the wrong state names skip and goto', async ($, on) => {
  const w = engine(on)
  await start($, w)
  const r = await tool($, 'finishedRevision')
  expect(r.isError).toBe(true)
  expect(r.text).toContain('Call skip with a reason')
  expect(r.text).toContain('goto with a state and a reason')
})

test('the agent ends a block itself with goto', async ($, on) => {
  const w = engine(on)
  await start($, w)
  await tool($, 'blocked', { message: 'which database?' })
  const r = await tool($, 'goto', { state: 'developing', reason: 'the issue says Postgres' })
  expect(r.isError).toBe(false)
  expect(w.state()?.state).toBe('developing')
  expect(w.alerts).toEqual(['raise', 'withdraw'])
})

test('addMigration refused while blocked names skip and goto', async ($, on) => {
  const w = engine(on)
  await start($, w)
  await tool($, 'blocked', { message: 'which database?' })
  const r = await tool($, 'addMigration', { name: 'add_col' })
  expect(r.isError).toBe(true)
  expect(r.text).toContain('Call skip with a reason')
  expect(r.text).toContain('goto with a state and a reason')
})

test('done before the review on an open issue is refused, and the refusal names skip and goto', async ($, on) => {
  const w = engine(on)
  await start($, w)
  const r = await tool($, 'done', { message: 'finished', remembered: 'nothing: test' })
  expect(r.isError).toBe(true)
  expect(r.text).toContain('Call skip with a reason')
  expect(w.state()?.state).toBe('developing')
})

test('started on an issue with an open blocker does not block: it starts, and names the blocker and the wait', async ($, on) => {
  const w = engine(on, { wf: null })
  await start($, w)
  w.s.blockedBy = [{ number: 41, state: 'open' }]
  const r = await tool($, 'started', { issue: 7, shortName: 'fix-login' })
  expect(r.isError).toBe(false)
  expect(w.state()?.state).not.toBe('blocked')
  expect(w.alerts).toEqual([])
  expect(r.text).toContain('#41')
  expect(r.text).toContain('waitForIssue')
})
