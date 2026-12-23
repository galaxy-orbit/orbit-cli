# Orbit Benchmark Results

Generated: 2026-12-23T09:04:19.688Z

Host: Intel(R) Core(TM) i5-1038NG7 CPU @ 2.00GHz (8 cores), 16GB RAM, darwin 25.6.0 x64

Runtimes: Bun 1.4.5, Node.js 26.9.0

Host load average (1m / 5m / 15m): start 7.50 / 6.17 / 5.89, end 5.06 / 5.77 / 5.79

Methodology: autocannon 9.0.0, 10 connections, pipelining 1, 3s per run, best of 2 runs after 1s warmup. All servers share the same SQLite schema, seed data (users 1-100), prepared statements and payloads; Orbit runs with security: false to match other frameworks (security headers are opt-in plugins elsewhere). Database scenarios use bun:sqlite / node:sqlite respectively; raw baselines use the same runtime-native SQLite binding. large-json returns a ~50KB (250-item) payload, large-body posts a ~16KB (200-item) payload, streaming sends 64KB in 8 chunks; the same payload generators are copied byte-for-byte into every server. Values are best-of-N after warmup; timestamps excluded from conformance. Host load average (1m/5m/15m) is recorded before and after each scenario.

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

All 20 target/scenario checks passed before measurement.

## Requests per second (higher is better)

Latencies are milliseconds. Req/sec is the best of N measured runs (warmup excluded); Spread = runsMax / runsMin across those runs; full per-run values and min/median/max are in the JSON.

### hello-world

| Target | Req/sec | % of best | avg | p50 | p90 | p99 | p99.9 | max | Throughput | Errors | non-2xx | Spread |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| **Raw Bun.serve (fetch)** | **42,939** | 100% | 0.01ms | 0.00ms | 0.00ms | 0.00ms | 1.00ms | 12.00ms | 6.1MB/s | 0 | 0 | 1.02× |
| Elysia | 42,096 | 98% | 0.01ms | 0.00ms | 0.00ms | 0.00ms | 1.00ms | 13.00ms | 5.9MB/s | 0 | 0 | 1.08× |
| Raw Bun.serve (routes) | 42,085 | 98% | 0.01ms | 0.00ms | 0.00ms | 0.00ms | 1.00ms | 12.00ms | 5.9MB/s | 0 | 0 | 1.11× |
| Hono | 41,904 | 98% | 0.01ms | 0.00ms | 0.00ms | 0.00ms | 1.00ms | 10.00ms | 5.4MB/s | 0 | 0 | 1.03× |
| Orbit | 38,715 | 90% | 0.02ms | 0.00ms | 0.00ms | 1.00ms | 1.00ms | 10.00ms | 4.9MB/s | 0 | 0 | 1.10× |
| Raw node:http | 31,365 | 73% | 0.04ms | 0.00ms | 0.00ms | 1.00ms | 5.00ms | 135.00ms | 5.4MB/s | 0 | 0 | 1.10× |
| Fastify | 31,059 | 72% | 0.02ms | 0.00ms | 0.00ms | 1.00ms | 1.00ms | 12.00ms | 5.8MB/s | 0 | 0 | 1.12× |
| NestJS Fastify | 26,477 | 62% | 0.03ms | 0.00ms | 0.00ms | 1.00ms | 1.00ms | 11.00ms | 5.0MB/s | 0 | 0 | 1.12× |
| Express | 16,243 | 38% | 0.15ms | 0.00ms | 1.00ms | 2.00ms | 3.00ms | 11.00ms | 4.0MB/s | 0 | 0 | 1.07× |
| NestJS Express | 15,336 | 36% | 0.14ms | 0.00ms | 1.00ms | 1.00ms | 5.00ms | 11.00ms | 3.8MB/s | 0 | 0 | 1.17× |

### large-body

| Target | Req/sec | % of best | avg | p50 | p90 | p99 | p99.9 | max | Throughput | Errors | non-2xx | Spread |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| **Raw Bun.serve (routes)** | **13,737** | 100% | 0.21ms | 0.00ms | 1.00ms | 2.00ms | 3.00ms | 11.00ms | 2.1MB/s | 0 | 0 | 1.00× |
| Raw Bun.serve (fetch) | 13,079 | 95% | 0.24ms | 0.00ms | 1.00ms | 2.00ms | 3.00ms | 13.00ms | 2.0MB/s | 0 | 0 | 1.20× |
| Orbit | 12,740 | 93% | 0.26ms | 0.00ms | 1.00ms | 2.00ms | 6.00ms | 16.00ms | 1.8MB/s | 0 | 0 | 1.17× |
| Elysia | 12,740 | 93% | 0.26ms | 0.00ms | 1.00ms | 2.00ms | 4.00ms | 13.00ms | 1.9MB/s | 0 | 0 | 1.02× |
| Hono | 12,593 | 92% | 0.28ms | 0.00ms | 1.00ms | 2.00ms | 3.00ms | 13.00ms | 1.7MB/s | 0 | 0 | 1.12× |
| Raw node:http | 7,921 | 58% | 0.64ms | 1.00ms | 1.00ms | 3.00ms | 7.00ms | 11.00ms | 1.5MB/s | 0 | 0 | 1.04× |
| Fastify | 6,853 | 50% | 0.91ms | 1.00ms | 2.00ms | 4.00ms | 5.00ms | 11.00ms | 1.4MB/s | 0 | 0 | 1.02× |
| NestJS Fastify | 5,653 | 41% | 1.40ms | 1.00ms | 2.00ms | 4.00ms | 7.00ms | 11.00ms | 1.1MB/s | 0 | 0 | 1.04× |
| Express | 5,489 | 40% | 1.43ms | 1.00ms | 3.00ms | 5.00ms | 7.00ms | 11.00ms | 1.4MB/s | 0 | 0 | 1.19× |
| NestJS Express | 5,010 | 36% | 1.56ms | 1.00ms | 3.00ms | 7.00ms | 13.00ms | 16.00ms | 1.3MB/s | 0 | 0 | 1.53× |

## Concurrency and pipelining sweep results

Each point uses the same URL/payload as the scenario and its own warmup + best-of-N runs. Requests/sec (higher is better) and p99.9 latency (lower is better); bold = best for that row; full data in the JSON `sweep[].results`.

### hello-world — connections sweep (pipelining 1)

Requests/sec:

| Connections | Orbit | Elysia | Hono | Fastify | Express | NestJS Express | NestJS Fastify | Raw Bun.serve (fetch) | Raw Bun.serve (routes) | Raw node:http |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 10 | **45,093** | 42,939 | 41,765 | 34,253 | 17,016 | 18,583 | 26,488 | 42,736 | 42,288 | 34,811 |
| 50 | **43,205** | 40,357 | 40,997 | 33,864 | 15,951 | 14,231 | 25,768 | 40,560 | 39,216 | 27,608 |

Latency p99.9 (ms):

| Connections | Orbit | Elysia | Hono | Fastify | Express | NestJS Express | NestJS Fastify | Raw Bun.serve (fetch) | Raw Bun.serve (routes) | Raw node:http |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 10 | **1.00ms** | **1.00ms** | **1.00ms** | **1.00ms** | 2.00ms | 5.00ms | **1.00ms** | **1.00ms** | **1.00ms** | **1.00ms** |
| 50 | 9.00ms | 8.00ms | 30.00ms | **5.00ms** | 18.00ms | 16.00ms | 17.00ms | **5.00ms** | **5.00ms** | 7.00ms |

### large-body — connections sweep (pipelining 1)

Requests/sec:

| Connections | Orbit | Elysia | Hono | Fastify | Express | NestJS Express | NestJS Fastify | Raw Bun.serve (fetch) | Raw Bun.serve (routes) | Raw node:http |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 10 | 12,548 | **13,801** | 11,508 | 6,922 | 4,754 | 5,054 | 6,207 | 13,343 | 13,663 | 7,367 |
| 50 | 13,215 | 11,481 | 11,705 | 7,467 | 5,489 | 4,911 | 5,378 | 12,887 | **13,503** | 7,438 |

Latency p99.9 (ms):

| Connections | Orbit | Elysia | Hono | Fastify | Express | NestJS Express | NestJS Fastify | Raw Bun.serve (fetch) | Raw Bun.serve (routes) | Raw node:http |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 10 | 8.00ms | 3.00ms | 4.00ms | 9.00ms | 8.00ms | 8.00ms | 13.00ms | **2.00ms** | **2.00ms** | 5.00ms |
| 50 | **22.00ms** | 26.00ms | 24.00ms | 23.00ms | 24.00ms | 25.00ms | 25.00ms | 25.00ms | **22.00ms** | 24.00ms |

### hello-world — pipelining sweep (connections 10)

Requests/sec:

| Pipelining | Orbit | Elysia | Hono | Fastify | Express | NestJS Express | NestJS Fastify | Raw Bun.serve (fetch) | Raw Bun.serve (routes) | Raw node:http |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 | 41,840 | 42,224 | 41,435 | 34,237 | 16,911 | 14,268 | 26,189 | **42,949** | 38,352 | 32,736 |
| 10 | 74,165 | 79,883 | 75,744 | 58,747 | 25,416 | 23,096 | 43,045 | **86,901** | 73,803 | 53,221 |

Latency p99.9 (ms):

| Pipelining | Orbit | Elysia | Hono | Fastify | Express | NestJS Express | NestJS Fastify | Raw Bun.serve (fetch) | Raw Bun.serve (routes) | Raw node:http |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 | **1.00ms** | **1.00ms** | **1.00ms** | **1.00ms** | 2.00ms | 3.00ms | **1.00ms** | **1.00ms** | **1.00ms** | **1.00ms** |
| 10 | 7.00ms | 7.00ms | **6.00ms** | 7.00ms | 14.00ms | 13.00ms | 9.00ms | 38.00ms | **6.00ms** | 8.00ms |

### large-body — pipelining sweep (connections 10)

Requests/sec:

| Pipelining | Orbit | Elysia | Hono | Fastify | Express | NestJS Express | NestJS Fastify | Raw Bun.serve (fetch) | Raw Bun.serve (routes) | Raw node:http |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 | 11,967 | 12,943 | 11,457 | 6,797 | 5,646 | 5,171 | 5,362 | **14,089** | 12,191 | 7,677 |
| 10 | 12,900 | 13,449 | 13,209 | 6,842 | 6,007 | 5,331 | 5,737 | **14,025** | 12,935 | 7,755 |

Latency p99.9 (ms):

| Pipelining | Orbit | Elysia | Hono | Fastify | Express | NestJS Express | NestJS Fastify | Raw Bun.serve (fetch) | Raw Bun.serve (routes) | Raw node:http |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 | **3.00ms** | **3.00ms** | **3.00ms** | 5.00ms | 15.00ms | 8.00ms | 8.00ms | **3.00ms** | **3.00ms** | 4.00ms |
| 10 | 16.00ms | 16.00ms | 16.00ms | 191.00ms | 210.00ms | 228.00ms | 216.00ms | 17.00ms | **15.00ms** | 188.00ms |

## Cold start and memory

| Target | Cold start | RSS idle | RSS loaded |
|---|---:|---:|---:|
| Raw Bun.serve (routes) | 103ms | 12.9MB | 45.5MB |
| Raw Bun.serve (fetch) | 105ms | 12.9MB | 42.1MB |
| Orbit | 106ms | 21.3MB | 53.9MB |
| Hono | 109ms | 21.1MB | 53.6MB |
| Elysia | 209ms | 29.5MB | 54.2MB |
| Raw node:http | 213ms | 53.1MB | 162.3MB |
| Express | 313ms | 58.6MB | 165.6MB |
| Fastify | 517ms | 67.8MB | 148.0MB |
| NestJS Fastify | 818ms | 97.2MB | 180.8MB |
| NestJS Express | 923ms | 93.3MB | 175.2MB |

> All servers share the same SQLite schema, seed data (users 1-100), prepared statements and payloads; Orbit runs with security: false to match other frameworks (security headers are opt-in plugins elsewhere). Database scenarios use bun:sqlite / node:sqlite respectively; raw baselines use the same runtime-native SQLite binding. large-json returns a ~50KB (250-item) payload, large-body posts a ~16KB (200-item) payload, streaming sends 64KB in 8 chunks; the same payload generators are copied byte-for-byte into every server. Values are best-of-N after warmup; timestamps excluded from conformance. Host load average (1m/5m/15m) is recorded before and after each scenario.
