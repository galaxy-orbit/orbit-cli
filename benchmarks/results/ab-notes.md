# Optimization A/B notes (workspace build, 10 targets x 11 scenarios)

Working notes for the pre-opt vs post-opt comparison — **not** the public results
tables (those live in README.md / results/README.md only after the canonical run).
All runs: `packages/benchmarks` workspace copy, autocannon 9.0.0, 10 connections,
pipelining 1, 2s x best-of-2 (1s warmup), 110/110 conformance, 0 errors/timeouts/non-2xx.
Host load is recorded per scenario (`results[].loadAvg`) and is noisy (load 1m 4.5–30
during these runs); compare **within-run** Orbit / best-competitor ratios, not raw req/s.

## Runs

| Label | File (packages/benchmarks/results/) | Orbit dist | Framework deps | Load 1m start→end (avg) |
|---|---|---|---|---|
| preopt-11b | `benchmark-2026-12-23T06-58-48-496Z-preopt-11b.json` | old (core sha def7868c, common sha d9ff4d43) | old (elysia 1.4.30, hono 4.13.8, fastify 5.12.5, express 5.2.1, Nest 12.0.4, autocannon 7.15.0) | 7.01→7.37 (avg 8.1) |
| preopt-11c | `benchmark-2026-12-23T07-13-35-907Z-preopt-11c.json` | **old** (same dist as 11b) | **new** (elysia 1.4.34, hono 4.13.28, fastify 5.12.10, express 5.3.0, Nest 12.7.6, autocannon 9.0.0) | 6.52→10.44 (avg 10.2, max 18.0) |
| phase1-11 | `benchmark-2026-12-23T07-25-42-172Z-phase1-11.json` | **Phase-1** (core sha c37de57f, common sha eaee71a9; features only, no Phase-2 perf) | new (same as 11c) | 9.16→13.41 (avg 8.2, max 29.9) |
| phase2-11 | pending (core2 Phase-2 perf build) | — | new | — |

`preopt-11c` is the correct baseline for the Phase-1 / Phase-2 comparison (identical
framework deps; only core/common dist changes). `preopt-11b` is kept as the "before"
snapshot under the old dependency set.

## Within-run ratios vs best competitor (Orbit / best competitor; higher is better)

| Scenario | preopt-11b (old deps) | preopt-11c (new deps, old dist) | phase1-11 | phase1 vs 11c |
|---|---:|---:|---:|---:|
| hello-world | 0.80× raw fetch | 0.70× Hono | 0.88× raw fetch | +26.6% |
| json-serialization | 0.86× Elysia | 0.78× raw fetch | 0.75× raw fetch | −3.6% |
| path-params | 0.81× Elysia | 0.62× raw fetch | 0.84× raw routes | +35.4% |
| query-params | 0.67× Elysia | 0.57× raw fetch | 0.65× raw fetch | +12.4% |
| body-parsing | 0.64× Elysia | 0.47× raw fetch | 0.69× raw fetch | +45.8% |
| db-sqlite | 0.69× Elysia | 0.73× raw fetch | 0.72× raw routes | −2.2% |
| db-list | 0.81× Elysia | 0.47× raw fetch | 0.70× raw fetch | +48.5% |
| db-insert | 0.67× raw fetch | 0.62× raw fetch | 0.50× raw routes | −19.3% |
| large-json | 0.81× raw fetch | 0.78× raw fetch | 0.86× Hono | +9.8% |
| large-body | 0.83× Hono | 0.68× Hono | 0.80× Hono | +18.0% |
| streaming | 1.06× NestJS Express | 0.62× raw node:http | 0.88× Express | +41.3% |
| **Geo mean ratio change** | — | — | — | **+17.4%** |

Orbit req/s (same runs; noisy host — use ratios above):

| Scenario | 11b | 11c | phase1 |
|---|---:|---:|---:|
| hello-world | 37,124 | 20,584 | 35,404 |
| json-serialization | 41,488 | 24,900 | 28,952 |
| path-params | 37,760 | 23,968 | 31,644 |
| query-params | 28,556 | 20,784 | 26,104 |
| body-parsing | 26,200 | 17,130 | 26,208 |
| db-sqlite | 31,956 | 24,936 | 29,104 |
| db-list | 20,608 | 10,956 | 16,568 |
| db-insert | 23,000 | 17,552 | 17,656 |
| large-json | 4,044 | 2,783 | 3,814 |
| large-body | 9,908 | 6,260 | 8,720 |
| streaming | 9,652 | 6,386 | 7,668 |

## Reading the phase1-vs-preopt deltas

- Host load during 11c and phase1 was very different (11c avg 10.2, phase1 avg 8.2, with
  spikes to 18/30); raw req/s deltas are dominated by host noise (e.g. Express dropped
  from 4,816→16,120 while load fell). **Within-run ratio** is the comparable signal:
  geo mean **+17.4%** for phase1 vs preopt-11c.
- But per-target ratio changes are inconsistent in sign (vs Raw node:http +135%, vs
  Fastify −28%, vs Express −41%), because those targets' own req/s varied wildly with
  host noise during each run (e.g. Raw node:http 16,206 in phase1 vs 28,184 in 11c at
  similar Orbit load). Treat the phase1 delta as "no measurable regression; direction
  suggests improvement", not as a precise factor.
- Clean comparison requires: (a) same host-load tier, (b) best-of-3+ x 4–6s, (c) a
  quiet window. The final canonical run will be best-of-3 x 4–6s and, ideally, host
  load < ~4.

## Final canonical run protocol (draft; pending lead)

1. Lead publishes new `@galaxy-stack/orbit-core` + `@galaxy-stack/orbit-common` (and any
   other changed packages) to npm; lead confirms exact versions + a quiet window.
2. Bump `orbit-cli/benchmarks/package.json` Orbit deps to those versions
   (`@galaxy-stack/orbit-core ^X.Y.Z`, `@galaxy-stack/orbit-common ^A.B.C`); `bun install`
   in `orbit-cli/benchmarks`; verify `bun audit` = 0 and conformance 110/110.
3. Canonical run from `orbit-cli/benchmarks`:
   - Full suite: 10 targets x 11 scenarios, `--connections=10 --duration=6 --runs=3 --warmup=2`
     (or 4s x best-of-3 if time is tight), `--label=final`.
   - Connections sweep on hello-world + large-body: `--connections-sweep=10,50`
     (same run, or a second `--label=final-sweep` run with `--sweep-scenarios=hello-world,large-body`
     + `--pipelining-sweep=1,10` + `--sweep-duration=3 --sweep-runs=2 --sweep-warmup=1`).
   - Streaming recheck: `--scenario=streaming --duration=6 --runs=3 --label=final-stream-recheck`
     to confirm streaming stability (spread) independently; keep both files.
   - Optional Orbit-only recheck right after the full run (like the 2026-12-18 recheck)
     to estimate host noise.
4. Verify: 110/110 conformance, 0 errors/timeouts/non-2xx; record host load start/end and
   per-scenario load; compare within-run Orbit/best-competitor; `scripts/summarize.mjs`.
5. Sync final runner/servers/compiled/README to `packages/benchmarks` (`bash scripts/sync-benchmarks.sh`
   + copy `scripts/`), run conformance 110/110 in workspace, and optionally a workspace
   baseline with the same published versions (workspace deps use `workspace:*`, so the
   canonical numbers come from `orbit-cli/benchmarks`).
6. Update `orbit-cli/benchmarks/README.md` results section + `results/README.md` + send
   exact filenames/flags/versions/load/ratios to lead + docs-dev.

## What changed (from core2, for README 'optimizations' section)

### Phase-1 (dist core c37de57f / common eaee71a9; feature wiring + small fast paths)

- Pipeline fast path: skip ExecutionContext construction when there are no guards /
  interceptors / filters / pipes (global or local).
- Lazy query/body/header parsing + synchronous param fast path; param metadata cached
  per controller+method.
- Static-route index + prefixed/indexed global routing.
- Host matcher only evaluated when a host-restricted route exists.
- Response fast paths preserved.

### Phase-2 (dist pending, ETA ~14:55; hot path)

- Skip ALS request scope + REQUEST binding when no provider is REQUEST/TRANSIENT-scoped.
- Cache HTTP metadata (@HttpCode/@Header/@Redirect/@Render) per handler; skip 4
  Reflect.getMetadata calls when unused.
- Lazy OrbitResponse (only when @Res() or enhancers present) with lazy Headers map.
- Gate telemetry Date.now / object / emit behind a listener check.
- Avoid per-request closures / extra awaits in RequestHandler.handle.
- Faster query-string parser.
- Shared immutable Headers for JSON responses (or Response.json where faster for big
  payloads — measured during implementation).
- Fewer awaits / microtasks in dispatch.

### Phase-2 run plan

- After core2 rebuild + hashes: confirm hashes, run full 10 targets x 11 scenarios
  (DURATION=2 RUNS=2 WARMUP=1 LABEL=phase2-11, ~12 min), verify conformance 110/110
  and hashes unchanged after run; compare vs preopt-11c and phase1-11 with
  scripts/compare.mjs; record file + ratios here and in README.
## Phase-2 snapshot (2026-12-23 08:10Z) + quiet Orbit-only recheck

| Run | File | Orbit dist | Flags | Host load 1m |
|---|---|---|---|---|
| phase1-11b | `benchmark-2026-12-23T07-58-19-527Z-phase1-11b.json` | Phase-1 core `c37de57f` / common `eaee71a9` | 2s x best-of-2 | 2.51→7.27; Orbit scenarios 2.5–4.4 (avg 3.3) |
| phase2-11 | `benchmark-2026-12-23T08-10-15-896Z-phase2-11.json` | Phase-2 core `4f7fab74` (pre-patch) / common `eaee71a9` | 2s x best-of-2 | 6.94→3.75; Orbit scenarios 6.9–11.3 (avg 10.0) |
| phase2-orbit-quiet | `benchmark-2026-12-23T08-12-08-746Z-phase2-orbit-quiet.json` | Phase-2 core `4b675cde` (patched) / common `eaee71a9` | Orbit only, 2s x best-of-2 | 3.74→6.06; Orbit scenarios 3.7–6.0 |

Post-publish review patch: `4f7fab74` → `4b675cde` (2026-12-23 15:08 +07) fixes an
edge regression from the ALS skip when a REQUEST-scoped enhancer class is attached
via decorator but not registered in module providers. The benchmark app has zero
enhancers and no inline pipes, so the hot path is identical (core2 verified 2.5–3.1us/req
unchanged); `phase2-11` is recorded as `4f7fab74` and the canonical run uses `4b675cde`
(published 0.4.0).

### Why the phase2-11 vs phase1-11b run ratios are NOT usable

- `phase1-11b` Orbit scenarios ran at load 2.5–4.4; `phase2-11` Orbit scenarios ran at
  load 6.9–11.3. Orbit runs first in each scenario, so it absorbs the load spike while
  the competitors run afterwards as load falls — the within-run ratio is biased against
  Orbit precisely by run order. `compare.mjs` yields geo-mean ratio change −27.7% for
  phase2 vs phase1-11b, but absolute Orbit req/s is mixed (json 18,536@7.5–11 vs
  28,952@8.6; db-insert 15,966@10.6 vs 17,656@7.5; large-json 4,215@10.1 vs
  3,814@7.8; streaming 7,064@9.8 vs 7,668@9.2). **Do not publish phase1→phase2 run
  ratio deltas as regression.**
- The quiet Orbit-only recheck (`phase2-orbit-quiet`, load 3.7–6.0) is also lower than
  `phase1-11b` on hello/json/path (22,720 vs 47,360; 23,136 vs 43,504; 27,096 vs
  46,528) while db-insert/large-json are higher (15,902 vs 10,944; 2,963 vs 2,810).
  Host load had other agents' work in it (2.5→3.7 even at start; 5m avg 5.7–6.5), and
  Orbit-only has no within-run competitor to normalise against, so it is not decisive
  either. Treat as noise-dominated.

### Load-independent evidence (core2 in-process A/B, same process, interleaved, 5 rounds)

Old sequence reconstructed exactly; per-request dispatch cost (µs/req):

| Scenario | Phase-1 | Phase-2 | Δ |
|---|---:|---:|---:|
| hello-world | 7.50 | 4.52 | −40% |
| path-params | 9.42 | 5.39 | −43% |
| query-params | 16.11 | 7.78 | −52% |
| body-parsing | 9.73 | 7.09 | −27% |
| db-insert | 13.35 | 10.97 | −18% |
| db-list | 28.88 | 30.32 | noise |

Component A/B: ALS skip −67%, cached singleton controller read −52%, lazy OrbitResponse
−72%, HTTP metadata cache −89%, query parser −58%, shared JSON Headers −34%, telemetry
gate −64%. Total gate overhead without listeners: 0.054µs/req.

**Conclusion for README:** the load-independent in-process A/B supports the Phase-2
hot-path improvement claim; the end-to-end workspace runs are too noisy to attribute
a factor. The canonical run (published packages, 4–6s x best-of-3, quiet window) is the
clean end-to-end comparison for the README results tables.
## Published packages used by the canonical run (npm, not workspace)

- `@galaxy-stack/orbit-core@0.4.0` — published 2026-12-23T08:13:21Z; registry integrity `sha512-64K60Wt4x08SHH9fbgjx8xy3ORHD+tuximRuvRvq4g6VYWDOxQzxqRtKHUNj8CRfVIrwENlBWLxXXELs2jqtSw==`; provenance `https://slsa.dev/provenance/v1`; tarball `dist/index.js` sha256 `d2cd7376215593478e1dae013365ae866fc556234f7d98103488cd44aa62a638`.
- `@galaxy-stack/orbit-common@0.3.0` — published 2026-12-23T08:07:42Z; registry integrity `sha512-f8Ej7xauNrrxvsEP7yJAzbGRk2LO7/LnO0pEVPEhafravNXlQKoE8aHUzC8RddD/AA++8kAbJXnn4+Tlbz1Rcw==`; provenance present; tarball `dist/index.js` sha256 `97c8f7d7ba675a2e02d6ee5fbc391b3143f52c8379f6d6bfeed6a613271c755d`.
- Verified in `orbit-cli/benchmarks/node_modules/@galaxy-stack/orbit-{core,common}/dist/index.js` before the canonical run (hashes match the published tarballs above).
- Note: published tarballs differ from the local workspace dist hashes (`4b675cde…`/`eaee71a9…`) because the standalone publish build externalizes orbit-common instead of inlining it; core2 verified published-vs-workspace handler A/B is the same (hello 4.57 vs 4.74µs, path 4.23 vs 4.22µs, query 6.00 vs 5.29µs) and 204 exports + d.ts identical.
- `packages/benchmarks` (workspace copy) uses `workspace:*` symlinks to local dist — used only for A/B snapshots, not for the canonical numbers.

## Runner robustness fix (2026-12-23 15:23 +07)

First canonical attempt aborted: during conformance NestJS Express got ephemeral port 56503 from `freePort()` (which listened on `127.0.0.1` only) and failed at bind with `EADDRINUSE` because Node's Express listens on `::`; the runner logged `FAILED to start NestJS Express` and continued (99/99 conformance, 9 targets). Fixed in `src/runner.ts`: `freePort()` now listens on all interfaces, and `startServer()` retries up to 3 fresh ports when a spawned target fails readiness (logging each retry). Re-verified `--conformance-only` 110/110; canonical relaunched 15:23:40.

## Canonical run — published packages, in progress / final

Run: `orbit-cli/benchmarks`, `DURATION=6 RUNS=3 WARMUP=2 LABEL=final` via `scripts/run-canonical.sh` (started 2026-12-23 15:23:40 +07, load 1m 5.94). Published `orbit-core@0.4.0` + `orbit-common@0.3.0` (npm, hashes above). 110/110 conformance before core suite. Results to be listed here once finished.
## Canonical run — DONE (2026-12-23 09:04Z–09:24Z; published 0.4.0/0.3.0)

All four files are in `orbit-cli/benchmarks/results/` (and synced to `packages/benchmarks/results/`):

| File | What | Targets × scenarios | Flags | Host load 1m | Conformance |
|---|---|---|---|---|---|
| `benchmark-2026-12-23T09-04-17-356Z-final.{json,md}` | canonical core | 10 × 11 | 10 conn, pipelining 1, 6s × best-of-3, warmup 2s | start 5.94→7.80 (Orbit scenarios 5.66–7.93, avg 6.41) | 110/110, 0 err |
| `benchmark-2026-12-23T09-18-12-362Z-final-sweep.{json,md}` | sweep | 10 × 2 (hello-world, large-body) × 4 groups | conn 10/50 + pipelining 1/10, 3s × best-of-2, warmup 1s | start 7.50→5.06 | 20/20, 0 err |
| `benchmark-2026-12-23T09-21-57-839Z-final-stream-recheck.{json,md}` | streaming recheck | 10 × 1 | 6s × best-of-3, warmup 2s | start 5.06→6.50 | 10/10, 0 err |
| `benchmark-2026-12-23T09-24-33-034Z-final-orbit-041.{json,md}` | 0.4.1 parity recheck (Orbit only) | 1 × 9 | 6s × best-of-2, warmup 1s | start 5.43→5.77 | 9/9, 0 err |

Orbit (0.4.0/0.3.0) canonical best-of-3 req/s: hello 38,459; json 38,181; path 36,481; query 35,343; body 29,795; db-sqlite 33,877; db-list 18,707; db-insert 23,616; large-json 3,918; large-body 10,204; streaming 8,844.
Within-run ranks: 3–6/10; wins/11 vs Elysia 3, Hono 10, Fastify 10, Express 10, NestJS Express 11, NestJS Fastify 10, Raw Bun fetch 2, Raw Bun routes 0, Raw node:http 7. Ratios vs best competitor: 0.47×–0.68× (all losses; raw Bun routes/fetch are far ahead in this run).
Sweep: Orbit best at hello-world connections 10 (45,093) and 50 (43,205); large-body connections 10 12,548 (Elysia 13,801, raw routes 13,663), connections 50 13,215 (raw routes 13,503); pipelining 10: Orbit hello 74,165 (raw fetch 86,901), large-body 12,900 (raw fetch 14,025).
0.4.1 recheck (Orbit only): hello 39,740; json 42,731; path 44,773; query 43,765; body 24,560; db-list 15,601; large-json 3,683; large-body 10,161; streaming 7,782 — same tier as 0.4.0 within host noise, no regression.

Caveats recorded in README + results/README: Orbit ran first in each scenario at load 5.66–7.93 while raw Bun baselines averaged 5.06/5.20, so Orbit-vs-raw ratios are partly confounded by run order/load; spread outliers path-params 1.61× and streaming 1.51×; streaming recheck separately 9,339 req/s at spread 1.03×.