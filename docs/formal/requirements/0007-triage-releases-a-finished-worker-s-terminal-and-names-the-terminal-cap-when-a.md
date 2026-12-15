---
id: REQ-0007
title: "Triage releases a finished worker's terminal and names the terminal cap when a worker cannot start"
status: Proposed
origin: explicit
level: normal
type: operational
section: Workflow
date: 2026-12-10
source: https://github.com/neilellis/ndev/issues/340
author:
  - Neil Ellis
decided_by: ""
verification: unassigned
issues:
  - 340
prs:
  - 369
---

## Statement

Triage releases the terminal of a worker as soon as its group is done. When a worker cannot start and Orca has 256 or more terminals in use, the error names the cap and the repair.

## Explanation

Orca caps terminals at 256. A finished worker that keeps its terminal fills the cap over a long run, and every later worker then fails at setup with a message that does not name the cause. Triage uses `orca orchestration worker-release`, which closes only that worker's own terminals, and reads `orca terminal list` for the count.

## Source text

- https://github.com/neilellis/ndev/issues/340

> Each finished triage worker keeps its terminal open, so a long triage run fills Orca's terminal cap and every new worker's setup terminal then fails with 'Setup terminal failed to start before the gated agent launch'. Suggested fix: triage closes a worker's terminal when its group is done (or reports the cap by name when worker-start fails).

## Trace

- File: scripts/ndev/triage.mjs
- File: tests/ndev-triage.test.mjs
- Issue: https://github.com/neilellis/ndev/issues/340
- PR: https://github.com/neilellis/ndev/pull/369

## Notes

## Log

- 2026-12-10: Created.
