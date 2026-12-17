# Orbit Benchmarks

Benchmark hiệu năng thực tế so sánh Orbit với các framework phổ biến và các
baseline runtime thuần (raw). Suite nằm trong repo [orbit-cli](https://github.com/galaxy-orbit/orbit-cli)
(canonical) và được đồng bộ sang `packages/benchmarks` trong repo packages bằng
`bash scripts/sync-benchmarks.sh`.

## Targets (10)

| Target | Runtime | Loại | Stack |
|---|---|---|---|
| **Orbit** | Bun 1.4.5 | Full framework (DI, decorators, pipeline) | orbit-core 0.2.4 + orbit-common 0.1.15 |
| Elysia | Bun 1.4.5 | Micro framework | elysia 1.4.30 |
| Hono | Bun 1.4.5 | Micro framework | hono 4.13.8 |
| Fastify | Node 26.9.0 | Framework | fastify 5.12.5 |
| Express | Node 26.9.0 | Micro framework | express 5.2.1 |
| NestJS + Express | Node 26.9.0 | Full framework | @nestjs/* 12.0.4 + express 5.2.1 |
| NestJS + Fastify | Node 26.9.0 | Full framework | @nestjs/* 12.0.4 + fastify 5.12.5 |
| Raw Bun.serve (fetch) | Bun 1.4.5 | Baseline | Bun.serve single fetch handler, manual routing |
| Raw Bun.serve (routes) | Bun 1.4.5 | Baseline | Bun.serve native `routes` table |
| Raw node:http | Node 26.9.0 | Baseline | node:http + node:sqlite |

Các baseline raw cho biết trần throughput của từng runtime khi không có framework
nào — khoảng cách giữa Orbit và baseline chính là chi phí của DI + decorators +
pipeline.

## Yêu cầu

- **Bun ≥ 1.2** (khuyến nghị 1.4.x) — chạy Orbit, Elysia, Hono và raw Bun baselines
- **Node.js ≥ 22.5** (khuyến nghị 26.x) — chạy Express, Fastify, NestJS và raw node:http (cần `node:sqlite`)
- `autocannon` cài cục bộ qua `bun install` (devDependency); runner tự tìm
  `node_modules/.bin/autocannon`, fallback sang `autocannon` trên PATH

## Cài đặt và chạy

```bash
git clone https://github.com/galaxy-orbit/orbit-cli.git
cd orbit-cli/benchmarks
bun install

# Full suite: 10 targets × 8 scenarios, warmup + best-of-3 (mặc định)
bun run src/runner.ts

# Nhanh hơn (5s/lượt, best-of-3)
bun run src/runner.ts --duration=5

# Một hoặc vài scenario / target cụ thể
bun run src/runner.ts --scenario=db-sqlite
bun run src/runner.ts --scenario=hello-world,db-list --targets='Orbit,NestJS Express'

# Chỉ kiểm tra conformance (80/80 request mẫu)
bun run src/runner.ts --conformance-only

# Tải cao hơn
bun run src/runner.ts --connections=50 --duration=5
```

Kết quả được lưu vào `results/` dưới dạng JSON + Markdown
(`benchmark-<timestamp>.json/.md`), gồm metadata máy, methodology, conformance,
requests/sec, latency, throughput, cold start và RSS idle/loaded.

### Các tham số

| Flag | Mặc định | Ý nghĩa |
|---|---|---|
| `--connections=10` | `10` | Số kết nối đồng thời của autocannon |
| `--duration=10` | `10` | Giây đo mỗi lượt |
| `--runs=3` | `3` | Số lượt đo, lấy kết quả cao nhất (best-of-N) |
| `--warmup=2` | `min(2, max(1, duration/3))` | Giây warmup trước khi đo (không ghi vào kết quả) |
| `--scenario=a,b` | tất cả | Lọc scenario |
| `--targets=Orbit,Fastify` | tất cả | Lọc target (tên đầy đủ hoặc tên ngắn) |
| `--label=final` | – | Hậu tố tên file kết quả |
| `--conformance-only` | – | Chỉ chạy kiểm tra conformance rồi thoát |

## Scenarios (8)

| Scenario | Request | Kiểm tra |
|---|---|---|
| `hello-world` | `GET /` | `{ message: 'Hello World!' }` |
| `json-serialization` | `GET /json` | Object lồng nhau phức tạp (address, tags, metadata) |
| `path-params` | `GET /users/123` | `{ id: '123', name: 'User 123' }` |
| `query-params` | `GET /search?q=test&page=1&limit=10` | `{ q, page: 1, limit: 10 }` |
| `body-parsing` | `POST /users` (JSON) | Echo body + `id` số (200/201) |
| `db-sqlite` | `GET /db/users/42` | Row thật từ SQLite (seed 1..100) |
| `db-list` | `GET /db/users` | 50 row, ~2.7KB JSON |
| `db-insert` | `POST /db/users` (JSON) | INSERT prepared statement + trả row |

## Methodology (công bằng & tái lập được)

- **Conformance trước khi đo:** mỗi target phải trả đúng status + JSON cho cả 8
  scenario (bỏ qua timestamp) thì mới được đo. Nếu lệch, runner báo lỗi và bỏ qua
  target đó — tránh đo nhầm response 404 hay payload khác nhau.
- **Free ephemeral port:** mỗi target khởi động trên một cổng trống lấy từ OS
  (`PORT` env), không đụng cổng cố định.
- **Warmup + best-of-N:** mỗi scenario chạy 1 lượt warmup rồi N lượt đo; kết quả
  là lượt cao nhất (giảm nhiễu do GC/scheduler), kèm đầy đủ các giá trị từng lượt
  trong JSON (`runs`).
- **Cùng schema & seed:** mọi server dùng chung schema SQLite
  (`users(id, name, email, age)`), seed 100 row giống hệt nhau, prepared
  statement module-level, mỗi runtime dùng SQLite native của mình
  (`bun:sqlite` / `node:sqlite`).
- **Cùng điều kiện:** tất cả framework tắt logger; Orbit chạy với
  `security: false` vì security headers ở các framework khác là plugin opt-in
  (helmet/secure-headers) — core Orbit vẫn bật security headers mặc định cho
  người dùng thật.
- **Payload /json:** mọi server tạo payload mới mỗi request (kể cả timestamp),
  cùng cấu trúc; conformance bỏ qua `createdAt`/`lastLogin`.
- **Cold start:** thời gian từ lúc spawn tới lần `GET /health` đầu tiên thành
  công (server khởi động + module/DI init + bind cổng). **RSS:** đo bằng `ps`
  cho tiến trình server — idle (sau khi sẵn sàng) và loaded (sau khi đo xong).
- **Cleanup:** runner gửi SIGTERM rồi SIGKILL sau 2s nếu tiến trình chưa thoát.
- **Môi trường:** chạy trên máy yên tĩnh, không build/test song song. Kết quả phụ
  thuộc máy — luôn chạy lại trên máy bạn để so sánh.

## Kết quả

> **Máy đo:** macOS 26.6.2 (Darwin 25.6.0) x86_64, Intel Core i5-1038NG7 @
> 2.00GHz (4 physical cores / 8 logical cores), 16GB RAM. **Runtime:** Bun 1.4.5,
> Node.js v26.9.0. **Tool:** autocannon 7.15.0, 10 connections, 6s × best-of-2 +
> 1s warmup (`--connections=10 --duration=6 --runs=2 --warmup=1 --label=final`),
> đo 2026-12-17. **Orbit:** orbit-core 0.2.4 + orbit-common 0.1.15 build từ
> workspace `packages/` (0.2.4 cộng các thay đổi core/common chưa release, gồm
> per-request scope/REQUEST token, param decorators mở rộng…) — chạy từ
> `packages/benchmarks` (`workspace:*`), **không phải** tarball npm 0.2.4.
> 80/80 conformance checks pass, 0 errors/timeouts. Kết quả đầy đủ:
> `results/benchmark-2026-12-17T02-43-22-631Z-final.json`.

### Requests/sec — higher is better (bold = fastest per scenario)

| Scenario | Orbit | Raw Bun fetch | Raw Bun routes | Elysia | Hono | Fastify | NestJS Fastify | NestJS Express | Express | Raw node:http |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| hello-world | **23,976** | 22,267 | 22,640 | 21,674 | 21,694 | 19,821 | 17,676 | 5,770 | 6,359 | 11,652 |
| json-serialization | 21,086 | **22,683** | 21,995 | 21,395 | 21,219 | 12,343 | 12,888 | 5,673 | 6,097 | 10,385 |
| path-params | 17,813 | 20,531 | 24,093 | **25,339** | 24,157 | 16,458 | 15,710 | 6,962 | 7,818 | 14,871 |
| query-params | 14,975 | 21,019 | 21,165 | **30,397** | 21,933 | 17,048 | 15,477 | 7,063 | 6,915 | 11,728 |
| body-parsing | 15,286 | 21,421 | **21,539** | 20,463 | 19,863 | 11,468 | 9,345 | 5,345 | 4,533 | 8,125 |
| db-sqlite | 16,753 | 17,661 | 22,331 | **22,810** | 16,833 | 11,091 | 10,279 | 5,771 | 5,728 | 9,439 |
| db-list | 9,592 | 11,909 | **13,980** | 11,864 | 12,089 | 4,357 | 4,634 | 3,366 | 2,685 | 4,285 |
| db-insert | 11,831 | **17,411** | 14,208 | 16,455 | 16,021 | 7,538 | 7,985 | 5,063 | 3,835 | 12,995 |

### Cold start & memory

| Target | Cold start | RSS idle | RSS loaded |
|---|---:|---:|---:|
| Raw Bun.serve (routes) | 105ms | 13.3MB | 51.6MB |
| Hono | 118ms | 20.0MB | 59.1MB |
| Orbit | 121ms | 20.4MB | 71.0MB |
| Raw node:http | 219ms | 53.2MB | 105.2MB |
| Raw Bun.serve (fetch) | 322ms | 13.2MB | 50.2MB |
| Elysia | 336ms | 31.5MB | 74.5MB |
| Express | 519ms | 58.9MB | 94.9MB |
| Fastify | 621ms | 66.7MB | 100.5MB |
| NestJS Fastify | 1730ms | 99.2MB | 177.7MB |
| NestJS Express | 2054ms | 87.6MB | 124.7MB |

> Conformance: 80/80 checks passed. All servers share the same SQLite schema, seed data (users 1-100), prepared statements and payloads; Orbit runs with security: false to match other frameworks (security headers are opt-in plugins elsewhere). Database scenarios use bun:sqlite / node:sqlite respectively; raw baselines use the same runtime-native SQLite binding. Values are best-of-N after warmup; timestamps excluded from conformance.


### Key findings (honest read)

- **Orbit vs NestJS (same feature class: DI + decorators + pipeline):** Orbit wins **8/8** vs NestJS Express (**2.12–4.16×**) and **7/8** vs NestJS Fastify (**1.13–2.07×**; only loss: query-params 14,975 vs 15,477 = 0.97×). hello-world: 23,976 vs 17,676 (NestJS Fastify) / 5,770 (NestJS Express); db-list: 9,592 vs 4,634 / 3,366; db-insert: 11,831 vs 7,985 / 5,063. Cold start 121ms vs 1,730–2,054ms (~14–17× faster), idle RSS 20.4MB vs 87.6–99.2MB (~4.3–4.9× lower); p99 latency Orbit 1–3ms vs NestJS Express 4–8ms.
- **Orbit vs Fastify / Express (no DI):** Orbit wins **8/8** vs Express (**2.17–3.77×**) and **7/8** vs Fastify (**1.08–2.20×**; only loss: query-params 14,975 vs 17,048 = 0.88×). path-params 17,813 vs 16,458 (Fastify) / 7,818 (Express); db-list 9,592 vs 4,357 / 2,685; db-insert 11,831 vs 7,538 / 3,835.
- **Orbit vs micro-frameworks (Elysia, Hono):** Orbit wins only hello-world (23,976 vs 21,674 / 21,694 = 1.11×). Elysia leads the other 7 scenarios by 1.01–2.03× (query-params 14,975 vs 30,397 = 0.49×; db-list 9,592 vs 11,864 = 0.81×; db-insert 11,831 vs 16,455 = 0.72×). Hono is 1.00–1.46× ahead (db-sqlite tie 16,753 vs 16,833 = 1.00×; json 0.99×; db-insert 11,831 vs 16,021 = 0.74×; query-params 14,975 vs 21,933 = 0.68×). Elysia/Hono have no DI, decorators or pipeline.
- **Orbit vs raw runtime baselines:** Raw Bun.serve is the ceiling on Bun. Orbit beats raw Bun only in hello-world (23,976 vs 22,267/22,640 = 1.06–1.08×, effectively noise); elsewhere Orbit reaches 68–96% of raw Bun (json 0.93–0.96×, db-sqlite 0.75–0.95×, db-insert 0.68–0.83×, path-params 0.74–0.87×, query-params 0.71×, body-parsing 0.71×, db-list 0.69–0.81×) — raw Bun is ~1.08–1.47× faster there, which is the routing/param/pipeline cost. On Node, raw node:http beats Express 8/8 (1.60–3.39×) and NestJS Express 8/8 (1.27–2.57×), but beats Fastify only 1/8 and NestJS Fastify only 1/8 (both db-insert: 12,995 vs 7,538 / 7,985); Orbit beats raw node:http 7/8 (1.20–2.24×) and loses only db-insert (11,831 vs 12,995 = 0.91×).
- **Variance:** single shared macOS host; median within-run spread is 1.05× and 5/80 target×scenario pairs exceed 1.25× (Elysia query-params 30,397 vs 15,212 = 2.00×; NestJS Express hello-world 3,307 vs 5,770 = 1.74×; Raw Bun routes db-list 13,980 vs 8,328 = 1.68×). Orbit's own max spread is 1.11×. Treat values within ~10–25% as ties and compare only within the same run JSON. Best-of-2 × 6s kept the 10-target campaign to ~20 min; the older 2026-09-23 run (best-of-3 × 10s, different runner, orbit-core 0.2.1) had hello-world absolute numbers 1.18–1.86× higher for every framework (Orbit 31,315, Hono 29,825, Elysia 26,804, Fastify 23,813, NestJS Fastify 23,227, NestJS Express 10,741, Express 7,499), so use relative rankings rather than absolute values across runs.
- **Fix vs old data:** `db-sqlite` now hits `/db/users/42` (a seeded row). The previous `/db/users/123` did not exist and every framework returned a different empty result (Orbit 204, Elysia 200 null, Express 200 null...), so older db-sqlite figures were not comparing identical work. `/json` is also generated per request (including timestamps) for NestJS, matching the other servers.
- **Reproducibility caveat (Orbit build):** these numbers measure the workspace build of core/common (0.2.4 + unreleased changes since the 0.2.4 tag), spawned from `packages/benchmarks` via `workspace:*`. `orbit-cli/benchmarks` pins registry packages (`@galaxy-stack/orbit-core ^0.2.4`) and carries a byte-identical copy of the results; re-run from `orbit-cli/benchmarks` after publishing core/common so the published suite matches the released artifact.


## Đọc kết quả thế nào cho công bằng?

- **Nhóm full-featured** (DI + decorators + pipeline): Orbit, NestJS Express,
  NestJS Fastify. So sánh Orbit với NestJS là quan trọng nhất vì cùng mặt bằng
  tính năng.
- **Baseline raw** (Raw Bun.serve fetch/routes, Raw node:http): không có DI,
  decorators hay pipeline. Khoảng cách Orbit → raw Bun cho biết chi phí thực tế
  của framework trên Bun; tương tự raw node:http so với Express/Fastify.
- **Micro-frameworks** (Elysia, Hono): không DI/decorators/pipeline — điểm tham
  chiếu throughput thuần.
- **Cold start & RSS:** quan trọng cho serverless/edge và mật độ container;
  NestJS khởi động chậm hơn hàng chục lần và tốn bộ nhớ gấp nhiều lần.

## Lịch sử kết quả

`results/` giữ các run cũ (orbit-core 0.2.1) làm baseline lịch sử bên cạnh run
2026-12-17 — repo `orbit-cli` còn đủ 15 run 2026-09-22/23, repo `packages` giữ
3 run 2026-09-22; đây là dữ liệu đã track trong git nên không xoá. Các file
`coldstart-*.json` đi kèm từng run cũ cũng được giữ nguyên. Run
2026-12-17 dùng runner mới: conformance check trước khi đo, free port động,
warmup + best-of-2, RSS idle/loaded, 10 targets (thêm 3 baseline raw) và
`db-sqlite` dùng `/db/users/42` (row có thật trong seed) thay vì
`/db/users/123` (không tồn tại → trước đây mỗi framework trả một kiểu: Orbit
204, Elysia 200 null, Express 200 null...). Các run 2026-09-23 (best-of-3 × 10s,
npx autocannon, không warmup) có số hello-world cao hơn 1.18–1.86×; chỉ nên
so sánh tương quan trong cùng một run.