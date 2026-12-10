---
id: REQ-0003
title: A requirements command never drops a trace link it cannot read
status: Proposed
origin: explicit
level: normal
type: principle
section: Workflow
date: 2026-12-10
source: https://github.com/neilellis/ndev/issues/334
author:
  - neilellis
decided_by: ""
verification: unassigned
issues:
  - 334
prs:
  - 362
---

## Statement

A command that adds to a record's Trace keeps every issue and pull request link that the Trace already holds. When it cannot read a link, because the link is not a full URL, it writes nothing, names each such line, and names the repair.

## Explanation

The `issues` and `prs` fields are computed from the Trace. A line that the computation cannot read would vanish from the fields without a message, so `link`, `file`, `decision` and `sync` refuse instead. The repair is to rewrite the line as a full URL and run the command again.

## Source text

- https://github.com/neilellis/ndev/issues/334

> Expected: the command adds the File line and leaves existing issue and PR links as they are, or refuses naming the links it cannot parse and the repair, without dropping data.

## Trace

- File: scripts/requirements/requirements.mjs
- File: scripts/requirements/tests/requirements.test.mjs
- Issue: https://github.com/neilellis/ndev/issues/334
- PR: https://github.com/neilellis/ndev/pull/362

## Notes

## Log

- 2026-12-10: Created.
