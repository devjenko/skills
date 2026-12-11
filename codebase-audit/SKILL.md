---
name: codebase-audit
description: >-
  Audits a whole codebase file by file, then fixes what it finds in safe
  batches, across as many sessions as it takes, without breaking what works.
  Plans the audit in phases and tracks coverage of every file and every finding
  in audit/PLAN.md and audit/ISSUES.md, so a fresh session resumes where the
  last one stopped. Checks security (current advisories and supply-chain
  threats included), bugs, performance and UX, dead and unused code, stale
  files and outdated docs, code comments to delete, folder organization,
  duplication, accessibility, tests, dependencies and config. Use it whenever
  the user asks to audit, review, clean up, health-check or harden the whole
  codebase or a large part of it; to find dead code, unused files, stale docs
  or comments to delete; to reorganize folders; to continue, resume or report
  on the audit; to fix audit issues; or mentions audit/PLAN.md or
  audit/ISSUES.md, even without the word "audit". Not for reviewing a single
  diff or pull request.
---

# Codebase audit

The goal is a codebase that is secure, fast, clean, and quick for a new developer to understand. To get there the audit reads every file once against one checklist, records every problem with enough detail that any session can fix it, and then fixes the problems in safe batches. Nothing that works today may break along the way.

That is more work than one session can hold, so the audit keeps its state in the project and a bundled script does the bookkeeping:

| Path | What it holds | Who writes it |
| --- | --- | --- |
| `audit/PLAN.md` | Project profile, baseline, research notes, the phases, the fix plan, and one coverage row per file | The script owns the Status line, the phase counts and the Coverage section. You write the rest. |
| `audit/ISSUES.md` | Every finding (ID, severity, category, location, problem, fix, how to verify), with closed issues kept as one line each | Always through the script |
| `audit/scans/` | Raw tool output, one file per tool, to grep for any file's leads. Never committed: `audit/.gitignore` keeps it out of git, because scans can quote secrets. | You |

There are two files because they grow for different reasons and are read by different sessions. Coverage runs to hundreds or thousands of rows. Issues grow on their own. An audit session needs the next few files, and a fix session needs one issue. The script prints exactly that slice, so neither file is ever read whole.

## The script

Run it from the project root with Node 18 or later: `node <skill-dir>/scripts/audit.mjs <command>`, where `<skill-dir>` is this skill's base directory, shown when the skill loads. Below, `audit <command>` is short for that.

| Command | Use |
| --- | --- |
| `audit status` | Start every session with this. Shows progress, the phase table, open Critical and High issues, the Next note, the next files, and whether the tree changed since the last sync. |
| `audit inventory [--depth 2]` | Counts files by folder and kind, for designing the phases |
| `audit init` | Creates `audit/PLAN.md`, `audit/ISSUES.md`, `audit/scans/`, and `audit/.gitignore`, which keeps the scans out of git |
| `audit sync` | Assigns every file to a phase and rebuilds the coverage rows. Review marks are kept. Run it after changing phases and whenever `status` says the tree changed. |
| `audit next [n] [--phase P3]` | Lists the unreviewed rows of the current phase, or of the phase given |
| `audit mark <row>... [--issues CA-004,CA-007] [--note text]` | Marks rows reviewed today and links the issues found in them |
| `audit issue` | Adds an issue read from stdin and prints its ID (format in [references/tracking.md](references/tracking.md)) |
| `audit append <id>` | Adds text from stdin to an open issue, for example more locations |
| `audit list [--severity critical,high] [--category x] [--phase P3]` | Lists open issues, most severe first |
| `audit show <id>` | Prints one issue |
| `audit close <id> fixed\|wontfix "note"` | Closes an issue with what changed and how it was verified, or why it will not be fixed |
| `audit note "text"` | Replaces the Next note, the handoff to the next session |
| `audit phase <id> not-started\|in-progress\|done` | Sets the status of a `steps` phase |

If Node is not available, keep the files by hand in the formats in [references/tracking.md](references/tracking.md).

## Ground rules

- **The project's rules outrank this skill.** At the start of every session, read the project's instruction files: CLAUDE.md, AGENTS.md, CONTRIBUTING, `.cursor/rules`, `.github/copilot-instructions.md`, and the README. They define the conventions you judge against, and they may differ from the defaults here. For example, they may allow a kind of comment, or forbid commits.
- **Know the installed versions.** When a framework or library is newer than what you know, read its bundled docs or upgrade guide before you call a pattern wrong. Flagging current APIs as mistakes wastes the user's time.
- **Auditing records and fixing changes.** An audit session does not edit code, except the cleanups the user opted into (see *Audit a phase*).
- **A fix never turns a passing check red.** The baseline from P0 is the bar.
- **The user decides, and you never assume.** See *The user decides* below. It applies in every mode.
- **Ask before** you remove a feature, change UX or a workflow, change the database schema or data, touch authentication or permissions, change a business rule, upgrade a major dependency, move many files, or delete untracked files (they have no git history, so they cannot be restored). Issues like these carry `approval: needed`.
- **Do not commit, push, or open a pull request unless the user asks.** *Pull requests* says when to offer one. Before changing code, create a branch if you are on the default branch.
- **Other work may be in progress.** Check `git status`, never revert changes you did not make, and leave files that someone is in the middle of changing.
- **Write state as you go.** Record each issue as soon as you find it. Mark files after every file or every few files. Update the Next note before the context gets long. A reset then loses a few files of work at most.
- **Spend tokens on code, not bookkeeping.** Never read PLAN.md or ISSUES.md whole; use `status`, `next`, `list` and `show`. To edit a hand-written section of PLAN.md, run `grep -n '^## ' audit/PLAN.md` and read only that range. Read each source file once per audit and apply the whole checklist in that one pass. Use tools for questions about the whole repository, such as unused exports or duplicate blocks. Check folders of similar data or asset files together as a group.
- **Findings are claims, so verify them.** Tool output and a single grep are leads, not proof. Give each finding the severity of its real impact, not its worst theoretical one.
- **No subagents** unless the user asks for them (see the last section).

## The user decides

The user knows what the code cannot show: who uses each feature, what production holds, what was meant, and what is about to change. A fix built on a guess can pass every check and still be wrong. So:

- **Never assume.** If the code, the docs and the user's own words do not settle the intended behavior, the scope or the right trade-off, that is a question for the user, not a default for you to pick.
- **The user makes every decision that is theirs.** That covers:
  - everything under *Ask before*;
  - every choice between reasonable fixes;
  - every trade-off between two behaviors;
  - whether a finding is a bug at all, or intended.

  Lay out the options and what each one changes, give your recommendation, and wait for the answer. Never pick one to keep moving.
- **Grill before you fix.** Before you change code for an issue, interview the user until you could explain the fix and its consequences back to them with no gaps. Cover:
  - **intent:** what should happen, and whether today's behavior was deliberate;
  - **reach:** the users, roles, devices, production data, other services and scheduled jobs it touches;
  - **edge cases:** the failure modes and unusual cases they care about;
  - **constraints:** deadlines, deploys, migrations, and anything that must not change;
  - **done:** how they will judge the fix correct.

  Ask a few focused questions at a time, with concrete options where you can. Follow up on vague or partial answers. Stop when nothing material is open. Do not re-ask what the user already answered in this conversation or what the issue already records. For a purely mechanical batch, such as deleting comments or unused imports, confirming the scope once is enough.
- **Ask during the audit too.** If a finding depends on intent you cannot see (a check that looks bypassable, a feature that looks unused, a rule that looks wrong), do not settle its severity or its fix by guessing. Record what you need to know in the issue's `questions:` field. Raise the open questions at the end of the session, so the audit does not stall.
- **Record the answers.** Add each answer to its issue with `audit append`, dated and in the user's words where they matter. When an answer changes the fix, append the revised steps too and say they replace the original Fix. A later session then has the context and does not ask again.
- **What stays yours:** small implementation details for which the codebase already has an obvious convention.

## Pick the mode

- **Plan**: there is no `audit/PLAN.md`, or the user asks to start a new audit. Go to *Plan the audit*.
- **Audit**: "continue the audit", "audit the next phase", "review src/server". Go to *Audit a phase*, or *P0* or *Final phase* when that is the current phase.
- **Fix**: "fix the audit issues", "fix CA-012", "do the dead-code batch". Go to *Fix issues*.
- **Status**: "how far is the audit", "what's left". Run `audit status` and `audit list`, report, and change nothing.

## Start every session the same way

1. Read the project's instruction files (see *Ground rules*).
2. Run `git status` and check the current branch.
3. Run `audit status`. If it says the tree changed, run `audit sync`. New files land in their phase; give any unassigned files a phase.
4. Do what the Next note says, unless the user asked for something else.

## Plan the audit

1. **Learn the project.** Read the manifests and lockfile (to find the package manager), the framework and runtime versions, the scripts, the CI and deploy config, `.env.example`, the README, and the top-level folders.
2. **Count.** Run `audit inventory`, adding `--depth 3` for deep trees.
3. **Create the files.** Run `audit init`, then fill in Profile in `audit/PLAN.md` (the file is short at this point). Record the start date and commit, the stack, the package manager, the exact verify commands (typecheck, lint, unit tests, e2e, build), the instruction files you read, and the conventions you observed.
4. **Design the phases** (see below). Add a row per phase to the table, run `audit sync`, and repeat until nothing is unassigned.
5. **Confirm with the user in one message.** Show the stack, the file counts, and the phase table. Then ask:
   - which areas or concerns to prioritize;
   - what is off limits;
   - whether to apply safe cleanups while reviewing. These are comment deletion and unused imports, nothing else. Recommend yes: it avoids reading every file a second time.

   Then grill the user for the context the code cannot give: who uses the app and on what devices; where production runs and what merging deploys; what data in production must never be touched; the parts they already know are fragile or wrong; what is changing soon; and any rule or behavior that looks odd but is intended. Follow up until the answers are specific.

   Record the answers in Profile. Skip anything the user has already said.
6. Run `audit note` with the first step of P0, then start P0.

### Designing the phases

Order the phases so that each one gives context for the next and the most dangerous code is read early:

1. **Foundation**: manifests, configs, CI/CD, deploy, env example, root files.
2. **Data**: schema, the latest migrations, the data access layer. Applied migrations are history, so `skip` them, but review the newest few as part of this phase.
3. **Server boundary**: auth, middleware or proxy, server actions and functions, route handlers and APIs, webhooks, jobs.
4. **Domain and shared logic**: services, lib, utils.
5. **Routes and pages**, then **components**. Split large component trees by feature folder.
6. **Client state, hooks and styles.**
7. **Tests**, then **scripts and tooling**.
8. **Docs and agent instructions**: README, docs, CLAUDE.md, AGENTS.md, rules, skills. Stale instructions mislead every future session.
9. **Content, data and assets**, in `group` mode.

Rules:

- **Size.** Give a `files` phase 30–80 files, so it fits in one or two sessions. Split larger folders.
- **`group`** is for folders of similar non-code files: images, fonts, fixtures, content JSON, generated files. Check them together: still referenced? oversized? the right format? valid against their schema? Use commands for this rather than opening every file, and open a sample.
- **`skip`** is only for files not worth reviewing: vendored third-party code, applied migrations, generated code that is regenerated, and lockfiles (the dependency scans cover those). Put the reason in the phase name.
- **Matching.** A file goes to the first phase, top to bottom, whose globs match it, so put specific globs in earlier phases. `**` matches any depth, `*` matches within one folder, `?` matches one character, and `{a,b}` matches alternatives. A trailing `/` means everything under that folder, and a bare `*` matches files in the root only. Wrap each glob in backticks, and never put `|` in the Paths cell.
- **Keep P0 first and Final last.** Both are `steps` phases.

An example for a typical Next.js app (the real paths will differ):

```markdown
| P0 | Baseline, research and tool scans | steps | | | | |
| P1 | Foundation | files | `*`, `.github/**`, `prisma/schema.prisma` | | | |
| P2 | Data layer | files | `prisma/seed*.ts`, `src/db/**`, `src/persistence/**` | | | |
| P3 | Server boundary | files | `src/proxy.ts`, `src/app/**/actions.ts`, `src/app/**/route.ts`, `src/auth/**` | | | |
| P4 | Domain and lib | files | `src/lib/**`, `src/domain/**` | | | |
| P5 | Routes | files | `src/app/**/*.{ts,tsx,css}` | | | |
| P6 | Components | files | `src/components/**` | | | |
| P7 | Tests | files | `tests/**`, `**/*.test.{ts,tsx}` | | | |
| P8 | Scripts, docs, agent files | files | `scripts/**`, `docs/**`, `.claude/**` | | | |
| P9 | Assets and content | group | `public/**`, `content/**` | | | |
| P10 | Applied migrations (immutable history) | skip | `prisma/migrations/**` | | | |
| Final | Cross-cutting review and fix plan | steps | | | | |
```

## P0: baseline, research and tool scans

1. **Baseline.** Install with the frozen lockfile, then run every verify command in Profile. Under Baseline, record each command's result: pass or fail, test counts (passed, failed, skipped), and duration. Each check that already fails becomes an issue. It is also the bar that fixes are measured against, so a fix may leave it failing but must not make it worse.
2. **Research.** Follow the research procedure in [references/security.md](references/security.md) and the lookup list in [references/performance.md](references/performance.md). Find:
   - the advisories that affect the installed versions;
   - framework release notes since the installed version;
   - current supply-chain incidents in the ecosystem;
   - new performance features that apply.

   Write them under Research with the date and the sources. If an advisory affects an installed version, add the issue now and tell the user now. Do not wait for the end of the session.
3. **Scans.** Run the scans in [references/tooling.md](references/tooling.md) and save each one's output to `audit/scans/<tool>.txt`. Findings about the whole repository become issues now: vulnerable, unused or duplicate dependencies, circular imports, leaked secrets, broken config. Findings about single files (unused exports, unused files, duplicate blocks, TODOs) are leads, and you confirm them when you review the file.
4. Run `audit phase P0 done`, then `audit note` with what comes next.

## Audit a phase

Repeat until the phase is done:

1. Run `audit next 5`.
2. For each file:
   - Read the whole file.
   - Run `grep -F "<path>" audit/scans/*` to see the tool leads for it.
   - Follow the data flow as far as you need to judge it: the files it imports, and its callers (grep for its exports).
   - Go through every section of [references/checklist.md](references/checklist.md) in this one pass. The security and performance sections point to their own references.
3. **Record each finding** right away with `audit issue`. Give each root cause its own issue. Repeats of one mechanical kind within a phase, such as comments to delete, unused imports, or leftover debug logging, go in one issue per kind per phase. When you find more of the same kind, add the locations with `audit append`. This keeps ISSUES.md readable and turns each kind into a natural fix batch. When the right fix, or whether it is a problem at all, depends on something only the user knows, put those questions in the issue's `questions:` field and set `approval: needed` (see *The user decides*). How to write a good issue: [references/tracking.md](references/tracking.md).
4. Run `audit mark <files> --issues <ids>`.
5. Every few files, run `audit note` with where you are and anything in flight.

**Cleanups during review**, only if Profile says on: in the file under review, delete the comments the checklist says to delete, and remove the unused imports and variables the linter reports. Nothing else. These changes do not alter behavior, and the file is already in context. Run the linter on the file, plus the typechecker when that is quick, then mark the file with `--note cleaned`. Every other problem becomes an issue.

**At the end of a phase**, look across its files:

- consistency between similar files;
- duplication between files;
- whether the folder layout fits the project's convention.

Record what you find, then run `audit note`.

## Final phase: cross-cutting review and fix plan

1. **Files that changed after review.** Run `git log --since=<start date> --name-only --format= | sort -u`. Re-review the reviewed files that someone else changed after their review date (leave out the ones the audit's own fixes changed), and mark them again.
2. **Structure.** Compare the layout with the project's dominant convention, or the framework's, and list the outliers. Propose the target layout as a `structure` issue. It needs approval when it moves many files.
3. **Cross-file problems.** Look at duplication across the codebase, circular imports, layering (UI calling the database directly, client code importing server-only modules), and different patterns used for the same job.
4. **Measure performance.** Use the production build output, the bundle analyzer, and Lighthouse or a performance trace on key routes when the app can run, plus the slow queries. Record the numbers under Baseline. See [references/performance.md](references/performance.md).
5. **Onboarding.** Walk the README as a new developer would. Do the setup steps work? Is every env var documented? Are the scripts explained? Is there an architecture overview? Record each gap.
6. **Scans again.** Re-run the scans and compare with P0.
7. **Write the Fix plan** in PLAN.md as batches in order:
   1. Critical and High security issues and bugs;
   2. dead code and stale files, because this shrinks everything else;
   3. mechanical cleanups not yet done;
   4. structure moves;
   5. performance;
   6. the remaining Medium issues;
   7. Low issues.

   Each batch names its issue IDs, whether it needs approval, and how it is verified. Each batch becomes one pull request (see *Pull requests*).
8. Run `audit phase Final done` and report to the user.

## Fix issues

1. **Choose.** Work on what the user named. Otherwise take the next batch in the Fix plan, or use `audit list`. A bug or security fix is one root cause per change. A mechanical kind, such as comments or dead code in one area, is one batch.
2. **Grill, then get the decision.** Before any code changes, interview the user about this issue as *The user decides* describes. Start with the questions in the issue's `questions:` field, then everything else you would otherwise have to guess. If the issue says `approval: needed`, or the fix falls under *Ask before*, also lay out the options and their trade-offs, and wait for the user's choice. Record the answers and the decision with `audit append` before you start. If an answer shows the issue is wrong or not wanted, close it as `wontfix` with the reason.
3. **Branch.** Give each pull request its own branch, made from the latest default branch and named the way the project names branches (see *Pull requests*). For work not yet headed for a pull request, at least leave the default branch first.
4. **Confirm.** Run `audit show <id>`. Find the code by its symbol, because line numbers drift. If the problem no longer exists, close it with `audit close <id> wontfix "Not reproduced <date>: <why>"`.
5. **Protect the behavior.** If no test covers the behavior you are about to touch and the change is not purely mechanical, first write a small test that passes on the current code. The fix then proves it changed only what it meant to.
6. **Change.** Make the smallest change that fixes the root cause in the way the user chose, following the project's conventions. Do not refactor anything else on the way. A new problem you notice becomes a new issue. If something comes up mid-fix that the answers did not cover, stop and ask; do not fill the gap yourself.
7. **Verify.** Do what the issue's Verify says. Run the targeted tests, plus the typechecker and the linter on the changed files. At the end of a batch, run every verify command in Profile; the results must be at least as good as the Baseline. For UI changes, run the app and look at it at phone, tablet and desktop widths. For deletions, follow the safe-deletion steps in the checklist. For dependency or config changes, build and run the full test suite.
8. **Ship.** If this fix reached one of the points in *Pull requests*, offer the pull request now.
9. **Record.** Run `audit close <id> fixed "<what changed>; verified by <what you ran>; PR #<n>"`, leaving out the PR when there is none yet. Run `audit sync` if files were added, removed or moved. If a scan found the issue, re-run that scan. Update the Fix plan when a batch is done, and run `audit note`.

## Pull requests

An audit phase only records problems. It changes no behavior, so finishing a phase is not a reason for a pull request in itself. Pull requests follow the fixes, in three kinds:

| Kind | Contents | When to offer it |
| --- | --- | --- |
| Urgent fix | One Critical or High security issue or bug: one root cause | As soon as it is fixed and verified, in the middle of a phase if need be. Do not wait for the Final phase. |
| Fix batch | One batch from the Fix plan, such as dead code in one area or missing indexes | When the batch is done and every verify command is at least as good as the Baseline |
| Audit record | `audit/PLAN.md`, `audit/ISSUES.md` and `audit/.gitignore` (never `audit/scans/`), plus the comment and unused-import cleanups done during review | At the end of every two or three phases, or sooner once the cleanups touch more than about 30 files, and at the end of the Final phase |

Ask the user before each pull request, unless they have said to open them without asking. Then:

1. **Isolate it.** Branch from the latest default branch, never from the audit branch (`git fetch`, then a new branch from the remote default). The working tree may hold the user's own uncommitted work, so build the pull request in a separate `git worktree` and copy or apply only the files of this fix. Never sweep the user's changes into it.
2. **Verify on that branch.** Run the issue's Verify and the verify commands in Profile there, not only in the main checkout. A fresh checkout can fail where the main checkout passes, for example when files are gitignored.
3. **Check what merging does.** Find out what merging deploys: auto-deploy on merge, migrations in the build command, or cron jobs. Record it in Profile. When a merge changes production (a migration, a data fix or a config change), say so in the pull request and in your message to the user.
4. **Describe it** in the project's PR style: the problem, the changes, what merging deploys, and the testing, including anything not verified. Follow the project's rules on attribution footers.
5. **Record it.** Put the pull request number in the issue's close note (step 9 of *Fix issues*) or in the Fix plan for a batch. If the same changes are still uncommitted on the audit branch, say in the Next note that those files need syncing after the merge.

## Report at the end of every session

Tell the user:

- what this session covered: the phase and the number of files, or the issues fixed, and any pull requests opened;
- the issues found, by severity, naming the worst ones;
- for fixes: what you verified, and how;
- what you could not verify;
- the questions and decisions waiting on the user, each with its issue ID, the options and your recommendation;
- what comes next.

Raise Critical security findings the moment you find them, not at the end.

## If the user asks for agents

Do this only when the user's message asks for subagents. Split the work by phase. Each agent reviews its files with this skill's checklist and returns its findings as text, with file paths and evidence, plus the questions it could not answer from the code. Agents never decide for the user and never question the user directly; the lead asks. Only you, the lead, run `audit issue`, `mark` and `close`, so the files never get conflicting writes and IDs stay unique. Spot-check each agent's findings before you record them.

## References

- [references/checklist.md](references/checklist.md): the per-file review checklist, by issue category, including comment deletion and safe deletion of dead code.
- [references/security.md](references/security.md): the research procedure, OWASP Top 10:2025 in code terms, and current threats (dated).
- [references/performance.md](references/performance.md): measuring, rendering, bundles, data, and UX (dated).
- [references/tooling.md](references/tooling.md): scan commands for each ecosystem.
- [references/tracking.md](references/tracking.md): the formats of PLAN.md and ISSUES.md, how to write an issue, and keeping the files by hand.
