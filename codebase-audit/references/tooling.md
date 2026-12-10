# Tool scans

Run these in P0, and save each one's output to `audit/scans/<name>.txt` with paths relative to the repository root. Then `grep -F "<path>" audit/scans/*` shows the leads for any file during review. Re-run the scans in the Final phase, and after any fix batch they relate to.

- **Prefer what the project already has**: its devDependencies and its scripts.
- **One-off runners** (`npx`, `pnpm dlx`, `uvx`, `go run`) do not change the project's dependencies, but they download and run code. Use well-known tools, pin a major version (`npx knip@<major>`), and never add a dependency to the project without the user's approval.
- **Tool output is a lead, not a verdict.** Verify every finding before it becomes an issue.
- **If a tool cannot run**, say so under Baseline, and do the check by hand with grep where you can.

## Any project

```bash
gitleaks git --redact --report-path audit/scans/gitleaks.json   # gitleaks 8.19+; older versions: gitleaks detect --redact
trufflehog git file://. --only-verified > audit/scans/trufflehog.txt
osv-scanner scan source -r . > audit/scans/osv.txt
semgrep scan --config p/default --metrics=off > audit/scans/semgrep.txt
grep -rnE '\b(TODO|FIXME|HACK|XXX)\b' --exclude-dir={node_modules,.git,audit} . > audit/scans/todos.txt
git ls-files -z | xargs -0 du -k 2>/dev/null | sort -rn | head -50 > audit/scans/large-files.txt
git ls-files | while read -r f; do printf '%s %s\n' "$(git log -1 --format=%cs -- "$f")" "$f"; done | sort | head -150 > audit/scans/least-recently-changed.txt
```

- **Secrets.** If neither gitleaks nor trufflehog is available, grep for key patterns: `-----BEGIN`, `AKIA`, `sk_live_`, `ghp_`, `xox[bp]-`, `AIza`, and committed `.env*` files. Never copy a secret's value into an issue or a scan file you will commit; redact it.
- **Least-recently-changed files** are leads for stale code and docs, not proof.
- **Advisories:** see the research procedure in [security.md](security.md).

## JavaScript and TypeScript

```bash
pnpm exec tsc --noEmit > audit/scans/tsc.txt 2>&1
pnpm exec eslint . --report-unused-disable-directives > audit/scans/eslint.txt 2>&1
npx knip --reporter compact > audit/scans/knip.txt
npx knip --production --reporter compact > audit/scans/knip-production.txt
npx jscpd --min-tokens 70 --reporters console --gitignore --ignore "**/*.test.*,**/*.spec.*" src > audit/scans/jscpd.txt
npx madge --circular --extensions ts,tsx --ts-config tsconfig.json src > audit/scans/circular.txt
pnpm audit --prod > audit/scans/audit.txt
pnpm outdated > audit/scans/outdated.txt
pnpm dedupe --check > audit/scans/dedupe.txt 2>&1
npm audit signatures > audit/scans/signatures.txt 2>&1
grep -rnE '^\s*(//|/\*|\*|\{/\*)' --include='*.ts' --include='*.tsx' --include='*.js' --include='*.jsx' --include='*.mjs' --include='*.css' --exclude-dir={node_modules,.next,dist,audit} . | grep -vE '@ts-expect-error|eslint-disable|prettier-ignore|/// <reference|@jsxImportSource|@vitest-environment' > audit/scans/comments.txt
```

**Swap the commands to fit the project:**

- Use the project's own scripts where it has them (for example `pnpm typecheck`, `pnpm lint`).
- Replace `pnpm` with the project's package manager: `npm audit --omit=dev`, `yarn npm audit`, or `bun pm`.
- Point `src` at the project's source folders.

**What the scans need to work well:**

- **knip** auto-detects common frameworks and tools (Next.js, Vite, Vitest, Playwright, ESLint, and more). If it reports framework files as unused, pass the entry points on the command line, or with a config kept in `audit/scans/`, rather than adding a config to the project unasked.
- **Recent `eslint-plugin-react-hooks`** includes the React Compiler's diagnostics. If the project does not enable its recommended rules, record that as a `config` issue.
- **The comment scan** catches comments at the start of a line. Trailing comments are found when you read each file.

**Bundles and Lighthouse:**

```bash
pnpm build 2>&1 | tee audit/scans/build.txt
npx lighthouse http://localhost:3000/<route> --only-categories=performance,accessibility,best-practices,seo --output=json --output-path=audit/scans/lighthouse-<route>.json --chrome-flags="--headless"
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
