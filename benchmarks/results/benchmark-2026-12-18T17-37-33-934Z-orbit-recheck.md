# Orbit Benchmark Results

Generated: 2026-12-18T17:35:37.665Z

Host: Intel(R) Core(TM) i5-1038NG7 CPU @ 2.00GHz (8 cores), 16GB RAM, darwin 25.6.0 x64

Runtimes: Bun 1.4.5, Node.js 26.9.0

Methodology: autocannon 7.15.0, 10 connections, 6s per run, best of 2 runs after 1s warmup. All servers share the same SQLite schema, seed data (users 1-100), prepared statements and payloads; Orbit runs with security: false to match other frameworks (security headers are opt-in plugins elsewhere). Database scenarios use bun:sqlite / node:sqlite respectively; raw baselines use the same runtime-native SQLite binding. Values are best-of-N after warmup; timestamps excluded from conformance.

## Targets

| Target | Runtime | Stack | Group |
|---|---|---|---|
| Orbit | bun | orbit-core 0.3.2 + orbit-common 0.2.1 | framework |

## Conformance

All 8 target/scenario checks passed before measurement.

## Requests per second (higher is better)

### hello-world

| Target | Req/sec | % of best | Latency avg | Latency p99 | Throughput | Errors |
|---|---:|---:|---:|---:|---:|---:|
| **Orbit** | **27,363** | 100% | 0.03ms | 1.00ms | 3.5MB/s | 0 |

### json-serialization

| Target | Req/sec | % of best | Latency avg | Latency p99 | Throughput | Errors |
|---|---:|---:|---:|---:|---:|---:|
| **Orbit** | **23,701** | 100% | 0.05ms | 1.00ms | 10.2MB/s | 0 |

### path-params

| Target | Req/sec | % of best | Latency avg | Latency p99 | Throughput | Errors |
|---|---:|---:|---:|---:|---:|---:|
| **Orbit** | **29,795** | 100% | 0.02ms | 0.00ms | 3.9MB/s | 0 |

### query-params

| Target | Req/sec | % of best | Latency avg | Latency p99 | Throughput | Errors |
|---|---:|---:|---:|---:|---:|---:|
| **Orbit** | **23,997** | 100% | 0.06ms | 1.00ms | 3.2MB/s | 0 |

### body-parsing

| Target | Req/sec | % of best | Latency avg | Latency p99 | Throughput | Errors |
|---|---:|---:|---:|---:|---:|---:|
| **Orbit** | **21,141** | 100% | 0.07ms | 1.00ms | 3.7MB/s | 0 |

### db-sqlite

| Target | Req/sec | % of best | Latency avg | Latency p99 | Throughput | Errors |
|---|---:|---:|---:|---:|---:|---:|
| **Orbit** | **24,979** | 100% | 0.03ms | 1.00ms | 4.1MB/s | 0 |

### db-list

| Target | Req/sec | % of best | Latency avg | Latency p99 | Throughput | Errors |
|---|---:|---:|---:|---:|---:|---:|
| **Orbit** | **14,485** | 100% | 0.15ms | 2.00ms | 46.1MB/s | 0 |

### db-insert

| Target | Req/sec | % of best | Latency avg | Latency p99 | Throughput | Errors |
|---|---:|---:|---:|---:|---:|---:|
| **Orbit** | **18,503** | 100% | 0.10ms | 1.00ms | 3.1MB/s | 0 |

## Cold start and memory

| Target | Cold start | RSS idle | RSS loaded |
|---|---:|---:|---:|
| Orbit | 107ms | 21.5MB | 72.6MB |

> All servers share the same SQLite schema, seed data (users 1-100), prepared statements and payloads; Orbit runs with security: false to match other frameworks (security headers are opt-in plugins elsewhere). Database scenarios use bun:sqlite / node:sqlite respectively; raw baselines use the same runtime-native SQLite binding. Values are best-of-N after warmup; timestamps excluded from conformance.
