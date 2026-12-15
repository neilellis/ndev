# The check run ndev proof is the gate of Proof, and the job ndev proof run stays green when Proof skips

- Status: Proposed
- Date: 2026-11-30
- Decided by:
- Source:
- Issue: https://github.com/neilellis/ndev/issues/326
- Related PDR: none

## Context

Proof posts two things on a pull request: the job `ndev proof run`, written by `scripts/ndev/proof-install.mjs`, and the check run `ndev proof`, posted by `scripts/ndev/proof-report.mjs`. When `skipFor` in `scripts/ndev/proof.mjs` skips the whole plan, the check run has the conclusion `skipped`, and the job exits 0. A reader, or a rule that requires the job, counts that green job as a pass (issue #326).

A GitHub job can end as success, failure or cancelled. A job that its `if:` skips also counts as passed for a required check. So the only way for the job to end as "not a pass" is to end as failure or cancelled.

The development workflow reads the checks of a draft pull request. The idle heartbeat in `hooks/workflow/watchdog.ts` calls `readPrHealth` in `hooks/workflow/effects.ts`. That function reads the checks whenever the `mergeable_state` is not `clean`, and GitHub gives a draft pull request the state `draft`. It reports each failed or cancelled check as a problem that the agent must fix. `finishedChecks` in `hooks/workflow/tools.ts` refuses while a check is red. `skipFor` also skips a ready pull request when the new commits only rebase or reformat the last proven commit.

## Decision

The check run `ndev proof` is the only result of Proof, and the one check to require. The job `ndev proof run` keeps its exit status 0 when Proof skips the pull request. When Proof skips, the job writes a job summary. The summary gives the reason, says that a skip is not a pass, and names the check run to require. `ndev proof install`, the user guide, `kb/proof.md` and the `proof-install` skill say to require the check run `ndev proof` and not the job.

## Considered options

- End the job as failure when the whole plan is skipped. Turned down: each draft pull request then has a red job. The heartbeat tells the developing agent to fix a check that it cannot fix. After a rebase of a proven commit, the plan skips, the job fails, and `finishedChecks` refuses until the workflow blocks.
- End the job as cancelled. Turned down for the same reason: the workflow counts a cancelled check as red.
- Skip the job with an `if:` on the draft state. Turned down: GitHub counts a skipped required job as passed, so it does not help. It also cannot see the label, the settings or the proven commit. And with the job skipped, no `ndev proof` check run or comment is posted.
- Document the check run as the gate, and make the job say that its green on a skip is not a pass. Chosen.

## Consequences

A rule that requires the job still passes a skipped run. The install output and the docs tell the human to require the check run instead. The check run `ndev proof` keeps the conclusion `skipped`, and GitHub counts that as passed for a required check. That is the documented design. A draft cannot merge. The opt-out label and settings are human decisions. A proven skip carries an earlier pass. The workflow file and its jobs do not change. A project gets the job summary when it moves its `NDEV_REF` pin past this change.
