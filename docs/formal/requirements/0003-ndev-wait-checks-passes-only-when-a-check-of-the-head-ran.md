---
id: REQ-0003
title: ndev wait checks passes only when a check of the head ran
status: Proposed
origin: explicit
level: normal
type: principle
section: Workflow
date: 2026-12-10
source: https://github.com/neilellis/ndev/issues/335
author:
  - neilellis
decided_by: ""
verification: unassigned
issues:
  - 335
prs:
  - 364
---

## Statement

`ndev wait checks` returns success only when every check of the PR's current head has a final state, at least one of them ran and was not skipped, and each non-skipped check that ran on the head's earlier commit has started on the head. A queued or pending check holds the wait. When the PR conflicts with its base and no check could start, the wait exits with the conflict and the repair, and never with a pass.

## Explanation

A rollup lists only the checks that exist at the time of the read. Right after a push, or on a PR with a merge conflict, the rollup can hold nothing, or only a skipped check such as Proof, while the real checks are still to come or will never come. The earlier commit of the PR names the checks that are still to come.

## Source text

- https://github.com/neilellis/ndev/issues/335

> On PR #2194 at 99bd8e6b, 'ndev wait checks 2194' exited 0 with 'Checks passed on 99bd8e6b: Proof (SKIPPED)'. At the same moment 'gh pr checks 2194' listed checks, test, stack, postgres, lint, server, verify, changes and vercel-status as pending.

> Cases the fix must cover: (1) a lone SKIPPED check is not a pass; (2) checks QUEUED on the head keep the wait open (#355); (3) no workflow ran because the PR conflicts with its base: report the conflict, not a pass (#354); (4) wait for the checks that ran on the PR's earlier commits to register on the new head (#351).

## Trace

- File: scripts/ndev/checks.mjs
- File: scripts/ndev/waits.mjs
- File: tests/ndev-wait-checks.test.mjs
- Issue: https://github.com/neilellis/ndev/issues/335
- PR: https://github.com/neilellis/ndev/pull/364

## Notes

## Log

- 2026-12-10: Created.
