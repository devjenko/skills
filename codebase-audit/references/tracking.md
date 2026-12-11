# The audit files

`audit/PLAN.md` and `audit/ISSUES.md` are the shared record of the audit. The user reads them to see progress and what needs fixing. A later session reads them, through the script, to carry on. Keep them accurate, current, and readable by someone who did not see the audit. `audit init` creates both from the script's templates.

## Rules

- **One writer.** Only the main session changes the files, never a subagent.
- **Use the script for what it owns:**
  - the Status line in PLAN.md;
  - the Files, Done and Status columns of the phase table;
  - the whole Coverage section;
  - all of ISSUES.md.

  Hand edits there get overwritten, or they break the IDs and counts.
- **Write the rest of PLAN.md by hand:** Profile, Baseline, Research, the Phase, Name, Mode and Paths columns, and the Fix plan. Before each edit, read only that section (`grep -n '^## ' audit/PLAN.md`), because the user may have changed it.
- **Dates are absolute** (`2026-12-10`), never "today".
- **Write plainly.** Use specific words and no emoji.
- **Secrets never go into these files**, not even partly masked. Refer to the file and line instead.
- **Git keeps the history.** Closed issues shrink to one line, and the full text stays in git.

## PLAN.md sections

| Section | Contents |
| --- | --- |
| `## Status` | One line, written by the script |
| `## Next` | The handoff to the next session: where to resume, and anything left half-done. Written with `audit note`. |
| `## Profile` | Start date and commit; stack; package manager; the exact verify commands; the instruction files read; the conventions observed; the user's priorities and off-limits areas; whether cleanups during review are on or off |
| `## Baseline` | Each verify command's result before any change (pass or fail, counts, duration); the tools that could not run; later, the performance numbers |
| `## Research` | The date, the advisories that affect installed versions (ID, severity, fixed version), the threats and performance techniques that apply, and the sources |
| `## Phases` | The phase table: `Phase`, `Name`, `Mode` (`files`, `group`, `skip` or `steps`), and `Paths` (globs in backticks) are written by hand; `Files`, `Done` and `Status` are written by the script |
| `## Fix plan` | Written in the Final phase: the batches in order, each with its issue IDs, whether it needs approval, how it is verified, and its state |
| `## Coverage` | One `### <id> · <name>` subsection per phase, with one row per file (or per folder, for `group` phases). Written by the script. |

**Coverage rows look like this:**

```markdown
- [ ] src/lib/session.ts
- [x] src/app/actions.ts · 2026-12-10 · CA-004, CA-007
- [x] src/components/nav.tsx · 2026-12-10 · cleaned
- [x] public/images/ · 212 files · 2026-12-11 · CA-030
```

## Writing an issue

Pipe the issue to `audit issue`, one `field: value` per line. A value continues on the lines below its field, so it can hold lists and code blocks. Inside a code block, a line such as `fix: true` stays part of the code.

The script refuses an issue, or text for `append`, that would break ISSUES.md, and writes nothing:

- a code block that is never closed;
- a Markdown heading (`#` to `######`) outside a code block. Use bold text instead;
- `title`, `severity`, `category`, `where`, `phase`, `effort` or `approval` running over more than one line.

```bash
node <skill-dir>/scripts/audit.mjs issue <<'EOF'
title: deleteStudent server action skips the ownership check
severity: critical
category: security
where: `src/app/teacher/actions.ts:88` (`deleteStudent`)
effort: S
approval: not needed
problem: The action checks that the caller is a teacher, but not that the student belongs to one of that teacher's classes. Any teacher can delete any student by posting another student's ID. Found by reading the action; there is no ownership filter in the query at line 95.
fix:
1. Load the student with `where: { id, class: { teacherId: session.user.id } }`.
2. Return a 404-style error when nothing is found, so the response does not reveal that the student exists.
3. Reuse `requireTeacherOwnsClass()` from `src/lib/authz.ts` if it fits, rather than adding a new helper.
verify: A new test in `tests/app/teacher-actions.test.ts` shows teacher A cannot delete teacher B's student. The existing teacher tests still pass.
impact: Closes a cross-account data deletion hole.
EOF
```

**What each field needs:**

- **title**: the problem itself, specific enough to recognize in a list.
- **severity**:
  - `critical`: exploitable, causes data loss, or breaks a core flow or the build;
  - `high`: reachable by users or attackers, or a slowdown users feel;
  - `medium`: makes the code harder to change, or invites bugs;
  - `low`: polish.

  Base it on the real impact.
- **category**: one of `security`, `bug`, `performance`, `ux`, `accessibility`, `dead-code`, `stale-files`, `comments`, `structure`, `duplication`, `maintainability`, `error-handling`, `testing`, `docs`, `dependencies`, `config`.
- **where**: the `path:line` **and the symbol name**, so the spot can be found after the lines move. For a mechanical issue covering many files, write "see list" and put the locations in the problem, or add them later with `append`.
- **problem**: what goes wrong, for whom, and when, plus the evidence: what you read, ran or searched. Include a short code excerpt when it helps.
- **fix**: steps that a fresh session can follow without investigating again:
  - the exact files and what to change;
  - code for the parts that are not obvious;
  - new files, with their full paths;
  - any package or config changes.

  Point to existing utilities to reuse.
- **verify**: how to prove the fix works and nothing else broke: the test to add, the command to run, the screen to check.
- **impact** (optional): what improves.
- **effort** (`S`, `M` or `L`), **approval** (`not needed`, or `needed: <reason>`), and **phase** (defaults to the current phase).
- **questions** (optional): what only the user can tell you before this can be fixed correctly. Examples: whether today's behavior is intended, which of two fixes they want, what production holds. Number them, give the options where there are any, and set `approval: needed`. The fix session asks these first (see *The user decides* in SKILL.md), and the answers go into the issue with `append`.

**Mechanical issues** list every location in one issue per kind per phase:

```bash
printf -- '- src/components/nav.tsx:12, 40\n- src/components/footer.tsx:3\n' | node <skill-dir>/scripts/audit.mjs append CA-021
```

**Closing an issue:**

```bash
node <skill-dir>/scripts/audit.mjs close CA-004 fixed "Ownership filter added to deleteStudent; new test teacher-actions.test.ts passes; full suite 1133/1133"
node <skill-dir>/scripts/audit.mjs close CA-019 wontfix "Route is linked from emails sent before 2026; the user wants it kept"
```

## Keeping the files by hand (no Node)

Use the same sections and formats.

- **Issues** are `### CA-NNN · Severity · category · Title` headings under `## Open`, numbered one after the highest ID used anywhere in the file. Each heading is followed by a meta line:

  ```markdown
  **Where:** … · **Phase:** … · **Found:** YYYY-MM-DD · **Effort:** … · **Approval:** …
  ```

  Then come the **Problem.**, **Questions for the user.** (only when there are any), **Fix.**, **Verify.** and **Impact.** paragraphs.
- **Closing** moves the issue to `## Fixed` or `## Won't fix` as one line:

  ```markdown
  - CA-NNN · Severity · category · Title. Fixed YYYY-MM-DD: note
  ```

- **Coverage rows** follow the formats above, and you recount the phase table and the Status line yourself.
