# Proof — the check of a pull request before merge

Proof is a GitHub Actions job that checks each pull request and gates the merge. This page tells an agent what Proof expects from a pull request, and how to run Proof before a push. The user guide is `docs-site/content/guides/proof.md`.

## What Proof checks

| Check | The pull request passes when |
|---|---|
| requirements | It meets each requirement record that it touches, and `ndev requirements verify` passes. |
| code | The code does what the body says, and the agent finds no defect that it can show. |
| visual | The snapshots of the changed pages look correct at each viewport and in each scheme. |
| tests | Each changed source file has a test in the same folder, or a test with the same name. |
| model | A complex change has a Quint model, and `ndev requirements model-check` passes. |
| docs | A change that users can see changes the docs site too. |
| lessons | The body has a `## Lessons` section, and the agent finds that it states a lesson, or says that there is none and why. |

A check that fails fails Proof. A check that the plan runs and that then gets no result (`not-run`) also fails Proof. `ndev proof plan --base <ref>` shows the tier and each check that runs, with no agent and no cost.

## Write the Lessons section

Put a `## Lessons` section in each pull request body. State what the work taught that the next person needs: a cause that was not obvious, a guard that lied, a rule that you found. Give the evidence, as the [dev-wiki skill](../skills/dev-wiki/SKILL.md) says for a lesson. When there is no lesson, say so in one line and give the reason, for example "None: a one-line fix with a known cause." An empty section fails the check.

## Run Proof before the push

```sh
ndev proof run --local --base origin/<base branch> --body <file with the pull request body>
```

Run it after the last change and before the push. Read the table. Fix each check that fails, then run it again. A check that is `not-run` is not a pass: the result says what to install or set. The local run posts nothing. It prints the comment in every outcome, not only on a failure. A `Notice:` line gives the reason when Proof runs in full because it cannot use an earlier passed commit.

The visual check starts only the dev servers whose `cwd` holds a changed UI file. A server with no `cwd` serves the whole repository. Proof reads the servers from `.ndev.json` on the base branch and in the pull request. When the base names a server, Proof chooses it by the `cwd` on the base. When the pull request removes the server of a changed UI file, the visual check fails.

The Proof agent chooses the pages to snapshot. `ndev proof routes --base <ref>` lists the pages of each dev server: for a Next.js app, the pages in `app/` and `pages/`. It marks the pages that the change touches, and gives the `routes` of `.ndev.json` as hints. The agent calls `ndev proof shoot --server <name> --routes <list> --reason <text>`. The harness starts the server, snapshots the head and the base, and prints the path of each image. It refuses a route that is not a concrete path, and a server that `.ndev.json` does not list. It also refuses a request with no reason, or an empty `--viewports` or `--schemes`. It refuses two routes with one image folder, such as `/a-b` and `/a/b`. It refuses a request over `proof.snapshots` (`maxRoutes`, `maxCells`, `maxCalls`). A cell is one route at one viewport and scheme on the head. The harness also takes each cell on the base. A refusal exits 2 with a repair line. The comment lists each request, with its routes, cells, reason and outcome. A visual pass with no snapshot, or after a snapshot failed, becomes `not-run`.

The trivial tier has no agent. It snapshots, for each server, the `routes` of `.ndev.json` and the changed pages that it finds, or `/` when there are none. The budget of `proof.snapshots` binds the agent only: the trivial tier shoots every route it lists. `ndev proof snapshots --servers <list>` snapshots only the named servers, and refuses a name that `.ndev.json` does not list.

## Rules

- Never add the opt-out label (`no-proof` by default) or turn off a check to make Proof pass. Only a human opts out.
- Proof reads its settings from the base branch. A change to `proof` in `.ndev.json` takes effect after it merges.
- Only the check run `ndev proof` holds the result. The job `ndev proof run` ends green when Proof skips the pull request, so a green job is not a pass.
- The judging agent follows `skills/proof/SKILL.md`. Do not edit the verdict or the plan by hand.
