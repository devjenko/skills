# Performance and UX reference

Updated 2026-12-10. Browser and framework features move quickly, so P0 looks up what is new for the project's stack, and this file is the baseline. When you learn something durable and general, add it here with its date.

## Contents

- [Measure before and after](#measure-before-and-after)
- [What to look up in P0](#what-to-look-up-in-p0)
- [Rendering and data fetching](#rendering-and-data-fetching)
- [React rendering](#react-rendering)
- [Bundle and loading](#bundle-and-loading)
- [Interaction (INP)](#interaction-inp)
- [Data layer](#data-layer)
- [Server and runtime](#server-and-runtime)
- [Perceived performance](#perceived-performance)

## Measure before and after

A performance issue needs a number, or a clear mechanism that makes it slow. Record the baseline numbers under Baseline in PLAN.md, so each fix can show what it improved.

- **Core Web Vitals.** At the 75th percentile, "good" means LCP ≤ 2.5 s, INP ≤ 200 ms and CLS ≤ 0.1. Field data (CrUX, or your own monitoring) outranks lab data.
  - Chrome has been adding soft-navigation metrics for single-page apps; CrUX reportedly has them as experimental since October 2026. Check their status before relying on them.
  - Safari reportedly reports LCP and INP since 26.2.
- **Lab measurements.** Run Lighthouse or a DevTools performance trace on the key routes, throttled to a mid-range phone. When the session has a browser tool (Chrome DevTools or Playwright), use it.
- **Build size.** Take route and bundle sizes from the production build, and use the bundle analyzer. Next.js 16.4 and later has a Turbopack Bundle Analyzer with a route summary and snapshot diffs.
- **Server.** Measure response times and database query timings (slow-query log, `EXPLAIN ANALYZE`).

## What to look up in P0

- The framework's release notes since the installed version, for performance features and deprecations.
- Browser features that became widely available in the last year.
- The current guidance for the project's hosting platform, such as caching, the edge or regions, and cold starts.

## Rendering and data fetching

The examples are React and Next.js. Other frameworks have equivalents.

- **Server Components by default.** Push `"use client"` boundaries down to the leaves, and keep large libraries on the server.
- **Waterfalls.** Sequential awaits of independent data should become `Promise.all`, or promises started early and awaited late.
- **Streaming.** Put Suspense boundaries around slow parts, and make the loading UI match the final layout.
- **Deduplication.** Deduplicate per request with React `cache()`, so the layout and the page do not fetch the same data separately.
- **Next.js 16 Cache Components** (`cacheComponents: true`, `'use cache'`, `cacheLife`, `cacheTag`, `updateTag` and `revalidateTag`):
  - **Status.** Since 16.4 (October 2026) they are recommended for every app and planned as the default in Next.js 17.
  - **What comes with them:**
    - `partialPrefetching`;
    - `ensureStatic`, which fails the build when a route turns dynamic;
    - `navigation()` and `prefetch()`, which keep work out of prefetches.
  - **How to record it.** Adopting Cache Components changes caching behavior across the whole app. Record it as a planned migration that needs approval, not a quick fix. Next.js provides `next upgrade --agent` and adoption skills.
- **`after()`.** Use it to run non-critical work, such as logging or analytics, after the response is sent.
- **Accidental dynamic rendering.** Reading cookies or headers high in the tree makes everything below it dynamic. Move the reads down to where they are needed.

## React rendering

- **The React Compiler** is stable (Next.js `reactCompiler: true`; there is an experimental Rust version since 16.3). It memoizes automatically. Once it is enabled and verified, most hand-written `useMemo`, `useCallback` and `memo` are noise; remove them only with the compiler on and the tests passing. Without the compiler, memoize only hot paths you have measured.
- **What causes re-renders:**
  - context values created inline;
  - state kept higher than it needs to be;
  - state derived in effects;
  - new object or function props passed to memoized children;
  - long lists without virtualization or `content-visibility: auto`.
- **Newer React APIs to use:**
  - `startTransition` and `useDeferredValue` for updates that are not urgent. In React 19.3, transitions no longer block each other.
  - `<Activity>` to keep hidden UI alive without rendering it.
  - `<ViewTransition>`, stable in 19.3, for animated changes.
  - `useEffectEvent` instead of dependency-array workarounds.
  - `useOptimistic` and `useActionState` for instant feedback.
- **Effects.** No effect for derived data, every subscription cleaned up, and no fetching in an effect when the server could do it.

## Bundle and loading

- **Code.**
  - Split out heavy client code that is rarely used, with `next/dynamic` or `import()` on interaction.
  - Avoid importing large libraries through barrel files (see `optimizePackageImports`).
  - Remove duplicate package versions (`pnpm dedupe --check`).
  - Replace heavy libraries with platform APIs: `Intl`, `structuredClone`, `URL`, and `Temporal` where it is supported.
  - Drop polyfills for browsers you no longer support.
  - Defer third-party scripts, and question whether each one is worth its cost.
- **Images.**
  - Use the framework's image component, with correct `sizes`.
  - Serve AVIF or WebP.
  - Give images explicit dimensions.
  - Prioritize the LCP image with `fetchpriority="high"` or the framework's preload option, and lazy-load images below the fold.
  - Do not ship multi-megabyte PNGs in `public/`.
- **Fonts.** Self-host them (`next/font` or similar), subset them, use few weights or a variable font, and set `font-display: swap` or `optional`.
- **Navigation.**
  - Prefetch likely navigations.
  - The Speculation Rules API (Chromium) can prefetch or prerender in multi-page apps.
  - Avoid prefetch storms from long lists of links.
- **HTTP.**
  - Serve hashed assets with long-lived immutable caching, through a CDN.
  - Compress with Brotli, or zstd where it is supported.
- **Back/forward cache.** Avoid `unload` listeners, and do not send `Cache-Control: no-store` on pages that could be restored.

## Interaction (INP)

- **Break up long tasks** (over 50 ms):
  - yield with `scheduler.yield()` where it is supported; feature-detect it and fall back to `setTimeout`;
  - move heavy work to a Web Worker;
  - debounce input handlers;
  - render less on each keystroke.
- **Layout and handlers.** Avoid layout thrashing by reading layout first, then writing. Keep event handlers small, and keep synchronous storage access out of input handlers.
- **Beacons.** Use `fetchLater()` (Chromium) for beacons that must survive the page closing; feature-detect it.

## Data layer

- **Queries:**
  - N+1 queries: queries inside loops, or lazy ORM relations;
  - columns that are filtered, joined or sorted on without an index (check with `EXPLAIN`);
  - over-fetching with `SELECT *` or wide ORM includes;
  - queries with no limit or pagination;
  - counts done by full scans.
- **Transactions** that are missing, or wider than they need to be.
- **Connections.** Pool them on serverless platforms (use the pooler URL and set limits).
- **Caching.** Cache hot, read-mostly queries, with a clear invalidation rule.
- **Writes.** Batch them.

## Server and runtime

- Blocking work in the request path: synchronous file I/O, or CPU-heavy work on the event loop.
- In-memory caches with no bound (memory leaks).
- Large JSON serialization.
- Heavy top-level imports that slow cold starts.
- Whether each route belongs on the edge runtime or the Node runtime.
- Outbound calls without timeouts.

## Perceived performance

- **Immediate feedback.** Every interaction gets a visible response within about 100 ms.
- **Loading.**
  - skeletons that match the final layout;
  - optimistic updates that roll back on failure;
  - the previous content kept on screen during a transition, instead of a blank spinner.
- **Stability.** Scroll position is preserved, and late content causes no layout shift.
- **Offline.** If the app works offline, its caches are versioned and cleared correctly, so users never get stuck on stale assets.
