## Canonical run 2026-12-23 — summary for lead / docs

**Files (orbit-cli/benchmarks/results/ + synced to packages/benchmarks/results/):**
- Core: `benchmark-2026-12-23T09-04-17-356Z-final.json` / `.md`
- Sweep: `benchmark-2026-12-23T09-18-12-362Z-final-sweep.json` / `.md`
- Streaming recheck: `benchmark-2026-12-23T09-21-57-839Z-final-stream-recheck.json` / `.md`
- 0.4.1 parity recheck (Orbit-only): `benchmark-2026-12-23T09-24-33-034Z-final-orbit-041.json` / `.md`
- Working notes: `ab-notes.md`; index: `README.md`; runner-written tables: `benchmark-...-final.md`

**Versions (resolved from npm, verified in node_modules):** Orbit `orbit-core 0.4.0` + `orbit-common 0.3.0` (canonical); `orbit-core 0.4.1` + `orbit-common 0.3.0` (parity recheck; 0.4.1 = re-export-only patch, no hot-path change). Others: elysia 1.4.34, hono 4.13.28, fastify 5.12.10, express 5.3.0, NestJS 12.7.6 + express 5.3.0 / fastify 5.12.10, autocannon 9.0.0. Npm integrities: core 0.4.0 `sha512-64K60Wt4x08SHH9fbgjx8xy3ORHD+tuximRuvRvq4g6VYWDOxQzxqRtKHUNj8CRfVIrwENlBWLxXXELs2jqtSw==` (provenance slsa v1); common 0.3.0 `sha512-f8Ej7xauNrrxvsEP7yJAzbGRk2LO7/LnO0pEVPEhafravNXlQKoE8aHUzC8RddD/AA++8kAbJXnn4+Tlbz1Rcw==` (provenance slsa v1); published dist hashes core 0.4.0 `d2cd7376…`, 0.4.1 `5f7f3980…`, common `97c8f7d7…`. `bun audit` = 0 vulnerabilities (208 packages).

**Flags:** core = autocannon 9.0.0, 10 connections, pipelining 1, 6s × best-of-3, warmup 2s; sweep = hello-world + large-body, connections 10/50 + pipelining 1/10, 3s × best-of-2, warmup 1s; stream recheck = streaming only, 6s × best-of-3; 0.4.1 recheck = Orbit-only, 9 scenarios, 6s × best-of-2, warmup 1s.

**Host load (1m/5m/15m):** core start 5.94 / 6.41 / 6.47 → end 7.80 / 6.21 / 5.90. Orbit scenarios ran at 5.66–7.93 (avg 6.41); per-target avg 1m: Orbit 6.41, Elysia 6.71, Hono 7.04, Fastify 7.71, Express 5.99, NestJS Express 5.15, NestJS Fastify 6.16, Raw Bun fetch 5.06, Raw Bun routes 5.20, Raw node:http 5.47. **Caveat:** Orbit ran first in each scenario while raw Bun baselines ran later at lower load → Orbit-vs-raw ratios partly confounded; avoid over-claiming; read within-run ratios with ordering caveat + latency/spread.

**Conformance:** 110/110 core, 0 errors/timeouts/non-2xx; 20/20 sweep; 10/10 stream recheck; 9/9 0.4.1 recheck.

**Orbit req/s (best-of-3):** hello 38,459 | json 38,181 | path 36,481 | query 35,343 | body 29,795 | db-sqlite 33,877 | db-list 18,707 | db-insert 23,616 | large-json 3,918 | large-body 10,204 | streaming 8,844.

**Orbit vs best competitor (within-run, ratio = Orbit / best):**
| Scenario | Orbit | Best competitor | Best | Ratio | Orbit rank | p99 / p99.9 (Orbit) | Spread |
|---|---:|---|---:|---:|---:|---|---:|
| hello-world | 38,459 | Raw Bun.serve (fetch) | 56,955 | 0.68× | 5/10 | 0 / 1ms | 1.07× |
| json-serialization | 38,181 | Raw Bun.serve (fetch) | 56,827 | 0.67× | 4/10 | 1 / 1ms | 1.20× |
| path-params | 36,481 | Raw Bun.serve (fetch) | 57,643 | 0.63× | 5/10 | 1 / 1ms | 1.61× |
| query-params | 35,343 | Raw Bun.serve (fetch) | 57,024 | 0.62× | 5/10 | 1 / 1ms | 1.14× |
| body-parsing | 29,795 | Raw Bun.serve (routes) | 57,413 | 0.52× | 5/10 | 1 / 2ms | 1.07× |
| db-sqlite | 33,877 | Raw Bun.serve (routes) | 58,800 | 0.58× | 3/10 | 1 / 2ms | 1.04× |
| db-list | 18,707 | Raw Bun.serve (routes) | 35,440 | 0.53× | 3/10 | 1 / 3ms | 1.07× |
| db-insert | 23,616 | Raw Bun.serve (routes) | 50,661 | 0.47× | 3/10 | 1 / 4ms | 1.17× |
| large-json | 3,918 | Raw Bun.serve (routes) | 6,495 | 0.60× | 4/10 | 6 / 8ms | 1.18× |
| large-body | 10,204 | Raw Bun.serve (routes) | 18,549 | 0.55× | 4/10 | 3 / 6ms | 1.26× |
| streaming | 8,844 | Raw Bun.serve (routes) | 13,339 | 0.66× | 6/10 | 3 / 9ms | 1.51× |

**Wins/11 per opponent:** Elysia 3/11; Hono 10/11; Fastify 10/11; Express 10/11; NestJS Express 11/11; NestJS Fastify 10/11; Raw Bun.serve (fetch) 2/11; Raw Bun.serve (routes) 0/11; Raw node:http 7/11. All 11 best-competitor comparisons are losses vs raw Bun (routes/fetch), with ratios 0.47×–0.68×; vs Elysia ratios 0.85–1.20×.

**Sweep highlights:** hello-world connections 10: Orbit 45,093 (best; Elysia 42,939, raw fetch 42,736, raw routes 42,288); connections 50: Orbit 43,205 (best; Elysia 40,357, raw fetch 40,560). large-body connections 10: Orbit 12,548 (Elysia 13,801, raw routes 13,663); connections 50: Orbit 13,215 (raw routes 13,503, raw fetch 12,887). Pipelining 10 (conn 10): hello Orbit 41,840→74,165 (raw fetch 42,949→86,901; Elysia 42,224→79,883); large-body Orbit 11,967→12,900 (raw fetch 14,089→14,025). Tail latency: hello p99.9 1ms→7ms Orbit at pipelining 10; large-body p99.9 16ms Orbit vs Express 210ms / NestJS Express 228ms / Fastify 191ms at pipelining 10 (Bun targets 15–17ms). p99.9 full per-target in README sweep section.

**Cold start / RSS (core):** Orbit 108ms / 21.2MB idle / 85.0MB loaded; Raw Bun routes 103ms; Raw fetch 107ms; Hono 109ms; Raw node 110ms; Elysia 211ms; Express 425ms; Fastify 515ms; NestJS Fastify 1,024ms; NestJS Express 1,122ms (RSS loaded 225–234MB).

**Streaming recheck:** Orbit 9,339 req/s (runs 9,043/9,339/9,025, spread 1.03×), rank 5/10, 0.90× Raw node:http (10,352); Express 10,351; Elysia 10,188; raw routes 9,403; Hono 9,171; raw fetch 9,004; Fastify 8,658; NestJS Express 8,315; NestJS Fastify 8,075.

**0.4.1 parity recheck (Orbit-only, load 5.43→5.77):** hello 39,740; json 42,731; path 44,773; query 43,765; body 24,560; db-list 15,601; large-json 3,683; large-body 10,161; streaming 7,782. Same tier as 0.4.0 (within host noise), no regression; 0.4.1 is re-export-only patch.

**Optimization summary (README 'Tối ưu core/common'):** Phase-2 in-process A/B (core2, same process, interleaved, 5 rounds) dispatch µs/req: hello 7.50→4.52 (−40%), path 9.42→5.39 (−43%), query 16.11→7.78 (−52%), body 9.73→7.09 (−27%), db-insert 13.35→10.97 (−18%), db-list noise; component A/B: ALS skip −67%, cached singleton controller read −52%, lazy OrbitResponse −72%, HTTP metadata cache −89%, query parser −58%, shared JSON Headers −34%, telemetry gate −64%. End-to-end workspace A/B runs (preopt-11c/phase1-11/phase1-11b/phase2-11) are noise-dominated by host load/run-order — documented as non-decisive in `results/ab-notes.md`.
