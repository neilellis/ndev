---
id: REQ-0003
title: "Work on a new pull request starts only after main's last build passed"
status: Proposed
origin: explicit
level: normal
type: principle
section: Workflow
date: 2026-12-11
source: https://github.com/neilellis/ndev/issues/373
author:
  - neilellis
decided_by: ""
verification: unassigned
issues:
  - 373
prs:
  - 374
  - 376
---

## Statement

When `ndev flow start` (without `--pr`) or `ndev flow create` starts work on a new issue, it reads from GitHub the result of the last build on the base branch: the newest completed run of each active workflow within the newest 100 runs of each event (`push`, `schedule`, or `workflow_dispatch`). It runs no build or check on the local machine for this. When a run failed, the answer says so first, names each failed run with its URL, and tells the agent to fix the base branch before any other work, and suggests a subagent for that fix. When GitHub cannot be read, no run has finished, or 100 runs of an event all passed (so an older workflow can hide behind them), the answer says that the state is unknown and never reports it as green. A green base branch starts as before.

## Explanation

A cancelled, skipped or unfinished run does not decide the state of its workflow; the newest run that did finish decides it. A deleted or disabled workflow is no longer a workflow of the base, so its old runs do not count. The check reads the newest 100 runs of each event once per start, with no polling. When 100 runs of one event all passed, an older workflow can hide behind them, so the state is unknown, not green. A failure stays a guide: the start still claims the worktree and records the workflow (REQ-0002), and the agent can give the fix of the base branch to a subagent while it waits. Agents that start in parallel get the same hotfix command, so that they do not open one fix each.

## Source text

- https://github.com/neilellis/ndev/issues/373

> Owner rule (Neil, 2026-12-11): at the start of work on a new PR, check the status of main; if main is broken, fix main first, then start the PR.

> So I want to be 100% clear, the behaviour should be to check with GitHub and see if the last build on main succeeded, if not start working on that before doing any other work, and suggest using a subagent.

> This should be done during ndev start I would presume.

> This check is not something to be done on the local machine

## Trace

- PR: https://github.com/neilellis/ndev/pull/374
- Issue: https://github.com/neilellis/ndev/issues/373
- File: scripts/export/flow/cli.ts
- File: scripts/github/gh.sh
- PR: https://github.com/neilellis/ndev/pull/376

## Notes

## Log

- 2026-12-11: Created.
