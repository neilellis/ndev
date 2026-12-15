---
id: REQ-0001
title: "The Proof agent chooses the snapshots within the harness's budget and checks"
status: Proposed
origin: explicit
level: normal
type: architectural
section: Proof
date: 2026-11-30
source: https://github.com/neilellis/ndev/issues/320
author:
  - neilellis
decided_by: ""
verification: unassigned
model:
  - docs/formal/models/proof_snapshots.qnt
issues:
  - 320
prs:
  - 321
---

## Statement

The Proof agent chooses which pages to snapshot. The harness refuses a snapshot request that names an unlisted dev server, a route that is not a concrete path, no reason, or more than the budget in `proof.snapshots` on the base branch (`maxRoutes`, `maxCells`, `maxCalls`). A refused request takes no snapshot. The harness records each request once, with its reason and its outcome. A visual pass after no successful snapshot, or after a failed one, becomes `not-run`. The trivial tier is not bound by the budget of the agent.

## Explanation

A snapshot request names a dev server, its routes, a reason, and optionally the viewports and colour schemes. A cell is one route at one viewport and one scheme. The budget counts the calls that were not refused, the distinct server and route pairs, and the cells. The ledger is the list of requests in the order they came, which the verdict and the report show. The trivial tier is the mechanical run for small changes: it shoots the configured routes with no agent.

## Source text

- https://github.com/neilellis/ndev/issues/320

> The Proof agent decides what to check: which routes on which dev server, at which viewports and schemes. Code gives it tools and checks what it asks for.

## Trace

- File: scripts/ndev/proof-tools.mjs
- File: scripts/ndev/proof-run.mjs
- File: scripts/ndev/proof-routes.mjs
- PR: https://github.com/neilellis/ndev/pull/321
- Issue: https://github.com/neilellis/ndev/issues/320
- File: scripts/ndev/proof-snapshots.mjs
- File: scripts/ndev/dev-servers.mjs

## Notes

## Log

- 2026-11-30: Created.
