# Orbit Benchmark Results

Generated: 2026-12-23T09:18:14.661Z

Host: Intel(R) Core(TM) i5-1038NG7 CPU @ 2.00GHz (8 cores), 16GB RAM, darwin 25.6.0 x64

Runtimes: Bun 1.4.5, Node.js 26.9.0

Host load average (1m / 5m / 15m): start 5.06 / 5.77 / 5.79, end 6.50 / 6.09 / 5.91

Methodology: autocannon 9.0.0, 10 connections, pipelining 1, 6s per run, best of 3 runs after 2s warmup. All servers share the same SQLite schema, seed data (users 1-100), prepared statements and payloads; Orbit runs with security: false to match other frameworks (security headers are opt-in plugins elsewhere). Database scenarios use bun:sqlite / node:sqlite respectively; raw baselines use the same runtime-native SQLite binding. large-json returns a ~50KB (250-item) payload, large-body posts a ~16KB (200-item) payload, streaming sends 64KB in 8 chunks; the same payload generators are copied byte-for-byte into every server. Values are best-of-N after warmup; timestamps excluded from conformance. Host load average (1m/5m/15m) is recorded before and after each scenario.

## Targets

| Target | Runtime | Stack | Group |
|---|---|---|---|
| Orbit | bun | orbit-core 0.4.0 + orbit-common 0.3.0 | framework |
| Elysia | bun | elysia 1.4.34 | framework |
| Hono | bun | hono 4.13.28 | framework |
| Fastify | node | fastify 5.12.10 | framework |
| Express | node | express 5.3.0 | framework |
| NestJS Express | node | nestjs 12.7.6 + express 5.3.0 | framework |
| NestJS Fastify | node | nestjs 12.7.6 + fastify 5.12.10 | framework |
| Raw Bun.serve (fetch) | bun | Bun.serve fetch handler | baseline |
| Raw Bun.serve (routes) | bun | Bun.serve routes table | baseline |
| Raw node:http | node | node:http + node:sqlite | baseline |

## Conformance

All 10 target/scenario checks passed before measurement.

## Requests per second (higher is better)

Latencies are milliseconds. Req/sec is the best of N measured runs (warmup excluded); Spread = runsMax / runsMin across those runs; full per-run values and min/median/max are in the JSON.

### streaming

| Target | Req/sec | % of best | avg | p50 | p90 | p99 | p99.9 | max | Throughput | Errors | non-2xx | Spread |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| **Raw node:http** | **10,352** | 100% | 0.40ms | 0.00ms | 1.00ms | 2.00ms | 5.00ms | 53.00ms | 648.9MB/s | 0 | 0 | 1.08× |
| Express | 10,351 | 100% | 0.40ms | 0.00ms | 1.00ms | 2.00ms | 4.00ms | 12.00ms | 649.0MB/s | 0 | 0 | 1.05× |
| Elysia | 10,188 | 98% | 0.36ms | 0.00ms | 1.00ms | 2.00ms | 8.00ms | 14.00ms | 638.6MB/s | 0 | 0 | 1.11× |
| Raw Bun.serve (routes) | 9,403 | 91% | 0.47ms | 0.00ms | 1.00ms | 2.00ms | 3.00ms | 12.00ms | 589.5MB/s | 0 | 0 | 1.07× |
| Orbit | 9,339 | 90% | 0.48ms | 0.00ms | 1.00ms | 3.00ms | 6.00ms | 80.00ms | 585.4MB/s | 0 | 0 | 1.03× |
| Hono | 9,171 | 89% | 0.49ms | 0.00ms | 1.00ms | 3.00ms | 5.00ms | 67.00ms | 574.7MB/s | 0 | 0 | 1.03× |
| Raw Bun.serve (fetch) | 9,004 | 87% | 0.52ms | 0.00ms | 1.00ms | 3.00ms | 4.00ms | 13.00ms | 564.3MB/s | 0 | 0 | 1.12× |
| Fastify | 8,658 | 84% | 0.62ms | 0.00ms | 1.00ms | 4.00ms | 12.00ms | 92.00ms | 542.6MB/s | 0 | 0 | 1.10× |
| NestJS Express | 8,315 | 80% | 0.63ms | 0.00ms | 2.00ms | 4.00ms | 6.00ms | 9.00ms | 521.2MB/s | 0 | 0 | 1.21× |
| NestJS Fastify | 8,075 | 78% | 0.66ms | 0.00ms | 2.00ms | 5.00ms | 8.00ms | 17.00ms | 506.0MB/s | 0 | 0 | 1.06× |

## Cold start and memory

| Target | Cold start | RSS idle | RSS loaded |
|---|---:|---:|---:|
| Raw Bun.serve (fetch) | 103ms | 13.0MB | 35.7MB |
| Raw Bun.serve (routes) | 104ms | 13.0MB | 37.0MB |
| Orbit | 106ms | 21.2MB | 49.7MB |
| Hono | 108ms | 22.1MB | 40.0MB |
| Elysia | 110ms | 28.4MB | 45.7MB |
| Raw node:http | 210ms | 53.1MB | 75.4MB |
| Fastify | 313ms | 67.4MB | 169.1MB |
| Express | 314ms | 59.1MB | 76.0MB |
| NestJS Fastify | 819ms | 98.4MB | 219.9MB |
| NestJS Express | 849ms | 93.4MB | 202.3MB |

> All servers share the same SQLite schema, seed data (users 1-100), prepared statements and payloads; Orbit runs with security: false to match other frameworks (security headers are opt-in plugins elsewhere). Database scenarios use bun:sqlite / node:sqlite respectively; raw baselines use the same runtime-native SQLite binding. large-json returns a ~50KB (250-item) payload, large-body posts a ~16KB (200-item) payload, streaming sends 64KB in 8 chunks; the same payload generators are copied byte-for-byte into every server. Values are best-of-N after warmup; timestamps excluded from conformance. Host load average (1m/5m/15m) is recorded before and after each scenario.
