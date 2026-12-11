# Tool scans

Run these in P0, and save each one's output to `audit/scans/<name>.txt` with paths relative to the repository root. Then `grep -F "<path>" audit/scans/*` shows the leads for any file during review. Re-run the scans in the Final phase, and after any fix batch they relate to.

- **Scan output never leaves this machine.** It can quote secrets and private code. The script writes `audit/.gitignore` to keep `audit/scans/` out of git. Never commit, paste or attach a scan file, and never remove that ignore rule.
- **Prefer what the project already has**: its devDependencies and its scripts.
- **One-off runners** (`npx`, `pnpm dlx`, `uvx`, `go run`) do not change the project's dependencies, but they download and run code. Use well-known tools, pin a major version as the commands below do (`npx knip@6`), and never add a dependency to the project without the user's approval. Before you raise a pinned major, check the tool's changelog and the supply-chain threats in [security.md](security.md).
- **Tool output is a lead, not a verdict.** Verify every finding before it becomes an issue.
- **If a tool cannot run**, say so under Baseline, and do the check by hand with grep where you can.

## Any project

```bash
gitleaks git --redact --report-path audit/scans/gitleaks.json   # gitleaks 8.19+; older versions: gitleaks detect --redact
trufflehog git file://. --only-verified --json | jq -c '{detector: .DetectorName, file: .SourceMetadata.Data.Git.file, line: .SourceMetadata.Data.Git.line, commit: .SourceMetadata.Data.Git.commit}' > audit/scans/trufflehog.jsonl
osv-scanner scan source -r . > audit/scans/osv.txt
semgrep scan --config p/default --metrics=off > audit/scans/semgrep.txt
grep -rnE '\b(TODO|FIXME|HACK|XXX)\b' --exclude-dir={node_modules,.git,audit} . > audit/scans/todos.txt
git ls-files -z | xargs -0 du -k 2>/dev/null | sort -rn | head -50 > audit/scans/large-files.txt
git log --format='%x01%cs' --name-only | awk 'NR == FNR { tracked[$0] = 1; next } /^\001/ { date = substr($0, 2); next } ($0 in tracked) && !($0 in seen) { seen[$0] = 1; print date, $0 }' <(git ls-files) - | sort | head -150 > audit/scans/least-recently-changed.txt
```

- **Secrets.** TruffleHog prints every secret in full, and has no option to redact, so the `jq` filter keeps only where each one is. gitleaks redacts with `--redact`. If neither tool is available, grep for key patterns: `-----BEGIN`, `AKIA`, `sk_live_`, `ghp_`, `xox[bp]-`, `AIza`, and committed `.env*` files, and save only the file and line of each match. Never copy a secret's value into an issue or a scan file, not even partly masked.
- **Least-recently-changed files** are leads for stale code and docs, not proof.
- **Advisories:** see the research procedure in [security.md](security.md).

## JavaScript and TypeScript

```bash
pnpm exec tsc --noEmit > audit/scans/tsc.txt 2>&1
pnpm exec eslint . --report-unused-disable-directives > audit/scans/eslint.txt 2>&1
npx knip@6 --reporter compact > audit/scans/knip.txt
npx knip@6 --production --reporter compact > audit/scans/knip-production.txt
npx jscpd@5 --min-tokens 70 --reporters console --gitignore --ignore "**/*.test.*,**/*.spec.*" src > audit/scans/jscpd.txt
npx madge@8 --circular --extensions ts,tsx --ts-config tsconfig.json src > audit/scans/circular.txt
pnpm audit --prod > audit/scans/audit.txt
pnpm outdated > audit/scans/outdated.txt
pnpm dedupe --check > audit/scans/dedupe.txt 2>&1
npm audit signatures > audit/scans/signatures.txt 2>&1
grep -rnE '^\s*(//|/\*|\*|\{/\*)' --include='*.ts' --include='*.tsx' --include='*.js' --include='*.jsx' --include='*.mjs' --include='*.css' --exclude-dir={node_modules,.next,dist,audit} . | grep -vE '@ts-expect-error|@ts-check|eslint-disable|prettier-ignore|biome-ignore|istanbul ignore|c8 ignore|/// <reference|@jsxImportSource|@(vitest|jest)-environment|webpack[A-Z][A-Za-z]*:|@vite-ignore|@license|@preserve|/\*!|\.[cm]?jsx?:[0-9]+:.*@(type|typedef|satisfies)\b' > audit/scans/comments.txt
```

**Swap the commands to fit the project:**

- Use the project's own scripts where it has them (for example `pnpm typecheck`, `pnpm lint`).
- Replace `pnpm` with the project's package manager: `npm audit --omit=dev`, `yarn npm audit`, or `bun pm`.
- Point `src` at the project's source folders.

**What the scans need to work well:**

- **knip** auto-detects common frameworks and tools (Next.js, Vite, Vitest, Playwright, ESLint, and more). If it reports framework files as unused, pass the entry points on the command line, or with a config kept in `audit/scans/`, rather than adding a config to the project unasked.
- **Recent `eslint-plugin-react-hooks`** includes the React Compiler's diagnostics. If the project does not enable its recommended rules, record that as a `config` issue.
- **The comment scan** catches comments at the start of a line. Trailing comments are found when you read each file. It leaves out the comments that [checklist.md](checklist.md) says to keep, but it cannot see every pragma: check each line against that list before you delete it.

**Bundles and Lighthouse:**

```bash
pnpm build 2>&1 | tee audit/scans/build.txt
npx lighthouse@13 http://localhost:3000/<route> --only-categories=performance,accessibility,best-practices,seo --output=json --output-path=audit/scans/lighthouse-<route>.json --chrome-flags="--headless"
```

The production build prints route sizes. Use the framework's bundle analyzer for detail; in Next.js 16.4 and later, see the Turbopack Bundle Analyzer guide. When the session has a browser tool with Lighthouse or performance tracing, it can replace the `lighthouse` CLI.

## Python

```bash
ruff check --extend-select ERA,S,B,UP,SIM,F > audit/scans/ruff.txt
mypy . > audit/scans/mypy.txt
vulture . --min-confidence 80 > audit/scans/vulture.txt
deptry . > audit/scans/deptry.txt
pip-audit > audit/scans/pip-audit.txt
bandit -r <package> > audit/scans/bandit.txt
```

`ERA` finds commented-out code, `F401` finds unused imports, and `S` covers the bandit security rules. `deptry` finds unused and missing dependencies. Use `pyright` in place of `mypy` if the project uses it.

## Go

```bash
go vet ./... > audit/scans/vet.txt 2>&1
staticcheck ./... > audit/scans/staticcheck.txt
govulncheck ./... > audit/scans/govulncheck.txt
deadcode ./... > audit/scans/deadcode.txt
golangci-lint run > audit/scans/golangci.txt
```

## Rust

```bash
cargo clippy --all-targets > audit/scans/clippy.txt 2>&1
cargo audit > audit/scans/cargo-audit.txt
cargo machete > audit/scans/machete.txt
```

## Other ecosystems

- **Ruby:** `rubocop`, `brakeman`, `bundler-audit`.
- **PHP:** `phpstan`, `composer audit`.
- **Java and Kotlin:** the build tool's dependency check (OWASP dependency-check), `spotbugs`.
- **.NET:** `dotnet list package --vulnerable --include-transitive`.
