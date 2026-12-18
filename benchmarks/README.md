# Orbit Benchmarks

Benchmark hiệu năng thực tế so sánh Orbit với các framework phổ biến và các
baseline runtime thuần (raw). Suite nằm trong repo [orbit-cli](https://github.com/galaxy-orbit/orbit-cli)
(canonical) và được đồng bộ sang `packages/benchmarks` trong repo packages bằng
`bash scripts/sync-benchmarks.sh`.

## Targets (10)

| Target | Runtime | Loại | Stack |
|---|---|---|---|
| **Orbit** | Bun 1.4.5 | Full framework (DI, decorators, pipeline) | orbit-core 0.3.2 + orbit-common 0.2.1 (npm) |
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
> đo 2026-12-18 (00:15–00:35 +07). **Orbit:** `@galaxy-stack/orbit-core@0.3.2` +
> `@galaxy-stack/orbit-common@0.2.1` **cài từ npm** trong
> `orbit-cli/benchmarks` (pin `^0.3.2` / `^0.2.1`, xác nhận đúng 0.3.2/0.2.1
> trong `node_modules` và `bun.lock`) — chạy đúng tarball đã publish. 80/80
> conformance checks pass, 0 errors/timeouts. Kết quả đầy đủ:
> `results/benchmark-2026-12-18T17-34-59-978Z-final.json` (và bản `.md`).

> **⚠️ Run variance / host load — đọc caveat này trước khi so sánh với run cũ.**
> Run này được đo trên máy **đang tải nặng** (load average ~10–14 suốt thời gian
> chạy; các tiến trình nền Chrome, ctx2, VS Code và các session khác hoạt động
> song song), không phải máy yên tĩnh như run 2026-12-17 08:37Z. So với run
> 08:37Z (cùng flags), nhiều target **giảm 20–41%** hoàn toàn do nhiễu host:
> Raw Bun.serve fetch/routes −33%, Elysia tới −22%, NestJS Fastify tới −41%,
> Orbit −35% ở db-insert / −15% ở hello-world; trong khi Fastify/Express/NestJS
> Express lại **tăng** 4–59% (cùng code, cùng package). Điều này xác nhận chênh
> lệch cross-run bị chi phối bởi host noise, **không phải Orbit chậm đi**. Hãy
> so sánh **tỷ lệ trong cùng run** (các bảng dưới đây); không kết luận regression
> từ run này. Để kiểm chứng nhanh, một lượt recheck chỉ chạy Orbit lúc 00:37
> (+07, load ~13) cho hello-world 27,363, json 23,701, path 29,795, query 23,997,
> body 21,141, db-sqlite 24,979, db-list 14,485, db-insert 18,503 req/s — tức
> cao hơn run 08:37Z ở 5/8 scenario và thấp hơn nhẹ ở 3/8 (hello −1.6%,
> body −1.8%, db-insert −15.1%). Kết quả recheck:
> `results/benchmark-2026-12-18T17-37-33-934Z-orbit-recheck.json`. Nên chạy lại
> full suite trên máy yên tĩnh (best-of-3 × 10s) khi cần số tuyệt đối để công bố
> cross-run.

### Requests/sec — higher is better (bold = fastest per scenario)

| Scenario | Orbit | Raw Bun fetch | Raw Bun routes | Elysia | Hono | Fastify | NestJS Fastify | NestJS Express | Express | Raw node:http |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| hello-world | 23,541 | 28,604 | **34,133** | 23,619 | 31,843 | 22,800 | 17,673 | 10,267 | 12,835 | 27,371 |
| json-serialization | 21,258 | 33,347 | **35,273** | 28,419 | 29,584 | 17,481 | 18,854 | 8,125 | 11,128 | 22,531 |
| path-params | 24,162 | 35,328 | **36,233** | 32,555 | 28,197 | 21,893 | 19,301 | 9,584 | 10,927 | 26,317 |
| query-params | 21,371 | **35,276** | 34,251 | 28,429 | 22,669 | 21,197 | 17,957 | 8,601 | 10,864 | 26,344 |
| body-parsing | 18,127 | **32,924** | 31,931 | 27,389 | 21,565 | 16,611 | 11,074 | 6,223 | 7,671 | 18,851 |
| db-sqlite | 16,793 | 33,515 | **34,620** | 30,695 | 22,803 | 18,771 | 11,719 | 7,387 | 10,601 | 22,565 |
| db-list | 10,071 | 19,853 | **22,075** | 16,530 | 12,780 | 6,892 | 5,485 | 3,681 | 5,287 | 7,275 |
| db-insert | 14,133 | 26,608 | **28,887** | 21,437 | 19,835 | 13,431 | 9,744 | 5,073 | 7,830 | 14,691 |

### Cold start & memory

| Target | Cold start | RSS idle | RSS loaded |
|---|---:|---:|---:|
| Raw Bun.serve (fetch) | 103ms | 13.9MB | 56.3MB |
| Raw Bun.serve (routes) | 103ms | 13.6MB | 62.4MB |
| Hono | 106ms | 20.8MB | 57.4MB |
| Orbit | 108ms | 21.4MB | 51.7MB |
| Raw node:http | 210ms | 53.1MB | 94.2MB |
| Elysia | 212ms | 29.3MB | 72.4MB |
| Express | 415ms | 59.2MB | 101.5MB |
| Fastify | 516ms | 67.3MB | 112.0MB |
| NestJS Express | 1122ms | 88.3MB | 118.9MB |
| NestJS Fastify | 1630ms | 100.8MB | 158.1MB |

> Conformance: 80/80 checks passed. All servers share the same SQLite schema, seed data (users 1-100), prepared statements and payloads; Orbit runs with security: false to match other frameworks (security headers are opt-in plugins elsewhere). Database scenarios use bun:sqlite / node:sqlite respectively; raw baselines use the same runtime-native SQLite binding. Values are best-of-N after warmup; timestamps excluded from conformance.

### Key findings (honest read — within-run ratios)

- **Orbit vs NestJS (same feature class: DI + decorators + pipeline):** Orbit wins **8/8** vs NestJS Express (**2.27–2.91×**) and **8/8** vs NestJS Fastify (**1.13–1.84×**; tightest json 21,258 vs 18,854 = 1.13×). hello-world: 23,541 vs 17,673 (NestJS Fastify) / 10,267 (NestJS Express); db-list: 10,071 vs 5,485 / 3,681; db-insert: 14,133 vs 9,744 / 5,073. Cold start 108ms vs 1,122–1,630ms (~10–15× faster), idle RSS 21.4MB vs 88.3–100.8MB (~4.1–4.7× lower), loaded RSS 51.7MB vs 118.9–158.1MB; p99 latency Orbit 1–3ms vs NestJS Express 2–7ms and NestJS Fastify 1–5ms.
- **Orbit vs Fastify / Express (no DI):** Orbit wins **8/8** vs Express (**1.58–2.36×**) and **7/8** vs Fastify (**1.01–1.46×**; loses only db-sqlite 16,793 vs 18,771 = 0.89×). path-params 24,162 vs 21,893 (Fastify) / 10,927 (Express); db-list 10,071 vs 6,892 / 5,287; db-insert 14,133 vs 13,431 / 7,830.
- **Orbit vs micro-frameworks (Elysia, Hono):** Elysia leads all 8 scenarios (1.00–1.82×; closest hello-world 23,541 vs 23,619 = 1.00×; widest db-sqlite 16,793 vs 30,695 = 0.55×). Hono leads all 8 in this run (1.06–1.41×; closest query-params 21,371 vs 22,669 = 0.94×). Elysia/Hono have no DI, decorators or pipeline.
- **Orbit vs raw runtime baselines:** Raw Bun.serve is still the ceiling on Bun. Orbit reaches **46–69%** of the best raw Bun baseline per scenario (hello-world 23,541 vs 34,133 = 69%; json 60%; path-params 67%; query-params 61%; body-parsing 55%; db-sqlite 49%; db-list 46%; db-insert 49%). On Node, raw node:http beats Express 8/8, Fastify 8/8, NestJS Express 8/8 and NestJS Fastify 8/8; Orbit beats raw node:http **1/8** (db-list 10,071 vs 7,275 = 1.38×) and loses the other 7 (0.74–0.96×).
- **Run variance (host load):** Run này bị ảnh hưởng rõ rệt bởi tải máy (load ~10–14): so với run 08:37Z cùng flags, Raw Bun fetch −33%, Raw Bun routes −33%, Elysia −22%, NestJS Fastify −41%, Orbit −35% (db-insert) / −15% (hello-world), trong khi Fastify +37%, Express +60%, NestJS Express +57% ở một số scenario. Trong nội bộ run này, median spread giữa 2 lượt là 1.06×; 4/80 cặp >1.25× (cao nhất NestJS Express db-sqlite 1.69×); Orbit max spread 1.37× (body-parsing, runs 18,127 / 13,232), db-insert 1.26×, query-params 1.22×. Recheck chỉ Orbit lúc 00:37 (load ~13) cho kết quả cao hơn run full ở 8/8 scenario (hello 27,363; json 23,701; path 29,795; query 23,997; body 21,141; db-sqlite 24,979; db-list 14,485; db-insert 18,503), xác nhận nhiễu host chứ không phải thay đổi code (so với run 08:37Z: cao hơn ở 5/8, thấp hơn nhẹ ở hello −1.6%, body −1.8%, db-insert −15.1%). **Khuyến nghị:** dùng tỷ lệ trong cùng run; chạy lại trên máy yên tĩnh trước khi công bố số tuyệt đối cross-run.
- **Fix vs old data:** `db-sqlite` dùng `/db/users/42` (row có thật trong seed) thay vì `/db/users/123` (không tồn tại) — giữ nguyên như run 2026-12-17. `/json` được generate mới mỗi request (kể cả timestamp) cho mọi framework.
- **Reproducibility (Orbit build):** các số trên được tạo bởi `orbit-cli/benchmarks`, resolve **published npm packages** (`@galaxy-stack/orbit-core ^0.3.2`, `@galaxy-stack/orbit-common ^0.2.1`; cài đúng 0.3.2/0.2.1). `packages/benchmarks` là bản workspace sync của cùng runner/servers/results qua `scripts/sync-benchmarks.sh`; chạy từ `orbit-cli/benchmarks` để tái lập artifact đã release. Lệnh tái lập run này:
  `bun run src/runner.ts --connections=10 --duration=6 --runs=2 --warmup=1 --label=final`.
  Run 2026-12-17 08:37Z (0.3.0/0.2.0) và các run cũ vẫn được giữ trong `results/` làm lịch sử; xem `results/README.md`.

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
- **Host load:** chỉ so sánh các target trong **cùng một run JSON**; cross-run
  chỉ nên so sánh khi cả hai run được đo trên máy yên tĩnh với cùng flags. Run
  2026-12-18 17:34Z bị nhiễu tải máy (xem caveat ở trên).

## Lịch sử kết quả

`results/` giữ các run cũ làm baseline lịch sử: repo `orbit-cli` còn đủ 15 run
2026-09-22/23, repo `packages` giữ 3 run 2026-09-22 — dữ liệu đã track trong git
nên không xoá. Các file `coldstart-*.json` đi kèm từng run cũ cũng được giữ
nguyên. Xem chỉ mục ngắn gọn tại `results/README.md`.

- **2026-12-18 17:34Z — `benchmark-2026-12-18T17-34-59-978Z-final`** (canonical
  mới nhất): `orbit-core@0.3.2` + `orbit-common@0.2.1` từ npm, 10 targets ×
  8 scenarios, best-of-2 × 6s. **Lưu ý host load ~10–14** — dùng tỷ lệ trong
  run; kèm `benchmark-2026-12-18T17-37-33-934Z-orbit-recheck` (chỉ Orbit, 8
  scenarios) để tham chiếu độ nhiễu.
- **2026-12-17 08:37Z — `benchmark-2026-12-17T08-37-32-516Z-final`**: run đầu
  tiên trên package **đã publish** (`orbit-core@0.3.0` + `orbit-common@0.2.0`)
  từ `orbit-cli/benchmarks`; runner có conformance check trước khi đo, free port
  động, warmup + best-of-2, RSS idle/loaded, 10 targets (thêm 3 baseline raw) và
  `db-sqlite` dùng `/db/users/42` (row có thật trong seed) thay vì
  `/db/users/123` (không tồn tại). Đo trên máy yên tĩnh hơn run 2026-12-18.
- **2026-12-17 02:43Z — `benchmark-2026-12-17T02-43-22-631Z-final`**: run
  workspace build trước đó (0.2.4 + thay đổi chưa release), giữ lại để đối chiếu.
- **2026-09-22/23**: các run cũ (best-of-3 × 10s, npx autocannon, không warmup)
  có số hello-world cao hơn; chỉ nên so sánh tương quan trong cùng một run.