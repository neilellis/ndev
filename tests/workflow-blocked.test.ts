import { expect, test } from './sdk-testing'
import { engine, start, tool } from './workflow-harness'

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

test('checkpoint while blocked in review holds the commit for the review, as in review', async ($, on) => {
  const w = engine(on, { wf: { ...BLOCKED, previous: 'reviewing' } })
  await start($, w)
  const r = await tool($, 'checkpoint', { message: 'Fix a finding', files: ['a.ts'] })
  expect(r.isError).toBe(false)
  expect(w.pushes).toEqual([])
  expect(w.state()?.state).toBe('blocked')
  expect(w.state()?.previous).toBe('reviewing')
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
