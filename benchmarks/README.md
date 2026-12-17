# Orbit Benchmarks

Benchmark hiệu năng thực tế so sánh Orbit với các framework phổ biến và các
baseline runtime thuần (raw). Suite nằm trong repo [orbit-cli](https://github.com/galaxy-orbit/orbit-cli)
(canonical) và được đồng bộ sang `packages/benchmarks` trong repo packages bằng
`bash scripts/sync-benchmarks.sh`.

## Targets (10)

| Target | Runtime | Loại | Stack |
|---|---|---|---|
| **Orbit** | Bun 1.4.5 | Full framework (DI, decorators, pipeline) | orbit-core 0.3.0 + orbit-common 0.2.0 (npm) |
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
> đo 2026-12-17. **Orbit:** `@galaxy-stack/orbit-core@0.3.0` +
> `@galaxy-stack/orbit-common@0.2.0` **cài từ npm** trong `orbit-cli/benchmarks`
> (pin `^0.3.0` / `^0.2.0`, xác nhận đúng 0.3.0/0.2.0 trong `node_modules`) — đây
> là suite canonical, chạy đúng tarball đã publish. 80/80 conformance checks pass,
> 0 errors/timeouts. Kết quả đầy đủ:
> `results/benchmark-2026-12-17T08-37-32-516Z-final.json`.

### Requests/sec — higher is better (bold = fastest per scenario)

| Scenario | Orbit | Raw Bun fetch | Raw Bun routes | Elysia | Hono | Fastify | NestJS Fastify | NestJS Express | Express | Raw node:http |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| hello-world | 27,795 | **43,019** | 39,847 | 29,449 | 30,049 | 17,439 | 30,033 | 8,969 | 8,083 | 29,223 |
| json-serialization | 21,560 | **38,567** | 35,975 | 36,543 | 29,557 | 13,124 | 19,190 | 6,729 | 7,873 | 18,588 |
| path-params | 22,923 | **46,933** | 32,481 | 30,000 | 30,340 | 19,851 | 22,282 | 6,509 | 8,303 | 24,843 |
| query-params | 22,059 | 44,235 | **46,604** | 25,959 | 26,147 | 20,219 | 22,762 | 6,700 | 7,145 | 25,456 |
| body-parsing | 21,536 | 41,177 | **44,581** | 25,035 | 23,725 | 12,143 | 12,366 | 4,300 | 5,284 | 18,773 |
| db-sqlite | 22,673 | 45,477 | **51,851** | 26,893 | 25,320 | 13,961 | 17,614 | 5,817 | 6,647 | 19,891 |
| db-list | 14,432 | 15,277 | **31,036** | 16,009 | 13,620 | 5,520 | 6,672 | 2,345 | 3,741 | 6,929 |
| db-insert | 21,787 | 27,885 | **39,697** | 22,093 | 17,717 | 9,933 | 14,814 | 4,890 | 5,586 | 12,261 |

### Cold start & memory

| Target | Cold start | RSS idle | RSS loaded |
|---|---:|---:|---:|
| Raw Bun.serve (routes) | 103ms | 13.5MB | 63.8MB |
| Raw Bun.serve (fetch) | 104ms | 13.7MB | 57.4MB |
| Orbit | 110ms | 21.5MB | 73.8MB |
| Hono | 115ms | 21.1MB | 61.2MB |
| Elysia | 210ms | 28.0MB | 66.3MB |
| Raw node:http | 211ms | 53.2MB | 93.0MB |
| Express | 519ms | 59.1MB | 98.9MB |
| Fastify | 723ms | 67.3MB | 118.7MB |
| NestJS Express | 1625ms | 88.7MB | 132.1MB |
| NestJS Fastify | 1924ms | 100.0MB | 138.2MB |

> Conformance: 80/80 checks passed. All servers share the same SQLite schema, seed data (users 1-100), prepared statements and payloads; Orbit runs with security: false to match other frameworks (security headers are opt-in plugins elsewhere). Database scenarios use bun:sqlite / node:sqlite respectively; raw baselines use the same runtime-native SQLite binding. Values are best-of-N after warmup; timestamps excluded from conformance.


### Key findings (honest read)

- **Orbit vs NestJS (same feature class: DI + decorators + pipeline):** Orbit wins **8/8** vs NestJS Express (**3.10–6.15×**) and **6/8** vs NestJS Fastify (loses hello-world 27,795 vs 30,033 = 0.93× and query-params 22,059 vs 22,762 = 0.97×; wins 1.03–2.16×). hello-world: 27,795 vs 30,033 (NestJS Fastify) / 8,969 (NestJS Express); db-list: 14,432 vs 6,672 / 2,345; db-insert: 21,787 vs 14,814 / 4,890. Cold start 110ms vs 1,625–1,924ms (~15–17× faster), idle RSS 21.5MB vs 88.7–100.0MB (~4.1–4.7× lower); p99 latency Orbit 1–2ms vs NestJS Express 3–15ms.
- **Orbit vs Fastify / Express (no DI):** Orbit wins **8/8** vs Express (**2.74–4.08×**) and **8/8** vs Fastify (**1.09–2.61×**; tightest: query-params 22,059 vs 20,219 = 1.09×). path-params 22,923 vs 19,851 (Fastify) / 8,303 (Express); db-list 14,432 vs 5,520 / 3,741; db-insert 21,787 vs 9,933 / 5,586.
- **Orbit vs micro-frameworks (Elysia, Hono):** Elysia leads all 8 scenarios (1.01–1.69×; closest db-insert 21,787 vs 22,093 = 0.99×, hello-world 27,795 vs 29,449 = 0.94×; widest json 21,560 vs 36,543 = 0.59×). Hono leads 6/8 by 1.08–1.37× (hello-world 0.92×, json 0.73×, db-sqlite 0.90×) while Orbit wins db-list (14,432 vs 13,620 = 1.06×) and db-insert (21,787 vs 17,717 = 1.23×). Elysia/Hono have no DI, decorators or pipeline.
- **Orbit vs raw runtime baselines:** Raw Bun.serve is the ceiling on Bun. Orbit reaches 44–65% of the best raw Bun baseline per scenario (hello-world 27,795 vs 39,847/43,019 = 65–70%; json 56–60%; path-params 49–70%; query-params 47–50%; body-parsing 48–52%; db-sqlite 44–50%; db-list 47%; db-insert 55–78% vs raw fetch) — raw Bun is 1.42–2.29× ahead (routes) / 1.06–2.05× (fetch) outside db-list, which is the routing/param/DI/pipeline cost. On Node, raw node:http beats Express 8/8 and Fastify 8/8 and NestJS Express 8/8, but beats NestJS Fastify only 5/8; Orbit beats raw node:http **5/8** (1.14–2.08×; db-list 2.08×, db-insert 1.78×, json 1.16×, body-parsing 1.15×, db-sqlite 1.14×) and loses hello-world (0.95×), path-params (0.92×) and query-params (0.87×).
- **Variance:** single shared macOS host; median within-run spread is 1.09× and 15/80 target×scenario pairs exceed 1.25× (NestJS Express db-insert 3,073 vs 4,890 = 1.59×; Raw node:http db-insert 8,250 vs 12,261 = 1.49×; Raw Bun routes db-insert 39,697 vs 28,304 = 1.40×). Orbit's own max spread is 1.19× (median 1.08×). Treat values within ~10–25% as ties and compare only within the same run JSON. Best-of-2 × 6s kept the 10-target campaign to ~19 min; the older 2026-09-23 run (best-of-3 × 10s, different runner, orbit-core 0.2.1) had hello-world absolute numbers higher for every framework (Orbit 31,315, Hono 29,825, Elysia 26,804, Fastify 23,813, NestJS Fastify 23,227, NestJS Express 10,741, Express 7,499), so use relative rankings rather than absolute values across runs. The earlier 2026-12-17 run on the workspace build (0.2.4 + unreleased changes) gave Orbit 23,976 hello-world / 21,086 json / 16,753 db-sqlite, i.e. the published 0.3.0/0.2.0 tarball is ~1.16–1.38× faster on those three scenarios.
- **Fix vs old data:** `db-sqlite` now hits `/db/users/42` (a seeded row). The previous `/db/users/123` did not exist and every framework returned a different empty result (Orbit 204, Elysia 200 null, Express 200 null...), so older db-sqlite figures were not comparing identical work. `/json` is also generated per request (including timestamps) for NestJS, matching the other servers.
- **Reproducibility (Orbit build):** these numbers were produced by `orbit-cli/benchmarks`, which resolves the **published npm packages** (`@galaxy-stack/orbit-core ^0.3.0`, `@galaxy-stack/orbit-common ^0.2.0`; installed 0.3.0/0.2.0). `packages/benchmarks` is the workspace copy of the same runner/servers/results and is kept in sync with `scripts/sync-benchmarks.sh`; run from `orbit-cli/benchmarks` to reproduce the released artifact. The previous `benchmark-2026-12-17T02-43-22-631Z-final` files are the earlier workspace-build run (0.2.4 + unreleased changes) and are kept only as history.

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

`results/` giữ các run cũ làm baseline lịch sử: repo `orbit-cli` còn đủ 15 run
2026-09-22/23, repo `packages` giữ 3 run 2026-09-22 — dữ liệu đã track trong git
nên không xoá. Các file `coldstart-*.json` đi kèm từng run cũ cũng được giữ
nguyên. Run 2026-12-17 (08:37Z, canonical) là run đầu tiên chạy trên package
**đã publish** (`orbit-core@0.3.0` + `orbit-common@0.2.0`) từ
`orbit-cli/benchmarks`; runner mới có conformance check trước khi đo, free port
động, warmup + best-of-2, RSS idle/loaded, 10 targets (thêm 3 baseline raw) và
`db-sqlite` dùng `/db/users/42` (row có thật trong seed) thay vì
`/db/users/123` (không tồn tại). Run `benchmark-2026-12-17T02-43-22-631Z-final`
cùng ngày là run workspace build trước đó (0.2.4 + thay đổi chưa release), giữ
lại để đối chiếu. Các run 2026-09-23 (best-of-3 × 10s, npx autocannon, không
warmup) có số hello-world cao hơn; chỉ nên so sánh tương quan trong cùng một run.
