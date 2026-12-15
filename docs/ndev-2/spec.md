# ndev 2.0 spec

Epic [#64](https://github.com/neilellis/ndev/issues/64). The [parity list](parity.md) links each plugin feature to a work item and a test.

## Where the behavior lives

Move workflow behavior from Claude Code hooks and MCP tools into the CLI. Move the Claude Code user interface into the Orca plugin. Harness hooks forward events to `ndev hook`. The Orca plugin renders panels and sends named actions to the CLI. Both use the same commands and state as a terminal caller.

## Command line

Use the installed `ndev` binary from a terminal, a skill, a hook, or an Orca panel. Reuse the export plan in `scripts/export/export.mjs` and the workflow in `scripts/export/flow/cli.ts`. Port the plugin's newer behavior into these modules and share the state machine and effects. The 2.0 release includes its own assets. It can install without the original plugin checkout.

All groups and commands take `--help`. Commands take `--json` for one result on stdout. The result is `{"ok":true,"result":{...}}` or `{"ok":false,"error":{"code":"...","message":"...","details":{...},"repair":"..."}}`. Omit fields that do not apply. Errors include the item, exit status, and relevant output when a child process fails. Progress goes to stderr. Exit 0 means success, 1 means an operation failed or a guard refused it, and 2 means bad input. Waits also use 3 for timeout and 4 for cancellation. Internal state conflicts use 5 when a safe retry cannot complete. Text and JSON report the same result. In JSON mode a command that needs a human answer returns the next action. It does not prompt.

The following tree omits the common flags. A flag in brackets is optional. Repeat singular list flags to give more than one value. File flags read from disk or from stdin when the path is `-`. Accept `opencode2` as an install profile alias. GitHub issue and PR numbers are positive integers. A flow command uses the current owned record if it needs a target and the caller omitted it. If there is more than one possible record, it asks for the number in its error.

```text
ndev --version
ndev install <claude|codex|opencode|antigravity|all> [--prefix <dir>] [--dry-run] [--panels] [--approve <fingerprint>]
ndev install <profile> --profile <file> [--prefix <dir>] [--dry-run]
ndev install verify <claude|codex|opencode|antigravity|all> [--prefix <dir>]
ndev project status
ndev project setup [--repo <owner/name>|--no-repo] [--board <owner/number>|--no-board]
ndev project mode [light|heavy|hack]
ndev project steering [interactive|auto]
ndev project init
ndev project credentials [--copy-from-main|--init]
ndev project learn
ndev project guidance <kind> <description>
ndev project report-workflow-bug --title <title> --details <text>
ndev project pr-new --title <title> --body-file <file> [--base <branch>] [--head <branch>] [--ready]
ndev project issue-new --title <title> --body-file <file> [--label <label>]... [--assignee <login>]... [--milestone <number>] [--type <type>]
ndev github repo
ndev github default-branch
ndev github issue-read <issue>
ndev github pr-read <pr>
ndev github issue-edit <issue> [--title <title>] [--body-file <file>]
ndev github pr-edit <pr> [--title <title>] [--body <text> | --body-file <file>]
ndev github pr-ready <pr>
ndev github pr-reopen <pr>
ndev github label <issue-or-pr> <label>
ndev github unlabel <issue-or-pr> <label>
ndev github labelled <label>
ndev github feedback <issue> <pr>
ndev github subissues link <parent> <child>... | list <parent>
ndev github blocked-by add|remove <issue> <blocker>... | list <issue> | blocking <issue>
ndev github board ready | awaiting | items [<column>] | fields | move <item-id> <status-or-column> | set <item-id> <field> <value> | add <issue> [<column>]
ndev github comment <issue-or-pr> --body <text>
ndev github dump issue|pr <n> [--out <dir>] [--repo <owner/name>]
ndev github merge-main [--dry-run] [--pr <n>]... [--worktree-dir <dir>] [--install-cmd <cmd>] [--push-cmd <cmd>] [--trusted-file <path>]... [--trailer <line>]...
ndev github milestones
ndev github issues-by-milestone <exact title>
ndev github pr-list [--head <branch>] [--state open|closed|all] [--limit <n>]
ndev github pr-search <query> [--limit <n>]
ndev github pr-diff <pr>
ndev github pr-commit-dates <pr>
ndev github pr-rows [--limit <n>]
ndev github view-json pr|issue <n|branch|url> --fields <fields> | pr --open [--limit <n>] --fields <fields>
ndev github run-status <run-id>
ndev github unpushed
ndev flow help
ndev flow guide
ndev flow status [--issue <n>|--pr <n>]
ndev flow start <issue> [--short-name <slug>] [--mode <mode>] [--take-over]
ndev flow create <short-name> --description-file <file> [--mode <mode>]
ndev flow hotfix <short-name> [--issue <n>] [--description-file <file>]
ndev flow comment --issue <n>|--pr <n> --message-file <file>
ndev flow interview [--round-file <json>|--answers-file <json>|--finish]
ndev flow finished-interview
ndev flow finished-plan --markdown-file <file>
ndev flow finished-hacking
ndev flow checkpoint --message <text> --file <path>... [--change-type <type>]... [--worktree <path>]
ndev flow finished-development --issue <n>...|--pr <n>... [--message <text>] [--file <path>]... [--change-type <type>]... [--body-file <file>] [--hardening <text>]
ndev flow push-draft --sha <full-reviewed-sha> --review <text>
ndev flow finished-review --review <text> --deadcode <text> --remembered <text>
ndev flow authorise-review --head <full HEAD commit id> --reason <text>
ndev flow finished-checks
ndev flow finished-smoke --report-file <file>|--skipped <reason>
ndev flow finished-revision
ndev flow revisit
ndev flow done --message <text> [--remembered <text>]
ndev flow blocked --message <text>
ndev flow unblock [<answer>]
ndev flow follow-up --mode <this_agent|subagent|worktree|issue_only> --message-file <file> [--existing-issue <n>]...
ndev flow add-migration <name> [--workdir <path>] [--new-version | --adopt <path>]
ndev flow request-secret <name>
ndev flow mode [light|heavy|hack]
ndev flow steering [interactive|auto] [--reason <text>]
ndev flow skip [<reason>]
ndev flow goto <state> [<reason>]
ndev flow off [<reason>] [--project]
ndev flow on [--project]
ndev wait agent <dispatch-id|session-id>
ndev wait url <url>
ndev wait process <pid>
ndev wait seconds <seconds>
ndev wait command -- <executable> [<arg>...]
ndev wait pr <target-pr> <open|closed|merged|draft|ready|mergeable>
ndev wait checks <pr>
ndev wait branch-ci <branch>
ndev wait issue <open|closed> <target-issue>...
ndev wait state <target-issue> <state>
ndev epic start [<issue>|--title <text>] [--short-name <slug>] [--parallel <n>] [--implementer <agent>] [--implementer-model <model>] [--reviewer <agent>] [--reviewer-model <model>] [--run <id>] [--repo-id <id>] [--remote [<server>]|--local] [--remote-repo <selector>] [--take-over]
ndev epic phase <epic> <phase> --evidence <text> [--file <path>]... [--aim <text>] [--source <path|link|no source: reason>]... [--approval <text>] [--cap-override <reason>] [--spec-pr <n>] [--issues-file <json>]
ndev epic import <epic> --issues-file <json> --evidence <text>
ndev epic next <epic>
ndev epic brief <epic> <sub> <implementer|reviewer> [--pr <n>]
ndev epic issue <epic> <sub> <state> [--pr <n>] [--worker <id>] [--workspace <selector>] [--verdict <approve|changes>] [--note <text>]
ndev epic status [<epic>]
ndev epic skip [<reason>] [--issue <n>]
ndev epic goto <state> [<reason>] [--issue <n>]
ndev epic off [--issue <n>]
ndev remote status|list|off
ndev remote set <server>
ndev remote create <name> [--context <name>] [--type <type>] [--location <location>] [--ssh-key <key>] [--floating-ip <name-or-id>] [--yes]
ndev remote remove <name> [--context <name>] [--floating-ip <name-or-id>] [--forget] [--unverified-host] [--yes]
ndev remote import <hetzner-id> --context <name> [--floating-ip <name-or-id>] [--name <name>] [--yes]
ndev remote resize [<type>] [--context <name>] [--server <selector>] [--ssh <user@host>] [--agent <agent>] [--yes]
ndev triage start [--dry-run] [--codex] [--open] [--batch <n>|--sequential] [--since <n>] [--reverse] [--bugs-only] [--mine] [--remote [<server>]] [--hint <text>]
ndev triage clean [--since <n>] [--reverse] [--mine] [--hint <text>]
ndev triage groups --file <json>
ndev triage clean-verdicts --file <json>
ndev triage confirm --issue <n> --revision <n> <close|keep>
ndev triage launch|refresh|reset|status
ndev fix-prs start [--no-merge]
ndev fix-prs status|pause|resume
ndev fix-prs skip|retry <pr>
ndev fix-prs report <pr> <pushed|blocked> [--reason <text>] [--worktree <path>]
ndev pane view [--open]
ndev pane responsive-matrix [--open]
ndev pane screenshot <url> [--viewport <width>x<height>]... [--scheme <light|dark>]... [--full-page] [--wait-seconds <n>]
ndev pane files create|copy-from-main <name>
ndev pane resources stop-server <name>
ndev pane resources stop-stack <id> <stop-keep-data|stop-and-delete>
ndev pane resources stop-all <stop-keep-data|stop-and-delete>
ndev pane resources forget <type> <id>
ndev walk-doc start <path-or-url> [--persona <text>] [--re-record] [--open]
ndev walk-doc ask <question>
ndev walk-doc answer <ask-number> <text>
ndev walk-doc restart [<note>]
ndev walk-doc tip <text>
ndev walk-doc stop|status
ndev walk-doc report|enhance|record|reply|escalate --file <json>
ndev walk-doc done <summary>
ndev walk-doc finish [<summary>]
ndev hook <event> [--harness <harness>]
ndev watch [--session <id>] [--worktree <selector>] [--once]
```

Triage applies the [worker safety rules](orca-worker-safety.md): exit and release checks before retry, one worker by default, and local load checks.

`fix-prs` configures each repair worktree for `light` mode and `auto` steering before launching its Codex worker. This applies to existing and new worktrees. A new repair worktree is created without an agent first, so the session starts after its settings are saved. If configuration fails, no worker starts. The worker resumes an enabled workflow with the same mode and steering, and leaves disabled workflows off. The queue log names the dispatch and worktree that received each repair brief, or the worktree and Orca's output when the brief was not delivered. While a worker owns a PR, each queue tick reads the coordinator mailbox of the worker's Orca Run: a message from that worker updates its last activity, which keeps a worker Orca cannot prove live from being paused as stalled, and a message whose body starts with `blocked:` records the PR as blocked. When Orca refuses the brief, the queue pauses and `ndev fix-prs retry` sends it again. When the outcome is unknown, the queue keeps the dispatch open for a check in Orca. `NDEV_PR_CHECK_MS` sets the interval between check reads, which is 15 minutes by default.

When an owner needs to inspect a reviewed commit before a release prerequisite can be met, use `ndev flow push-draft` in the reviewing phase. Supply the full SHA and a summary of the independent review for that commit. It checks the clean worktree, runs `pre-push-check.sh` and pushes that SHA with Git hooks to the existing draft PR in the same repository. The workflow stays in review. Use `finished-review` to run the pre-ready check and mark the PR ready.

An issue or shared PR gets up to three review rounds. After the third, `ndev flow authorise-review` allows one more independent review of the full HEAD commit id, in the reviewing phase or in a block that came from the reviewing phase (it then ends the block), inside Orca and in a clean worktree. The agent runs it, and the review-limit text prints the whole command with the real HEAD id and the worktree. A round counts only when a reviewer starts. Status and the answer of the command print each reviewer's dispatch id and the exact `ndev wait agent` call, and the wait prints the reviewer's verdict line and findings when its dispatch ends. It asks for no typed confirmation. It records the commit, the reason and the time, starts a reviewer worker for each axis of the mode and posts an audit comment on the PR, or on the issue when there is no PR. The round count does not change. The audit comment gives the sha256 of each reviewer brief, and the brief marks the issue text as untrusted data. For that commit, `finished-review` requires a clean worktree and each worker `succeeded` in `orca orchestration worker-show`. It reads the assistant messages that `orca orchestration worker-read --source transcript` returns. It requires at least one line with `ndev-review-verdict`, and every such line must be exactly `ndev-review-verdict: approve <full commit id>`. Any such line with `changes` after that text is an objection. A chat with gaps or a cut assistant message never approves. Text that the coordinating agent writes in a file or an argument is not a verdict. The record keeps, for each commit, the reviewers of its authorised reviews and any objection read, also across `ndev flow repair`. A commit with a recorded objection cannot be authorised again. New reviewers can replace ones that nobody can read. The command output and the audit comment then warn that an unread objection may be dropped. The remote check, the Git hooks and `pre-ready-check.sh` run as usual. A later commit needs a new authorisation. The standalone export refuses the command.

Flow transitions with a single target accept `--issue` or `--pr` unless the tree gives the target form. `finished-plan` takes an issue. `finished-development` accepts both lists when the work spans issues and PRs. An agent can set issue steering to auto only with a reason that no human can answer. A human sets it back through the controls described below. A change of mode or steering that yields hack with auto fails before any write.

Place wait flags before the first positional argument or before `--`. `ndev wait --help` gives each option's range and default, the exit codes (0 satisfied, 1 failed, 2 invalid arguments, 3 timed out, 4 cancelled) and how to wait longer than 1200 seconds: run the same wait again after exit 3. The wait group takes `--issue <caller>` or `--pr <caller>`, `--period <seconds>`, `--attempts <n>`, and `--timeout <seconds>` where they apply. It gives a single blocking call with a 20 minute limit, or a 6 hour limit for `command`, `checks` and `branch-ci`. A workflow record that is off or done neither holds nor refuses a wait. PR and issue waits default to 300 seconds between reads and refuse a period under 60 seconds. Use `wait command -- sh -c <script>` when the caller explicitly needs shell syntax. Preserve the last check result and prior workflow state. Give each wait its own ID. An unblock, signal, owner exit, or timeout can end only that wait. Report a PID exit as a state change. The exit code comes from the command that started the process or its result file.

## State and effects

| Location | Use |
| --- | --- |
| `<repo>/.ndev.json` | Shared project defaults, GitHub, branding, checks, workflow controls, and remote settings. |
| `<worktree>/.neil-dev.worktree.json` | Worktree settings and listed resources. The main checkout uses project settings. |
| `<worktree>/.neil-dev.issue-<n>.json` | Issue history, ownership, check evidence, interviews, PR links, wait state, and recovery data. |
| `<worktree>/.neil-dev.epic-<n>.json` | Epic phases, issue links, dependencies, workers, recovery, and stacked branch records. |
| `<worktree>/.ndev-inited` | A successful run of `scripts/init-project.sh` in this worktree. |
| `<worktree>/.neil-dev.env` | Project values. Report the path and line for a named secret. Keep its value out of output and state. |
| `<worktree>/.walk-doc.json`, `<worktree>/walk-run/<run>/`, `$HOME/.walk-doc/<run>/` | Walk settings, reports and evidence, and reader workspaces. |
| `$HOME/.config/ndev/remote.json` | Local project and host records for saved Orca servers. |
| `$HOME/.local/state/ndev/` | Local session bindings, watcher leases and receipts, triage and PR queue state, and panel state for each worktree. |
| `$HOME/dev-wiki` | Development lessons. Use the bundled seed when the directory is absent. |

Resolve the link from worktree to project with Git. Apply settings in the order issue, worktree, project, then the documented defaults. Keep local worktree and workflow records out of Git. Read existing records and retain fields that belong to other readers. Validate the record before writes. Use a lock and atomic replace for each local state update. Use a revision to refuse stale panel actions. Release record locks before external work, and record the operation so a retry can tell whether it already ran. A failed check leaves its output and the last valid state available.

Use `git` and `gh` for Git and GitHub. Use Orca for worktrees, worker dispatch, session identity and messages, the browser, terminals, and panels. Resolve the Orca host before use. A remote handle stays with the server that issued it. Read structured receipts, and include their failure details. If a start or send has an uncertain result, recover with the request ID and its receipt before attempting it again.

Keep draft PRs until their workflow gates are met. Follow the project merge setting. For this repository a human merges. Check the PR head SHA when recording check, review, or smoke evidence. Keep the checkpoint retry after a rebase. Read the expected remote SHA and prove each remote-only commit has a patch match in HEAD or is reachable from another remote branch. Then use a lease with that SHA. Refuse a new remote commit or a changed lease and keep the local commit.

An epic stores GitHub sub-issues and their blocker links. A child can start from a pushed open blocker PR when the frontier and capacity rules allow it. Record the stack in its brief and give Orca the base branch. After the blocker merges, tell the worker to rebase and retarget. Verify the child only once the blocker is merged and the child PR targets the default branch. Resolve remote worktrees by their server and repository ID. Carry the worker role, agent, and model in its brief. Keep local and remote workers on the same epic state rules.

Workflow code reviews use GPT-6.1 Terra for Codex and Sonnet for Claude. `NDEV_REVIEW_AGENT` selects the Orca harness. Other harnesses use their configured model.

To resume an existing plan from `slicing`, run `ndev epic import <epic> --issues-file <json> --evidence <text>`. Repeat the command in `coordinating` to refresh GitHub evidence. The manifest must name every child once, with a valid `key`, an explicit `kind` (`implementation` or `human`), and the full `blockedBy` list from GitHub. For example:

```json
[
  { "issue": 41, "key": "graph-records", "kind": "implementation", "blockedBy": [39] },
  { "issue": 42, "key": "policy-decision", "kind": "human", "blockedBy": [] }
]
```

Import reads GitHub without changing issues or other workflows. A closed implementation needs exactly one merged closing PR with a merge SHA. A timeline reference alone does not prove that a PR closes the child: import also checks its `closingIssuesReferences`. An open closing PR becomes `external`: its current owner keeps it, it consumes one parallel place, and no new worker can receive it. Refresh with import after its owner merges it. A push to the PR of a `verified` sub-issue moves its head away from the verified head. Then `ndev epic issue <epic> <sub> reviewing` takes it back to review, so it can be verified again. While the head is still the verified head, that move refuses and names both heads. A closed PR can be reopened after import. So an implementer brief and the start of a `waiting` sub-issue read its closing PRs on GitHub. They refuse while one is open and name that PR. For a PR of this repository the repair is `ndev epic import <epic> --issues-file <json> --evidence <text>`. Import cannot record a PR of another repository, so there the repair is to close it or remove its closing reference. A successful implementer brief saves its time. The start accepts a PR of this repository that was opened after that time, because the briefed worker can open its draft PR before the start is recorded. An import clears the saved time. They also refuse while a closing PR has merged, because the work is already on the default branch: the repair is `ndev epic issue <epic> <sub> merged --pr <pr> --override <reason>`, which records the merge and its review debt. Import preserves workers and review state that this epic already owns and refuses conflicts with their saved PRs or dependencies. When refresh records a managed blocker merge, it prepares and delivers the same durable rebase and retarget handoffs as `epic issue ... merged`. It also prepares missing handoffs for earlier saved merges. A repeated import preserves sent receipts and retries an uncertain delivery only with its saved Orca request ID. The import and pending handoffs are saved before delivery. Epic mutations hold a worktree-local lock through delivery and receipt saving. An overlapping writer must retry after that operation ends. Status and frontier reads remain available. A child that has merged or left the stack keeps its old handoff as evidence but receives no further rebase notification. Orca errors provide the durable ID in `error.data.orchestrationRequestId`. A delivery failure names that saved revision and the `ndev epic issue <epic> <blocker> merged` retry command when a durable request exists. A lookup failure before saving preserves the previous record and sends nothing.


A first handoff attempt returns to `pending` only when the process result proves Orca never launched. The record keeps the structured launch error and PID. Restore Orca on PATH, check `orca --version`, and retry the supported merge command. A timeout or uncertain delivery stays `sending`. A launch failure while replaying a known request retains that request and its uncertain state.

Each handoff recipient is a separate operation. A failed or uncertain recipient does not prevent delivery to independent recipients. Save every outcome, then fail the overall command with the saved revision, all failed issue and recipient IDs, and their repair commands. An uncertain recipient without a durable ID is never blindly resent. Sent siblings are not sent twice.


A human child remains `human-pending`. It cannot receive an implementer, count as merged, or satisfy a blocker. Import cannot infer approval even if the human issue is closed. The human owner must resolve that decision with explicit evidence. Automatic completion of human decisions is not supported.

External blockers keep their real issue numbers in `blockedBy` and have separate evidence in `externalBlockers`. They do not become epic children or consume a parallel place. An unresolved external blocker cannot carry a stack. Only a closed issue with a verified merged closing PR releases that gate. Refresh import before using changed external evidence. An uncertain lookup, ambiguous PR, removed child or dependency mismatch refuses the whole import and preserves the saved record.

The returned frontier reserves capacity for existing PRs as well as this epic's workers. With parallel limit 3 and one existing PR, at most two new implementations can start. Human and external dependency gates remain enforced. Agent coordinator notifications use Orca orchestration session addresses. A failed notification reports the saved revision separately. Read `ndev epic status <epic>` before retrying.

## Hooks and watcher

The hook process reads the event on stdin. Each event runs through shared CLI handlers. The adapter takes the harness event and gives the same worktree, session, tool, command, and result fields to the handler when those fields exist. The adapter writes the wire format that its harness expects. A decision to deny a tool call must reach the harness before it runs the call. A denial tells the agent to use `ndev flow checkpoint` when that repair applies.

At session start in a linked worktree, copy missing project settings and credentials from the main checkout that Git reports. If no source file exists, write the default settings and an empty credentials file. Set the new credentials file to mode 600. Create a record with no resources for this worktree. Keep existing files. Add local Git excludes for the credentials and worktree record if Git does not already ignore them.

| Event | Work | Claude Code | Codex | opencode | Antigravity |
| --- | --- | --- | --- | --- | --- |
| `session-start` | Bind the session, give setup and issue guidance, and start or reuse the watcher. | `SessionStart` | `SessionStart` | `session.created` and first context hook on resume | `SessionStart` |
| `prompt-submit` | Reload setup when needed and detect a correction. | `UserPromptSubmit` | `UserPromptSubmit` | Session prompt hook | `PreInvocation` with `invocationNum` 0 |
| `prompt-context` | Supply mode, steering, branding, repo, wiki, report, workflow, and epic context. | `UserPromptSubmit`, with `SessionStart` context on startup, resume, or compact | `UserPromptSubmit` and `SessionStart` with source `compact` | Session context hook | Not separate: `prompt-submit` gives the context |
| `pre-tool-use` | Apply the walk limits and shell Git guard before quality checks. | `PreToolUse` | `PreToolUse` | Tool execute before | `PreToolUse` |
| `post-tool-use` | Report check hints, review component changes, flag a push for learning, and refresh panel data. | `PostToolUse` | `PostToolUse` | Tool execute after | `PostToolUse`; its notes go out at the next `PreInvocation` |
| `turn-start` | Record activity and distinguish a human answer from a watcher message. | `UserPromptSubmit` and tool activity | `UserPromptSubmit` and model activity | Session execution start | Not used |
| `turn-complete` | Record idle state, clear dead waits, and service the walk and PR queue. | `Stop`, `SubagentStop` | `Stop`, `SubagentStop` | Session execution end events | `Stop` |
| `session-end` | Stop walk resources, apply the worktree stop policy, and release ownership. | `SessionEnd` | `SessionEnd` | Session close or delete when available, with watcher exit handling for a closed terminal | None: Antigravity has no session-end hook |
| `compact` | Mark skill context for reload. | `PostCompact` or `SessionStart` with source `compact` | `PostCompact` | Session compaction events | None |

On a new session, instruct the agent to start the saved workflow before development. When the worktree has no workflow record, use a selected GitHub issue or the only issue Orca links from the configured repository. Ask which issue to use when the choice is ambiguous. A project that disables the workflow receives a startup notice with the command to enable it.

### Native Orca chat guard

The guard is off by default. A project turns it on with `"chatGuard": true` in its `.ndev.json`, or with `ndev chat-guard on` in the project, for local Codex and Claude Code native chats in that project. The setting lives in the checked-in file, so a linked worktree gets it once the change is committed and merged. The old machine-wide flag has no effect. The prompt hook blocks a send after more than 50 minutes of inactivity. The guard reads a bounded transcript tail. If only the age of a truncated transcript is known, it can still enforce the 50-minute rule.

The guard saves the latest blocked message text locally for each chat. Reply `continue` to pass that saved request to the current chat through the prompt hook's additional context, without compaction. This consumes the saved request once and keeps the guard enabled for later messages. Reply `hand-off` to start a new Orca chat in the same workspace with up to three recent assistant excerpts and the saved message. Reply `new-session` to send just the saved message to a new chat. Attachments need to be added again. To compact the current chat first, run `/compact`, wait for it to finish, then resend the message. When a new-chat launch has an uncertain delivery result, recover that launch before continuing here to avoid duplicate delivery. Run `ndev chat-guard off` to disable it for the project or `ndev chat-guard status` to check whether it is enabled there.

Install one entry per native event for ndev so its checks run in order. Claude Code uses `~/.claude/settings.json`. Codex uses `~/.codex/hooks.json`, or the active Codex config directory, with hook trust set by the user. opencode uses a server plugin that calls the binary with an argument vector and sends JSON on stdin. For Antigravity, the installer writes one hook group named ndev into the global hooks file of Antigravity. The adapter reads the fields `conversationId`, `lastUserInput` and `toolCall` into the shared fields. The tool `run_command` becomes shell, and its own `Cwd` is the working folder. The tools `write_file` and `write_to_file` become write. The tools `edit_file`, `replace_file_content` and `multi_replace_file_content` become edit. It denies a tool with `decision` `deny`, and gives context as `injectSteps` system messages. Antigravity does not show the model a reason on an allowed tool call. So the notes of both tool hooks reach the model at the next `PreInvocation`, after the call has run. A `PreInvocation` after the first in a turn only delivers those held notes. The installer keeps a user's `enabled` value on the group. Test the v2 event names and denial path with the installed v2 host. For Claude Code and Codex, the pre-tool adapter uses each host's denial JSON. Both hosts use a single native prompt hook to run both prompt handlers in order. Preserve other hook entries.

Native interfaces

- [Claude Code hooks](https://code.claude.com/docs/en/hooks)
- [Codex hooks](https://learn.chatgpt.com/docs/hooks)
- [opencode server plugin API](https://opencode.ai/docs/build/plugins/server/)
- [Antigravity hooks](https://antigravity.google/docs/hooks.md)

A profile with no hooks installs a session skill with the event duties that an agent can perform. It states that these are instructions for the agent. It reports which tool guards and session cleanup operations require host support.

Run `ndev watch` in a terminal with `orca terminal create --worktree <selector> --title ndev-watch --command <command> --json`. Keep one watcher per Orca session and worktree. Record the binding and recover stale leases. Accept explicit session and worktree IDs for tests and for start after a restart. Shut down when the binding ends. Report a launch or delivery error with the Orca receipt. The watcher does the following.

- Read the PR head and check results every three minutes by default. Check the SHA again before sending a notice. Send a result once for its fingerprint. Report failed or stuck checks with their names.
- Check for a main turn that ends early and for idle work with no active wait. Clear a stopped wait, suppress reminders for a block or disabled workflow, and block after repeated nudges with no progress. The defaults are one idle nudge after 20 minutes or three early turn-end nudges. Do not send a second prompt into an active turn. Send and count no nudge for an issue while one of its flow steps runs: a check, or the flow's `git push` with its pre-push hook. Read each step from its `progress.json` in the git directory, and treat it as running only while it has no `exit` file, its processes are alive and it is within its limit.
- Read the open PR of a done workflow once in each idle period with `ndev flow revisit`. Return the workflow to `revising` on new feedback with no answer or a merge conflict, and send one notice that names the comments. Report a red check in the same notice. Send nothing for a clean PR. Stop the watch when the PR is merged or closed.
- Use Orca orchestration for worker messages and Orca's session or terminal route for a direct agent prompt. Keep a receipt so a late prompt can be recognized. Preserve the plugin's context refresh after compaction through the next context hook.
- Compact an idle session before its idle notice with the adapter of the harness that the session-start hook recorded. For Claude Code, type `/compact` with `orca terminal send`, wait for `orca terminal wait --for tui-idle`, and confirm the compaction by the compact hook. Skip an Orca dispatch, an OpenCode session (Orca cannot see when its turn ends) and a Codex session until a live Codex compaction is verified. The notice says when the compaction was skipped or failed, with the Orca request or error, and is still delivered.
- Service triage and the PR queue from their stored schedules. Keep the PR queue's distinct wait, backoff, and retry state. Return a check result with `--once` for tests and diagnostics.

## Orca panels

Copy the current `neilellis.ndev` plugin into `orca-plugin/ndev/` in the panes work item. Keep the Files panel and its file and resource controls where the seed provides them. Add separate panels for interview, view, walk-doc, triage, fix-all-prs, and responsive matrix. The view panel's Flow section shows the running flow check with its elapsed time and limit, from the `progress.json` that the check runner writes beside the check, and each watcher of the worktree with its last notice. The CLI returns text from the same view model when the panel is closed. A person can open a panel in Orca or request it with a command that takes `--open`. Use `orca plugin open neilellis.ndev --panel <id> --json` for the active desktop workspace. Check that the active workspace is the requested worktree before opening the panel. If it differs, tell the person which workspace to select and give the text view. A server without a desktop window also uses the text view. Report the Orca error when an explicit open request fails.

Publish a versioned JSON snapshot per panel and worktree in the local state directory. The snapshot includes `schemaVersion`, worktree ID, panel ID, revision, and data. Its data holds the same rows, questions, findings, controls, and status used for text. When a panel opens, its worker gets the current worktree via `workspace.readContext`, reads the latest snapshot and returns it through `orca.panels.handle`. The panel refreshes while open and ignores older revisions. The CLI needs no dev-only Orca command to update a panel. Use a worktree-local snapshot for remote hosts, subject to the remote bridge check below.

A panel uses `orca.plugin.request` for a named action with the worktree ID, expected revision, action ID, and typed input. The worker checks the current worktree and revision and calls the same command handler as the CLI through a fixed command and argument list. A stale action returns a refresh instruction. Reject unknown action names, paths outside their allowed roots, and input for a different worktree. Keep interview rounds and answers on the issue record. Text mode returns the questions and can record answers from a file. The same path checks their IDs and values. Require explicit human confirmation for resource deletion and close or merge actions that need it. Bind the confirmation to the worktree, action, target, and revision. A caller flag, a TTY, or a current revision alone does not prove human approval.

## Install layout

| Item | Location |
| --- | --- |
| Binary | `$HOME/.local/bin/ndev` by default. With `--prefix`, use `<prefix>/bin/ndev`. |
| Release files | `<prefix>/share/ndev` holds the CLI, scripts, skills, templates, wiki seed, profile data, and Orca plugin. The default prefix is `$HOME/.local`. |
| Install record | `<prefix>/share/ndev/install-manifest.json` lists owned files, versions, and hook entries. |
| Claude Code | `~/.claude/skills/ndev-*`, `~/.claude/agents/ndev-*.md`, and the hook entries above. Respect the active Claude config directory. |
| Codex | `~/.agents/skills/ndev-*`, `~/.codex/agents/ndev-*.toml`, and the hook entries above. Respect `CODEX_HOME` for agents and hooks. |
| opencode | `~/.config/opencode/skills/ndev-*`, `~/.config/opencode/agents/ndev-*.md`, and a server adapter under `~/.config/opencode/plugins/ndev/`. Respect `XDG_CONFIG_HOME`. |
| Antigravity | `~/.gemini/config/skills/ndev-*`, `~/.gemini/config/agents/ndev-*.md` with Antigravity tool names, and the `ndev` group in `~/.gemini/config/hooks.json`. |
| Profiles with no hooks | Paths and agent format from the profile file. Add the ndev session skill. |

Build a release with the CLI bootstrapping entry available before installation. The install plan lists paths, hook changes, and file conflicts before it writes. It refuses to replace a file it does not own. It writes staged files and the manifest so a retry can finish a partial install. Install shared files once for `all`. Use the existing rewriter for skill references and agent format. Apply each harness's supported role limits, and refuse to claim checks or limits that it does not support. A dry run reports the plan and has no side effects. Verification reads back the install paths and tests native discovery and hook execution.

With `--panels`, delegate to `orca plugin install <folder> --json`. If Orca asks for trust, return its next command with the fingerprint. The operator can rerun with `--approve`. Report the status of the harness install and the plugin install if one did complete. Include a test for rerun after Orca approval. The normal harness install can run without installing the panels.

## Work items and proof

Track this release with the linked sub-issues and their blocker links below. Use one worktree and [PR #65](https://github.com/neilellis/ndev/pull/65). Keep the PR in draft while work remains. A human merges. The stacked PR behavior above applies to epics that the CLI coordinates.

| Work item | Blocked by | Public tests |
| --- | --- | --- |
| [CLI core #67](https://github.com/neilellis/ndev/issues/67) | Spec review | Help, flags, JSON, process errors, repository and profile resolution. |
| [Workflow #68](https://github.com/neilellis/ndev/issues/68) | CLI core | Start, state transitions, guard inputs, retry, checks, and git history in local repo fixtures. |
| [Waits #66](https://github.com/neilellis/ndev/issues/66) | Workflow | One wait per call, timeout, cancellation, recovery, and state restored. |
| [Epic #71](https://github.com/neilellis/ndev/issues/71) | Workflow | GitHub graph, stack brief, remote route, phase gates, and rebase handoff. |
| [Triage #69](https://github.com/neilellis/ndev/issues/69) | Epic, waits | Group and clean decisions, worker receipts, refusal and retry. |
| [Fix-all-prs #70](https://github.com/neilellis/ndev/issues/70) | Waits, triage | Queue order, check SHA, worker report, retry and merge modes. |
| [Panes #72](https://github.com/neilellis/ndev/issues/72) | Fix-all-prs, triage | Plugin worker contracts, opened panel and text output, actions with stale revision. |
| [Hooks #73](https://github.com/neilellis/ndev/issues/73) | Panes, waits | Native event payloads, Git guard pass and deny cases, cleanup and watcher delivery. |
| [Installer #74](https://github.com/neilellis/ndev/issues/74) | Hooks | Dry run, repair, re-install, trust, and native discovery and hooks for each harness. |

Write a public regression test first. Confirm it fails for the intended reason, then run it again with the fix. Use local Git remotes for pushes and lease races. Use fakes for GitHub, Orca, and cloud writes in automated tests. Keep a small live test for bridge behavior that a fake cannot prove. Use temporary homes and temporary worktrees or repos for install and hook tests. Keep each harness's config and credential paths inside the test home, including explicit config environment variables. Keep secrets out of fixtures, panel state and check logs. Report passed, failed, skipped with reason, and not run as distinct results.

## Support and verification

- The install targets are Claude Code, Codex, opencode v2, and Google Antigravity. The installer trials used Claude Code 2.1.326, Codex 0.166.0, and opencode 2.3.0. The Antigravity hook payloads and answers were checked with the `agy` CLI in November 2026.
- Use a named action and a confirmation for workflow overrides and triage close. A harness hook's caller role gives no authority to override.
- Test the desktop panel with a connected remote worktree. A headless server uses text. Keep desktop remote panel parity open until the panel can read and change remote worktree state.
- The PR queue merges only when the project permits agent merge. Use `--no-merge` to leave green PRs for a person.
