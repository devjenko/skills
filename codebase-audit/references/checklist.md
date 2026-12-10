# Per-file review checklist

Read each file once and go through every section below in that one pass. Each section is an issue category, and its name is the `category` you give the issue. Most files touch only a few sections, so skip the ones that do not apply.

Judge everything against the project's own conventions and rules first. The checklist says what to look for. The project says what "right" looks like.

## Contents

- [comments](#comments): delete code comments
- [dead-code](#dead-code): unused code, and the safe-deletion steps
- [stale-files](#stale-files): outdated files and docs
- [structure](#structure): folders, naming, layering
- [duplication](#duplication)
- [bug](#bug): correctness
- [error-handling](#error-handling): failure paths and validation
- [security](#security)
- [performance](#performance)
- [ux](#ux)
- [accessibility](#accessibility), including SEO
- [maintainability](#maintainability): types, naming, server and client placement
- [testing](#testing)
- [dependencies](#dependencies)
- [config](#config)
- [docs](#docs)

## comments

Delete code comments. They go stale and then lie, while names, types and tests are checked every time the code runs.

**Delete:**

- comments that say what the code does;
- section banners;
- commented-out code;
- author and changelog notes;
- JSDoc that repeats a name or a type;
- TODO, FIXME, HACK and XXX markers. A real TODO is an unrecorded issue: record it as an issue first, then delete the marker.

**Keep the comments that tools read or the law requires:**

- **JS and TS:**
  - `@ts-expect-error`, written as a comment. Prefer it to `@ts-ignore`, and ask whether the type error could be fixed instead.
  - `@ts-check`.
  - `/// <reference … />`.
  - JSDoc type annotations in type-checked JS files, such as `/** @type {import('next').NextConfig} */`.
  - `@jsxImportSource`.
  - `eslint-disable-next-line <rule>`, but only while it is still needed. Remove it, lint, and see.
  - `prettier-ignore`, `biome-ignore`, `istanbul ignore` and `c8 ignore`.
  - `@vitest-environment` and other test-runner pragmas.
  - Bundler magic comments, such as `webpackChunkName`.
- **Python:** `# type: ignore[...]`, `# noqa: X`, `# pragma: no cover`, `# fmt: off` and `# fmt: on`, and encoding lines.
- **Go:** `//go:build`, `//go:generate`, `//go:embed`, `//nolint`, and cgo preambles.
- **Shell and scripts:** shebang lines.
- **Licensing:** license headers that a license requires (for example in vendored code), and `@license` and `@preserve` blocks.
- **Published libraries:** the public API docs that generate reference documentation are part of the product. Ask before removing them.

**Directives are not comments.** Leave `"use client"`, `"use server"`, `"use cache"` and `"use strict"` alone.

**The project's rules win.** If the project allows a short comment that explains a non-obvious *why* (a business rule, or a workaround for an external bug with a link), keep the comments that meet that bar exactly. For each one, first try to make the code say it: name a constant, or extract a well-named function.

**When you delete:**

- In JSX, remove the braces of `{/* … */}` too.
- Run the formatter and the linter afterwards.
- Do not delete a comment that is inside a string or a template literal, because there it is data.

## dead-code

Look for code nothing uses:

- unused files, exports, functions, components, hooks, types, constants, props, parameters, enum members, CSS classes and CSS modules;
- env vars that nothing reads;
- feature flags that are always on or always off;
- unreachable branches;
- old API versions;
- routes nothing links to. Before you call a route dead, check redirects, emails, bookmarks and external links.
- package.json scripts that point at missing files;
- unused dependencies.

**Safe-deletion steps.** Follow these before you delete anything, or before you record anything as safe to delete. Put what you searched in the issue as evidence.

1. A tool reports it unused (knip, vulture, deadcode). That is a lead, not proof.
2. Search the whole repository for the name and the path as strings, including non-code files: JSON content, markdown, config, SQL, tests, scripts, CI. Things that a plain import search misses:
   - dynamic `import()`, `require(variable)`, and paths built from strings;
   - registries and maps keyed by name;
   - framework files that are used because of their name (`page`, `layout`, `route`, `loading`, `error`, `middleware`/`proxy`, `instrumentation`, `*.config.*`, migrations);
   - public assets referenced by URL;
   - database rows that store paths or keys.
3. Check the entry points outside the app: package.json scripts, CI workflows, cron and deploy config, Dockerfiles, and docs that tell people to run something.
4. Check `git log -3 -- <path>`. A file added recently may be unfinished work, so ask.
5. An untracked file has no git history, so deleting it cannot be undone. Ask first.
6. After deleting, run the typechecker, the linter, the tests and the build.

## stale-files

**Files:**

- backups and copies (`*.bak`, `*.old`, `copy of …`, `-v2` duplicates);
- scratch scripts;
- one-off import or migration scripts that have already run (ask whether they still matter for reproducing data);
- `.DS_Store` and logs;
- committed build output or generated files that get regenerated;
- two configs for the same tool (for example `.eslintrc` next to `eslint.config.mjs`);
- configs for tools that are no longer installed;
- dead CI workflows.

**Docs:**

- README files or docs that describe removed features, or give wrong commands, env vars or folder layout;
- docs that repeat or contradict each other;
- finished plans and reports. Ask whether to delete or archive them, because the user may value them as history.
- **agent instruction files** (CLAUDE.md, AGENTS.md, `.cursor/rules`, skills) that point to files, commands or rules that no longer exist. Stale agent instructions mislead every future session.

**Env:** `.env.example` should list every variable the code reads, and nothing else.

**The fix is always one of:** delete, update, or merge into one source of truth.

## structure

First find the project's convention: the majority pattern plus the framework's own rules. Check:

- feature folders or type folders;
- how files are named;
- named or default exports;
- where route-only components live;
- where tests live.

A file is misplaced only relative to that convention.

Look for:

- **Files in the wrong place:**
  - a domain helper inside `components/`;
  - a component used by one route sitting in a shared folder;
  - server-only code inside a client folder;
  - a `utils/` folder that collects unrelated things.
- **Naming:**
  - names that break the naming convention;
  - names that do not say what a thing is.
- **Files that are too big:** god files (over about 300 lines, or with several jobs), and components over about 150 lines that do several things.
- **Imports:**
  - deep relative imports where the project has path aliases;
  - barrel files that pull large trees into client bundles.
- **Broken boundaries:**
  - layering violations: UI importing the data layer directly, client components importing server-only modules, domain code importing framework code (if the project keeps the domain pure);
  - circular imports.

Moving files changes no behavior, but it touches many imports. Record one `structure` issue per set of moves, with the target layout. It needs approval when the moves are broad.

## duplication

- The same logic in several places: validation rules, formatting, fetch wrappers, permission checks, constants.
- Near-identical components that differ by one prop.
- Copy-pasted tests.
- Code that reimplements something the project or the platform already provides (`Intl`, `structuredClone`, `URL`, `crypto.randomUUID`, `Array.prototype.toSorted`).

Extract shared code only when the copies really change together. Otherwise duplication is cheaper than the wrong abstraction.

## bug

**Logic:**

- off-by-one errors, wrong or inverted comparisons;
- a missing `await`, floating promises, unhandled rejections, `forEach` with an async callback;
- mutating shared objects, state or props;
- dates across time zones, DST and locales;
- money stored as floats;
- IDs compared as strings in one place and numbers in another.

**Concurrency:**

- check-then-act between requests without a transaction or a unique constraint;
- double submits;
- stale closures;
- effects that race (no abort and no ignore flag);
- optimistic updates without rollback.

**React:**

- hooks called conditionally;
- wrong effect dependencies;
- effects that only derive state;
- missing cleanup (listeners, timers, subscriptions, `AbortController`);
- index keys on lists that can reorder;
- hydration mismatches (`Date.now()`, `Math.random()`, locale formatting, or `typeof window` branches during render);
- inputs that switch between controlled and uncontrolled.

**Null and undefined:**

- data assumed present that can be missing;
- non-null `!` assertions;
- unchecked array indexes and unchecked `.find()` results.

**Edge cases:**

- an empty list, or the first and last item;
- very long text, zero, negative numbers, unicode;
- a slow network or offline;
- two tabs open at once.

**Data:**

- the schema and the code disagree;
- a schema change with no migration;
- a nullable column treated as required;
- cascade deletes that remove more than intended.

**State management:** state kept in two places that can drift apart, or global state that only one component needs.

**Dependencies:** broken imports, and deprecated packages or APIs still in use. Check the installed framework's deprecation notices.

## error-handling

OWASP A10:2025 covers this as "Mishandling of Exceptional Conditions".

**Problems to look for:**

- errors swallowed by `catch {}`, or by a catch that logs and carries on as if nothing failed;
- checks that **fail open**, such as a permission check inside a `try` whose `catch` lets the user through;
- catches that hide the cause;
- strings thrown instead of errors;
- missing error boundaries (`error`, `not-found`, `global-error`) at the right route levels;
- users shown stack traces or internal messages;
- retries with no limit or backoff;
- partial writes with no transaction;
- outbound calls with no timeout.

**Validation at every boundary.** Use the project's schema library to validate:

- forms, search params, route params, API bodies and webhooks;
- env vars, at startup;
- responses from external APIs;
- file uploads;
- JSON read from storage.

## security

For each file:

- **Every server entry point** (server action or function, route handler, API, webhook, job):
  - authenticates the caller;
  - authorizes the specific object, not just the user (IDOR/BOLA);
  - validates its input;
  - does all three whatever middleware or the proxy already did.
- **Returned data** contains only the fields the caller may see: no password hashes, no tokens, no internal flags. Anything passed to client components is sent to the browser.
- **Secrets** never appear in code, client bundles, logs, error messages, or env vars with a public prefix.
- **Injection:**
  - SQL built by string interpolation;
  - `dangerouslySetInnerHTML` or `innerHTML` with unsanitized data;
  - `eval` and `new Function`;
  - shell commands built from input;
  - file paths built from input (path traversal);
  - `href` or `src` taken from input (`javascript:` URLs);
  - open redirects;
  - server-side fetches of user-supplied URLs (SSRF);
  - deep merges of user JSON (prototype pollution);
  - regexes that can backtrack catastrophically.
- **Also:** sessions and cookies, CSRF, rate limits, uploads, crypto, security headers, CORS, and the framework's own risk areas. See [security.md](security.md).

## performance

For each file:

- **Rendering:**
  - unnecessary re-renders;
  - memoization that is missing on a measured hot path, or redundant once the React Compiler is on;
  - long lists that are not virtualized.
- **Data:**
  - repeated or redundant API calls;
  - request waterfalls;
  - N+1 queries and unindexed filters.
- **Algorithms:** inefficient work, such as O(n²) on data that grows.
- **Loading:**
  - code splitting and lazy-loading opportunities;
  - `"use client"` boundaries placed too high;
  - heavy libraries in client code;
  - unoptimized images and fonts.
- **Memory leaks:** listeners, intervals, unbounded caches.
- **Caching:** places where caching would help, with a clear way to invalidate it.

See [performance.md](performance.md).

## ux

**Async actions:**

- show a pending state;
- block double submits;
- report success and failure in words the user understands;
- keep the form's input when there is an error.

**Loading, empty and error states:**

- loading UI has the same layout as the final content, so nothing shifts;
- empty and error states offer a way forward.

**Interaction:**

- focus moves sensibly after navigation and dialogs;
- destructive actions ask for confirmation or offer undo;
- copy and terms are consistent.

**Responsive layout:**

- works at phone, tablet and desktop widths with no horizontal overflow;
- tap targets are at least 24 by 24 CSS pixels (WCAG 2.2 AA).

If the project has a dedicated responsive-QA skill or tool, record what the code shows here and leave rendering checks to that tool.

## accessibility

**Semantics:**

- semantic elements: a `button`, not a `div` with `onClick`; headings in order; lists; landmarks;
- every input has a label;
- images have alt text, and decorative images have an empty `alt`;
- ARIA only where native semantics fall short, and correct where it is used.

**Keyboard and focus:**

- every control works with the keyboard and shows visible focus;
- dialogs trap focus and restore it when they close.

**Visual:**

- text contrast is at least 4.5:1;
- nothing is signaled by color alone;
- `prefers-reduced-motion` is respected.

**Page:**

- page titles and the `lang` attribute;
- live regions for messages that appear asynchronously.

**WCAG 2.2:**

- target size;
- focus not hidden by sticky elements;
- an alternative to every drag;
- login without a cognitive test.

**SEO, for public pages only:**

- each route sets a title and a description;
- canonical URLs and Open Graph tags;
- `noindex` on signed-in areas;
- a sitemap;
- headings that make sense on their own.

## maintainability

**Types:**

- `any`, unsafe `as` casts, non-null `!`, `@ts-ignore`;
- external data used as if it were already typed.

Prefer `unknown` plus narrowing, `satisfies`, and discriminated unions.

**Readability:**

- unclear names;
- magic numbers and strings;
- long parameter lists;
- boolean flags that switch behavior;
- deep nesting;
- functions that do several things.

**Hard-coded values** that belong in config or env vars, such as URLs, limits and keys.

**Server and client placement:**

- client-side functions that should be server actions or server code;
- data fetched on the client that the server could fetch;
- functions called many times that could be one call.

**Consistency:** two patterns used for the same job, such as two ways to fetch data or two form approaches.

## testing

- Critical logic with no tests: auth, permissions, payments, money, data transforms.
- Tests that check implementation details instead of behavior.
- `.only` or `.skip` left in.
- Sleeps in end-to-end tests.
- Tests that assert nothing.
- Snapshots nobody reads.
- Mocks that hide the behavior under test.
- Real personal data or secrets in fixtures.

## dependencies

These are mostly found in Foundation and P0:

- packages that are deprecated or unmaintained (no release in years, archived repository);
- several libraries doing one job;
- heavy libraries that the platform can replace;
- dev tools listed in production dependencies;
- loose ranges on critical packages;
- a missing lockfile, or CI that does not install from it;
- install scripts allowed for everything;
- a package used for one trivial function.

Supply-chain controls are covered in [security.md](security.md).

## config

**Strictness:** the TypeScript `strict` setting, and lint rules that are switched off wholesale.

**Env vars:**

- validated at startup;
- documented in the example file;
- no defaults that are insecure in production.

**CI:**

- CI runs typecheck, lint, tests and build;
- `.gitignore` covers env files, build output and local tool state.

**Framework options:** options that are deprecated, or experimental without a reason.

**Large binaries:** large binary files committed that belong in object storage or LFS.

## docs

For each doc file:

- Is it accurate, current, and needed?
- Does the README cover:
  - what the project is;
  - setup from zero;
  - env vars;
  - scripts;
  - an architecture overview;
  - how to test and deploy?
- Do any two docs say the same thing, or contradict each other?
