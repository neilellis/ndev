---
id: REQ-0003
title: The Walk reader gets its brief as the first message of its agent
status: Proposed
origin: implied
level: normal
type: product
section: Walk-doc
date: 2026-12-10
source: https://github.com/neilellis/ndev/issues/361
author:
  - neilellis
decided_by: ""
verification: unassigned
issues:
  - 361
prs:
  - 370
---

## Statement

Walk-doc gives a new reader its brief as the first message of its agent. It never types the brief into the terminal. When Orca does not report the brief as delivered, the command fails and names the repair.

## Explanation

Text that is typed into a terminal before the agent starts goes to the shell, which runs each line as a command.

## Source text

- https://github.com/neilellis/ndev/issues/361

> The brief is pasted into zsh before codex starts. The codex command line is typed after it. zsh runs each line of the brief as a command

## Trace

- File: scripts/ndev/walk-doc.mjs
- File: tests/ndev-walk-doc.test.mjs
- Issue: https://github.com/neilellis/ndev/issues/361
- PR: https://github.com/neilellis/ndev/pull/370

## Notes

## Log

- 2026-12-10: Created.
