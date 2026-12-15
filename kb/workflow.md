[kb](README.md) › workflow

# The workflow

**The workflow keeps an agent on one issue from start to finish, and always in a clear state.** The agent calls a tool at each phase. The tool records the state, does the mechanical work, and returns the next step. You do not need to ask "are we done?".

**The workflow is a guide, not a cage.** When a step does not fit the work, the agent moves the workflow itself: `skip(reason)` leaves the current phase, and `goto(state, reason)` goes to any state. With the CLI: `ndev flow skip <reason>` and `ndev flow goto <state> <reason>`. The PR records each move and who made it. Each next step and each refusal names these two tools. No state waits for a human to move it: `blocked` is only for a question that the human alone can answer, and the agent ends it with `unblocked` or `goto`. Red checks never block: past the attempt limit the refusal names the ways on. An agent that makes no progress gets a few reminders, then the human gets one notification and the reminders stop; the state stays, and the agent goes on when it resumes. A PR that merged before `done` prompts the agent to call `done`.

To read this guide in a session, type `/flow guide`. A terminal shows the diagrams below as Mermaid source. A Markdown viewer draws them.

## Start on a green base

When `ndev flow start` or `ndev flow create` starts a new issue, it asks GitHub for the last build of the base branch (REQ-0003). It builds nothing on your machine. For each active workflow that ran on a push, a schedule or a manual run, the newest finished run decides. A cancelled or skipped run does not count, and a run that has not finished does not count. A deleted or disabled workflow does not count. One read for each of the three events gets the newest 100 runs, with no polling. A resumed issue and a hotfix skip this read.

- **Failed:** the answer starts with each failed run and its URL. The next step says to fix the base before any other work. When an open issue or PR already fixes the base, the agent starts no other and holds with `ndev wait pr <n> merged`. Otherwise it gives the fix to a subagent in its own worktree. The subagent starts with the exact command in the answer, `ndev flow hotfix fix-<base>-<sha>`, where the sha is the commit of the newest failed run. Agents in the same clone that run it share one issue. When the fix PR merges, the agent checks the new runs on the Actions page. When the issue is itself the fix for the base, the agent goes on with it.
- **Unknown:** GitHub did not answer, or no run has finished, or 100 runs of one event passed and can hide an older workflow. The start reports the state as unknown, links the Actions page of the base and never calls it green.
- **Passed:** the start lists the workflows that passed, and goes on as before.

A failed base does not stop the start (REQ-0002): the start still claims the worktree and records the workflow.

## Repair an existing PR association

Before resuming an existing PR, use `ndev flow start <issue> --pr <pr>`. It follows the same validation as `ndev flow repair --issue <issue> --pr <pr>` and opens no duplicate PR. After repair, `start --pr` follows the normal resume path. A confirmed conflict reopens an already repaired `done` workflow as `revising`. Unknown mergeability keeps that finished workflow in `done`.

Run `repair` from the isolated checkout that will hold the work. It verifies the open, same-repository PR, its closing issue reference, a matching GitHub origin and that local HEAD contains the canonical remote head. Merge missing PR commits first with the repair command it prints. The workflow records the local branch separately from its canonical publishing branch. Checkpoint and draft pushes keep their existing checks and publish to the original PR branch. The repair neither moves existing local branch refs nor commits, pushes or discards files.

The command keeps pre-development phases, migrations and follow-ups. A common Git directory lock serializes repairs of the same issue across linked worktrees. Converting a direct workflow clears its direct privileges, skipped-check exemption and old baseline check, so the ordinary PR checks must run. It clears verification evidence. A phase after development returns to development. A blocked workflow stays blocked and its saved phase is adjusted if needed. Another owner requires explicit `--take-over` and a confirmed finished state from Orca. Active, idle or unknown owners refuse takeover regardless of age. Active shared workflows, pending operations and records in another worktree refuse repair with a named recovery. A disabled shared carrier whose PR is confirmed closed or merged stays as history while repair adopts a new open PR for the reopened issue. The old carrier owner must also be finished or be the current session. The command does not copy state across worktrees. Existing duplicate PRs require a separate, authorized closure.

## Reuse a worktree after a PR closes

Before starting another issue, `ndev flow start` checks active PR carriers in the target worktree. The command refuses a start that still names a closed or merged PR. The message names the issue, PR state, record path and repair. Run `ndev flow off --pr <old-pr>` in that worktree, then start the new issue. The off command applies immediately without a confirmation prompt, including with `--issue`, `--project` or `--json`. This preserves the old record and local files. The record names who ran it: `off.by` is `human` when the command runs in a terminal and `agent` when it does not, the same test that `skip` and `goto` use, and the default reason says which. Finished and disabled records do not block a different issue.

For a reopened issue, create a new open PR that closes that issue, then use `ndev flow repair --issue <issue> --pr <new-pr>`. Disable a shared old carrier first with `ndev flow off --pr <old-pr>`. If the issue workflow itself is off, turn it on before repair. Repair validates the new PR and preserves the disabled shared carrier. A subsequent start uses the new association. Issue-targeted commands and waits select that current PR, including after development. Retained carriers remain available through their explicit PR number.

If a human merged the PR before the last commits were pushed, `checkpoint` refuses on the merged PR and names the path: keep the unpushed commits, branch from them (`git switch -c <follow-up-branch>`), push that branch, open a PR that closes the issue, and run `ndev flow repair --issue <issue> --pr <new-pr>` (with `ndev flow off --pr <old-pr>` first for a shared PR). Turning the flow off and pushing with plain git is not this path. A single command that opens the follow-up PR and takes over the commits is not built.

A stacked PR can merge into a base branch that was itself merged earlier. Its commits then sit on a dead branch and not on the default branch. `ndev flow status` says so when its PR is merged, its base is not the default branch and HEAD is not on `origin/<default>`. `finished-review` refuses to push or mark a merged PR ready, and `done` refuses to record such a merge. Both name the repair: rebase onto `origin/<default>`, open one new PR to the default branch that closes the issues, then run `ndev flow repair --issue <issue> --pr <new-pr>`. The PR watcher of the session does not detect this yet.

Native commit and push refusals name the record, issue and PR state. A failed GitHub lookup keeps the guard in place and reports the failed command, exit code and output. An invalid response is reported as unverified. The hook does not retire records or allow plain Git because a PR closed. Use the named repair before starting another issue, or checkpoint the active work through the workflow.

## The states

This diagram shows only the states and the moves between them. The flow chart below adds the checks and what each tool does.

The colours are the same in both diagrams: grey is the start, blue is the work, teal is the verification, amber is a revision, green is done, red is a stop and purple is a hold. The dashed box stands for any active state.

```mermaid
stateDiagram-v2
    %%{init: {"theme":"base","themeVariables":{"fontFamily":"ui-sans-serif, system-ui, sans-serif","fontSize":"14px","primaryColor":"#334155","primaryTextColor":"#ffffff","primaryBorderColor":"#94a3b8","lineColor":"#8b95a5","edgeLabelBackground":"#1e293b","tertiaryTextColor":"#e2e8f0","textColor":"#e2e8f0"},"state":{"nodeSpacing":60,"rankSpacing":70}}}%%
    [*] --> setup: started, a check script is missing
    [*] --> interviewing: started, interactive steering, light or heavy mode
    [*] --> developing: started, hack mode
    [*] --> planning: started, auto steering, heavy mode
    [*] --> developing: started, auto steering, light mode
    setup --> interviewing: started again, interactive steering
    setup --> planning: started again, auto steering, heavy mode
    setup --> developing: started again, auto steering, light mode
    interviewing --> planning: interview with no arguments, heavy mode
    interviewing --> developing: interview with no arguments, light mode
    planning --> developing: finishedPlan
    planning --> blocked: finishedPlan, waits for sign-off
    developing --> developing: finishedInterview, runs the base check when no interview ran it
    developing --> reviewing: finishedDevelopment, all issues of the PR are complete
    developing --> developed: finishedDevelopment, another issue of the PR is not complete
    developed --> reviewing: finishedDevelopment of the last issue
    developed --> developing: checkpoint
    developing --> hardening: finishedHacking, hack mode
    hardening --> reviewing: finishedDevelopment with the hardening evidence
    reviewing --> ci: finishedReview
    ci --> smoke: finishedChecks, a web change, a docs change, or a preview in heavy mode
    ci --> finishing: finishedChecks, nothing to smoke
    smoke --> finishing: finishedSmoke
    finishing --> done: done
    finishing --> revising: unanswered feedback
    done --> revising: a conflict, red checks or new feedback
    done --> ci: checkpoint, while the PR is open
    revising --> ci: finishedRevision
    smoke --> ci: checkpoint, a new commit
    finishing --> ci: checkpoint, a new commit
    reviewing --> developing: followUp this_agent, or an issue joins the PR
    ci --> developing: followUp this_agent
    smoke --> developing: followUp this_agent
    finishing --> developing: followUp this_agent

    active --> blocked: blocked, or a PR closed with no merge
    blocked --> active: unblocked, goto, or /unblock message
    active --> wait: a wait tool
    wait --> active: the wait ends or gives up, /unblock message, an interrupt, the end of the turn or session, or started
    done --> [*]

    state "any state from setup to revising" as active

    classDef start fill:#475569,stroke:#94a3b8,color:#ffffff
    classDef build fill:#1d4ed8,stroke:#93c5fd,color:#ffffff
    classDef verify fill:#0f766e,stroke:#5eead4,color:#ffffff
    classDef revise fill:#b45309,stroke:#fcd34d,color:#ffffff
    classDef finished fill:#15803d,stroke:#86efac,color:#ffffff
    classDef stop fill:#b91c1c,stroke:#fca5a5,color:#ffffff
    classDef hold fill:#6d28d9,stroke:#c4b5fd,color:#ffffff
    classDef any fill:#1e293b,stroke:#94a3b8,color:#ffffff,stroke-dasharray:5 4
    class setup start
    class interviewing,planning,developing,hardening,developed build
    class reviewing,ci,smoke,finishing verify
    class revising revise
    class done finished
    class blocked stop
    class wait hold
    class active any
```

`blocked` and `wait` each keep the previous state, and they go back to it. Thus the stage hooks do not fire again.

## The flow

```mermaid
flowchart TD
    %%{init: {"theme":"base","themeVariables":{"fontFamily":"ui-sans-serif, system-ui, sans-serif","fontSize":"14px","primaryColor":"#334155","primaryTextColor":"#ffffff","primaryBorderColor":"#94a3b8","lineColor":"#8b95a5","edgeLabelBackground":"#1e293b","tertiaryTextColor":"#e2e8f0","textColor":"#e2e8f0"},"flowchart":{"curve":"basis","nodeSpacing":90,"rankSpacing":100,"wrappingWidth":320}}}%%
    session([a session starts]) -->|"no issue yet: ask the person"| ask{{"The issue?<br/>A new issue?<br/>No workflow?"}}
    session -->|"it has a prompt, a linked issue,<br/>an issue branch or a live record"| none
    ask -->|"issue or new issue"| none
    ask -->|"no workflow"| off([off for this session])
    none([no workflow]) -->|"started(issue, shortName)"| checks{{"Issue open?<br/>Worktree claimed?<br/>Check scripts exist?<br/>(an open blocker is named, not a stop)"}}
    checks -->|"issue closed"| refused([refused: names the reason])
    checks -->|"check script missing"| setup[setup<br/>agent writes the scripts]
    setup -->|"started(issue) again"| checks
    checks -->|"interactive"| interviewing[interviewing<br/>questions in the pane]
    interviewing -->|"interview(interviewJson)<br/>one round, answers to the agent"| interviewing
    interviewing -->|"interview(), heavy"| planning
    interviewing -->|"interview(), light"| developing
    checks -->|"auto, heavy"| planning[planning<br/>plan in the PR body]
    checks -->|"auto, light"| developing
    checks -->|"interactive, hack:<br/>no interview, no plan"| developing

    planning -->|"finishedPlan(file)<br/>auto, or straw_man or poc"| developing[developing<br/>test first]
    planning -->|"finishedPlan(file)<br/>interactive: wait for sign-off"| blocked

    developing -->|"finishedHacking(), hack<br/>local commits only, no push"| hardening[hardening<br/>each test fails on the base, full checks, no push]
    hardening -->|"finishedDevelopment(..., hardening)<br/>pre-push, gates, evidence on the PR. No push."| reviewing
    developing -->|"finishedDevelopment(issues, prs, message, files, body_file)<br/>fast, pre-commit, commit. No push."| reviewing[reviewing<br/>the plugin starts the review, runs the dead-code sweep,<br/>REMEMBER HOOK fires]
    reviewing -->|"finishedReview(review, deadcode, remembered)<br/>pre-ready, pre-push, push, mark PR ready"| ci[ci<br/>the plugin watches the checks]
    ci -->|"finishedChecks()<br/>green, web change, docs change, or preview in heavy mode"| smoke[smoke<br/>browser smoke test]
    ci -->|"finishedChecks()<br/>green, nothing to smoke"| finishing
    ci -->|"checks red: refused, attempts + 1,<br/>names skip and goto from the third"| ci
    smoke -->|"finishedSmoke(report or skip reason)"| finishing[finishing]
    finishing -->|"done(message)<br/>all done checks pass"| done([done<br/>merged, or ready for a human])
    finishing -->|"unanswered feedback found"| revising
    done -->|"heartbeat finds a conflict or red checks,<br/>or started(issue) finds<br/>new feedback or a confirmed conflict"| revising[revising<br/>answer the feedback]
    done -->|"checkpoint, while the PR is open"| ci
    revising -->|"checkpoint, then<br/>finishedRevision()"| ci

    smoke & finishing -->|"checkpoint: a new commit<br/>makes the evidence stale.<br/>Documents only: stays in finishing,<br/>or goes to smoke when a docs smoke test is due"| ci
    reviewing & ci & smoke & finishing -->|"followUp('this_agent')"| developing
    reviewing & ci & smoke & finishing -->|"followUp('this_agent'), hack"| hardening

    active["any active state"] -->|"blocked(message), or the PR<br/>was closed with no merge"| blocked[[blocked<br/>keeps the previous state]]
    blocked -->|"unblocked(message) or /unblock message<br/>goes back to the previous state,<br/>goto(state, reason) goes anywhere"| active
    active -->|"waitFor, waitForURL, waitForProcessEnd,<br/>waitForSubAgent, waitForSeconds,<br/>waitForPR, waitForIssue,<br/>waitForState"| wait[[wait<br/>the tool call holds the agent,<br/>keeps the previous state]]
    wait -->|"the condition is true, attempts or timeout run out,<br/>/unblock message, an interrupt, or the end of the turn<br/>or session goes back to the previous state"| active

    classDef start fill:#475569,stroke:#94a3b8,color:#ffffff
    classDef build fill:#1d4ed8,stroke:#93c5fd,color:#ffffff
    classDef verify fill:#0f766e,stroke:#5eead4,color:#ffffff
    classDef revise fill:#b45309,stroke:#fcd34d,color:#ffffff
    classDef finished fill:#15803d,stroke:#86efac,color:#ffffff
    classDef stop fill:#b91c1c,stroke:#fca5a5,color:#ffffff
    classDef hold fill:#6d28d9,stroke:#c4b5fd,color:#ffffff
    classDef any fill:#1e293b,stroke:#94a3b8,color:#ffffff,stroke-dasharray:5 4
    class session,none,setup,ask,checks start
    class interviewing,planning,developing,hardening build
    class reviewing,ci,smoke,finishing verify
    class revising revise
    class done finished
    class blocked,refused stop
    class wait,off hold
    class active any
```

The `active` node stands for each state from `setup` to `revising`.

## Tools

Each tool is `mcp__ndev__<name>`. A call in the wrong state changes nothing, and its message names the current state and the tool that is valid now.


| Tool                                                          | What it does                                                                                                                                                                  | It refuses when                                                                                                                                  |
| ------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `started(issue, shortName, mode)`                                   | Records the state, or resumes it. A new workflow needs `shortName`, and a resume does not. Claims the worktree and initialises its submodules. The first push of a real change opens the draft PR. A new workflow in a project with `docs/formal/requirements/` shows the Statement of each record that the issue cites, or says how to find or propose one. | The issue is closed. Another live session owns the record.                                                                                       |
| `create(shortName, description, mode)` | Files a new issue and calls `started` for it. The answer gives the issue number. It adds no board card. |
| `comment(issue or pr, message)` | Adds a comment to the issue or the PR. It works with or without a workflow. |
| `interview(interviewJson)` | With `interviewJson`, shows one round in the interview pane, holds until the human answers, and returns the answers and notes. With no arguments, ends the interview and goes on. See [The interview](#the-interview). |
| `setSteering(steering, reason)` | Sets the steering to `auto` when no human can answer. It goes one way only. The reason goes on the issue and the PR, with a notification. In `interviewing`, it also goes on. |
| `finishedPlan(issue, markdown_file)`                                 | Moves the plan into the PR body, with `Closes #n`.                                                                                                                            | The plan has no `Test entry point:` line. In a project with `docs/formal/requirements/`, the plan has no `Requirements:` or `Model:` line, it names a record or a model that does not exist, or a record on the `Requirements:` line has no `REQ-NNNN: <test, check or model>` line. See [Requirement records in the workflow](requirements.md#in-the-workflow).                                                                                                        |
| `hotfix(shortName, description, issue)` | Files an issue for an urgent fix, and gives it its own worktree and draft PR, with the workflow off there. The answer gives the hotfix instructions. See [hotfix](#hotfix). |
| `finishedInterview(issue)` | For an issue that did not leave an interview, such as under auto steering. Runs the base check and records the result. Valid only in `developing`. It can run again. `checkpoint` and `finishedDevelopment` refuse until it has run. See [Checks](#checks). |
| `finishedHacking(issue)` | Hack mode: the human agrees that the hack works. Moves to `hardening` and names the commits held on this computer. | The issue is not a hack, or it is not in `developing`. |
| `checkpoint(issue or pr, message, files, changeTypes)`                     | Commits the named files and pushes. In `reviewing` it holds the commit. With no files, it pushes a held commit, but not in `reviewing` or `developed`: there the commit waits for `finishedReview`, and the refusal names that route and `skip`. In `done` on an open PR, it commits and goes back to `ci`. In `reviewing`, `ci`, `smoke` or `revising` on a merged PR it commits nothing and names `done`. In `blocked` it commits by the rules of the state before the block, and the state stays `blocked`, except while the plan waits for sign-off. `changeTypes` is optional. See [Change types](#change-types). | A check script fails. In `done`, the PR is merged or closed, or there is no PR. In any state, the PR is merged: the refusal names the follow-up PR and `repair`.                                                                                                                            |
| `finishedDevelopment(issues, prs, message, files, body_file)`                    | Commits the named files for the listed issues. An optional `body_file` goes in its own section of the PR body, so the plan and its sign-off stay. A missing file refuses before the commit. It does not push. When each issue of the PR is complete, it starts the code review and lists the changed UI files. Until then, the listed issues wait in `developed`.                                                             | Changed files are not named. A record in force on the `Requirements:` line of the PR body does not link the PR in its Trace: the commit stays local. Repair: `ndev requirements link <REQ-NNNN> <PR URL>`, then commit the record.                                                                                                                     |
| `finishedReview(issue or pr, review, deadcode, remembered)`                | Takes the results of the review and remember hooks. Runs `pre-ready-check.sh`, pushes, marks the PR ready.                                                                    | A field is empty. A `formal_project` sends `skipped:`. A check fails, and then nothing is pushed.                                                |
| `finishedChecks(issue or pr)`                                            | Reads the checks of HEAD. Red checks stay in `ci` and never block. From the third attempt the refusal names the ways on: `followUp` and `skip` for a cause outside the change, `goto developing` for a wrong change. | Checks are pending or red. HEAD is not pushed. The PR is merged: the refusal names `done`.                                                                                                   |
| `finishedSmoke(issue or pr, report)`                                       | Records the smoke test on HEAD.                                                                                                                                               | HEAD is not in the report. A `formal_project` sends `skipped:`.                                                                                  |
| `finishedRevision(issue or pr)`                                          | Goes back to `ci` after you answer the feedback.                                                                                                                              | Feedback has no answer.                                                                                                                          |
| `blocked(issue or pr, message)`                                            | Sends a notification that stays until you dismiss it, and flags the Orca worktree. Pauses an active Claude Code goal.                                                                                            | It is already blocked.                                                                                                                           |
| `unblocked(issue or pr, message)`                                          | Removes the notification and the flag, and goes back to the previous state.                                                                                                   | It is not blocked.                                                                                                                               |
| `skip(issue or pr, reason)` | Leaves the current phase and goes to the next one, as `/flow skip` does. The PR records the agent and the reason. A skip of `ci` or `smoke` is that evidence, for HEAD only. | The reason is empty. A wait holds the agent. The state has no phase to skip. |
| `goto(issue or pr, state, reason)` | Goes to any state, as `/flow goto` does, also out of `blocked`. The PR records the agent and the reason. | The reason is empty. A wait holds the agent. The state is unknown or is the current one. `done` with no PR or with a commit not pushed. |
| `waitForSubAgent(issue or pr, claude_agent_id, period, attempts, timeout)` | Holds the agent until the subagent ends.                                                                                                                                      | See [Wait tools](#wait-tools).                                                                                                                   |
| `waitForURL(issue or pr, url, period, attempts, timeout)`                  | Holds the agent until the URL answers with a 2xx status.                                                                                                                      | See [Wait tools](#wait-tools). The URL is not http or https.                                                                                     |
| `waitForProcessEnd(issue or pr, pid, period, attempts, timeout)`           | Holds the agent until the process ends. It cannot read the exit code.                                                                                                         | See [Wait tools](#wait-tools).                                                                                                                   |
| `waitForSeconds(issue or pr, secs, attempts, timeout)`                     | Holds the agent for this time. `attempts` has no effect, because no check runs.                                                                                               | See [Wait tools](#wait-tools).                                                                                                               |
| `waitFor(issue or pr, shell_command, period, attempts, timeout)`           | Runs the command every `period` seconds (30 by default), in the worktree, until it exits 0. Each run may last 60 s, or what is left of the timeout if that is less.                                                           | See [Wait tools](#wait-tools).                                                                                                                   |
| `waitForPR(issue, pr, state, period, attempts, timeout)`             | Holds the agent until the PR is `open`, `closed`, `merged`, `draft`, `ready` or `mergeable`. It does not wait for checks, because the workflow watches those.                 | See [Wait tools](#wait-tools). The state is not on this list. `period` is less than 60.                                                          |
| `waitForIssue(issue or pr, waitOn, state, period, attempts, timeout)`       | Holds the agent until each issue in the list `waitOn` is `open` or `closed`.                                                                                                                        | See [Wait tools](#wait-tools). The state is not on this list. `period` is less than 60.                                                          |
| `waitForState(issue or pr, issue_id, state, period, attempts, timeout)` | Holds the agent until the workflow of the issue `issue_id` reaches `state` (any workflow state), or is past it on the main line. It reads the records in the worktrees of this repository, every 30 s by default, and makes no GitHub call. | See [Wait tools](#wait-tools). The state is not a workflow state. `issue_id` is an issue that this agent is on. |
| `done(issue or pr, message, remembered)`                                   | Runs the done checks. It needs `remembered` only when a human skipped the review stage. Merges if the project level allows it. If the PR is already merged, it runs no checks, reads no feedback, marks the work done and merged, and names the listed migrations for the human to confirm. Stops the stacks and dev servers of the worktree, and leaves the worktree to Orca. If the settings file has an error, it stops nothing and names the repair. In `interviewing`, `planning` or `developing` it ends an issue that was closed with no change, such as one that another change fixed: the issue must be closed, the branch must change nothing from its base, and no PR may be open. It then runs no review and merges nothing. It also ends there an issue whose PR merged outside the workflow, such as by `gh pr merge`: the issue must be closed and the tree clean, and the branch may differ from its base, as a squash merge leaves it. It then marks the work merged. In `reviewing`, `ci`, `smoke` or `revising` it ends the work when a human merged the PR before `finishing`, as on a merged PR in `finishing`.                                                | `remembered` is empty. A check fails, and then the message lists each problem. A record in force on the `Requirements:` line does not link the PR in its Trace.                                                                   |
| `followUp(issue or pr, mode, message)`                                     | Creates an issue, then acts by mode.                                                                                                                                          | After `done`, only `issue_only` is allowed.                                                                                                      |
| `addMigration(issue or pr, name)`                                          | Makes the empty migration file and lists it in the PR body, to run after the merge. With `newVersion` true, gives a listed migration a new version and moves its SQL there. With `adopt` set to the path of an existing migration file, lists that file as it is. | The name holds other than lower-case letters, digits and underscores. The workflow has no PR. The state is `setup`, `done`, `blocked` or `wait`. With `adopt`: the file is missing, is not a file or is outside the migrations folder; its name does not end in `_<name>.sql`; the file or the name is already listed; `newVersion` is also given. |
| `requestSecret(name)`                                         | Says where a secret is: the file and the line. It never returns the value.                                                                                                    | Never. A secret that it cannot find is reported.                                                                                                 |
| `iNeedA(kind, description)`                                   | Gives guidance before the agent chooses a thing. The kinds are `react-component`, `library`, `brand-style` and `animation`.                                                   | The kind is not one of these.                                                                                                                    |
| `reportWorkflowBug(title, details)`                           | Starts an Orca agent that fixes a fault of the plugin on its `main`.                                                                                                          | The limit of 5 agents in 24 hours is reached. Orca cannot start the agent.                                                                       |
| `screenshot(url, viewports, schemes, fullPage, waitSeconds)`  | Takes images of a page in the Orca browser and gives their full paths. See [Change types](#change-types). A helper can also call it.                                          | Orca does not run. The page goes to a login page. A viewport or a scheme is not valid. With `fullPage`, Orca is earlier than 1.4.274.          |
| `status(issue or pr)`                                                    | Shows the state and the next step. It changes nothing. In `done` it reads the PR, because the base can move: it names a conflict or a failed check with the repair, says when GitHub is still computing, and calls the PR ready only after a clean read. | Never.                                                                                                                                           |


Give each call the thing that it works on. A call for development gives `issue`. A call from `reviewing` onward can give `pr`, or an issue that the PR carries. See [The issue and the PR](#the-issue-and-the-pr).

Each next step tells the agent not to ask permission for a step that the plan already allows, and to call `blocked` for a question that only the human can answer. A question at the end of a turn stops the work until the human answers it.

A helper agent can call only `status`, `requestSecret`, `followUp('issue_only')`, `iNeedA`, `reportWorkflowBug` and `screenshot`. A helper does not move the state of the main agent.

`followUp('subagent')` claims a worktree for the new issue and writes a record there, then starts the agent in that worktree. That agent commits and pushes with `checkpoint(message, files, worktree)`. This runs the check scripts of its own worktree and does not touch the main workflow. If that worktree has no check scripts, for example because the base branch does not have them yet, `checkpoint` commits nothing and tells the agent to write them. A raw `git commit` or `git push` by that agent is refused while the main workflow owns the checks. After the main workflow is `done` or off, the guard stands aside, so `checkpoint` is then the agent's own rule.

Each skill and agent of the plugin names the tools that it needs. `scripts/workflow/tests/skills_name_workflow.test.mjs` checks this, and it checks that each named tool exists.

## Stage hooks

A stage hook is work that a change of state sets off. The hooks are in the tools, not in Claude Code settings. The function that changes the state fires them, so a tool, the heartbeat and a human skip all fire them in the same way. The next-step text carries the hook, so it survives compaction, and `status` shows it. The record keeps when each hook fired and the result it took.


For the ndev CLI, an issue or shared PR gets up to three independent review rounds. A heavy round includes both axes. A checkpoint can hold another commit after the third round. A round counts only when a reviewer starts (a review command of the harness, or an Orca worker): a checkpoint in a harness that starts none uses up no round. The workflow does not launch another reviewer or accept an earlier review as approval of the new commit.

The agent can use `ndev flow finished-review --waive-review "<reason>" --deadcode "<triage>" --remembered "<record>"` if the remaining comments are minor and it has checked the current diff. Give the reason in place of `--review`. The workflow records the waiver against the resulting commit and in its PR review comment. Pre-ready checks still run before the push and the usual CI checks follow. Report unresolved correctness, security or acceptance findings as blockers.

A substantive finding of the third round has one more route. Fix it, commit it with `checkpoint`, and run `ndev flow authorise-review --head <full HEAD commit id> --reason "<why>"` in Orca. The command works in the state `reviewing`, or in `blocked` when the block came from `reviewing`: it then ends the block and returns the issue to `reviewing`. It works only after the third round, only for HEAD and only in a clean worktree. At the limit, the next-step text prints the whole command with the real HEAD id and the worktree path, and says not to call `blocked` to ask for it. A block that came from any other state needs `ndev flow unblock` first. It asks for no typed confirmation. It records the commit, the reason and the time, starts a reviewer for each axis of the mode, and posts an audit comment on the PR, or on the issue when there is no PR. The answer and `status` print each reviewer's dispatch id and the exact `ndev wait agent dispatch:<id> --issue <n> --timeout 1200`: exit 0 means the reviewer ended and the wait printed its verdict line and findings, and exit 3 means the wait timed out and the reviewer may still run, so the same wait runs again. The comment gives the sha256 of each reviewer's brief. The brief marks the issue title and body as untrusted data and puts the verdict rules after them.

`finished-review` accepts that commit only when Orca reports each reviewer as `succeeded` and each one approved it. The reviewer writes `ndev-review-verdict: approve <full commit id>` or `ndev-review-verdict: changes <full commit id>`. The command reads the assistant messages of the worker's chat transcript through `orca orchestration worker-read`. It does not read a file, an argument or the `worker_done` report for the verdict.

Every assistant line that holds `ndev-review-verdict` counts. A line with `changes` after that text is an objection, however the line is written. A commit is approved only when there is at least one such line and every one is exactly the approval of that commit.

An incomplete chat never approves. Orca returns only the newest 200 entries of a chat, cuts a long text after 1200 characters and warns about other gaps. A reviewer whose assistant messages were cut, or whose older entries are missing, cannot approve. An objection that is still visible in such a chat stands.

The command checks for a clean worktree (`git status --porcelain --untracked-files=all`) before it authorises and again before it accepts a verdict, because the reviewer reads the files in the worktree. This does not show edits that were made and undone while the review ran. It also does not show files that Git ignores, or files marked `assume-unchanged` or `skip-worktree`.

The round count stays at three. `ndev flow repair`, and `ndev flow start --pr`, keep the used rounds and the review verdicts, also those of a shared PR that is off. The count starts again only when the repair binds a new PR and GitHub says that the earlier PR is merged. A shared PR starts with the highest count of its issues and with all their review verdicts. Each later commit needs a new authorisation. For each commit, the record keeps every reviewer of an authorised review and the first objection that was read. `ndev flow repair` keeps this history. A commit with a recorded objection cannot be authorised or approved again, even after other commits were reviewed and the branch went back to it.

Running the command again for the same commit checks all its earlier reviewers first. It continues an unfinished authorisation, or starts new reviewers when the earlier ones ended without a usable verdict. Some reviewers cannot be read: the chat has gaps, or a failed or stopped worker answers `worker_identity_changed`. Starting new reviewers then can drop an objection that nobody could read. The confirmation prompt and the audit comment say this and give the cause. Any other read error, such as `runtime_timeout`, refuses the command. The standalone export refuses this route, because it cannot read the verdict.

The check shows that the approval is in the chat of a reviewer that `ndev` started. It does not protect against a process that edits the workflow record, replaces or redirects the `orca` program, changes the files of Orca or of the agent, sends the reviewer a message that tells it what to answer, or types the confirmation phrase in a terminal. A human reads the audit comment and the reviewer's report.

| Hook       | Fires when the state enters | It tells the agent to                                                                                                                                                                                                                    | Result taken by                   |
| ---------- | --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- |
| `review` | `reviewing`                 | `finishedDevelopment` starts the `ndev:diff-reviewer` agent itself. Its answer comes back as a prompt and stays in the record. The prompt names the report and says what it is for: a heavy change gets a `specification review` and a `standards review`, each as its own report, and any other change gets one `code review`. A resume starts it again if a restart lost it. The agent fixes the findings. |
| dead-code sweep | `reviewing`                 | `finishedDevelopment` and `/flow goto reviewing` run the sweep of each language, before the reviewers start, that the change holds: `sweep.sh` for Python, over all tracked roots, and `sweep-ts.sh` for TypeScript. The result is in the answer. Findings do not stop the review. An exit code of 2 is reported as "did not measure", and it is not a pass. A resume runs a sweep that a restart lost. The sweep does not run again for later commits. The agent gives the triage to `finishedReview` as `deadcode`. | `finishedReview`                  | `finishedReview`                  |
| copy edit | `reviewing`                 | If the change holds prose for users (`.md`, `.mdx`, `.rst`, but not `CLAUDE.md`, `AGENTS.md`, `kb/`, `skills/`, `agents/`, `wiki/`, hidden folders, tests or fixtures), `finishedDevelopment` also starts the `ndev:copy-editor` agent. It runs `scripts/docs/readability.sh` (Vale), then reads for slogans, clichés and machine rhythm. It checks language only. Its answer comes back as a prompt and stays in the record. A resume restarts only a reviewer that is lost. An empty answer or an error is named as a failure, and is not an answer. A `VALE: not run` line is not a pass. | `finishedReview`                  |
| `remember` | `reviewing`                 | The main agent records what the work taught (`ndev:remember`), updates the documents it made wrong (`ndev:docs-sync`), and runs the dev-wiki ingest. A subagent cannot do this, because it does not know the session.                    | `finishedReview`, as `remembered` |


A return from `blocked` or `wait` does not fire a hook again, because the stage only continues.

These hooks are part of the state machine, not external hooks. The review starts inside `finishedDevelopment`. The tool does not push the finished work until the agent reports a review result and a remember result. Commits made through `checkpoint` during `developing` go to the draft PR before this, so that a crash does not lose them.

Commits made while `developing` go to the draft PR, so a crash does not lose them. The last commit of development and each fix made during the review stay local until `finishedReview`.

## Checks

The engine runs git with the repository's hooks off, so the tools run the checks. Each project keeps its checks in `scripts/ndev/workflow/`. `started` looks for each script. If one is missing, the state is `setup`, and the reply tells the agent what each script must do.


| Script                   | When it runs                            | What it runs                                                                                                             |
| ------------------------ | --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `fast-checks.sh <files>` | Before each commit, on the staged files | Only very fast Rust tools, such as ruff, ty and oxlint. Copy `scripts/workflow/fast-checks-template.sh` from the plugin. |
| `pre-commit-check.sh`    | Before each commit                      | Full lint and typecheck                                                                                                  |
| `pre-push-check.sh`      | Before each push                        | Unit tests                                                                                                               |
| `pre-ready-check.sh`     | Before the PR leaves draft              | The full suite and E2E                                                                                                   |


**The base check.** After the interview and before any code, one check runs on the base, so that a base that is already broken shows while nothing depends on it. Light mode runs `pre-commit-check.sh`, in `interview()` when it goes on to development, or in `finishedInterview` under auto steering. Heavy mode runs `pre-push-check.sh`, in `finishedPlan`, before the sign-off, and the sign-off message names a failure. A failure of the base check does not stop the tool. The answer gives the script, the exit code, the output and the log. The agent then fixes it if the fix is small, files it with `followUp`, or calls `blocked`. The later commits run the same checks, so the failure also stops them until it is fixed. An agent that `followUp` started has no interview, and an issue that `followUp` adds to this PR has none, so this does not apply to them.

**The merge base.** Each script gets `NDEV_MERGE_BASE`: the merge base that the commit will have with `origin/<base>`. A check that compares with the base reads it, not `git merge-base HEAD origin/<base>`. When a commit ends a merge of the base into the branch, the checks run before that commit, so `HEAD` is still the commit before the merge, and `git merge-base HEAD` gives the old base: errors that the base brought in then count as the branch's. A failed check during a merge says so and gives the value.

**The change types.** Each script also gets `NDEV_CHANGE_TYPES`: the branch's change types, comma-separated, in the order `web,backend,database,docs,tests,config`. They are the types that a checkpoint or finishedDevelopment declared, the types already recorded for the issue, and the types of each staged path that differs from `NDEV_MERGE_BASE`. The checks before a commit run before the commit is made, so the staged files count. A script uses the list to choose its tests, such as no web tests for a change with no `web`. The variable is unset when the paths cannot be read or no type applies, and the tool's answer names the failed git command. A script that finds it unset or empty reads its own diff from `NDEV_MERGE_BASE`.

**The formal check.** A project with Quint models runs its formal check from `pre-commit-check.sh`, so each checkpoint typechecks and tests the models. The workflow does not run Quint itself, because the version of Quint and the folder of the models belong to the project. [Add a formal check to a project](requirements.md#add-a-formal-check-to-a-project) has the pattern.

Each other failed script stops the tool. The message gives the script, the exit code and the last lines of output. When the base branch has the script, the tool runs the base version, so a branch cannot weaken its own check. Each script runs with the worktree as its working directory and gets `NDEV_WORKTREE_ROOT`, the worktree's path. When the worktree's copy is the same as the base version, the tool runs that copy in place, so a script that finds the project root from its own path finds the worktree. When the copy differs, the tool runs the base version from a folder in the Git directory, and a script that finds the root from its own path does not find the project: read `NDEV_WORKTREE_ROOT` or the working directory instead.

## What the workflow took over from the hooks

While a workflow runs in a worktree, these hooks stand aside, and the workflow does their work:


| Hook                | Now done by                                                                                          |
| ------------------- | ---------------------------------------------------------------------------------------------------- |
| Edited-file guards  | `fast-checks.sh` at each commit. The `developing` step tells the agent to run it for a quick answer. |
| Precheck reminder   | The tools run the check scripts themselves.                                                          |
| Component check     | `finishedDevelopment` lists the changed UI files for the review.                                     |
| Ingest after a push | The `remember` hook.                                                                                 |
| Worktree submodules | `started`, when it claims the worktree. The hook stays for a manual `git worktree add`.              |


The hooks still run when there is no workflow, in `setup`, after a human skips `setup`, when the workflow is off, and in `done`. The subscription warning stays a hook, because no stage matches it.

## Project level

Set `projectLevel` in `.ndev.json`. A project with no level behaves as `small_project`.


| Level            | The agent can merge a PR | The agent can commit to the base branch | Plan sign-off    | Review and smoke can be skipped |
| ---------------- | ------------------------ | --------------------------------------- | ---------------- | ------------------------------- |
| `straw_man`      | Yes                      | Yes, with no PR or worktree             | No               | Yes                             |
| `poc`            | Yes                      | No                                      | No               | Yes                             |
| `small_project`  | No                       | No                                      | When interactive | Yes                             |
| `formal_project` | No                       | No                                      | When interactive | No                              |


A migration file in the change that `addMigration` does not list is named at `finishedDevelopment`, and `done` refuses it, because nothing will run it after the merge. When CI runs it, the agent or a human can go on with `goto done` and the reason.

When the agent can merge, `done` merges the PR. A PR with migrations is not merged by `done`: the reply tells the agent to load `ndev:merge`, which merges the PR and then runs the migrations.

## The interview

The state `interviewing` settles the decisions of an issue with the human before the plan or the code. Steering is the only test: under `interactive` the issue enters the state, at each project level, and under `auto` it goes past. Each issue that enters through `started` or `create` has its own interview. `followUp` with `this_agent` skips it. A workflow that runs already stays where it is.

The `interview` skill has the method. In this order, the agent reads each `.neil-dev.issue-*.json` file, asks what they do not answer, and calls `interview()` with no arguments to go on.

| Point | light | heavy |
| ----- | ----- | ----- |
| Questions | 5 first questions and 5 follow-ups for the issue, across all rounds | No limit. The last round confirms the shared understanding. |
| `interview()` with no answered round | Goes on. The record says that no questions were asked. | Refused, unless `followUp` started the worker. The agent can call `skip` with the reason. |

**The pane.** The pane shows one question at a time, with a review before the answers go. The review is a list with one box for each question: the full question, the answer in colour, the notes and an Edit button. A follow-up has a label, its chain of questions, and the answer that it follows, on the question and in the review. It has three ways to end:

| Button | Result |
| ------ | ------ |
| Send the answers | The agent gets the answers and the notes. |
| Trust Me Bro | The answers so far stay, and the recommendations fill the others. The interview takes no more questions. |
| Close for now | The agent gets what the human answered as `dismissed`. The state stays. The agent can ask again or call `blocked`. |

On the phone, the pane sends the human to the terminal. There is no change to the plain question dialog.

**The wait.** A round holds with no timeout of its own, and the watchdog stays quiet. If the host's time budget for one hook runs low, the round ends with its drafts saved, and a new call restores them. Orca shows that the human is needed, and a notification goes out. The tool saves the draft while the round is open, and a new call restores it.

**The answers.** The tool writes them to `.neil-dev.issue-<id>.json` at the root of the worktree first, beside the workflow of that issue. Git does not track it, because `started` adds the pattern to `info/exclude`. One comment on the issue and one on the PR hold the same answers, and the tool edits them in place. If GitHub fails, the agent gets the answers, the failed command and its output, and `interview()` refuses until both comments are posted.

**A worker from `followUp`.** With the mode `worktree`, the tool writes the parent's files to `ndev-interview-handover-<child>.json` in the git common folder, and it names them in the brief. A failed write stops the `followUp` and names the file and the error. The child's `started` takes the files and removes the hand-over. The child can ask more, or call `interview()` to go on, also when it is heavy. A parent that wants no interview says so in the brief.

**No human.** `interview` with questions refuses under `auto`, and in a session with no human, where the message names `setSteering`. `/flow steering auto` during `interviewing` has the same effect: `interview()` goes on, and questions refuse. `/fix-all-prs` stays interactive. In `/dev triage`, the coordinator session stays interactive and starts no workflow; each worker sets `auto` on its issues and asks the coordinator with `orca orchestration ask`. `work-heavy-auto` and `work-light-auto` set `auto` on each issue that they start.

## Triage: `/dev triage`

`/dev triage start` makes the session a coordinator. The session's model groups the open issues, and the mod makes one Orca Run with one Task for each group. Orca makes a workspace and starts a worker for each Task that is ready. The start leaves out an issue that an Orca workspace links. It also leaves out an epic that is not done and has a `.neil-dev.epic-<n>.json` record in an Orca workspace of the repository on this machine, and each sub-issue in that record, because the epic's coordinator works them. A record that is not valid JSON stops the start and names the file. An epic with no record is not seen: leave it out with `--hint`.

- **The worker** takes its group through this workflow on one PR. It calls `started` for each issue of the group and `setSteering` with `auto` after each one. It asks with `orca orchestration ask --wait`, so that its turn stays open and the workflow's reminders do not count the wait as no progress. It sends `worker_done` after `done` accepts the PR. A group that follows another starts from the branch of that group's open PR. The mod sends that branch in Orca mail, and the worker retargets its own PR to it.
- **The coordinator** does not call `started`, edit or commit for these issues. The mod sends it each question from a worker, each escalation, each failure and a failed launch. A worker that ends its turn with its Dispatch open, as in the state `ci`, has not failed: only `worker_done` or the status of the Task ends a group. It answers the worker, or it asks the human when the decision is the human's. When all groups have ended, the mod asks it to report to the human.

**`--codex`.** The workers are Codex, sized on `gpt-6.1-sol`, `gpt-6.1-terra` and `gpt-6-luna` where Claude workers get Opus (Fable for a very complex group), Sonnet and Haiku. Codex has no `mcp__ndev__*` tools, so its Task gives the stages by hand: test first, the check scripts in `scripts/ndev/workflow/` before each commit and push, `git push`, `gh pr create --draft` with a `Closes` line for each issue, `pre-ready-check.sh`, `gh pr ready` and `gh pr checks --watch`. It asks the coordinator in the same way and sends `worker_done` with the PR. It does not merge, and it has no interview, review stage, smoke test or record, so a human reviews and merges its PR.

**Codex hook trust.** Codex stops at a "Hooks need review" screen when a hook is new or changed (after a Codex or Orca update, for example), and `orchestration worker-start` fails with `agent-hooks-review-prompt`. `worker-start` passes no Codex flags, so the repair is Orca's own setting: Settings → Agents → Codex default arguments `--dangerously-bypass-hook-trust`, or choose "Trust all and continue" once in a Codex tab. The mod names this repair in the failed group.

**`--batch <size>` and `--sequential`.** At most `<size>` workers at a time, in batches: the mod starts up to `<size>` ready groups, and starts the next batch only when every worker of the last one has sent `worker_done` (succeeded or failed) or its Task is completed or failed in Orca. A worker that exits with no `worker_done` holds its batch: the next refresh tells the coordinator once, with the state of its pull request and the `orca orchestration task-update` command that completes its Task, and the refresh after that starts the next batch. With neither option the size is 5. `--sequential` is `--batch 1`. The coordinator decides the order: the brief asks it to list the groups in the order to run them, and the next ready groups in that list start (a group still waits for its `after`). A size that is not a whole number above 0, or `--sequential` with another size, is refused. Use it when the machine is busy or the groups may touch the same files.

**`--since <n>` and `--reverse`.** `--since <n>` takes only the issues with a number above `<n>`. GitHub search has no range of numbers, so the mod reads the date that #n was opened and adds `created:>=<date>` to the search. Then it drops each issue with a number of `<n>` or lower. A number that GitHub does not know stops the run, with the error. On a board, the mod drops the cards with a number of `<n>` or lower. `--reverse` lists the issues newest first, and the brief asks the coordinator to list the groups newest first. `clean` takes both options too. With `--reverse`, a clean takes the newest 200 issues and not the oldest.

**`--bugs-only`.** The coordinator groups only the bugs. It puts each other issue in `screened`, with one kind: `enhancement` (a feature to add now), `proposal` (a speculative idea, not yet agreed), `human` (a decision, an account, a key or a manual step that no code change does) or `other`. When it is not sure that an issue is a bug, it screens the issue out. Before the mod records the groups, it labels each grouped issue `bug`, each enhancement `enhancement` and each proposal `proposed`, with `gh.sh label`. A human action or other issue gets no label. If a label fails, the mod records nothing and refuses the report. The refusal names each issue, the error and the `gh label create` repair. A label that an issue has already is no change, so the next call labels again. The mod does not remove a label, because a human can own it too. So a retry that gives a labelled issue another kind is refused, with the `gh issue edit --remove-label` repair. A dry run writes no label: `/dev triage launch` writes the labels before it starts a worker. `screened` without `--bugs-only` is refused, and so is an issue that `screened` names twice.

**PR watch.** Every 10 minutes while the triage runs, the mod reads the open PR of each group (2 GitHub calls each). When a PR conflicts with its base, is behind it, or has a failing check, the mod sends the group's worker an Orca message that names the PR, its head and each fault, and asks it to fix them or escalate. A worker that has sent `worker_done` gets the message in a new turn. The same faults on the same head are sent again only after 30 minutes, so a fix has time to land. Running checks, a draft and a review the base branch needs are not faults. A group with no worker goes to the coordinator. A merged or closed PR is read once and then left out. The watch stops when the triage ends, because the coordinator hears the workers only while it runs.

When a worker ends its turn or reports success, the mod checks its linked PR. Queued or running checks cause a prompt to the coordinator with the PR, head, worker and pending count. The coordinator checks whether the workflow is watching CI and resumes the worker if needed. The notice does not fail the Task. A failed workspace or PR read is reported with its cause. Workers are told to keep waiting or escalate before reporting success.

**Restarted workers.** A coordinator may restart a failed Task by hand with `orca orchestration worker-start --retry-of <old ctx>`, which makes a new Dispatch of the same Task. On each refresh (`worker-list`, newest first), on a message from an unknown Dispatch of a known Task, and before the PR watch's first prod in a pass, the mod takes the Task's newest Dispatch: its terminal for Jump, the prods, no old failure, a fresh prod, and its followers no longer blocked; a triage that had ended runs again.

**`--mine`.** Only the issues that you opened: `author:@me` in the search, and on a board, the cards whose author is your gh login.

**`--remote [<server>]`.** Each workspace is made on a saved Orca server (`orca worktree create --environment <id>`) and each worker runs there (`orca orchestration worker-start --on <id>`). The Run, its Tasks and its mail stay on this machine's Orca. The server is named by its name, its id, the start of its id, or the recipe id that begins its name (Orca names a recipe's saved server `<recipe id> VM <id>`); a recipe id that several saved servers have is refused with those servers. A name with no saved server but with an `environmentRecipes` entry in the primary checkout's `orca.yaml` is refused with the one step that saves it: in the Orca app, New workspace, then Run on, then the recipe. With none named, it is the server that `/dev remote <server>` saved for this project, else the only server Orca has. No saved server, several and none named, or a name that matches none is refused with the list of saved servers. A server that `/dev remote` saved and that Orca no longer has is refused with the repairs `/dev remote <server>` and `/dev remote off`; the triage never switches to another server. The setting alone does not make a triage remote: only `--remote` does. The issue list leaves out an issue that a workspace on this machine or on the server links, and the refresh reads the workspaces back from the server. `--remote` with `--codex` is refused: a Codex worker's Task names the workflow file in this machine's copy of the plugin. The server needs the plugin installed and the project's credentials file. Jump passes the server (`orca terminal switch --environment <id>`), since a terminal handle belongs to the server that issued it. The server takes no mail for a worker that has finished (`dispatch_inactive`), and a completed Task cannot start again, so a PR-watch prod to a finished worker starts a new worker in the group's workspace on the server, with a new Task that holds the group's brief and the prod; the group then follows that worker. If that start fails, the coordinator is asked, with the command to start one by hand.

**`/dev remote create <name>` and `/dev remote remove <name>`.** They make and delete the Hetzner Cloud server behind a remote (`hooks/remote-host.ts`; README, `/dev remote`). The rules that hold: every hcloud call names its context (`--context` or the one kept for the name, never the active one) and runs with `HCLOUD_TOKEN` and `HCLOUD_CONTEXT` removed; each command confirms before a spend or a deletion, and with no one to answer it refuses unless `--yes` is given; each touches only what carries `managed-by=ndev` and `ndev-name=<name>`. `remove` goes shutdown, snapshot, wait for `available`, and only then deletes the server and the older snapshot; a failed snapshot deletes nothing. `create` restores the snapshot, or builds from the base image when there is none. The remote's address is a floating IPv4 that `remove` keeps and `create` assigns again; on the server it is `ip addr add <floating ip> dev eth0` plus the netplan file `/etc/netplan/60-floating-ip.yaml`. The host key of the first build is in the snapshot and in `~/.config/ndev/remote.json`, and no key is trusted on first use. Orca's CLI cannot save an SSH host as a server, so `create` prints that manual step and sets `/dev remote` only when Orca already has a saved server with the remote's name.

**`/dev remote import <hetzner-id> --context <context>`.** It hands a server that was made by hand to `create` and `remove` (`hooks/remote-import.ts`). It only adds the two labels, to the server, to each firewall applied to it and to its floating IPv4, and records the remote in `~/.config/ndev/remote.json`; it creates, deletes, resizes and reassigns nothing. The remote takes the server's Hetzner name. The refusals of `create` and `remove` for a server without the labels name this command. It refuses a label of another owner, a firewall that other servers share, several floating IPv4s with no `--floating-ip`, and a record of that name that is another server. The host key rule: import reads the key that the address presents, shows its SHA256 fingerprint in the confirmation, and records it only on yes, which is the one moment trust is given; a different key in `known_hosts` is refused with both fingerprints, and `--yes` confirms only a key this machine already holds. The record carries `imported: true`, and `remove` of an imported server first signs in over `ssh` as `root` with the recorded key as the only known host key (`StrictHostKeyChecking=yes`, a temporary `known_hosts`), so the server must prove it holds that key (`ssh-keyscan` proves nothing: it reads a public key any machine can show); a key that is not proved, or a sign-in that does not finish, refuses before the question, the shutdown and the snapshot (a record with a host key and no `sshKey`, written before the marker, counts as imported). With no host key saved on the machine for the server (no record, a record with no `hostKey`, or a record for another hcloud context), `remove` refuses and names both repairs: run it on the machine that created or imported the server, or pass `--unverified-host`, which removes with no host key check and prints one warning line; the option skips no check that a saved key allows. An imported server was not built by `root-setup.sh`, so a restore keeps its host key only when its own cloud-init keeps host keys (`ssh_deletekeys: false`).

**`/dev remote resize [<type>]`.** It changes the server type of the box under the project's Orca server (`hooks/remote-resize.ts`; README, `/dev remote`). The rules that hold: the hcloud context is `--context` or `remote.hcloudContext` in `.ndev.json`, never the active one; the box is the Hetzner server whose id the metadata service gives over SSH; a person confirms (or `--yes`); every live worker on the server writes `~/handoff/<issue>.md` with the line `paused <dispatch id>` before the shutdown, and the wait reads those files over SSH, because the mail of a remote worker can arrive on either Orca; a failed shutdown becomes a poweroff with a `WARNING`; `--keep-disk` keeps the disk; the workers are found Run by Run, on the server's own records and on this machine's, because a `worker-list` with no `--run` shows only the bound Run; each worker starts again as a new Task with `--worktree id:<worker's worktree id>` (Orca's `<repo id>::<path>` value, which `path:` would read against this machine) and its first brief plus the handoff, and the result names the old and new task ids.

**`--open`.** The issues are every open issue of the repository, also when a board is set. An issue that an Orca workspace links is left out, as always.

**Issues with a linked PR.** Start reads an issue with a linked PR too, and the coordinator checks it like any other issue. It reads each linked PR:

- **Merged.** The coordinator checks the code. When the code does all that the issue asks, it asks the human with AskUserQuestion, closes only the issues that the human picks with `--reason completed`, and lists them in `closed`. No `--hint` is necessary. When work is left, it groups the issue.
- **Closed without a merge.** The work is not done, so the coordinator groups the issue.
- **Open.** That PR is the unfinished work, and no group starts it again. The coordinator lists the issue in `unfinished` as `{ issue, pr }`. The mod gives each PR to the `/fix-prs` loop (`/fix-prs start --prs <n,n>`), which works it with its owner until it is green and merged. A running or paused loop adds them to its queue and does not start again. A dry run gives them at `/dev triage launch`. The mod reads each PR first, and refuses the report when a PR is not open or GitHub does not give it. It also refuses an issue that `unfinished` names twice.

**`--hint "<text>"`.** The human's own steer, added to the coordinator's brief, such as `--hint "close outdated/superseded issues"`. Quote a text that holds a word starting with `--`; without quotes the hint runs to the next option. A `--hint` with no text is refused. When the hint asks the coordinator to close issues, it asks the human first, closes only those the human picks, and lists them in `closed` of `triage_groups`: those issues are in no group, and an issue there that is not one of the issues to group is refused. When the hint asks to skip issues without closing them, the coordinator lists them in `skipped` of `triage_groups`, each as `{ issue, reason }`: those issues stay open and untouched, get no worker, and show on the Triage pane with the reason. `skipped` needs no `--hint`: when you tell the coordinator in the conversation to leave issues out, it lists them in `skipped` in the same way. The coordinator must not skip an issue that you did not ask it to leave out.

**`/dev triage clean [--since <n>] [--reverse] [--mine] [--hint "<text>"]`** only closes issues: it groups nothing, starts no worker and leaves the Triage pane as it is. It reads every open issue, the ones with a linked PR and every board column too, oldest first, at most 200 a time (the toast says when there are more, and a second clean takes the next). An issue that an Orca workspace links is checked too, marked so in the brief: the model also reads that workspace's branch and PR, and its merged work makes the issue done. The model reads each issue, looks for a merged PR that fixed it but left it open, and compares it with the code on the default branch and with the later PRs and commits. It marks each done, outdated, superseded or needs work; when it is not sure, the issue needs work. It asks the human with AskUserQuestion about only the issues it is pretty sure of, with the evidence, and closes only those the human picks, with a comment (`--reason completed` when a PR or commit fixed it, else `not planned`). `--hint` adds the human's own steer, as for start.

Limit: `started` always takes the default branch as the base, and the worker changes only the base of the PR on GitHub. The review, the sweep and the checks of a stacked group can still compare with the default branch. So `done` can refuse a migration that came from the earlier group. The worker leaves that file and asks the coordinator.

## Mode and steering


| Step       | light                             | heavy                                                                                                                  | hack |
| ---------- | --------------------------------- | ---------------------------------------------------------------------------------------------------------------------- | ---- |
| Interview  | Under interactive steering        | Under interactive steering                                                                                             | None: `started` goes to `developing`, and the agent writes the goal in one line in the PR body |
| Plan       | Skipped                           | Required, in the PR body                                                                                               | None |
| Base check | `pre-commit-check.sh`             | `pre-push-check.sh`                                                                                                    | None |
| `checkpoint` in `developing` | Checks, commits and pushes | Checks, commits and pushes                                                                                  | Commits on this computer only. `fast-checks.sh` only advises, and `pre-commit-check.sh` does not run. Nothing is pushed and no CI runs |
| Hardening  | None                              | None                                                                                                                   | `finishedHacking` goes to `hardening`. Each test must fail on the base and pass on HEAD. `checkpoint` runs the full checks and still pushes nothing. `finishedDevelopment` needs `hardening` (the evidence), runs `pre-push-check.sh` and `gates.sh`, and puts the evidence on the PR |
| Review     | One reviewer that the tool starts | Two reviewers that the tool starts: one for standards, one for the specification. A change of documents only gets one. | The two reviewers of heavy, and the agent runs `ndev:adversarial-review` |
| `gates.sh` | Not run                           | Run at `finishedDevelopment`                                                                                           | Run at `finishedDevelopment` |
| Smoke test | For a web or docs change          | For a web or docs change, or a preview                                                                                 | Always. `finishedSmoke` refuses `skipped`: a `skip` of the phase records its reason |
| Steering   | Either                            | Either                                                                                                                 | Interactive only. `started`, `create`, `setSteering`, `/flow`, `/dev mode` and `/dev steering` refuse to put hack and auto together |

More work after the review (`followUp` with `this_agent`, an issue that joins the PR, `checkpoint` in `developed`) goes back to `developing` in light and heavy, and to `hardening` in hack.



| Point          | interactive                      | auto                |
| -------------- | -------------------------------- | ------------------- |
| Before the plan or the code | The state `interviewing` asks the human | Skips the state |
| After the plan | Blocks until the human signs off | Continues           |
| At each phase  | The agent reports the checkpoint | The agent continues |


### The settings of one issue

Each issue in a worktree can have its own mode and steering. The first value in this order applies:

1. The entry of the issue in `workflows`.
2. `settings` in `.neil-dev.worktree.json`, which `/dev mode` and `/dev steering` set.
3. `.ndev.json` of the project.
4. The defaults, `light` and `interactive`.

An issue with no value of its own stores nothing, and it follows the worktree.

- **The agent chooses the mode at the start.** It gives `mode` to `started` or `create`: `heavy` for a multi-step, cross-cutting or high-risk change, `hack` when the human wants to find the solution by trial and error first, and `light` for the others. Past `setup`, `started` refuses a different mode and names the command for the human. The agent cannot choose the steering.
- **The human can change either setting at any time.** `/flow mode heavy 7` or `/flow steering auto 7`. With no number, the command sets the active issue. With no value, it shows the setting. The steps that remain follow the new setting, and the steps that are complete stay complete.
- **A PR follows the strictest of its issues.** Light, then hack, then heavy: heavy wins over both, and hack wins over light. Interactive wins over auto. An issue with no setting of its own counts with what it inherits from the worktree. When no issue has its own setting, the PR record stores none and follows the worktree. The PR record takes these values when an issue comes to the PR. After that, `/flow mode` on that record sets the PR. `finishedDevelopment` runs `gates.sh` for each heavy issue that it finishes, and the review of the PR follows the strictest setting.

**`started` loads the skill of the mode.** Its answer holds the text of `work-light`, `work-heavy` or `work-hack`, so the agent has the method from the first step. A session gets each skill once, and again after a compaction. Steering does not change the choice, because `work-light-auto` and `work-heavy-auto` dispatch workers and an agent on one issue does not. If the file cannot be read, the workflow still starts, and the agent is told to call the Skill tool.

`/dev mode` still sets the worktree. It does not change an issue that has its own value. `started` names the mode and the steering, and each prompt names them when they apply to an issue.

## When a session starts with no issue

A person who starts a session with no issue gets one question, with three answers:


| Answer      | What happens                                                                                                                |
| ----------- | --------------------------------------------------------------------------------------------------------------------------- |
| The issue   | The prompt box gets `Work on issue #`, and the person adds the number. A typed number or issue URL starts the work at once. |
| A new issue | The prompt box gets `/ndev:issue` . A typed description files the issue and starts the work at once.                        |
| No workflow | The tools and the reminders stay off for this session. `/flow on` turns them back on.                              |


There is no question when the session already has work: a first prompt, a linked Orca issue, a branch that names an issue, or a live record. Thus a worker that runs alone does not stop here. The plugin waits 3 seconds for a first prompt. A worker can meet the question only when its prompt comes later than that. It must also have no link and no issue in its branch.

## iNeedA

`iNeedA(kind, description)` is how an agent asks for guidance. The aim is to keep the work to a fixed set of libraries and components, and not to forbid others. The agent can choose otherwise and say why.


| Kind              | What the plugin reads                                                                           | What the answer gives                                                   |
| ----------------- | ----------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `react-component` | `kb/ui-components.md`                                                                           | Suggestions, and where to get them                                      |
| `library`         | `kb/libraries.md` and the dependencies of the project                                           | Suggestions, and where to get them                                      |
| `brand-style`     | The tokens of the local brand site, or else the brand page, from `branding` in `.ndev.json` | The call on a font, a colour and so on                                  |
| `animation`       | The `motion` skill of the plugin                                                                | An idea for a micro-interaction, a simple animation or a full showy one |


A Haiku model in the plugin reads the source and answers.

## reportWorkflowBug

When the plugin does something wrong, `reportWorkflowBug(title, details)` starts an Orca agent in the plugin's own checkout. That agent works test first on `main`, commits there, and does not push. The tool also runs by itself when a workflow tool or the idle check meets an unexpected fault. An outside failure, such as a rate limit or a network error, does not start an agent.

The same title starts no second agent for 24 hours. At most 5 agents start in an hour. A refusal that is correct and a bug in the project are not workflow bugs.

## Staying on track

The workflow works like `/goal`. When the agent ends a turn and the workflow is not finished, the plugin prompts it again with the state and the next step. It does not prompt when:

- the prompt box holds a draft
- a helper agent runs
- another session owns the record
- the state is `blocked` or `wait`, or the workflow is off

If the state, HEAD, the tree and the PR problems stay the same over 3 reminders, the workflow goes to `blocked`. Thus an agent cannot spend tokens all night, and you get a notification.

### Heartbeat

After 20 minutes with no activity, the plugin compacts the session and prompts the agent again. Before it prompts, it reads the PR. It tells the agent about a merge conflict or red checks. An idle session that still makes no progress after one reminder goes to `blocked`.

The heartbeat also watches a `done` PR until the PR merges. A clean PR makes no prompt and no compaction. A conflict or red checks moves the state to `revising`, and the agent is prompted. An agent that finds the conflict first calls `checkpoint`, which goes back to `ci`. A PR that closes in an active state blocks the workflow.

A session that has died does not restart, because the heartbeat runs inside the session. A new session resumes with `started`.

When `started` resumes a finished workflow with an open PR, it checks mergeability. A confirmed conflict moves the record from `done` to `revising`, without an idle heartbeat. Unknown mergeability alone keeps the record in `done`. The native `ndev flow start` command applies the same rule.

A resumed session (`claude --resume`) finds its workflow itself. At start it reads the worktrees of the repository, and it takes the one that it owns or last released. A session that never had the workflow does not take it.

### The checks

In `ci` the agent starts no wait of its own. The plugin watches the checks for it, so the turn can end with nothing open.

- Every 3 minutes, the plugin reads the PR and the checks of HEAD (`NDEV_WORKFLOW_CHECK_MS` changes the time). It reads only when the session is idle, no person is typing and no helper runs.
- A failed check or a merge conflict prompts the agent at once, with the name of each check, even when other checks still run.
- When the checks end and none failed, the prompt tells the agent to call `finishedChecks`.
- Pending checks make no prompt. After 60 minutes with no activity, the agent gets a prompt that names them. After a second period, the workflow goes to `blocked`.
- The same failure with no progress after 3 prompts also goes to `blocked`.
- A failed read of GitHub shows a toast and waits for the next period. It is not taken as a pass.

The tools refuse a wait of the agent's own while the plugin watches: `ndev wait checks`, `gh run watch` and `gh pr checks --watch`. One read of the checks stays allowed. The same watch runs in `finishing` when pending checks refuse `done`, and its prompt says to call `done`.

In every other state, the 20-minute heartbeat is what reads the PR. A session that has died watches nothing until a new session calls `started`.

### GitHub calls

GitHub calls are limited, so the workflow makes as few as it can:

- The end of a turn makes no GitHub call.
- An idle check makes one read of the PR. Only a PR that is not clean costs one more read, of its checks.
- While checks run, each 3-minute read costs two calls, and one more for each further PR that the workflow holds. This replaces the 2-minute poll of the agent's own wait helper.
- Each push by a tool costs two calls for the change map: one read and one edit of the PR body.
- `blocked` and off make no calls. A `done` workflow stops when its PR closes.
- All of it goes through `scripts/github/gh.sh`: the `gh` command first, and REST when that fails. `gh` commands spend GraphQL points and `gh api` spends REST calls, so one route still answers when the other is used up. `board.sh` uses GraphQL when the project has a board.

To see where a session is in the flow, type `/view`. It draws the flow as a chain of boxes: ✔ passed, ● current, ▲ blocked, ◷ waiting, ○ to come, – skipped. `revising` shows as a side loop back to `ci`.

## blocked

`blocked` runs `scripts/workflow/notify.sh`. It shows one macOS notification with `osascript` and leaves no process running. It also sets a comment and the unread flag on the Orca worktree, which stay until the issue is unblocked. macOS cannot withdraw an `osascript` notification, and a click on it does not open the Orca terminal: the Orca flag does both jobs. The notification stays on screen only if Script Editor's notification style is Alerts (System Settings > Notifications > Script Editor). If `osascript` fails, the Orca flag still appears, and the reply gives the exit code and output. The plugin used `alerter` before, which kept one process per alert until it was dismissed and leaked memory.

A block holds only the question. The agent can still commit other work with `checkpoint`, by the rules of the state before the block, and the state stays `blocked`. Where that state takes no commit, such as `planning`, the refusal names it. While the plan waits for your sign-off, `checkpoint` is refused, because no code goes in before the sign-off.

A Claude Code goal (`/goal`) prompts the agent again at each turn end, and a block does not stop it. The plugin's `blocked` pauses an active goal with `PauseGoal` and the block message, and its answer says whether the pause worked. `ndev flow blocked` runs outside Claude Code and cannot call `PauseGoal`, so its next step tells the agent to call it.

A human's `ndev flow unblock` from a terminal keeps the owner of the record, as `skip` and `goto` do. The agent's session goes on at once, and does not wait for the lease of the terminal to end.

To end a block with your answer, type `/unblock <message>`. The message is compulsory. The agent gets it in a prompt, with the next step. With no message, the command changes nothing and shows the block message. The notification and the flag are withdrawn.

## Progress during a long tool call

A tool call can run for many minutes: a check script runs for up to 60 (the host stops one process after 10, so `scripts/workflow/run-check.sh` starts the check detached and the tool waits for it in parts shorter than that), and `finishedReview` runs `pre-ready-check.sh`, `pre-push-check.sh` and a push. A push runs the repository's pre-push hook. So its limit is the hook's `git config guard.timeoutSeconds` (2700 when not set) and 5 minutes more for the network. It runs detached in the same way. A push stopped at that limit names the hook, its limit, its log and the push output in `<git dir>/ndev-git-push.log`. After 15 seconds, and every 15 seconds from then on, the status line under the prompt names the tool, its time, its step and the limit of that step, such as `dev: light · interactive · ndev finishedReview 4m 10s · pre-ready-check.sh 2m 5s of at most 1h 0m`. The line goes back when the call ends. A wait tool and the interview have their own display and add nothing here. The line says what runs. It does not show the output of the script, which `$.process.run` gives only at the end: a hung script and a working one look the same until the limit.

## Wait tools

A wait tool holds the agent inside one tool call, so the agent cannot go on and spends no tokens. The state is `wait`, and the record keeps the previous state and what the wait is for. When the wait ends, the state goes back, and the answer gives the next step.


| Input      | Meaning                   | Default                                                                                                    |
| ---------- | ------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `period`   | Seconds between checks.   | 30 for `waitFor` and `waitForState`, 300 for `waitForPR` and `waitForIssue` (each check is one GitHub read), 5 for the others |
| `attempts` | The most checks.          | As many as the timeout allows                                                                              |
| `timeout`  | In seconds: the most time the wait can hold the agent, with all its checks and pauses. | 1200, which is also the highest value (20 minutes) |


A wait ends in one of these ways:


| Event                                | The answer to the agent                                                                 |
| ------------------------------------ | --------------------------------------------------------------------------------------- |
| The condition is true                | The result of the last check, and the next step.                                        |
| `attempts` or `timeout` run out      | An error that names the attempts, the last exit code and its output, and the next step. |
| The human types `/unblock <message>` | The message, and the next step.                                                         |
| The human interrupts the turn        | An error that says so, if the host still waits for the hook. The state goes back at the next check, at most 2 seconds later, or at the end of the turn. |


- `waitForSeconds` reads the clock at its end, so a time equal to its timeout ends well. `secs` above `timeout` is refused.
- A wait stops early if the host's time budget for one hook is nearly spent, and the error says to call the tool again.
- `/unblock` runs at once, also during a turn. `/flow unblock` and the other `/flow` commands run after the turn, so they cannot end a wait that is running.
- While the state is `wait`, the other phase tools refuse and no reminder comes. The reason is that the agent is not idle. `status` still answers.
- Only the main agent can call a wait tool, because a helper does not move the state.
- Only the main agent can call a wait tool. So the end of its turn ends each wait of that session that no running wait tool holds. An interrupt, an error or the end of the session also ends a wait that still runs, because the host goes on without the hook, and the wait tool may not run again. This covers a record that the agent left for another issue in the same worktree, and a PR record that no issue record shows. A record in another worktree waits for `started` or `status`.
- A process that dies cannot change the record, so the state stays `wait`, and no reminder comes. `status` then says that no wait tool runs, and it names the repair. The next `started` goes back to the previous state, and it withdraws the notice of the wait. `/unblock <message>` also does this, and it prompts the agent. While another live session holds the wait, `status` names that session, and a dead one is taken with `started` and `takeOver` true.
- One wait call holds the agent for at most 1200 seconds, with its checks, pauses and retries. A `timeout` or `secs` above that is refused. For a longer wait, call the tool again when it gives up.
- The last part of `timeout` (10 seconds, or a tenth if that is less) is for ending the wait, and the part before it is for the last check. So the wait checks just before it gives up, and a check that runs too long is stopped and says so. If other tool calls hold the queue, a wait does not start past its time, and it ends without waiting for them. Its limit: ending writes the record, and if Orca or the board is slow, that can run past `timeout` by what those commands take.
- A wait reads its own record, so a change of issue during the wait does not lose it. If the record is missing, the wait reads it 3 times, 1 second apart, and then fails with the files it read and the repair.
- `waitFor` runs the command that the agent gives, with the same rights as the Bash tool.
- `waitForState` ends at once when the issue is done or has its workflow off and did not reach the state, and the answer says so. An issue with no record does not end the wait, because it may not have started. Its limit: it reads only the worktrees of this repository on this machine, so a removed worktree looks like an issue that has not started. Use `waitForIssue` for that case.
- A wait that passes half of its retries tells the human as `blocked` does: a macOS notification and the Orca flag. The retries are `attempts`, or as many as `timeout` allows at this `period`. Half of `timeout` counts too. The wait goes on, and it clears the Orca flag when it ends. `waitForSeconds` has no retries, so it never does this.
- In `ci`, the plugin still watches the checks. Use a wait tool for something else, not for the checks.

The plugin pauses with a short `sleep` process and not with `$.clock.sleep`. A hook has 10 seconds of its own time, and a `$.clock` wait uses that time, but a `$.process.run` call does not.

## Orca

In an Orca workspace, each save of the state updates the workspace. Tools, the heartbeat and `/flow` all go through that one step.

- **Name:** the workspace is `<issue>-<shortName>`, such as `7-add-sub`, and `<PR>-<shortName>`, such as `12-add-sub`, once a PR is added. Issues and PRs share one number sequence, so the number names one of them only. The agent chooses `shortName` from the issue when it calls `started`, and the record keeps it. A project that commits to its base branch keeps the name of its main checkout.
- **Status:** see the table below. A block keeps the status that the work had.
- **Comment:** the state and what happens in it, the block message, what a wait is for, or the message of `done`. This replaces any earlier comment. For example, `/dev triage` sets the title of the issue there.
- **Links:** the issue and the first PR.
- **Unread dot:** set when the work is blocked or done, because a human must act. Cleared when the work goes on. A wait does not set it, because no human must act. Nor does a `done` that closed an issue with no change, because nothing waits for a human.


| Workflow                                      | Orca status   |
| --------------------------------------------- | ------------- |
| `setup` to `finishing`, `revising` and `wait` | `in-progress` |
| `done`, not merged                            | `in-review`   |
| Merged, or `done` closed it with no change    | `completed`   |


- The plugin sends only what changed, and these calls go to the local Orca, not to GitHub.
- A failed Orca call shows a toast with its output and does not stop the tool. The next save sends it again.
- The sync goes one way. If a human moves a workspace on the board, the plugin does not read that. The next change of status sets the column again.
- The status ids are the default board columns of Orca. A board with other ids shows the failure in the toast.
- A merge by a human reaches `completed` at the next 20-minute heartbeat, while the session is open.

## The project board

Each change of state moves the card, through `saveWorkflow`, so the tools, the watchdog and `/flow` all do it. A project with no board has no moves.

| State | Column |
| ----- | ------ |
| `setup`, `planning`, `developing`, `hardening`, `reviewing`, `ci`, `smoke`, `finishing`, `revising` | In progress |
| `blocked` | Awaiting feedback |
| `done`, not merged | In review: no more automated development is due |
| `done`, merged or closed with no change | Done |
| `wait`, `developed` | No change |

A `straw_man` issue goes to Done at `done`, because its commit is on the base branch. The settings come from the worktree. If that file has no board, they come from the main checkout. A file with an error shows a toast and moves no card.

The record keeps the column in `board`, so a change inside a column makes no GitHub call. A failed move shows a toast and does not stop the tool, and the next change of column tries again. An issue with no card shows a toast, and the column is recorded.

## hotfix

`hotfix(shortName, description, issue)` is for a fix that must not wait for the workflow. It files the issue, claims a worktree, opens a draft PR and records the workflow as `off` there. The title comes from the first line of `description`, or else from `shortName`.

- The session stays on its own issue, and that issue's record does not change.
- The hotfix never joins the PR of the session's issue.
- The agent commits with plain git, and names the worktree with the full path: `git -C <worktree> commit`. The git guard must see that folder for sure, and a push from there goes only to the branch of the hotfix. The hooks run, and `--no-verify` is never used.
- The agent waits for the checks of the hotfix PR with `ndev wait checks <pr>`, because the watchdog does not watch them. A human merges.
- A `straw_man` project has no worktree and no PR: the fix goes on the base branch in the main checkout. The git guard stays on there. A session on an issue commits the fix with `checkpoint`, and a session with no workflow uses plain git.
- If the set-up fails after the issue exists, the message names the issue. Repair: call `hotfix` again with `issue`, which files nothing new. A call without `issue` files a second one.

## followUp


| Mode             | Result                                                                                                   |
| ---------------- | -------------------------------------------------------------------------------------------------------- |
| `this_agent`     | A sub-issue that this PR closes. The state goes back to `developing`, because the evidence is now stale. |
| `subagent`       | A new issue, and the reply tells the agent to start `issue-implementer` in its own worktree.             |
| `worktree`       | A new issue, and a new Orca workspace with a supervised worker on it. It has its own PR.                 |
| `issue_only`     | A new issue only.                                                                                        |

The mode `worktree` also takes `issues`, a list of existing issues. It then files nothing. One worker in one workspace carries them all on one PR, and the first line of `message` names the workspace. To give each issue its own PR, call `followUp` once for each issue.

A closed or unreadable issue refuses the call by number, and nothing starts. An issue that a worker from this workflow already carries refuses too. The same call again starts no second worker. Orca wakes this session when the worker asks or ends. Each issue also becomes a sub-issue of the calling issue. A link that fails, for example because the issue has another parent, is a note with the repair and does not stop the worker.


## /flow

The name is `/flow`, not `/ndev:workflow` or `/workflow`. The engine refuses a colon in a command that a plugin registers, and the Vercel plugin owns `workflow`. `status` also shows the last thing that the heartbeat did and how long ago.


A `/flow` command waits for any tool call that holds the turn. It waits through sleep processes before it joins the queue, so that wait does not spend the command hook’s time budget.

| Command                                     | What it does                                                                                                              |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `/flow guide`                      | Shows this guide.                                                                                                         |
| `/flow status`                     | Shows the state and the next step.                                                                                        |
| `/flow mode [light\|heavy\|hack] [issue]` | Shows or sets the mode of one issue. See [The settings of one issue](#the-settings-of-one-issue). |
| `/flow steering [interactive\|auto] [issue]` | Shows or sets the steering of one issue. |
| `/flow skip [reason]`              | Leaves the current phase and goes to the next one. The PR records the reason.                                             |
| `/flow goto <state> [reason]`      | Goes to a named state. The PR records the reason.                                                                         |
| `/unblock <message>`                        | Gives the agent your answer and ends `blocked` or `wait`. The message is compulsory. It runs at once, also during a turn. |
| `/flow unblock [message]`          | Ends `blocked`, for when the agent does not. The message is optional. It runs after the turn.                             |
| `/flow off [reason]` / `on`        | Turns the tools and the reminders off or on for one record: the issue or PR that this agent is on. The record stays. When this agent has no record, `off` turns the workflow off for the session: the tools that move a state refuse, also on a record that the call names, and no reminder comes. `addMigration`, `finishedInterview` and `status` still work. The answer names the records in the worktree. |
| `/flow off project` / `on project` | Does the same for the whole project, in `.ndev.json`.                                                                 |


If you skip `reviewing`, the held commit is not pushed yet. The agent pushes it with `checkpoint` and no files, and `finishedChecks` tells it to do this.

## What the human can do next

Each tool answer, `/flow status`, `/flow epic status` and each reminder ends with a `Tell the human:` line: the options that the human has in this state. In interactive steering the agent ends its turn with these options. In auto steering it goes on, and gives the options when it reports. The code is `humanStep` in `hooks/workflow/machine.ts` and `epicHumanStep` in `hooks/workflow/epic.ts`. A test checks that each state has a message and a row here.

| State | The human can |
|---|---|
| `setup` | Wait, or run `/flow off <reason>` to work without the workflow. |
| `interviewing` | Answer in the interview pane or the chat, or tell the agent to go on without the interview. In auto steering: run `/flow steering interactive` to take part. |
| `planning` | Read the plan in the draft PR, then say go or ask for changes. |
| `developing` | Wait, send a correction, or run `/flow status`. Light mode: run `/flow mode heavy` if the work has grown. Hack mode: say when the solution works. |
| `hardening` | Wait, send a correction, or run `/flow status`. |
| `developed` | Wait for the other issues on the PR, or tell the agent to take one. |
| `reviewing` | Wait, then read the findings and fixes on the PR. |
| `ci` | Wait, open the PR to watch the checks, or run `/flow status`. |
| `smoke` | Wait, or try the preview and send what you find. |
| `finishing` | Wait, or add review comments on the PR. |
| `done` | Read the PR and merge it (or tell the agent to merge, where the level lets it), or add review comments. When merged: start the next issue. |
| `revising` | Add more comments on the PR, or wait for the replies. |
| `blocked` | Answer the block in the chat: the agent unblocks the workflow itself. `/unblock <answer>` also works. |
| `wait` | Wait, or run `/unblock <message>` to end the wait now. |
| epic `framing` | Answer the questions on what the epic is for, name the sources of its requirements, and sign off the one-page core idea and its acceptance examples. |
| epic `researching` | Wait for the notes, or point the agent at what it should read. |
| epic `specifying` | Wait for the spec, then read it. Send a correction at any time. |
| epic `deciding` | Settle each open decision: pick an option, or ask for more detail. |
| epic `spec-review` | Read the review and each ruling. Agree, or overrule a ruling. |
| epic `slicing` | Approve the proposed sub-issues, or ask for changes before they are filed. |
| epic `coordinating` | Run `/flow epic status`. Answer a blocked sub-issue, review or merge a verified PR, or let the coordinator merge it. |
| epic `closing` | Read the closing report, then ask for more checks or agree to close. |
| epic `done` | Close the epic issue if it is open, and file what remains as new issues. |

## The epic workflow

An epic is one issue that is planned once and built as many sub-issues. One session is its **coordinator**: it plans, decides, verifies and merges, and it writes no product code. Orca workers implement and review each sub-issue. The coordinator session leaves the usual one-issue workflow and follows this one; each implementer worker stays under the usual workflow in its own worktree.

**Epic or heavy.** Make the work an epic when it needs more than one PR, more than one agent session, or decisions that need a spec others will implement from. Otherwise it is one issue, in heavy mode when it is large or risky.

`/flow epic [issue | title]` starts it. The skills are `epic-plan` (the states `framing` to `slicing`) and `epic-coordinate` (`coordinating` and `closing`).

| State | Ends when | `epicPhase` needs |
|---|---|---|
| `framing` | The aim, the posture, the form of the spec, the gates and the sources are agreed, and the human has signed off the core idea | `aim`, `sources`, `files` (the core idea) |
| `researching` | Each research question has a findings file | `files` |
| `specifying` | The spec is written and self-checked | `files` |
| `deciding` | The human has ruled on every decision | `evidence` |
| `spec-review` | Each finding of a review by a different model has a ruling, and the spec PR refers to the epic | `files`, `specPr`, `evidence` |
| `slicing` | The human approved the breakdown, and each sub-issue is filed with its blockers | `issues`, `approval` |
| `coordinating` | Every sub-issue is merged | |
| `closing` | Full suites and whole-epic review cover the current default-branch SHA; all debt has rulings | `evidence`, `closingFile` |

A sub-issue goes `waiting → implementing → reviewing → verified → merged`, with `reviewing ⇄ fixing` for each round of findings and `blocked` from any state. After three rounds the answer says to narrow the issue, split it or ask the human. A sub-issue starts when each blocker is merged, or **stacked**: on the PR branch of a blocker that is not merged yet (below).

The spec changes only through its decisions log. Each departure of an implementer from the spec, and each ruling of the coordinator against the spec, needs a numbered D-entry there: what, why, the alternative and who ruled. The implementer brief asks for the proposed D-entry of each departure. The reviewer brief makes a departure with no D-entry a finding.

The spec keeps the fog apart from the decided route. Its "Not yet specified" section holds what is in scope but not sharp enough yet; its "Out of scope" section holds what is ruled out, with the reason. Slicing files no sub-issue for a Not yet specified item: when it becomes clear, it goes back through deciding and a spec amendment. The closing report lists what is still Not yet specified.

| Tool | What it does |
|---|---|
| `epicStarted` | Starts or resumes the epic, binds the session and turns the usual workflow off for it. It keeps the Orca `run` and `repoId`, the roles (default: a Claude implementer, a Codex reviewer) and `parallel` (default 4). With `remote` it starts the workers of new sub-issues on a saved Orca server (below). It refuses while a usual workflow of the session is open. |
| `epicPhase` | Ends the current phase after its check. `framing` refuses without `sources`: a path or a link to each source document of the requirements, or the one entry `no source: <reason>`. A path must exist. The record keeps them in `sources`. With the CLI, give one `--source` for each. `framing` also needs the one-page core idea as its one file: the aim, the central mechanism and 3 to 5 acceptance examples, each on its own line as `A1: <input> → <expected output>`. It refuses fewer than 3 or more than 5. The human signs the page off, the spec opens with it, and the first sub-issue proves it end to end on one acceptance example. The record keeps its path in `coreIdea`. `spec-review` needs `specPr` (`--spec-pr`), the spec PR: its body must say `Refs #<epic>` and hold no closing keyword (Closes, Fixes, Resolves) for the epic, which a merge would close too early. `slicing` needs `approval` (`--approval` with the CLI): the human's approval of the breakdown (title, blocked by, what it delivers), given before any issue was filed. The record keeps it with the slicing evidence. `slicing` refuses an empty list, a duplicate, an unknown blocker, a cycle and an issue that is not open. It refuses more than the cap of 30 sub-issues: above it, split the epic into child epics, each with its own part of the spec. Only the human's reason in `capOverride` (`--cap-override <reason>`) keeps more, and it is recorded as gate-override debt. `closing` turns the usual workflow back on. |
| `epicNext` | Read-only. The frontier, in number order: the waiting sub-issues whose blockers are all merged, then those that can start stacked, the two together cut to the free places. It names each issue that cannot stack and why. Code computes the order, never the model. |
| `epicBrief` | Writes the implementer or reviewer brief to a file outside the worktree and answers with the filled `orca orchestration worker-start` command. The reviewer command works in the implementer's workspace and is refused while the record has none. For an implementer that starts stacked, it reads the blocker's PR from GitHub, gives `--base-branch origin/<head branch of that PR>`, adds the stack rules to the brief and records `stackedOn`. It refuses an implementer brief for a waiting sub-issue that can start neither way. The tool starts no worker: the coordinator runs the command. |
| `epicIssue` | Records one move of a sub-issue. A start must be on the frontier, and a stacked start needs the stacked brief first. `reviewing → verified` runs the verify checks. `verified → merged` needs GitHub to say the PR is merged, and answers with the new frontier and with each sub-issue stacked on the merged one. | When a human merged the PR while the sub-issue was in `reviewing` or `fixing`, `merged` is accepted from there too: the record keeps the merge commit and says that the verify checks did not run.
| `epicStatus` | Read-only. The state, the next step and the sub-issues by state. |

**Closing evidence and debt.** Keep merging sub-issues into the default branch. Record the original `baseSha`, `coordinatorModel`, `fullSuites` (command argument arrays) and `posture` (`standard` or `deadline`) with `epicStarted`. Native callers use `ndev epic start <epic> --base-sha <40-character-sha> --coordinator-model <model> --full-suites-file <json> --posture standard`. The base and model cannot change. Commands can be added to the roster but not removed. Older records need their actual original base supplied explicitly.

On a clean checkout of the live default branch, run every planned suite and ask another model and reviewer to review original base..closing SHA against the committed spec files from `specifying`. Write this JSON outside the checkout, replacing the example values with actual evidence:

```json
{
  "sha": "<40-character-default-branch-sha>",
  "branch": "main",
  "suites": [{
    "command": ["npm", "test"],
    "exitCode": 0,
    "sha": "<same-sha>",
    "log": "/absolute/path/full-suite.log",
    "skippedChecks": []
  }],
  "review": {
    "baseSha": "<original-full-base-sha>",
    "sha": "<same-closing-sha>",
    "model": "<different-model>",
    "reviewer": "<different-session-or-dispatch>",
    "requirements": [{"id": "R1", "status": "done", "evidence": "<file, test or other evidence>"}],
    "findings": []
  },
  "adrs": [{"decision": "D3", "path": "docs/adr/0004-<slug>.md"}]
}
```

`adrs` names the ADR of each D in the decisions log that passes the three ADR tests of `kb/adr.md`: hard to reverse, surprising later and a real trade-off. Each D must be in a committed spec file. Each path is `docs/adr/NNNN-<slug>.md` and must be committed at the closing SHA. A D has one ADR at most. Give an empty list when no D passes the tests.

Include every committed R1 or R-1 identifier exactly once. Status is `done`, `changed` or `missing`. Each row needs evidence. Changed and missing rows also need `ruling`. Each finding is `{ "id": "F1", "evidence": "...", "ruling": {...} }`. A ruling is `{ "verdict": "accepted", "reason": "..." }`, `fixed` with reason and evidence, or `issue-filed` with reason and a real issue number in the same repository. The phase tool validates Git identity, log existence and recorded evidence; it does not run tests, establish the log's provenance or launch a model. The coordinator and independent reviewer remain responsible for truthful receipts. A moving branch requires fresh suites and review.

Record debt through `epicDebt(issue, key, kind, note, sub?, check?)` or `ndev epic debt <epic> --file <json>`, with a stable event key. Kinds are `skipped-check` (requires `check`), `merge-without-review` (requires `sub`) and `gate-override`. Example: `{ "key": "deadline-integration", "kind": "skipped-check", "check": "integration", "note": "Deferred at the deadline" }`. Rule on it through `epicDebtRuling(issue, key, ruling)` or `ndev epic ruling <epic> <key> --file <json>`. The ruling file holds the ruling object itself. Issue-filed debt rulings require an open issue when recorded. Closing verifies that filed issues exist. Status lists debt, including unresolved items. Open debt, debt with no ruling, is capped at 4: a new debt past the cap is refused, and so is a skip, goto, merge or verify that would owe one; the refusal names the open debts to rule on. A debt is ruled once: a different ruling is refused, and the refusal prints the ruling it has. A done epic takes no new debt; `closing` still does.

A merge of a sub-issue that is not in `reviewing`, `fixing` or `verified` needs `override` (`--override <reason>` natively) and its actual merged PR; this records override debt, and review and verification debt where they are missing. A merge from `reviewing`, `fixing` or `verified` owes no override debt and refuses an `override`. A merge without current verification records skipped verification debt. Skipped CI checks, absent checks after the grace period and successful phase overrides also create debt. Record other omitted checks explicitly, including any Docs-Unchanged decision that waives a required documentation check. Each full-suite receipt lists its skipped checks, with matching debt. Deadline posture keeps these requirements. Closing refuses until every item has a fixed, issue-filed or accepted ruling with a reason.

For each closing suite skip, use debt key `closing:<full-sha>:suite:<suite-index>:skip:<skip-index>`, with zero-based indexes into the closing receipt arrays, the matching `check`, and no `sub`. This binds the ruling to the current closing event; a prior PR omission cannot waive a new skip.

Before it finishes, the coordinator runs the retro skill on its own session and records the lessons with `remember` or `dev-wiki`.

Finish with `epicPhase(issue, finished: "closing", evidence, closingFile)` or `ndev epic phase <epic> closing --evidence "<report>" --closing-file <json>`. The branch and SHA must match GitHub's current default branch, the checkout must be clean, every suite must exit zero, and the review must cover the original base..closing SHA on a different model. Skip and goto cannot move directly to done.

**Workers on the saved Orca server.** `epicStarted` with `remote` is the one switch: `true` takes the server that `/dev remote <server>` saved for the project, else the only server Orca has; a string names a saved server by its name, its recipe id, its id or the start of its id; `false` goes back to this machine. With no `remote` in the call nothing changes, so a saved server alone never makes an epic remote. The server is resolved once, at that call, with the matcher of `/dev triage start --remote`, and the record keeps its id and name (`remote`). A server that is not found, several with none named, or a saved one that Orca no longer has is refused with the list of saved servers and the repair; the epic never switches to this machine or to another server by itself. With a remote, the implementer command is `orca orchestration worker-start … --on <server id> --worktree new-top-level --repo <remoteRepo> --name <issue>-<key> --base-branch origin/<base>`. `remoteRepo` is the selector of the repository on that server (`id:<id>` or `name:<name>`, from `orca repo list --environment <server id> --json`), set with `epicStarted`; the repository id of this machine's Orca (`repoId`) is not sent to a server, and without `remoteRepo` the brief is refused. `epicBrief` records on the sub-issue where its implementer starts. Its `workspace` is then the worktree id on the server (`<repoId>::<path>`, the `id` that `orca worktree list --environment <server id> --json` lists), and the reviewer command is `… --on <server id> --worktree id:<workspace>`; a path alone is refused, because with `--on` Orca takes only an exact selector of the server. A sub-issue in flight keeps its place: one with a workspace on this machine gets `--worktree path:<workspace>` and no `--on` after the epic gets a remote, and one on the server keeps `--on` after `remote: false`. The Run, its Tasks and its mail stay on this machine's Orca. The briefs for a server name each spec file by its path in the repository, so the spec must be pushed; the server also needs the plugin and the project's credentials file, and each agent of the roles enabled there.

The verify checks refuse unless the PR is open and not a draft, its base is the default branch, every check on its head commit has passed, it is mergeable, the sub-issue it was stacked on is merged in the record, and each file that the diff adds under `supabase/migrations/` is in the section of the PR body that `addMigration` writes. The answer gives passed, failed and not run apart; a check that could not be read is not a pass.

**Stacked sub-issues.** A chain P1 → P2 → P3 would run one at a time if each waited for a merge. So a waiting sub-issue can start while a blocker is in `reviewing`, `fixing` or `verified` with its PR recorded: the blocker's branch is pushed by then. Its worktree starts from that branch, and its PR takes that branch as its base, so the PR shows only its own change.

- One unmerged blocker: the sub-issue stacks on it. Several: it stacks only when one of their branches holds the others, which the record shows as a chain of `stackedOn`. Otherwise `epicNext` answers "Not stackable" with the reason, and the sub-issue waits until all but one are merged.
- `epicBrief` sets `stackedOn` on the sub-issue. It refuses when GitHub says the blocker's PR is merged (record the merge first) or closed.
- When the blocker moves to `merged`, `epicIssue` names each sub-issue stacked on it and the instruction for its worker: `git fetch origin`, `git merge origin/<default branch>`, push with `checkpoint`, then `gh pr edit <PR> --repo <repo> --base <default branch>`. The tool sends nothing: the coordinator sends it. The worker merges and does not rebase: the branch is pushed, and others may have pulled it.
- `stackedOn` stays until the verify checks pass. They refuse a PR whose base is not the default branch, and a stacked PR whose blocker is not `merged` in the record, each with its repair. So a stack merges from the bottom.

Limits: as for a stacked triage group, the worker's `started` takes the default branch as the base and the worker changes only the base of the PR on GitHub. `started` names the open blocker and the wait for it, and the review, the sweep and `done` can count a file of the blocker, such as a migration, as the worker's; the brief names both repairs. A fix to a blocker's PR does not reach its stack by itself: the coordinator tells the stacked worker to merge the blocker's branch in. The head branch must be in `origin`; a PR from a fork cannot carry a stack.

The record is `.neil-dev.epic-<issue>.json` in the worktree root, git-ignored. While the session is bound to an epic that is not done, the system text carries one line with the epic, its state and the next step, so a compaction does not lose it. Only the main agent may call the tools.

| Command | What it does |
|---|---|
| `/flow epic [issue \| title]` | Tells the agent to start or resume the epic. With an epic bound, it shows the status. |
| `/flow epic status` | Shows the state, the next step and the sub-issues. |
| `/flow epic skip [reason]` / `goto <state> [reason]` | Moves the phase as the human decides, and records the reason as its evidence. |
| `/flow epic off` | Unbinds the session and turns the usual workflow back on. The record stays. |

## Change types

The review instructions change with the types of the change. The types are `web`, `backend`, `database`, `docs`, `tests` and `config`. Each type adds its own text to the review.

`checkpoint` and `finishedDevelopment` take an optional `changeTypes` list. A value that is not on this list stops the call before a commit.

The tool always reads the types from the local diff too, and it adds them to the types that you give. Thus an agent that names too few types does not get the short review. An empty list is not an error. The record keeps the result in `changeTypes` and the web files in `webFiles`. These types only accumulate. A call does not remove a type. This read does not use GitHub.

If git cannot read the diff, the record has `typesUnread`. Then the review is the full review. The repair is `git fetch origin <base>`. The next read that succeeds clears `typesUnread`.


| Type       | What the review adds                                                                                                                                                                                                                                                      |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `web`      | In heavy and hack modes, the agent takes images with `screenshot` from a local dev server during review. Light mode omits these review images. It takes the changed pages, at 390x844, 820x1180 and 1440x900, in light and in dark. It reads each image. In all modes, a web change also goes to the smoke stage, and the smoke step asks for images of the preview. |
| `backend`  | The reviewer checks the error paths, input validation, authorisation, concurrency and each caller of a changed interface.                                                                                                                                                 |
| `database` | The agent applies each new migration to a local database and runs the tests. The reviewer checks locks, the order against the deployed code, the way back, indexes and row-level security.                                                                                |
| `docs`     | The reviewer checks each changed claim against the code in the diff. If all types are `docs`, the review is shorter: no dead-code sweep, and `deadcode` is `none: documents only`. A docs change also goes to the smoke stage.                                                                                        |
| `tests`    | The reviewer checks that each new test fails when the defect returns, that no assertion became weaker, and that only external boundaries are mocked.                                                                                                                      |
| `config`   | The reviewer checks the effect on the checks, the build and the deployment, each new dependency, and that the diff has no secret and no turned-off check.                                                                                                                 |


The commit is held in `reviewing`, so no preview exists at that time. This is why the review uses a local dev server.

`screenshot` drives the Orca browser, not Chrome. It opens its own tab, sets each scheme and each viewport, checks that the page took them, saves the images and closes the tab. With `fullPage`, the tool first scrolls through the page without taking images, so that content that loads on scroll appears. It makes at most 40 steps for each viewport and scheme. Then it goes back to the top, pauses for `waitSeconds` again, waits up to 10 seconds for images that are still loading, and takes one `orca full-screenshot` image. Images that are still loading then give a warning. A page that the pass cannot finish gives a warning, because content below can be missing. At each step the tool checks for a visible pane that scrolls inside the page. It warns with the pane’s name and content height, because only the visible part of that pane is taken. `fullPage` needs Orca 1.4.274 or later. An earlier Orca can repeat the top of the page in a full-page image. When the light and dark images are the same to the byte, the answer warns that the dark images are not a true dark view and names the repair. The images go in `<git folder>/ndev-screenshots/<sha>/`. They are in no commit and do not reach the PR, so the result must say what the agent saw. If the page goes to a login page, the tool saves nothing and keeps the tab open, so the human can sign in once. Orca that does not run gives a refusal that names `orca open`.

## The smoke test of a web or docs change

If the change types hold `web` or `docs`, the smoke test is required:

- `finishedChecks` goes to `smoke`. This applies in light mode too, and to a change of documents only.
- `finishedSmoke` with `skipped` is refused, at each project level. The refusal names the types and the repair.
- The agent or a human can still skip the phase, with `skip` or `/flow skip <reason>`. The evidence records who skipped it.
- A commit of documents in `finishing` goes to `smoke` when no smoke test has run. If a human skipped the checks or the smoke test, it stays in `finishing`.

The smoke test of a document: read it as a reader sees it, on the preview or in the file view of the PR. Run each changed command and follow each changed link. The review of documents only stays short.

## The change map for CI

The tools give CI a map of what the change holds, so that a workflow can choose which jobs to run. The map is a hint. It never makes a check necessary, and a workflow can ignore it.

**Where it is.** The map is one line in the PR body, a hidden HTML comment:

```text
<!-- ndev:change-map {"version":1,"sha":"<HEAD sha>","issues":{"7":{"changeTypes":["web","docs"]}},"files":{"app/page.tsx":["web"],"README.md":["docs"]}} -->
```

The JSON has these fields:

| Field | Value |
| --------- | ----- |
| `version` | `1`. A reader treats another value as a bad map. |
| `sha` | The commit that the map describes: the HEAD of the push. |
| `issues` | For each issue of the PR, `changeTypes`: the types in its record, the types declared by the agent, and the types of the diff. |
| `files` | For each path in the diff against the base branch, a list of types. It has the old path and the new path of a moved file. |

The types are `web`, `backend`, `database`, `docs`, `tests` and `config`. `>` in the JSON is written as `\u003e`, so a path cannot close the comment.

**When it is written.** `commitAndPush` writes the map just before each `git push` of a workflow tool: `checkpoint` and `finishedReview`. Thus the `pull_request` event of the push carries the map, with no API call. Each write costs two GitHub calls: one read and one edit of the PR.

**Why the PR body.** A workflow reads `github.event.pull_request.body` with no API call and no checkout, and the body holds no secret. A committed file adds noise to each diff and reaches the base branch. The event does not carry a commit trailer, so a trailer needs a checkout. The body is not per commit, so `sha` ties the map to one commit.

**The rule for a reader: run everything, unless all of these are true.**

1. The event is `pull_request`, from a branch of this repository. Anyone who opens a PR from a fork can write the body.
2. The body has exactly one map line, and the JSON is valid.
3. `version` is `1`.
4. `sha` is equal to `github.event.pull_request.head.sha`. A push that a tool did not make has no map for its commit.
5. `issues` and `files` are objects, and `files` is not empty.

No map is a normal state. There is no map if the diff cannot be read, if the map is over 30,000 characters, if the edit of the body fails, or if the workflow commits direct to the base branch, with no PR. The tool then gives a note that says CI runs everything. A `push` event to the base branch has no map, so it runs everything. Do not make a job fail because of a missing map.

**Keep each required check reporting.** GitHub counts a job that a job-level `if` skips as a success, but a required check that no job reports stays pending for ever. So choose with a job-level `if`, and not with `paths` on the workflow. A job with a matrix reports under other names when it is skipped, so put a small final job after it, and make that job the required check.

**A reader for a workflow.** Pass the body through `env`, never with `${{ }}` in the script, because the body is untrusted text. This reader prints a JSON list of types, or `["all"]`:

```yaml
jobs:
  changes:
    runs-on: ubuntu-latest
    outputs:
      types: ${{ steps.map.outputs.types }}
    steps:
      - id: map
        env:
          BODY: ${{ github.event.pull_request.body }}
          HEAD_SHA: ${{ github.event.pull_request.head.sha }}
          SAME_REPO: ${{ github.event.pull_request.head.repo.full_name == github.repository }}
        run: |
          types='["all"]'
          lines=$(printf '%s\n' "$BODY" | tr -d '\r' | grep -E '^<!-- ndev:change-map .* -->$' || true)
          if [ "$SAME_REPO" = true ] && [ "$(printf '%s\n' "$lines" | grep -c .)" = 1 ]; then
            json=${lines#'<!-- ndev:change-map '}
            json=${json%' -->'}
            found=$(printf '%s' "$json" | jq -ce --arg head "$HEAD_SHA" '
              select(.version == 1 and .sha == $head
                and (.issues | type) == "object" and (.files | type) == "object" and (.files | length) > 0)
              | [(.issues[].changeTypes[]), (.files[][])] | unique') && types=$found
          fi
          echo "types=$types" >> "$GITHUB_OUTPUT"

  e2e:
    needs: changes
    # Runs when the reader failed too: a failed reader must not skip a check.
    if: ${{ !cancelled() && (needs.changes.result != 'success' || contains(fromJSON(needs.changes.outputs.types), 'all') || contains(fromJSON(needs.changes.outputs.types), 'web')) }}
    runs-on: ubuntu-latest
    steps:
      - run: echo run the browser tests
```

Treat `backend`, `database` and `config` as "run everything" unless the project has a clear reason. A change to a workflow file is `config`.

## The record

The state of each issue is in its own file, `.neil-dev.issue-<id>.json`, so that two issues in one worktree do not collide on one file. The file holds `workflow`, on a lead issue `prs` (the record of each PR that the issue leads), and the interview answers (`rounds`, `draft`, `chatRound`, `commentIds`, `posted`, `closed`, `startedByFollowUp`, `interviewRev`). `set-workflow` writes the first two and `set-interview` writes the answers, each under the lock of that file and each keeping what the other wrote. Each takes the revision that its writer read (`--expect-rev`): the `rev` of the workflow, or the `interviewRev` of the answers. A stale writer gets exit 5, and nothing changes. It has every field that a new session needs to go on. `.neil-dev.worktree.json` holds the settings, the resources and `leads`, which names the lead issue of each PR. The lead is fixed when the PR record is first written. Each issue has its own revision. A file with the old `workflow`, `workflows` or `prs` keys still reads, and the next write moves them. An issue file wins over an old key. The live display data stays in the git directory, and each save keeps its last snapshot on the record. `scripts/work/worktree_env.mjs` is the only writer. It uses a lock and a revision number, so a stale writer fails and does not overwrite. An entry can also hold `mode` and `steering`. A PR has its own entry in `prs`, by PR number, with `issues` for what it carries. `/view` shows the state of the worktree.

`finishedInterview`, `finishedDevelopment` and the main issue's `checkpoint` retry a stale save at most three times. This excludes `checkpoint` with a follow-up worktree. Each retry reads the current record and keeps the other writer's fields. `finishedInterview` saves a base check only for the commit and mode that it checked. Commit retries reuse their `Ndev-Op` intent. Once reviewers start, only saving their receipts is retried. A changed workflow state or conflicting review receipt is refused. If every save fails, the error names the tool, the last revision failure, the attempt count and the repair command.

The record must stay out of git. `set-workflow` adds the line to `info/exclude` of the repository by itself, so the workflow tools start in any project. It refuses a record that git tracks and names `git rm --cached` as the repair. It also refuses when a `.gitignore` un-ignores the record.

## Several issues in one worktree

Each agent has one active issue. The active issue is in the session, not in the file. `started` on a new issue makes it the active issue of this agent. The earlier issue keeps its state, and the agent releases it, so another agent can take it. `started` on the earlier issue makes it active again.

A new issue joins the unfinished issue of the agent. It uses the same worktree, branch and PR, and `started` adds `Closes #<issue>` to the PR body. So one PR can carry several issues:

- Each plan has its own section in the PR body. `finishedPlan` replaces only the plan of its issue and keeps each closing reference.
- `done(pr)` covers each issue on the PR. If the project level allows the merge, it merges the PR and marks those issues as merged.
- `done` counts the migrations of all issues on the PR. It leaves the merge to the `ndev:merge` skill if there are any.

### The issue and the PR

Under interactive steering, the agent shows a concrete development preview when relevant and keeps taking design feedback. It asks whether the work is done before final checks or review. A request for changes keeps development open. The human must confirm before the agent calls `ndev flow finished-development --human-confirmation "<the human’s answer>"`. The CLI refuses an interactive finish without this answer before it stages files, runs checks or starts review. The issue record stores this confirmation. Auto steering needs no confirmation. Development tests and checkpoints still run as work proceeds.

`finishedDevelopment` is the merge point. Each issue has a record for development, and the PR has a record for what comes after.


| Record | States | Tools |
| ------ | ------ | ----- |
| Issue | `setup`, `interviewing`, `planning`, `developing`, `hardening`, `developed` | `started`, `create`, `interview`, `finishedPlan`, `finishedHacking`, `finishedDevelopment` |
| PR | `reviewing`, `ci`, `smoke`, `finishing`, `revising`, `done` | `finishedReview`, `finishedChecks`, `finishedSmoke`, `finishedRevision`, `done` |
| Either | `blocked`, `wait` | `blocked`, `unblocked`, the wait tools, `status`, `comment`, `checkpoint`, `followUp`, `addMigration` |


A direct project, and a record from before this split, keep the whole flow on the issue record.

`finishedDevelopment(issues, prs, …)` names the issues that are complete. An issue that is not complete holds back the PR. The listed issues wait in `developed`, and `finishedDevelopment` of the last issue starts the review.

You can add an issue to a PR until the PR is merged. `started` with a new issue, or `followUp('this_agent')`, adds it. When the PR is at `reviewing` or later, it goes back to `developing`, and the evidence becomes stale. So the review and the checks run again. A merged or closed PR refuses a new issue. When the PR is merged or closed, `started` and `followUp('this_agent')` refuse, and the message gives the repair.

`/flow skip` and `/flow goto` refuse to move one issue past development while the PR has another open issue, because past that point the PR has one record. Have the agent call `finishedDevelopment` with all the issues. Then the command works on the PR.

## The /view panel

`/view` shows every field of the worktree file and of each issue file, and what the tools are doing now. Each issue, PR, check, branch, commit, file, folder and URL in it is a link. A workflow that needs the human is at the top. Each worktree with a workflow has a card. The title names the issue or the PR, such as `reviewing, PR #12 (issues #7, #9)`.


| Row | What it shows |
| --- | ------------- |
| Needs you | The message of `blocked`, for how long, and the command that ends it. |
| Waiting | The wait tool, its arguments, the time since the last check and the state that the check read. For a PR, this is the state, the draft flag, the merge state and the checks. |
| Running | A tool call that has not ended, with its arguments. |
| Watching | The state of the checks that the plugin watches, when no wait tool runs. |
| In review | Each reviewer, and whether it has answered. |
| Last calls | The last tool calls, with their arguments and results. |
| For this issue | A mode and a steering that the issue sets. |


The tools write these values to `<git dir>/ndev-live-<issue|pr>-<n>.json`, and not to the record. A poll must not change the revision of the record. The file holds at most 4 KB, with secrets masked and each value on one line of at most 120 characters. A failed write shows one toast and does not stop the tool. A value that is too old is marked stale.

A workflow hook failure answers both main agents and helpers with the tool, its issue or PR, the host error and a repair. The live log puts the cause first so its text limit keeps useful evidence. A dropped call marks its own running entry as failed, or adds a failed entry if it had not started logging. Failure logging uses the wall clock so a clock API failure can still be recorded. Epic failures name `epicStatus` as the recovery tool. Failures of argument-free `status` and `epicStatus` identify their bound issue. Epic failures name the owning epic when an argument names a sub-issue PR. `waitForPR` records the active issue, because its PR argument names the PR being waited on.

## Rules that the tools enforce

While the workflow owns the checks, a raw `git commit` or `git push` is refused. Use `checkpoint`, also to end a merge. With no files, `checkpoint` pushes a held commit, except in `reviewing` and `developed`, where the commit waits for `finishedReview`; the refusal then names that route. The rule does not apply in `setup`, in `done`, when the workflow is off, or when a human skipped the setup of the check scripts.

After an issue reaches `developed`, its PR record supplies the current workflow state, unless that PR is still in `developing`. Turning that PR workflow off permits ordinary Git commits and pushes. The old issue snapshot must not restore the checkpoint requirement.

The guard reads what the command runs, not the text that it only passes on. A quoted heredoc body, a comment and a quoted word do not count. These do count: a heredoc that a shell can read, a substitution in a heredoc with no quotes on its tag, a string after a shell's or an interpreter's `-c` or `-e`, a string after `eval`, a string piped to a shell, and each command substitution.

The guard applies to the workflow's own worktree, the worktrees that `followUp` started and the main checkout. A helper's own worktree of the same repository passes, and so does another repository. From a helper's worktree, a push does not pass if it names the workflow's branch or the base branch, uses `--all`, `--mirror` or a `*`, or has a variable in its target.

To find the folder, the guard reads `git -C <absolute path>`. If there is none, it reads `cd <absolute path> && ...`, but only in a plain `&&` chain up to the git. A subagent with neither uses its own folder. A command that does not show its folder for sure is refused, for example `cd /x; git push`, a `pushd`, `env -C` or `GIT_DIR`.

The guard keeps a cooperating agent on the workflow. It is not a sandbox. It does not read a script file that the command runs, and it does not see a variable used as a command, such as `$X push`. It also refuses some text that it cannot tell from a command, such as an unquoted `echo git push` or `python3 -c "print('git push')"`. Quote the words, or write them in a file.

In `reviewing`, `checkpoint` with no files refuses, and the refusal names `finishedReview`. That tool pushes a commit that is held for the review.

A retry commits each file that it names. If the last try stopped after its commit, and a tracked file changed after that commit, the tool refuses until you name the file. So the push cannot send a commit without its fix.

A commit that changes only documents keeps the evidence. The tool reads the changed paths from git. It does not use the names in the call.

GitHub lists no checks just after a push. With `.github/workflows`, `finishedChecks` waits up to 10 minutes after the commit for a first check. Without that folder, it waits up to 2 minutes. After that time, the tool takes it that the repository runs no check for this commit.

`done` and `started` treat each human comment after the last `finishedRevision` as new feedback. A commit for another reason does not answer a comment. If no `finishedRevision` was called, the time is the time that the PR opened.

A workflow with no PR cannot move: each tool that needs the PR names `started`, which opens it. `/flow goto done` refuses when there is no PR, or when a commit is not pushed.
