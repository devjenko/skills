#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const DIR = "audit";
const PLAN = `${DIR}/PLAN.md`;
const ISSUES = `${DIR}/ISSUES.md`;
const SCANS = `${DIR}/scans`;
const IGNORE = `${DIR}/.gitignore`;
const ID_PREFIX = "CA-";
const SEVERITIES = ["critical", "high", "medium", "low"];
const CATEGORIES = [
  "security",
  "bug",
  "performance",
  "ux",
  "accessibility",
  "dead-code",
  "stale-files",
  "comments",
  "structure",
  "duplication",
  "maintainability",
  "error-handling",
  "testing",
  "docs",
  "dependencies",
  "config",
];
const MODES = ["files", "group", "skip", "steps"];
const STEP_STATUS = {
  "not-started": "Not started",
  "in-progress": "In progress",
  done: "Done",
};
const ISSUE_FIELDS = [
  "title",
  "severity",
  "category",
  "where",
  "phase",
  "effort",
  "approval",
  "problem",
  "questions",
  "fix",
  "verify",
  "impact",
];
const ONE_LINE_FIELDS = [
  "title",
  "severity",
  "category",
  "where",
  "phase",
  "effort",
  "approval",
];
const REQUIRED_FIELDS = [
  "title",
  "severity",
  "category",
  "where",
  "problem",
  "fix",
  "verify",
];
const WALK_IGNORE = new Set([
  ".git",
  "node_modules",
  ".next",
  "dist",
  "build",
  "out",
  "coverage",
  ".turbo",
  ".vercel",
  ".cache",
  "target",
  "__pycache__",
  ".venv",
  "venv",
  DIR,
]);
const BINARY_EXT = new Set(
  "png jpg jpeg gif webp avif ico bmp tif tiff psd heic woff woff2 ttf otf eot mp3 wav ogg m4a flac mp4 webm mov avi mkv pdf doc docx xls xlsx ppt pptx zip gz tgz tar rar 7z jar wasm pyc so dylib dll exe bin onnx pt db sqlite".split(
    " ",
  ),
);
const DOC_EXT = new Set("md mdx txt rst adoc".split(" "));
const DATA_EXT = new Set(
  "json jsonc json5 yaml yml toml csv tsv xml ini lock".split(" "),
);

function fail(message) {
  process.stderr.write(`${message}\n`);
  process.exit(1);
}

function today() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function projectRoot() {
  try {
    return execFileSync("git", ["rev-parse", "--show-toplevel"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return process.cwd();
  }
}

function read(file) {
  if (!fs.existsSync(file)) fail(`${file} does not exist. Run "init" first.`);
  return fs.readFileSync(file, "utf8");
}

function fenceTracker() {
  let fence = null;
  const step = (line) => {
    const marker = /^\s*(`{3,}|~{3,})/.exec(line);
    if (marker) {
      if (!fence) fence = marker[1][0];
      else if (marker[1][0] === fence) fence = null;
      return "fence";
    }
    return fence ? "code" : "text";
  };
  return { step, isOpen: () => fence !== null };
}

function fences(lines) {
  const tracker = fenceTracker();
  const kinds = lines.map((line) => tracker.step(line));
  return { kinds, unclosed: tracker.isOpen() };
}

function squeezeBlankLines(text) {
  const lines = text.trimEnd().split("\n");
  const { kinds } = fences(lines);
  const kept = [];
  lines.forEach((line, i) => {
    if (line === "" && kinds[i] === "text" && kept.at(-1) === "") return;
    kept.push(line);
  });
  return `${kept.join("\n")}\n`;
}

function write(file, text) {
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, squeezeBlankLines(text));
  fs.renameSync(tmp, file);
}

function requireSafeMarkdown(text, what) {
  const lines = text.split("\n");
  const { kinds, unclosed } = fences(lines);
  if (unclosed)
    fail(
      `${what} opens a code block it never closes. Close every ${"```"} or ~~~ block, then try again. Nothing was written.`,
    );
  const heading = lines.find(
    (line, i) => kinds[i] === "text" && /^#{1,6} /.test(line),
  );
  if (heading)
    fail(
      `${what} has a Markdown heading outside a code block: "${heading}". Headings split ISSUES.md into the wrong sections. Use bold text, or put the line in a code block. Nothing was written.`,
    );
}

function ignoreScans() {
  const current = fs.existsSync(IGNORE) ? fs.readFileSync(IGNORE, "utf8") : "";
  if (current.split("\n").some((line) => line.trim() === "scans/")) return;
  const separator = current && !current.endsWith("\n") ? "\n" : "";
  fs.writeFileSync(IGNORE, `${current}${separator}scans/\n`);
}

function readStdin(usage) {
  if (process.stdin.isTTY) fail(usage);
  return fs.readFileSync(0, "utf8");
}

function parseArgs(args) {
  const flags = {};
  const positional = [];
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (!arg.startsWith("--")) {
      positional.push(arg);
      continue;
    }
    const [name, inline] = arg.slice(2).split(/=(.*)/s);
    if (inline !== undefined) flags[name] = inline;
    else if (args[i + 1] !== undefined && !args[i + 1].startsWith("--"))
      flags[name] = args[++i];
    else flags[name] = true;
  }
  return { flags, positional };
}

function walk(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (WALK_IGNORE.has(entry.name)) continue;
    const p = dir === "." ? entry.name : `${dir}/${entry.name}`;
    if (entry.isDirectory()) out.push(...walk(p));
    else out.push(p);
  }
  return out;
}

function listFiles() {
  let files;
  try {
    const out = execFileSync(
      "git",
      ["ls-files", "-z", "--cached", "--others", "--exclude-standard"],
      {
        encoding: "utf8",
        maxBuffer: 512 * 1024 * 1024,
        stdio: ["ignore", "pipe", "ignore"],
      },
    );
    files = out.split("\0").filter(Boolean);
  } catch {
    files = walk(".");
  }
  return [...new Set(files)]
    .filter((f) => !f.startsWith(`${DIR}/`) && fs.existsSync(f))
    .sort();
}

function fileKind(file) {
  const ext = path.extname(file).slice(1).toLowerCase();
  if (BINARY_EXT.has(ext)) return "binary";
  if (DOC_EXT.has(ext)) return "docs";
  if (DATA_EXT.has(ext)) return "data";
  return "code";
}

function escapeRegExp(text) {
  return text.replace(/[.+^$()|[\]\\]/g, "\\$&");
}

function globToRegExp(glob) {
  const g = glob.endsWith("/") ? `${glob}**` : glob;
  return new RegExp(`^${globPattern(g)}$`);
}

function globPattern(g) {
  let re = "";
  for (let i = 0; i < g.length; i++) {
    const c = g[i];
    if (c === "*" && g[i + 1] === "*") {
      i++;
      if (g[i + 1] === "/") {
        i++;
        re += "(?:.*/)?";
      } else {
        re += ".*";
      }
    } else if (c === "*") {
      re += "[^/]*";
    } else if (c === "?") {
      re += "[^/]";
    } else if (c === "{" && g.indexOf("}", i) !== -1) {
      const end = g.indexOf("}", i);
      re += `(?:${g
        .slice(i + 1, end)
        .split(",")
        .map(globPattern)
        .join("|")})`;
      i = end;
    } else {
      re += escapeRegExp(c);
    }
  }
  return re;
}

function globBase(glob) {
  const g = glob.endsWith("/") ? `${glob}**` : glob;
  const wildcard = g.search(/[*?{]/);
  const prefix = wildcard === -1 ? g : g.slice(0, wildcard);
  return prefix.slice(0, prefix.lastIndexOf("/") + 1);
}

function groupKey(file, base) {
  const rest = file.slice(base.length).split("/");
  if (rest.length > 1) return `${base}${rest[0]}/`;
  return base || "./";
}

function headings(lines) {
  const found = [];
  const { kinds } = fences(lines);
  lines.forEach((line, i) => {
    if (kinds[i] !== "text") return;
    const m = /^(#{1,6}) (.*)$/.exec(line);
    if (m) found.push({ index: i, level: m[1].length, text: m[2].trim() });
  });
  return found;
}

function sectionRange(lines, title, level = 2, within = null) {
  const all = headings(lines);
  const hs = within
    ? all.filter((h) => h.index > within.start && h.index < within.end)
    : all;
  const head = hs.find((h) => h.level === level && h.text === title);
  if (!head) return null;
  const next = all.find((h) => h.index > head.index && h.level <= level);
  const limit = within ? within.end : lines.length;
  return { start: head.index, end: next ? Math.min(next.index, limit) : limit };
}

function requireSection(lines, title, file) {
  const range = sectionRange(lines, title);
  if (!range)
    fail(
      `${file} has no "## ${title}" section. Restore it from the format in references/tracking.md.`,
    );
  return range;
}

function replaceBody(lines, range, body) {
  lines.splice(range.start + 1, range.end - range.start - 1, "", ...body, "");
}

function splitRow(line) {
  return line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((cell) => cell.trim());
}

function parsePhases(lines) {
  const range = requireSection(lines, "Phases", PLAN);
  let header = null;
  let first = -1;
  let last = -1;
  const phases = [];
  for (let i = range.start + 1; i < range.end; i++) {
    const line = lines[i];
    if (!line.trim().startsWith("|")) {
      if (header) break;
      continue;
    }
    if (first === -1) first = i;
    last = i;
    const cells = splitRow(line);
    if (!header) {
      header = cells.map((c) => c.toLowerCase());
      continue;
    }
    if (cells.every((c) => /^:?-+:?$/.test(c))) continue;
    const get = (name) => cells[header.indexOf(name)] ?? "";
    const paths = get("paths");
    phases.push({
      id: get("phase"),
      name: get("name"),
      mode: get("mode").toLowerCase(),
      paths,
      globs: [...paths.matchAll(/`([^`]+)`/g)].map((m) => m[1].trim()),
      status: get("status"),
    });
  }
  if (!header) fail(`${PLAN} has no phase table under "## Phases".`);
  const seen = new Set();
  for (const p of phases) {
    if (!p.id) fail(`A row in the phase table has no Phase id.`);
    if (seen.has(p.id))
      fail(`Phase id ${p.id} appears twice in the phase table.`);
    seen.add(p.id);
    if (!MODES.includes(p.mode))
      fail(
        `Phase ${p.id} has mode "${p.mode}". Use one of: ${MODES.join(", ")}.`,
      );
    if (p.mode !== "steps" && p.globs.length === 0)
      fail(
        `Phase ${p.id} (${p.mode}) lists no paths. Put each glob in backticks in the Paths cell.`,
      );
  }
  return { phases, first, last };
}

function parseRow(line) {
  const m = /^- \[([ xX])\] (.+)$/.exec(line);
  if (!m) return null;
  const parts = m[2].split(" · ");
  const key = parts.shift();
  let count = null;
  if (parts[0] && /^\d+ files?$/.test(parts[0]))
    count = Number.parseInt(parts.shift(), 10);
  return { key, count, done: m[1] !== " ", suffix: parts.join(" · ") };
}

function renderRow(row) {
  const count =
    row.count === null
      ? ""
      : ` · ${row.count} file${row.count === 1 ? "" : "s"}`;
  const suffix = row.suffix ? ` · ${row.suffix}` : "";
  return `- [${row.done ? "x" : " "}] ${row.key}${count}${suffix}`;
}

function parseCoverage(lines) {
  const range = sectionRange(lines, "Coverage");
  const sections = [];
  if (!range) return { range, sections };
  let current = null;
  for (let i = range.start + 1; i < range.end; i++) {
    const line = lines[i];
    const head = /^### (.+)$/.exec(line);
    if (head) {
      current = { id: head[1].split(" · ")[0].trim(), rows: [], skipped: null };
      sections.push(current);
      continue;
    }
    if (!current) continue;
    const skipped = /^Skipped: (\d+) files?\./.exec(line);
    if (skipped) current.skipped = Number.parseInt(skipped[1], 10);
    const row = parseRow(line);
    if (row) current.rows.push({ ...row, index: i });
  }
  return { range, sections };
}

function phaseCounts(phase, section) {
  if (phase.mode === "steps")
    return { files: "", done: "", status: phase.status || "Not started" };
  if (!section) return { files: 0, done: 0, status: "Not synced" };
  if (phase.mode === "skip")
    return { files: section.skipped ?? 0, done: "", status: "Skipped" };
  const size = (row) => (row.count === null ? 1 : row.count);
  const files = section.rows.reduce((sum, row) => sum + size(row), 0);
  const done = section.rows
    .filter((row) => row.done)
    .reduce((sum, row) => sum + size(row), 0);
  let status = "Not started";
  if (files === 0) status = "Empty";
  else if (done === files) status = "Done";
  else if (done > 0) status = "In progress";
  return { files, done, status };
}

function currentPhase(phases, counts) {
  return (
    phases.find(
      (p) => !["Done", "Skipped", "Empty"].includes(counts.get(p.id).status),
    ) ?? null
  );
}

function parseIssues(text) {
  const lines = text.split("\n");
  const open = [];
  const openRange = sectionRange(lines, "Open");
  if (openRange) {
    const hs = headings(lines).filter(
      (h) =>
        h.index > openRange.start && h.index < openRange.end && h.level === 3,
    );
    hs.forEach((h, n) => {
      const m = new RegExp(
        `^(${ID_PREFIX}\\d+) · (\\w+) · ([\\w-]+) · (.+)$`,
      ).exec(h.text);
      if (!m) return;
      const end = n + 1 < hs.length ? hs[n + 1].index : openRange.end;
      const meta =
        lines.slice(h.index + 1, end).find((l) => l.startsWith("**Where:**")) ??
        "";
      open.push({
        id: m[1],
        severity: m[2].toLowerCase(),
        category: m[3],
        title: m[4],
        where: (/\*\*Where:\*\* (.*?)(?: · \*\*|$)/.exec(meta) ?? [])[1] ?? "",
        phase: (/\*\*Phase:\*\* (\S+)/.exec(meta) ?? [])[1] ?? "",
        start: h.index,
        end,
      });
    });
  }
  const countLines = (title) => {
    const range = sectionRange(lines, title);
    if (!range) return 0;
    return lines
      .slice(range.start + 1, range.end)
      .filter((l) => l.startsWith(`- ${ID_PREFIX}`)).length;
  };
  const ids = [...text.matchAll(new RegExp(`${ID_PREFIX}(\\d+)`, "g"))].map(
    (m) => Number.parseInt(m[1], 10),
  );
  return {
    lines,
    open,
    openRange,
    fixed: countLines("Fixed"),
    wontFix: countLines("Won't fix"),
    maxId: ids.length ? Math.max(...ids) : 0,
  };
}

function issueCounts(info) {
  const bySeverity = Object.fromEntries(SEVERITIES.map((s) => [s, 0]));
  const byCategory = {};
  for (const issue of info.open) {
    bySeverity[issue.severity] = (bySeverity[issue.severity] ?? 0) + 1;
    byCategory[issue.category] = (byCategory[issue.category] ?? 0) + 1;
  }
  const severityText = SEVERITIES.map((s) => `${bySeverity[s]} ${s}`).join(
    ", ",
  );
  const categoryText = Object.entries(byCategory)
    .sort((a, b) => b[1] - a[1])
    .map(([c, n]) => `${c} ${n}`)
    .join(", ");
  return {
    short: `${info.open.length} open issue${info.open.length === 1 ? "" : "s"} (${severityText}) · ${info.fixed} fixed · ${info.wontFix} won't fix`,
    category: categoryText,
  };
}

function refreshIssues(text) {
  const info = parseIssues(text);
  const lines = info.lines;
  const counts = issueCounts(info);
  const body = [`Updated ${today()} · ${counts.short}`];
  if (counts.category) body.push("", `Open by category: ${counts.category}`);
  replaceBody(lines, requireSection(lines, "Summary", ISSUES), body);
  return lines.join("\n");
}

function refreshPlan(text, issuesText) {
  const lines = text.split("\n");
  const { phases, first, last } = parsePhases(lines);
  const coverage = parseCoverage(lines);
  const sectionById = new Map(coverage.sections.map((s) => [s.id, s]));
  const counts = new Map(
    phases.map((p) => [p.id, phaseCounts(p, sectionById.get(p.id))]),
  );
  const table = [
    "| Phase | Name | Mode | Paths | Files | Done | Status |",
    "| --- | --- | --- | --- | --- | --- | --- |",
    ...phases.map((p) => {
      const c = counts.get(p.id);
      return `| ${p.id} | ${p.name} | ${p.mode} | ${p.paths} | ${c.files} | ${c.done} | ${c.status} |`;
    }),
  ];
  lines.splice(first, last - first + 1, ...table);

  let reviewable = 0;
  let reviewed = 0;
  let skipped = 0;
  for (const p of phases) {
    const c = counts.get(p.id);
    if (p.mode === "skip") skipped += c.files;
    else if (p.mode !== "steps") {
      reviewable += c.files;
      reviewed += c.done;
    }
  }
  const unassigned = sectionById.get("Unassigned")?.rows.length ?? 0;
  reviewable += unassigned;
  const current = currentPhase(phases, counts);
  const parts = [`Updated ${today()}`];
  if (reviewable + skipped === 0)
    parts.push("not synced yet: add phases, then run sync");
  else
    parts.push(
      `${reviewed} of ${reviewable} files reviewed (${reviewable ? Math.floor((reviewed / reviewable) * 100) : 0}%)`,
      `${skipped} skipped`,
    );
  if (unassigned) parts.push(`${unassigned} unassigned`);
  parts.push(
    current ? `current phase ${current.id} ${current.name}` : "all phases done",
  );
  if (issuesText !== null)
    parts.push(issueCounts(parseIssues(issuesText)).short);
  replaceBody(lines, requireSection(lines, "Status", PLAN), [
    parts.join(" · "),
  ]);
  return lines.join("\n");
}

function saveAll(planText, issuesText) {
  ignoreScans();
  const issues = issuesText === null ? null : refreshIssues(issuesText);
  if (planText !== null) write(PLAN, refreshPlan(planText, issues));
  if (issues !== null) write(ISSUES, issues);
}

function loadBoth() {
  return {
    plan: read(PLAN),
    issues: fs.existsSync(ISSUES) ? fs.readFileSync(ISSUES, "utf8") : null,
  };
}

function expectedRows(phases, files) {
  const matchers = phases
    .filter((p) => p.mode !== "steps")
    .map((p) => ({
      phase: p,
      globs: p.globs.map((g) => ({ re: globToRegExp(g), base: globBase(g) })),
    }));
  const byPhase = new Map(phases.map((p) => [p.id, new Map()]));
  const skippedCount = new Map();
  const unassigned = [];
  for (const file of files) {
    let hit = null;
    for (const m of matchers) {
      const g = m.globs.find((x) => x.re.test(file));
      if (g) {
        hit = { phase: m.phase, base: g.base };
        break;
      }
    }
    if (!hit) {
      unassigned.push(file);
      continue;
    }
    const rows = byPhase.get(hit.phase.id);
    if (hit.phase.mode === "skip")
      skippedCount.set(hit.phase.id, (skippedCount.get(hit.phase.id) ?? 0) + 1);
    else if (hit.phase.mode === "group") {
      const key = groupKey(file, hit.base);
      rows.set(key, (rows.get(key) ?? 0) + 1);
    } else rows.set(file, null);
  }
  return { byPhase, skippedCount, unassigned };
}

function preview(list, limit = 10) {
  const shown = list.slice(0, limit).map((x) => `  ${x}`);
  if (list.length > limit) shown.push(`  … and ${list.length - limit} more`);
  return shown.join("\n");
}

function treeDiff(lines) {
  const { phases } = parsePhases(lines);
  const coverage = parseCoverage(lines);
  const old = new Map();
  for (const s of coverage.sections)
    for (const row of s.rows) old.set(row.key, row);
  const expected = expectedRows(phases, listFiles());
  const now = new Set(expected.unassigned);
  for (const rows of expected.byPhase.values())
    for (const key of rows.keys()) now.add(key);
  return {
    phases,
    coverage,
    old,
    expected,
    added: [...now].filter((k) => !old.has(k)),
    removed: [...old.keys()].filter((k) => !now.has(k)),
  };
}

function cmdInit() {
  if (fs.existsSync(PLAN) || fs.existsSync(ISSUES))
    fail(
      `${PLAN} or ${ISSUES} already exists. Use "status" to resume the audit.`,
    );
  fs.mkdirSync(SCANS, { recursive: true });
  ignoreScans();
  const date = today();
  fs.writeFileSync(
    PLAN,
    `# Codebase audit plan

The phased plan and per-file coverage of this project's codebase audit. Findings are in [ISSUES.md](ISSUES.md); raw tool output is in \`scans/\`. The \`codebase-audit\` skill keeps these files. Its script owns the Status line, the Files, Done and Status columns of the phase table, and the whole Coverage section, so change those only through the script. Everything else is written by hand.

## Status

Updated ${date} · audit not planned yet

## Next

Plan the audit: fill in Profile, add the phases with their paths, then run sync.

## Profile

- **Started:** ${date} at commit \`…\`
- **Stack:** …
- **Package manager:** …
- **Verify commands:** typecheck \`…\` · lint \`…\` · unit tests \`…\` · e2e \`…\` · build \`…\`
- **Project rules read:** …
- **Conventions:** …
- **Priorities:** …
- **Off limits:** …
- **Cleanups during review:** off

## Baseline

Results of every verify command before any change.

## Research

Advisories for the installed versions, current threats and performance techniques that apply, with dates and sources.

## Phases

Modes: \`files\` reviews each file; \`group\` checks a folder of similar files together; \`skip\` leaves files out, with the reason in the name; \`steps\` is work without files. A file belongs to the first phase, top to bottom, whose paths match it.

| Phase | Name | Mode | Paths | Files | Done | Status |
| --- | --- | --- | --- | --- | --- | --- |
| P0 | Baseline, research and tool scans | steps | | | | Not started |
| Final | Cross-cutting review and fix plan | steps | | | | Not started |

## Fix plan

Written at the end of the audit: the fix batches in order.

## Coverage

Filled by sync.
`,
  );
  fs.writeFileSync(
    ISSUES,
    `# Codebase audit issues

Every finding of the codebase audit. The plan and coverage are in [PLAN.md](PLAN.md). Add, extend and close issues with the \`codebase-audit\` skill's script so IDs and counts stay right.

Severity: **Critical**: an exploitable security hole, data loss, or a core flow or the build broken. **High**: a bug or security weakness that users or attackers can reach, or a slowdown users feel. **Medium**: makes the code harder to change or invites bugs, such as dead code, duplication, misplaced files, misleading docs. **Low**: polish, such as comments, naming, small cleanups.

## Summary

Updated ${date} · no issues yet

## Open

## Fixed

## Won't fix
`,
  );
  console.log(
    `Created ${PLAN}, ${ISSUES} and ${SCANS}/ (kept out of git by ${IGNORE}). Next: fill in Profile, add phases with paths, run sync.`,
  );
}

function cmdInventory(args) {
  const { flags } = parseArgs(args);
  const depth = Number.parseInt(flags.depth ?? "2", 10);
  const files = listFiles();
  const dirs = new Map();
  const exts = new Map();
  const totals = { code: 0, docs: 0, data: 0, binary: 0 };
  for (const file of files) {
    const parts = file.split("/");
    const key =
      parts.length === 1
        ? "(root files)"
        : `${parts.slice(0, Math.min(depth, parts.length - 1)).join("/")}/`;
    const kind = fileKind(file);
    const entry = dirs.get(key) ?? {
      total: 0,
      code: 0,
      docs: 0,
      data: 0,
      binary: 0,
    };
    entry.total++;
    entry[kind]++;
    dirs.set(key, entry);
    totals[kind]++;
    const ext = path.extname(file).slice(1).toLowerCase() || "(none)";
    exts.set(ext, (exts.get(ext) ?? 0) + 1);
  }
  console.log(
    `${files.length} files (tracked and untracked, not ignored): ${totals.code} code, ${totals.docs} docs, ${totals.data} data, ${totals.binary} binary`,
  );
  console.log(
    `\nBy folder (depth ${depth}): total · code · docs · data · binary`,
  );
  for (const [key, e] of [...dirs.entries()].sort((a, b) =>
    a[0].localeCompare(b[0]),
  )) {
    console.log(
      `  ${key.padEnd(48)} ${String(e.total).padStart(5)} · ${e.code} · ${e.docs} · ${e.data} · ${e.binary}`,
    );
  }
  const topExts = [...exts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 15)
    .map(([e, n]) => `${e} ${n}`);
  console.log(`\nTop extensions: ${topExts.join(", ")}`);
}

function cmdSync() {
  const { plan, issues } = loadBoth();
  const lines = plan.split("\n");
  const diff = treeDiff(lines);
  const { byPhase, skippedCount, unassigned } = diff.expected;
  const body = [];
  for (const phase of diff.phases) {
    if (phase.mode === "steps") continue;
    body.push(`### ${phase.id} · ${phase.name}`, "");
    if (phase.mode === "skip") {
      const n = skippedCount.get(phase.id) ?? 0;
      body.push(`Skipped: ${n} file${n === 1 ? "" : "s"}.`, "");
      continue;
    }
    const rows = [...byPhase.get(phase.id).entries()].sort((a, b) =>
      a[0].localeCompare(b[0]),
    );
    if (rows.length === 0) body.push("No files match this phase.");
    for (const [key, count] of rows) {
      const old = diff.old.get(key);
      body.push(
        renderRow({
          key,
          count,
          done: old?.done ?? false,
          suffix: old?.suffix ?? "",
        }),
      );
    }
    body.push("");
  }
  if (unassigned.length) {
    body.push("### Unassigned", "");
    for (const key of unassigned) {
      const old = diff.old.get(key);
      body.push(
        renderRow({
          key,
          count: null,
          done: old?.done ?? false,
          suffix: old?.suffix ?? "",
        }),
      );
    }
  }
  const range = diff.coverage.range ?? requireSection(lines, "Coverage", PLAN);
  replaceBody(lines, range, body);
  saveAll(lines.join("\n"), issues);

  const lostReviews = diff.removed.filter((k) => diff.old.get(k)?.done);
  console.log(`Synced ${PLAN}.`);
  if (diff.added.length)
    console.log(`New rows: ${diff.added.length}\n${preview(diff.added)}`);
  if (diff.removed.length)
    console.log(
      `Rows no longer listed (file deleted or renamed, or now inside a group or skip phase): ${diff.removed.length}\n${preview(diff.removed)}`,
    );
  if (lostReviews.length)
    console.log(
      `Of those, reviewed rows whose review mark is gone: ${lostReviews.length}\n${preview(lostReviews)}`,
    );
  if (unassigned.length)
    console.log(
      `Unassigned: ${unassigned.length}. Add their paths to a phase (or a skip phase) and sync again.\n${preview(unassigned, 20)}`,
    );
  if (!diff.added.length && !diff.removed.length)
    console.log("No file changes since the last sync.");
}

function cmdStatus() {
  const { plan, issues } = loadBoth();
  const lines = plan.split("\n");
  const { phases } = parsePhases(lines);
  const coverage = parseCoverage(lines);
  const sectionById = new Map(coverage.sections.map((s) => [s.id, s]));
  const counts = new Map(
    phases.map((p) => [p.id, phaseCounts(p, sectionById.get(p.id))]),
  );
  const current = currentPhase(phases, counts);
  const bodyOf = (title) => {
    const r = sectionRange(lines, title);
    return r
      ? lines
          .slice(r.start + 1, r.end)
          .join("\n")
          .trim()
      : "";
  };

  console.log(bodyOf("Status"));
  const verify = lines.find((l) => l.includes("**Verify commands:**"));
  if (verify) console.log(verify.replace(/^- /, ""));
  console.log("\nPhases:");
  for (const p of phases) {
    const c = counts.get(p.id);
    const progress =
      p.mode === "steps"
        ? "steps"
        : p.mode === "skip"
          ? `${c.files} files`
          : `${c.done}/${c.files}`;
    console.log(
      `  ${p.id.padEnd(6)} ${p.name.slice(0, 44).padEnd(44)} ${p.mode.padEnd(6)} ${progress.padEnd(10)} ${c.status}${p === current ? "  <- current" : ""}`,
    );
  }
  const unassigned = sectionById.get("Unassigned")?.rows.length ?? 0;
  if (unassigned)
    console.log(
      `\n${unassigned} files are unassigned. Give them a phase and run sync.`,
    );

  const diff = treeDiff(lines);
  if (diff.added.length || diff.removed.length) {
    console.log(
      `\nThe tree changed since the last sync: ${diff.added.length} new, ${diff.removed.length} removed rows. Run sync.`,
    );
  }

  if (issues !== null) {
    const info = parseIssues(issues);
    console.log(`\nIssues: ${issueCounts(info).short}`);
    const top = info.open
      .filter((i) => i.severity === "critical" || i.severity === "high")
      .sort(
        (a, b) =>
          SEVERITIES.indexOf(a.severity) - SEVERITIES.indexOf(b.severity),
      );
    if (top.length)
      console.log(
        preview(
          top.map(
            (i) => `${i.id} · ${i.severity} · ${i.category} · ${i.title}`,
          ),
          8,
        ),
      );
  }

  console.log(`\nNext:\n${bodyOf("Next") || "(no note)"}`);
  if (current && (current.mode === "files" || current.mode === "group")) {
    const pending = (sectionById.get(current.id)?.rows ?? []).filter(
      (r) => !r.done,
    );
    console.log(
      `\nNext in ${current.id}:\n${preview(
        pending.map((r) => r.key),
        5,
      )}`,
    );
  }
  if (fs.existsSync(SCANS)) {
    const scans = fs.readdirSync(SCANS).filter((f) => !f.startsWith("."));
    if (scans.length) console.log(`\nScans in ${SCANS}/: ${scans.join(", ")}`);
  }
}

function cmdNext(args) {
  const { flags, positional } = parseArgs(args);
  const limit = Number.parseInt(flags.n ?? positional[0] ?? "10", 10);
  const lines = read(PLAN).split("\n");
  const { phases } = parsePhases(lines);
  const coverage = parseCoverage(lines);
  const sectionById = new Map(coverage.sections.map((s) => [s.id, s]));
  let phase;
  if (flags.phase) {
    phase =
      phases.find((p) => p.id === flags.phase) ??
      (flags.phase === "Unassigned"
        ? { id: "Unassigned", mode: "files" }
        : null);
    if (!phase) fail(`No phase ${flags.phase}.`);
  } else {
    const counts = new Map(
      phases.map((p) => [p.id, phaseCounts(p, sectionById.get(p.id))]),
    );
    phase = currentPhase(phases, counts);
    if (!phase) return console.log("Every phase is done or skipped.");
    if (phase.mode === "steps") {
      return console.log(
        `Current phase ${phase.id} (${phase.name}) is a steps phase. Do its steps, then run: phase ${phase.id} done`,
      );
    }
  }
  const pending = (sectionById.get(phase.id)?.rows ?? []).filter(
    (r) => !r.done,
  );
  if (!pending.length) return console.log(`No unreviewed rows in ${phase.id}.`);
  console.log(
    `${pending.length} unreviewed in ${phase.id}${phase.name ? ` (${phase.name})` : ""}:`,
  );
  for (const row of pending.slice(0, limit))
    console.log(
      `  ${row.key}${row.count === null ? "" : ` (${row.count} files)`}`,
    );
}

function cmdMark(args) {
  const { flags, positional } = parseArgs(args);
  if (!positional.length)
    fail(
      'Usage: mark <path or group>... [--issues CA-001,CA-002] [--note "text"]',
    );
  const newIssues =
    typeof flags.issues === "string"
      ? flags.issues.split(/[\s,]+/).filter(Boolean)
      : [];
  const bad = newIssues.filter(
    (id) => !new RegExp(`^${ID_PREFIX}\\d+$`).test(id),
  );
  if (bad.length) fail(`Not issue ids: ${bad.join(", ")}`);
  const { plan, issues } = loadBoth();
  const lines = plan.split("\n");
  const coverage = parseCoverage(lines);
  const rowByKey = new Map();
  for (const s of coverage.sections)
    for (const row of s.rows) rowByKey.set(row.key, row);
  const keys = positional.map((p) => p.replace(/^\.\//, ""));
  const missing = keys.filter((k) => !rowByKey.has(k));
  if (missing.length)
    fail(
      `No coverage row for:\n${preview(missing, 20)}\nRun "next" to see row keys, or sync if the files are new.`,
    );
  for (const key of keys) {
    const row = rowByKey.get(key);
    const oldParts = row.suffix ? row.suffix.split(" · ") : [];
    const oldIssues = oldParts.flatMap(
      (part) => part.match(new RegExp(`${ID_PREFIX}\\d+`, "g")) ?? [],
    );
    const oldNotes = oldParts.filter(
      (part) =>
        !/^\d{4}-\d{2}-\d{2}$/.test(part) &&
        !new RegExp(`^${ID_PREFIX}\\d+`).test(part),
    );
    const allIssues = [...new Set([...oldIssues, ...newIssues])];
    const notes = typeof flags.note === "string" ? [flags.note] : oldNotes;
    const suffix = [today(), allIssues.join(", "), ...notes]
      .filter(Boolean)
      .join(" · ");
    lines[row.index] = renderRow({ ...row, done: true, suffix });
  }
  saveAll(lines.join("\n"), issues);
  console.log(`Marked ${keys.length} reviewed.`);
}

function cmdNote(args) {
  const text = args.length
    ? args.join(" ")
    : readStdin('Usage: note "text"  (or pipe the note on stdin)');
  const { plan, issues } = loadBoth();
  const lines = plan.split("\n");
  replaceBody(
    lines,
    requireSection(lines, "Next", PLAN),
    text.trim().split("\n"),
  );
  saveAll(lines.join("\n"), issues);
  console.log("Updated the Next note.");
}

function cmdPhase(args) {
  const [id, state] = args;
  if (!id || !STEP_STATUS[state])
    fail(`Usage: phase <id> ${Object.keys(STEP_STATUS).join("|")}`);
  const { plan, issues } = loadBoth();
  const lines = plan.split("\n");
  const { phases, first } = parsePhases(lines);
  const phase = phases.find((p) => p.id === id);
  if (!phase) fail(`No phase ${id}.`);
  if (phase.mode !== "steps")
    fail(
      `Phase ${id} is a ${phase.mode} phase; its status follows its coverage rows.`,
    );
  const header = splitRow(lines[first]).map((c) => c.toLowerCase());
  for (
    let i = first;
    i < lines.length && lines[i].trim().startsWith("|");
    i++
  ) {
    const cells = splitRow(lines[i]);
    if (cells[header.indexOf("phase")] !== id) continue;
    cells[header.indexOf("status")] = STEP_STATUS[state];
    lines[i] = `| ${cells.join(" | ")} |`;
  }
  saveAll(lines.join("\n"), issues);
  console.log(`Phase ${id}: ${STEP_STATUS[state]}.`);
}

function parseFields(input) {
  const fields = {};
  let current = null;
  const keyPattern = new RegExp(
    `^(${ISSUE_FIELDS.join("|")}):[ \\t]?(.*)$`,
    "i",
  );
  const tracker = fenceTracker();
  for (const line of input.replace(/\r\n/g, "\n").split("\n")) {
    const m = tracker.isOpen() ? null : keyPattern.exec(line);
    tracker.step(m ? m[2] : line);
    if (m) {
      current = m[1].toLowerCase();
      fields[current] = m[2];
    } else if (current) {
      fields[current] += `\n${line}`;
    }
  }
  if (tracker.isOpen())
    fail(
      "The issue opens a code block it never closes. Close every ``` or ~~~ block, then try again. Nothing was written.",
    );
  for (const key of Object.keys(fields))
    fields[key] = fields[key].replace(/^\n+/, "").trimEnd();
  return fields;
}

function renderIssue(id, f) {
  const severity = f.severity[0].toUpperCase() + f.severity.slice(1);
  const block = (label, text) => {
    if (!text) return [];
    const startsWithBlock = /^(\s*[-*] |\s*\d+\. |\s*`{3}|\s*~{3})/.test(text);
    return startsWithBlock
      ? [`**${label}.**`, "", text, ""]
      : [`**${label}.** ${text}`, ""];
  };
  return [
    `### ${id} · ${severity} · ${f.category} · ${f.title.trim()}`,
    "",
    `**Where:** ${f.where.trim()} · **Phase:** ${f.phase.trim()} · **Found:** ${today()} · **Effort:** ${f.effort.trim()} · **Approval:** ${f.approval.trim()}`,
    "",
    ...block("Problem", f.problem),
    ...block("Questions for the user", f.questions),
    ...block("Fix", f.fix),
    ...block("Verify", f.verify),
    ...block("Impact", f.impact),
  ];
}

function cmdIssue() {
  const usage = `Usage: pipe the issue on stdin, one "field: value" per line; a value continues on the lines below it.
Required: ${REQUIRED_FIELDS.join(", ")}. Optional: phase (default: the current phase), effort (S, M or L; default M), approval (default "not needed"), questions (what only the user can answer), impact.
Severities: ${SEVERITIES.join(", ")}. Categories: ${CATEGORIES.join(", ")}.`;
  const f = parseFields(readStdin(usage));
  const missing = REQUIRED_FIELDS.filter((k) => !f[k]);
  if (missing.length) fail(`Missing fields: ${missing.join(", ")}\n\n${usage}`);
  const multiLine = ONE_LINE_FIELDS.filter((k) => f[k]?.includes("\n"));
  if (multiLine.length)
    fail(
      `These fields must fit on one line: ${multiLine.join(", ")}. A line that does not start with a field name continues the field above it. Nothing was written.`,
    );
  f.severity = f.severity.trim().toLowerCase();
  f.category = f.category.trim().toLowerCase();
  if (!SEVERITIES.includes(f.severity))
    fail(`Severity must be one of: ${SEVERITIES.join(", ")}`);
  if (!CATEGORIES.includes(f.category))
    fail(`Category must be one of: ${CATEGORIES.join(", ")}`);
  f.effort = (f.effort || "M").trim().toUpperCase();
  if (!["S", "M", "L"].includes(f.effort)) fail("Effort must be S, M or L.");
  f.approval = f.approval || "not needed";
  const { plan, issues } = loadBoth();
  if (issues === null) fail(`${ISSUES} does not exist. Run "init" first.`);
  if (!f.phase) {
    const lines = plan.split("\n");
    const { phases } = parsePhases(lines);
    const sectionById = new Map(
      parseCoverage(lines).sections.map((s) => [s.id, s]),
    );
    const counts = new Map(
      phases.map((p) => [p.id, phaseCounts(p, sectionById.get(p.id))]),
    );
    f.phase = currentPhase(phases, counts)?.id ?? "Final";
  }
  const info = parseIssues(issues);
  if (!info.openRange) fail(`${ISSUES} has no "## Open" section.`);
  const id = `${ID_PREFIX}${String(info.maxId + 1).padStart(3, "0")}`;
  const [heading, ...body] = renderIssue(id, f);
  requireSafeMarkdown(body.join("\n"), "The issue");
  const lines = info.lines;
  let end = info.openRange.end;
  while (end > info.openRange.start + 1 && lines[end - 1].trim() === "") end--;
  lines.splice(end, 0, "", heading, ...body);
  saveAll(plan, lines.join("\n"));
  console.log(id);
}

function findIssue(info, id) {
  const issue = info.open.find((i) => i.id === id);
  if (!issue)
    fail(
      `${id} is not an open issue. "list" shows open issues; closed ones are under Fixed or Won't fix.`,
    );
  return issue;
}

function cmdAppend(args) {
  const [id] = args;
  if (!id) fail("Usage: append <id>  (pipe the text to add on stdin)");
  const text = readStdin("Pipe the text to add on stdin.").trimEnd();
  requireSafeMarkdown(text, "The text to add");
  const { plan, issues } = loadBoth();
  const info = parseIssues(issues ?? fail(`${ISSUES} does not exist.`));
  const issue = findIssue(info, id);
  const lines = info.lines;
  let end = issue.end;
  while (end > issue.start + 1 && lines[end - 1].trim() === "") end--;
  lines.splice(end, 0, "", text, "");
  saveAll(plan, lines.join("\n"));
  console.log(`Added to ${id}.`);
}

function cmdClose(args) {
  const [id, state, ...rest] = args;
  const note = rest.join(" ").trim();
  if (!id || !["fixed", "wontfix"].includes(state) || !note) {
    fail(
      'Usage: close <id> fixed "what changed; how it was verified"\n       close <id> wontfix "why"',
    );
  }
  const { plan, issues } = loadBoth();
  const info = parseIssues(issues ?? fail(`${ISSUES} does not exist.`));
  const issue = findIssue(info, id);
  const lines = info.lines;
  const severity = issue.severity[0].toUpperCase() + issue.severity.slice(1);
  const entry =
    state === "fixed"
      ? `- ${issue.id} · ${severity} · ${issue.category} · ${issue.title}. Fixed ${today()}: ${note}`
      : `- ${issue.id} · ${severity} · ${issue.category} · ${issue.title}. Won't fix ${today()}: ${note}`;
  lines.splice(issue.start, issue.end - issue.start);
  const title = state === "fixed" ? "Fixed" : "Won't fix";
  const target =
    sectionRange(lines, title) ??
    fail(`${ISSUES} has no "## ${title}" section.`);
  let end = target.end;
  while (end > target.start + 1 && lines[end - 1].trim() === "") end--;
  const previous = lines[end - 1] ?? "";
  lines.splice(end, 0, ...(previous.startsWith("- ") ? [entry] : ["", entry]));
  saveAll(plan, lines.join("\n"));
  console.log(`${id}: ${title.toLowerCase()}.`);
}

function cmdList(args) {
  const { flags } = parseArgs(args);
  const info = parseIssues(read(ISSUES));
  const wanted = (flag) =>
    typeof flag === "string" ? flag.toLowerCase().split(",") : null;
  const sev = wanted(flags.severity);
  const cat = wanted(flags.category);
  const phase = typeof flags.phase === "string" ? flags.phase : null;
  const list = info.open
    .filter(
      (i) =>
        (!sev || sev.includes(i.severity)) &&
        (!cat || cat.includes(i.category)) &&
        (!phase || i.phase === phase),
    )
    .sort(
      (a, b) =>
        SEVERITIES.indexOf(a.severity) - SEVERITIES.indexOf(b.severity) ||
        a.id.localeCompare(b.id),
    );
  console.log(
    `${list.length} open issue${list.length === 1 ? "" : "s"}${sev || cat || phase ? " (filtered)" : ""}:`,
  );
  for (const i of list)
    console.log(
      `  ${i.id} · ${i.severity} · ${i.category} · ${i.title} — ${i.where}`,
    );
}

function cmdShow(args) {
  const [id] = args;
  if (!id) fail("Usage: show <id>");
  const info = parseIssues(read(ISSUES));
  const issue = info.open.find((i) => i.id === id);
  if (issue)
    return console.log(
      info.lines.slice(issue.start, issue.end).join("\n").trimEnd(),
    );
  const closed = info.lines.find((l) => l.startsWith(`- ${id} `));
  if (closed) return console.log(closed);
  fail(`No issue ${id}.`);
}

const COMMANDS = {
  init: cmdInit,
  inventory: cmdInventory,
  sync: cmdSync,
  status: cmdStatus,
  next: cmdNext,
  mark: cmdMark,
  note: cmdNote,
  phase: cmdPhase,
  issue: cmdIssue,
  append: cmdAppend,
  close: cmdClose,
  list: cmdList,
  show: cmdShow,
};

const [command, ...rest] = process.argv.slice(2);
if (!COMMANDS[command]) {
  fail(`Usage: node audit.mjs <command>
  init                         create audit/PLAN.md, audit/ISSUES.md and audit/scans/
  inventory [--depth 2]        count files by folder and kind, to design phases
  sync                         assign every file to a phase and rebuild the coverage rows
  status                       where the audit stands and what to do next
  next [n] [--phase P3]        unreviewed rows in the current (or given) phase
  mark <row>... [--issues CA-001,CA-002] [--note text]   mark rows reviewed today
  note "text"                  replace the Next note (or pipe it on stdin)
  phase <id> not-started|in-progress|done                set a steps phase's status
  issue                        add an issue from stdin; prints its id
  append <id>                  add text from stdin to an open issue
  close <id> fixed|wontfix "note"                        close an issue
  list [--severity high,critical] [--category x] [--phase P3]   open issues by severity
  show <id>                    print one issue`);
}
process.chdir(projectRoot());
COMMANDS[command](rest);
