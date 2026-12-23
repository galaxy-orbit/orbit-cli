# Orbit Benchmark Results

Generated: 2026-12-23T09:22:23.620Z

Host: Intel(R) Core(TM) i5-1038NG7 CPU @ 2.00GHz (8 cores), 16GB RAM, darwin 25.6.0 x64

Runtimes: Bun 1.4.5, Node.js 26.9.0

Host load average (1m / 5m / 15m): start 5.43 / 5.87 / 5.84, end 5.77 / 6.01 / 5.91

Methodology: autocannon 9.0.0, 10 connections, pipelining 1, 6s per run, best of 2 runs after 1s warmup. All servers share the same SQLite schema, seed data (users 1-100), prepared statements and payloads; Orbit runs with security: false to match other frameworks (security headers are opt-in plugins elsewhere). Database scenarios use bun:sqlite / node:sqlite respectively; raw baselines use the same runtime-native SQLite binding. large-json returns a ~50KB (250-item) payload, large-body posts a ~16KB (200-item) payload, streaming sends 64KB in 8 chunks; the same payload generators are copied byte-for-byte into every server. Values are best-of-N after warmup; timestamps excluded from conformance. Host load average (1m/5m/15m) is recorded before and after each scenario.

## Targets

| Target | Runtime | Stack | Group |
|---|---|---|---|
| Orbit | bun | orbit-core 0.4.1 + orbit-common 0.3.0 | framework |

## Conformance

All 9 target/scenario checks passed before measurement.

## Requests per second (higher is better)

Latencies are milliseconds. Req/sec is the best of N measured runs (warmup excluded); Spread = runsMax / runsMin across those runs; full per-run values and min/median/max are in the JSON.

### hello-world

| Target | Req/sec | % of best | avg | p50 | p90 | p99 | p99.9 | max | Throughput | Errors | non-2xx | Spread |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| **Orbit** | **39,740** | 100% | 0.02ms | 0.00ms | 0.00ms | 0.00ms | 1.00ms | 126.00ms | 5.1MB/s | 0 | 0 | 1.02× |

### json-serialization

| Target | Req/sec | % of best | avg | p50 | p90 | p99 | p99.9 | max | Throughput | Errors | non-2xx | Spread |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| **Orbit** | **42,731** | 100% | 0.01ms | 0.00ms | 0.00ms | 0.00ms | 1.00ms | 11.00ms | 18.5MB/s | 0 | 0 | 1.04× |

### path-params

| Target | Req/sec | % of best | avg | p50 | p90 | p99 | p99.9 | max | Throughput | Errors | non-2xx | Spread |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| **Orbit** | **44,773** | 100% | 0.01ms | 0.00ms | 0.00ms | 0.00ms | 1.00ms | 8.00ms | 5.9MB/s | 0 | 0 | 1.06× |

### query-params

| Target | Req/sec | % of best | avg | p50 | p90 | p99 | p99.9 | max | Throughput | Errors | non-2xx | Spread |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| **Orbit** | **43,765** | 100% | 0.01ms | 0.00ms | 0.00ms | 0.00ms | 1.00ms | 10.00ms | 5.8MB/s | 0 | 0 | 1.49× |

### body-parsing

| Target | Req/sec | % of best | avg | p50 | p90 | p99 | p99.9 | max | Throughput | Errors | non-2xx | Spread |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| **Orbit** | **24,560** | 100% | 0.08ms | 0.00ms | 0.00ms | 1.00ms | 5.00ms | 125.00ms | 4.3MB/s | 0 | 0 | 1.27× |

### db-list

| Target | Req/sec | % of best | avg | p50 | p90 | p99 | p99.9 | max | Throughput | Errors | non-2xx | Spread |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| **Orbit** | **15,601** | 100% | 0.17ms | 0.00ms | 1.00ms | 2.00ms | 3.00ms | 13.00ms | 49.6MB/s | 0 | 0 | 1.01× |

### large-json

| Target | Req/sec | % of best | avg | p50 | p90 | p99 | p99.9 | max | Throughput | Errors | non-2xx | Spread |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| **Orbit** | **3,683** | 100% | 2.21ms | 2.00ms | 4.00ms | 9.00ms | 19.00ms | 69.00ms | 179.7MB/s | 0 | 0 | 1.02× |

### large-body

| Target | Req/sec | % of best | avg | p50 | p90 | p99 | p99.9 | max | Throughput | Errors | non-2xx | Spread |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| **Orbit** | **10,161** | 100% | 0.44ms | 0.00ms | 1.00ms | 3.00ms | 6.00ms | 13.00ms | 1.4MB/s | 0 | 0 | 1.02× |

### streaming

| Target | Req/sec | % of best | avg | p50 | p90 | p99 | p99.9 | max | Throughput | Errors | non-2xx | Spread |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| **Orbit** | **7,782** | 100% | 0.74ms | 1.00ms | 2.00ms | 4.00ms | 10.00ms | 17.00ms | 487.8MB/s | 0 | 0 | 1.07× |

## Cold start and memory

| Target | Cold start | RSS idle | RSS loaded |
|---|---:|---:|---:|
| Orbit | 107ms | 21.2MB | 65.6MB |

> All servers share the same SQLite schema, seed data (users 1-100), prepared statements and payloads; Orbit runs with security: false to match other frameworks (security headers are opt-in plugins elsewhere). Database scenarios use bun:sqlite / node:sqlite respectively; raw baselines use the same runtime-native SQLite binding. large-json returns a ~50KB (250-item) payload, large-body posts a ~16KB (200-item) payload, streaming sends 64KB in 8 chunks; the same payload generators are copied byte-for-byte into every server. Values are best-of-N after warmup; timestamps excluded from conformance. Host load average (1m/5m/15m) is recorded before and after each scenario.
