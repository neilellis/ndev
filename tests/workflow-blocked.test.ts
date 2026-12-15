import { expect, test } from './sdk-testing'
import { engine, idle, start, tool } from './workflow-harness'

const BLOCKED = { state: 'blocked', previous: 'developing', blocked: { message: 'Which colour?', at: 0, group: 'ndev-7' } }

test('checkpoint commits and pushes other work while blocked, and the block stays', async ($, on) => {
  const w = engine(on, { wf: BLOCKED })
  await start($, w)
  const r = await tool($, 'checkpoint', { message: 'Fix the new defect', files: ['a.ts'] })
  expect(r.isError).toBe(false)
  expect(w.commits.some(c => c.includes('Fix the new defect'))).toBe(true)
  expect(w.pushes.length).toBe(1)
  expect(w.state()?.state).toBe('blocked')
  expect(w.state()?.previous).toBe('developing')
  expect(w.state()?.blocked?.message).toBe('Which colour?')
})

test('checkpoint while blocked before the base check is refused as in developing, and nothing is committed', async ($, on) => {
  const w = engine(on, { wf: { ...BLOCKED, baseCheck: undefined } })
  await start($, w)
  const r = await tool($, 'checkpoint', { message: 'Code before the base check', files: ['a.ts'] })
  expect(r.isError).toBe(true)
  expect(r.text).toContain('finishedInterview')
  expect(w.commits.some(c => c.includes('Code before the base check'))).toBe(false)
  expect(w.state()?.state).toBe('blocked')
})

test('checkpoint while blocked in review holds the commit for the review, as in review', async ($, on) => {
  const w = engine(on, { wf: { ...BLOCKED, previous: 'reviewing' } })
  await start($, w)
  const r = await tool($, 'checkpoint', { message: 'Fix a finding', files: ['a.ts'] })
  expect(r.isError).toBe(false)
  expect(w.pushes).toEqual([])
  expect(w.state()?.state).toBe('blocked')
  expect(w.state()?.previous).toBe('reviewing')
})

test('checkpoint is refused while the plan waits for sign-off, and nothing is committed', async ($, on) => {
  const w = engine(on, { wf: { state: 'planning' }, config: { mode: 'heavy', steering: 'interactive' }, files: { '/proj/plan.md': 'The plan.\n\nTest entry point: the public tool.\n' } })
  await start($, w)
  expect((await tool($, 'finishedPlan', { markdown_file: '/proj/plan.md' })).isError).toBe(false)
  expect(w.state()?.state).toBe('blocked')
  const commits = w.commits.length
  const r = await tool($, 'checkpoint', { message: 'Code before sign-off', files: ['a.ts'] })
  expect(r.isError).toBe(true)
  expect(r.text).toContain('sign-off')
  expect(w.commits.length).toBe(commits)
  expect(w.state()?.state).toBe('blocked')
})

test('blocked pauses an active goal with the question, so the goal does not prompt again', async ($, on) => {
  const w = engine(on, { wf: { state: 'developing' } })
  await start($, w)
  w.s.goal = { condition: 'keep the pipeline running' }
  const r = await tool($, 'blocked', { message: 'Which colour?' })
  expect(r.isError).toBe(false)
  expect(w.goalPauses.length).toBe(1)
  expect(w.goalPauses[0]).toContain('Which colour?')
  expect(r.text).toContain('goal')
})

test('blocked pauses nothing when no goal is active, or the goal is already paused', async ($, on) => {
  const w = engine(on, { wf: { state: 'developing' } })
  await start($, w)
  await tool($, 'blocked', { message: 'Which colour?' })
  await tool($, 'unblocked', { message: 'Blue' })
  w.s.goal = { condition: 'keep going', paused: true }
  await tool($, 'blocked', { message: 'Which size?' })
  expect(w.goalPauses).toEqual([])
})

test('a refused PauseGoal is reported, and the workflow still blocks', async ($, on) => {
  const w = engine(on, { wf: { state: 'developing' } })
  await start($, w)
  w.s.goal = { condition: 'keep going' }
  w.s.goalDeny = 'the user turned goals off'
  const r = await tool($, 'blocked', { message: 'Which colour?' })
  expect(r.isError).toBe(false)
  expect(r.text).toContain('the user turned goals off')
  expect(w.state()?.state).toBe('blocked')
})

for (const [field, value, text] of [['goalReadDeny', 'no goal tools here', 'GetGoal refused: no goal tools here'], ['goalReadFails', 'the host has no such tool', 'GetGoal failed:']] as const) {
  test(`a goal read that ends with "${text}" is reported with no PauseGoal repair, and the workflow still blocks`, async ($, on) => {
    const w = engine(on, { wf: { state: 'developing' } })
    await start($, w)
    w.s.goal = { condition: 'keep going' }
    w.s[field] = value
    const r = await tool($, 'blocked', { message: 'Which colour?' })
    expect(r.isError).toBe(false)
    expect(r.text).toContain(text)
    expect(r.text).not.toContain('calls PauseGoal')
    expect(w.goalPauses).toEqual([])
    expect(w.state()?.state).toBe('blocked')
  })
}

test('a watchdog block pauses an active goal and tells the human in a toast', async ($, on) => {
  const w = engine(on, { pr: { state: 'closed', merged: false } })
  await start($, w)
  w.s.goal = { condition: 'keep the pipeline running' }
  await idle(w)
  expect(w.state()?.state).toBe('blocked')
  expect(w.goalPauses.length).toBe(1)
  expect(w.goalPauses[0]).toContain('closed with no merge')
  expect(w.toasts.join('\n')).toContain('is paused')
})
