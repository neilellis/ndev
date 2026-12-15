---
id: REQ-0002
title: An agent always moves the issue workflow on itself
status: Proposed
origin: explicit
level: normal
type: principle
section: Workflow
date: 2026-12-01
source: https://github.com/neilellis/ndev/issues/347
author:
  - neilellis
decided_by: ""
verification: unassigned
issues:
  - 347
  - 353
prs:
  - 349
  - 367
---

## Statement

The issue workflow guides the agent. It never needs a human to move it. In each state except `wait` and `done`, the agent can leave the current phase with `skip` or go to any state with `goto`, each with a reason that the PR records, and with no confirmation by a human. Each next step and each refusal of a tool in the wrong state names `skip` and `goto`. Red checks never block the workflow. `blocked` is only for a question that the human alone can answer, and the agent ends it with `unblocked` or `goto`.

## Explanation

A move is a `skip` or a `goto`, by the agent or by the human. A skip of `ci` or `smoke` counts as that evidence for HEAD only, marked with who skipped it. The human keeps `/flow skip`, `/flow goto` and `/unblock`. The checks that a move cannot bypass stay: `goto done` needs a PR and a pushed HEAD, and one issue cannot move past development alone while its PR carries others.

## Source text

- https://github.com/neilellis/ndev/issues/347

> The idea is to guide an agent through a workflow, not to be a straightjacket. I spend half my day dealing with stuck workflows. Agents must be allowed to skip and move freely, with guidance given to them. It should NEVER require human input to manually move the workflow, that is not the point. Please review the entire workflows and make sure that agents are always shown how to get to where they need to.

> ndev flow is a *guide* not a straightjacket

## Trace

- File: hooks/workflow/tools.ts
- File: hooks/workflow/machine.ts
- File: hooks/workflow/command.ts
- File: scripts/export/flow/cli.ts
- PR: https://github.com/neilellis/ndev/pull/349
- Issue: https://github.com/neilellis/ndev/issues/347
- PR: https://github.com/neilellis/ndev/pull/367
- Issue: https://github.com/neilellis/ndev/issues/353
- File: hooks/workflow/watchdog.ts
- File: hooks/workflow/interview-model.ts

## Notes

## Log

- 2026-12-01: Created.
- 2026-12-01: Model list removed: the issue-workflow model has no manifest. Verified by the CLI regression tests and the model's own tests, which formal-check runs.
