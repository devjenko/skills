# Security reference

Updated 2026-12-10. Threats change from month to month, so treat this file as a starting point. P0 refreshes it for the project's stack and installed versions, and records what applies under Research in PLAN.md. When you learn something durable and general, add it here with its date.

## Contents

- [Research procedure](#research-procedure)
- [OWASP Top 10:2025 in code terms](#owasp-top-102025-in-code-terms)
- [React Server Components and Next.js, 2025–2026](#react-server-components-and-nextjs-20252026)
- [Supply chain](#supply-chain)
- [AI features and agent tooling](#ai-features-and-agent-tooling)
- [Other checks](#other-checks)

## Research procedure

Run this in P0. Run it again when the Research section is more than 30 days old, and before any fix batch that changes dependencies.

1. **List the security-critical packages** and their installed versions. These are the framework, the runtime, the UI library's server packages, the auth library, the ORM or database driver, image and file processing, and anything that parses untrusted input. Get the versions from `pnpm list --depth 0` or `npm ls --depth=0`, or read them from the lockfile. Some frameworks bundle their own copies of packages (Next.js compiles React's server packages into `next/dist/compiled`). There, the framework's version decides whether you are exposed.

2. **Query the advisories** for each package at its installed version:
   - The whole tree: `pnpm audit --prod` or `npm audit --omit=dev`.
   - GitHub's global advisory database, which works for `npm`, `pip`, `go`, `rubygems`, `maven`, `nuget`, `rust` and `composer`:

     ```bash
     gh api "/advisories?ecosystem=npm&affects=next@16.3.0&per_page=50" \
       --jq '.[] | [.ghsa_id, .severity, .published_at[0:10], .summary] | @tsv'
     gh api /advisories/GHSA-xxxx-xxxx-xxxx \
       --jq '.vulnerabilities[] | "\(.package.name) \(.vulnerable_version_range) -> \(.first_patched_version)"'
     ```

   - Any ecosystem, if osv-scanner is installed: `osv-scanner scan source -r .`.

3. **Read the security releases** of the framework and the runtime published since the installed version. Search for "<framework> security release <month year>".

4. **Search for supply-chain incidents** in the ecosystem from the last six months. Check whether any compromised `name@version` is in the lockfile.

5. **Look up current guidance** for anything unusual in the stack, such as AI features, payments, file uploads, websockets, or children's data.

6. **Record** under Research: the date, each advisory that affects an installed version (ID, severity, fixed version), each threat that applies, and the sources. Each advisory that affects the project becomes an issue:
   - **Critical** when it is reachable without logging in and allows code execution, an authorization bypass, or data exposure;
   - **High** otherwise.

   Tell the user at once.

Prefer primary sources: GitHub advisories, vendor security pages, official blogs. Secondary blog posts often get version numbers wrong.

## OWASP Top 10:2025 in code terms

| Rank | Risk | What to look for |
| --- | --- | --- |
| A01 | Broken Access Control (now includes SSRF) | Missing authorization on server entry points; object IDs from the client trusted without an ownership check; access checked only in the UI or in middleware; server-side fetches of user-supplied URLs; open CORS |
| A02 | Security Misconfiguration | Debug mode or verbose errors in production; default credentials; missing security headers; permissive CORS; dev servers exposed; cloud storage public by default |
| A03 | Software Supply Chain Failures (new) | Unpinned or unaudited dependencies; install scripts; no lockfile discipline; unpinned CI actions; unverified new packages ([Supply chain](#supply-chain)) |
| A04 | Cryptographic Failures | Homemade crypto; weak hashing of passwords; secrets in code; HTTP anywhere; tokens with no expiry; predictable randomness (`Math.random` for tokens) |
| A05 | Injection | SQL, NoSQL or ORM raw queries with interpolation; command injection; XSS through raw HTML; template injection; header injection |
| A06 | Insecure Design | Missing rate limits on costly or sensitive flows; business rules enforced only on the client; no abuse cases considered (enumeration, replay, mass assignment) |
| A07 | Authentication Failures | Weak session handling; no brute-force protection; account enumeration; insecure reset flows; MFA missing where it is needed |
| A08 | Software or Data Integrity Failures | Unsigned webhooks; deserializing untrusted data; auto-updates without verification; CI that can be tampered with |
| A09 | Security Logging and Alerting Failures | Auth failures, permission denials and admin actions not logged; logs that contain secrets or personal data; no alerting |
| A10 | Mishandling of Exceptional Conditions (new) | Checks that fail open; swallowed errors; inconsistent states after partial failure; internals leaked in error messages |

## React Server Components and Next.js, 2025–2026

**What happened.** There has been a long series of critical advisories, many of them exploitable without logging in:

- **The RSC "Flight" protocol behind Server Functions:**
  - CVE-2025-55182, "React2Shell", remote code execution (Dec 2025, CVSS 10);
  - follow-ups in Dec 2025 and Jan 2026 that exposed server function source and caused denial of service;
  - CVE-2026-23870, denial of service (May 2026);
  - GHSA-xqc2-xf4c-x3h3 / CVE-2026-126187, remote code execution (Oct 2026). React's `react-server-dom-*` packages are fixed in 19.0.9, 19.1.10, 19.2.9 and 19.3.1.
- **Next.js in 2026:**
  - remote code execution through the image optimization API with AVIF and SVG input, plus SSRF and denial of service in the same API;
  - remote code execution in `next/og` `ImageResponse`;
  - remote code execution through `'use cache'` functions that return typed arrays;
  - cross-user disclosure through `'use cache'`;
  - cache poisoning of SSG, ISR and RSC responses;
  - remote code execution on Windows-hosted servers;
  - exposure of HttpOnly cookies on Edge routes;
  - XSS with CSP nonces and with `beforeInteractive` scripts;
  - information disclosure from the dev server's MCP endpoint;
  - denial of service through Server Actions.

  For Next.js 16, the lowest release that clears the critical advisories published through November 2026 is 16.4.5. For 15.x it is 15.5.29. Always check for newer advisories.
- **Middleware and proxy authorization bypass:** CVE-2025-29927 (Mar 2025), and four more in the May 2026 coordinated release.

**What to check in code:**

- **Patch quickly.** These advisories were exploited within days. Keep the framework on a supported release line and upgrade on security releases. Next.js 16.4 and later can remind you with `experimental.agentUpgrade: 'security'`.
- **Middleware or the proxy is never the only authorization check.** Use it for redirects. Authorize again where the data is read or changed.
- **Every Server Action or Function is a public POST endpoint.** Each one must authenticate, authorize the specific object, and validate its input with a schema. Rate-limit the expensive ones. A hidden button is not access control.
- **Everything that crosses to the client is serialized to the browser.** That includes what Server Actions return and the props passed to client components. Return only the fields the client needs. Put `import 'server-only'` in modules that hold secrets or database access.
- **`'use cache'`:**
  - do not read cookies, headers or the session inside a cached scope;
  - per-user data must be keyed by user, or not cached at all;
  - do not cache values derived from untrusted binary input.
- **Image optimization:** restrict `images.remotePatterns` and keep `dangerouslyAllowSVG` off. Consider serving user uploads `unoptimized`.
- **CSP:** use a nonce-based CSP. Consider Trusted Types; React 19.3 passes `TrustedHTML` and the other Trusted Types objects through.
- **The dev server:** never expose it to the network. Watch `next dev` bound to `0.0.0.0`, and set `allowedDevOrigins`.

## Supply chain

**Recent incidents:**

- **2025:**
  - Nx "s1ngularity" (Aug) stole secrets using the local AI CLIs on developers' machines.
  - chalk, debug and more than 16 other packages were hijacked after a maintainer was phished (Sep).
  - The self-replicating "Shai-Hulud" worm (Sep) and its second wave (Nov) spread through stolen npm tokens and install scripts.
- **2026, as reported:**
  - axios 1.14.1 and 0.30.4 were published with a hidden dependency whose `postinstall` script installed a remote access trojan.
  - `trivy-action` tags were repointed to a malicious commit.
  - LiteLLM had malicious releases on PyPI.
- **Slopsquatting:** AI assistants suggest packages that do not exist, and attackers register those names. Before adding any new package, check that it exists, its age, its maintainers, its downloads, and that it has a real repository.

**Controls to check.** Settings and defaults differ between package manager versions, so confirm each one against the installed version (`pnpm -v`, `npm -v`) before you recommend it.

- **Lockfile:** it is committed, and CI installs from it frozen (`pnpm install --frozen-lockfile`, `npm ci`).
- **Release-age cooldown:**
  - pnpm `minimumReleaseAge`, in minutes (1440 is one day; recent pnpm defaults to 1440), with `minimumReleaseAgeExclude` for internal packages;
  - npm `min-release-age`, in days;
  - Dependabot `cooldown`.

  The trade-off: a cooldown also delays security patches by the same window, so allow an exception path for them.
- **Install scripts:**
  - pnpm 10 and later runs dependency build scripts only for packages you allow (`allowBuilds` or `onlyBuiltDependencies`, depending on the version), and `strictDepBuilds` fails the install on any script that has not been reviewed;
  - for npm, set `ignore-scripts=true`.
- **Trust:**
  - pnpm `trustPolicy: no-downgrade` fails the install when a package's publishing trust drops, for example when it stops publishing with provenance;
  - `blockExoticSubdeps` makes transitive dependencies come from the registry only;
  - `npm audit signatures` verifies registry signatures and provenance.
- **Publishing**, if the project publishes packages: trusted publishing (OIDC), 2FA, and no long-lived tokens.
- **GitHub Actions:**
  - pin third-party actions to a full commit SHA;
  - set `permissions: {}` at the workflow level and grant the least privilege per job;
  - never use `pull_request_target` with a checkout of the PR's code;
  - add CODEOWNERS for `.github/workflows`;
  - run the dependency-review action on pull requests.

## AI features and agent tooling

**If the app calls LLMs or runs agents**, check against the OWASP Top 10 for LLM Applications (2025) and the OWASP Top 10 for Agentic Applications (Dec 2025). The agentic list includes goal hijacking, tool misuse, identity and privilege abuse, and the agent supply chain. Check:

- **Prompt injection**, both direct and indirect (through fetched pages, documents and email).
- **Model output** is untrusted input: never render it as raw HTML, execute it, or use it in queries without validation.
- **Tools** given to a model have the least privilege, and the server authorizes every call.
- **Secrets** never go into prompts.
- **Limits:** set cost and rate limits per user.
- **Prompt logs** may contain personal data; treat them that way.

**Agent tooling in the repository is attack surface too:** `.claude/settings.json` (permissions and hooks), `.mcp.json`, `.cursor/rules`, CLAUDE.md, AGENTS.md, and skills. Look for:

- secrets;
- allow rules that are too broad;
- hooks that run downloaded code;
- MCP servers from unknown sources;
- instruction files that outside contributions could poison.

## Other checks

- **Secrets:**
  - in code, and in git history (gitleaks or trufflehog);
  - in client bundles, through public env prefixes such as `NEXT_PUBLIC_` and `VITE_`;
  - in logs and error messages;
  - in committed `.env` files.

  Never copy a found secret into an issue. Point to the file and line, and tell the user to rotate it.
- **Authentication:**
  - **Passwords** are hashed with argon2id, or bcrypt or scrypt at current cost settings.
  - **Session cookies** are `HttpOnly`, `Secure` and `SameSite=Lax` or `Strict`.
  - **Sessions** rotate on login, and logout invalidates them on the server.
  - **Rate limits** protect login, reset and OTP.
  - **Responses** are the same whether or not an account exists.
  - **Reset tokens** are single-use, short-lived, and hashed at rest.
  - **Stronger factors:** passkeys or MFA where the risk calls for them.
- **CSRF:**
  - Next.js Server Actions compare `Origin` and `Host`, so set `serverActions.allowedOrigins` only when it is needed;
  - custom POST handlers that rely on cookies need their own CSRF protection;
  - SameSite cookies are defense in depth, not the only control.
- **Headers:**
  - a nonce-based CSP with no `unsafe-inline` for scripts;
  - HSTS and `X-Content-Type-Options: nosniff`;
  - `frame-ancestors`, against clickjacking;
  - `Referrer-Policy` and `Permissions-Policy`;
  - a restricted CORS policy;
  - `poweredByHeader: false`.
- **Uploads:**
  - validate the size and the type by content, not by file name;
  - store uploads privately;
  - sanitize SVGs, or serve them with a restrictive CSP and `Content-Disposition: attachment`;
  - never build file paths from input.
- **Webhooks:** verify signatures with a timing-safe comparison, protect against replay with a timestamp, and process each event idempotently.
- **Logging and alerting:** log security events without secrets or personal data, and alert on spikes.
- **Privacy:**
  - collect as little personal data as possible;
  - set retention rules;
  - follow the rules for children's data (COPPA, GDPR) when users may be minors.
