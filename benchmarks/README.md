# Orbit Benchmarks

Benchmark hiệu năng thực tế so sánh Orbit với các framework phổ biến và các
baseline runtime thuần (raw). Suite nằm trong repo [orbit-cli](https://github.com/galaxy-orbit/orbit-cli)
(canonical) và được đồng bộ sang `packages/benchmarks` trong repo packages bằng
`bash scripts/sync-benchmarks.sh`.

Bộ đo hiện tại: **10 targets × 11 scenarios**, autocannon 9.0.0, đo latency
avg/p50/p90/p99/p99.9/max, throughput, errors/timeouts/non-2xx, spread giữa các
lượt, cold start, RSS idle/loaded, host load average; hỗ trợ `--pipelining` và
sweep theo connections/pipelining.

## Targets (10)

| Target | Runtime | Loại | Stack (version đã cài) |
|---|---|---|---|
| **Orbit** | Bun 1.4.5 | Full framework (DI, decorators, pipeline) | orbit-core 0.3.2 + orbit-common 0.2.1 (npm; bản workspace dùng `workspace:*`) |
| Elysia | Bun 1.4.5 | Micro framework | elysia 1.4.34 |
| Hono | Bun 1.4.5 | Micro framework | hono 4.13.28 |
| Fastify | Node 26.9.0 | Framework | fastify 5.12.10 |
| Express | Node 26.9.0 | Micro framework | express 5.3.0 |
| NestJS + Express | Node 26.9.0 | Full framework | @nestjs/* 12.7.6 + express 5.3.0 |
| NestJS + Fastify | Node 26.9.0 | Full framework | @nestjs/* 12.7.6 + fastify 5.12.10 |
| Raw Bun.serve (fetch) | Bun 1.4.5 | Baseline | Bun.serve single fetch handler, manual routing |
| Raw Bun.serve (routes) | Bun 1.4.5 | Baseline | Bun.serve native `routes` table |
| Raw node:http | Node 26.9.0 | Baseline | node:http + node:sqlite |

Các baseline raw cho biết trần throughput của từng runtime khi không có framework
nào — khoảng cách giữa Orbit và baseline chính là chi phí của DI + decorators +
pipeline.

> **Phiên bản dependency benchmark (đã kiểm tra bằng `bun audit` = 0 lỗ hổng):**
> fastify 5.12.10, hono 4.13.28 (giữ nhánh 4.x), express 5.3.0, elysia 1.4.34,
> @nestjs/{common,core,platform-express,platform-fastify} 12.7.6 (kéo theo multer
> 2.5.0, express 5.3.0, fastify 5.12.10), @fastify/view 12.0.1, autocannon 9.0.0
> (kéo theo semver 7.8.6; fast-uri 3.1.9/4.2.4), class-transformer 0.5.1,
> reflect-metadata 0.2.2, rxjs 7.8.2. Runner tự đọc version đã cài từ
> `node_modules` và ghi vào `meta.targets` mỗi lần chạy.

## Yêu cầu

- **Bun ≥ 1.2** (khuyến nghị 1.4.x) — chạy Orbit, Elysia, Hono và raw Bun baselines
- **Node.js ≥ 22.5** (khuyến nghị 26.x) — chạy Express, Fastify, NestJS và raw node:http (cần `node:sqlite`)
- `autocannon` cài cục bộ qua `bun install` (devDependency, 9.0.0); runner tự tìm
  `node_modules/.bin/autocannon`, fallback sang `autocannon` trên PATH

## Cài đặt và chạy

```bash
git clone https://github.com/galaxy-orbit/orbit-cli.git
cd orbit-cli/benchmarks
bun install

# Full suite: 10 targets x 11 scenarios, warmup + best-of-3 (mặc định)
bun run src/runner.ts

# Nhanh hơn (5s/lượt, best-of-3)
bun run src/runner.ts --duration=5

# Một hoặc vài scenario / target cụ thể
bun run src/runner.ts --scenario=db-sqlite
bun run src/runner.ts --scenario=hello-world,db-sqlite,large-json --targets='Orbit,NestJS Express'

# Chỉ kiểm tra conformance (110/110 request mẫu)
bun run src/runner.ts --conformance-only

# Tải cao hơn + pipelining
bun run src/runner.ts --connections=50 --pipelining=4 --duration=5

# Sweep connections / pipelining
bun run src/runner.ts --targets='Orbit,Elysia,Hono,NestJS Express' --scenario=hello-world,large-body \
  --duration=4 --runs=2 --connections-sweep=1,10,50,100 --pipelining-sweep=1,2,4

# Sweep chọn lọc: mỗi scenario một dãy connections
bun run src/runner.ts --targets='Orbit,Elysia' --sweep="hello-world:1,10,50,100;large-body:10,50"

# Quick baseline trên workspace copy (packages/benchmarks), tự in summary
cd ../../packages/benchmarks
DURATION=3 RUNS=2 LABEL=quick-baseline bash scripts/quick-baseline.sh

# So sánh 2 run (tỷ lệ trong-run, chống nhiễu host load)
bun run scripts/compare.mjs results/<baseline>.json results/<candidate>.json
```

### Scripts hỗ trợ

| Script | Mục đích |
|---|---|
| `scripts/summarize.mjs <result.json>` | In bảng tóm tắt trong-run: rank của Orbit theo scenario, tỷ lệ vs best competitor, danh sách loss, spread, p99.9, sweep; dùng `--orbit=<tên target>` nếu Orbit có tên khác |
| `scripts/quick-baseline.sh` | Chạy runner trên bản workspace (`packages/benchmarks`) với env `DURATION`/`RUNS`/`WARMUP`/`LABEL`/`TARGETS`/`SCENARIO`, ghi version workspace + host load rồi gọi `summarize.mjs`. Script nằm trong cả `orbit-cli/benchmarks/scripts` và `packages/benchmarks/scripts` (sync script không copy thư mục `scripts/`, cần copy tay khi sửa) |
| `scripts/compare.mjs <baseline.json> <candidate.json>` | So sánh 2 run (vd. pre-opt vs post-opt) bằng **tỷ lệ trong cùng run**: Orbit req/s + ratio vs best competitor từng scenario, mức thay đổi ratio, và geometric mean ratio Orbit/target cho từng đối thủ — dùng khi host load khác nhau giữa 2 run |
| `scripts/readme-canonical.mjs <final.json> [sweep.json] [stream-recheck.json]` | Ghép sẵn section README hoàn chỉnh từ các file canonical (metadata/versions/load/conformance + bảng req/s 10×11 + Orbit vs best competitor + wins + bảng sweep) — dùng để điền `## Kết quả` sau run canonical, tránh chép tay sai số |
| `scripts/tables.mjs <result.json>` | Xuất bảng Markdown sẵn sàng dán vào README từ JSON: metadata (host/load/flags/versions), targets, ma trận req/s 10 targets × 11 scenarios (Orbit cột đầu, best in đậm), bảng Orbit vs best competitor (ratio, rank, p99/p99.9), cold start & RSS, và bảng sweep (req/s + p99.9) nếu có |
| `scripts/run-canonical.sh` | Chạy đúng protocol canonical: (1) conformance 110/110, (2) core 10 targets × 11 scenarios (mặc định `DURATION=4 RUNS=3`; dùng `DURATION=6` khi host load < ~6 lúc bắt đầu), (3) sweep `hello-world,large-body` connections 10/50 + pipelining 1/10 (`-final-sweep`), (4) streaming recheck (`-final-stream-recheck`), (5) tùy chọn Orbit-only recheck (`ORBIT_RECHECK=1`). Env: `DURATION`/`RUNS`/`WARMUP`/`SWEEP_*`/`STREAM_*`/`LABEL`/`SKIP_SWEEP`/`SKIP_STREAM_RECHECK`/`ORBIT_RECHECK` |

Kết quả được lưu vào `results/` dưới dạng JSON + Markdown
(`benchmark-<timestamp>.json/.md`, thêm `-<label>` nếu có `--label`), gồm
metadata máy, host load average, methodology, conformance, requests/sec,
latency, throughput, spread, cold start, RSS idle/loaded và sweep (nếu chạy).

> **Compile lại NestJS servers** (sau khi sửa `servers/nestjs-*.ts`):
> ```bash
> bun build servers/nestjs-express.ts --target=node --format=esm --packages=external --outfile=compiled/nestjs-express.js
> bun build servers/nestjs-fastify.ts --target=node --format=esm --packages=external --outfile=compiled/nestjs-fastify.js
> ```
> `compiled/nestjs-*.js` là bản build được runner chạy (`server/nestjs-*.ts` là
> source). Hai file `compiled/nestjs-*.mjs` là bản cũ từ 2026-09, chỉ giữ lại
> làm lịch sử và không được runner dùng.

### Các tham số

| Flag | Mặc định | Ý nghĩa |
|---|---|---|
| `--connections=10` | `10` | Số kết nối đồng thời của autocannon |
| `--duration=10` | `10` | Giây đo mỗi lượt |
| `--runs=3` | `3` | Số lượt đo, lấy kết quả cao nhất (best-of-N) |
| `--warmup=2` | `min(2, max(1, duration/3))` | Giây warmup trước khi đo (không ghi vào kết quả) |
| `--pipelining=1` | `1` | Số request pipeline mỗi connection (autocannon `-p`) |
| `--scenario=a,b` | tất cả | Lọc scenario |
| `--targets=Orbit,Fastify` | tất cả | Lọc target (tên đầy đủ hoặc tên ngắn) |
| `--label=final` | – | Hậu tố tên file kết quả |
| `--conformance-only` | – | Chỉ chạy kiểm tra conformance rồi thoát |
| `--connections-sweep=1,10,50` | – | Sweep connections cho các scenario đang chọn |
| `--pipelining-sweep=1,2,4,8` | – | Sweep pipelining cho các scenario đang chọn (connections = `--connections`) |
| `--sweep="hello-world:1,10;db-sqlite:10,50"` | – | Sweep connections theo từng scenario (`scenario:v1,v2` cách nhau bởi `;`) |
| `--sweep-scenarios=hello-world,db-sqlite` | `--scenario`, nếu không có thì `hello-world,json-serialization,db-sqlite` | Scenario áp cho `--connections-sweep` / `--pipelining-sweep` |
| `--sweep-duration=SEC` | `--duration` | Giây đo mỗi điểm sweep |
| `--sweep-runs=N` | `--runs` | Số lượt mỗi điểm sweep |
| `--sweep-warmup=SEC` | `--warmup` | Warmup mỗi điểm sweep |

Sweep chỉ chạy khi truyền một trong ba flag sweep; mỗi điểm sweep dùng đúng
URL/payload của scenario, có warmup + best-of-N riêng và chạy khi target còn
đang bật (không khởi động lại server). Kết quả sweep nằm ở `sweep[]` trong JSON
và có section bảng riêng trong Markdown.

## Scenarios (11)

Tám scenario cũ giữ nguyên endpoint/payload để so sánh được với baseline trước
tối ưu; ba scenario nâng cao dùng chung một payload generator copy byte-identical
vào cả 10 server.

| Scenario | Request | Kiểm tra / payload |
|---|---|---|
| `hello-world` | `GET /` | `{ message: 'Hello World!' }` |
| `json-serialization` | `GET /json` | Object lồng nhau phức tạp (address, tags, metadata) |
| `path-params` | `GET /users/123` | `{ id: '123', name: 'User 123' }` |
| `query-params` | `GET /search?q=test&page=1&limit=10` | `{ q, page: 1, limit: 10 }` |
| `body-parsing` | `POST /users` (JSON) | Echo body + `id` số (200/201) |
| `db-sqlite` | `GET /db/users/42` | Row thật từ SQLite (seed 1..100) |
| `db-list` | `GET /db/users` | 50 row, ~2.7KB JSON |
| `db-insert` | `POST /db/users` (JSON) | INSERT prepared statement + trả row |
| `large-json` | `GET /large` | 200 JSON **51,061 bytes** (250 item: summary + items[250] với tags/meta lồng nhau); generate lại mỗi request; conformance kiểm tra đúng JSON và đúng 51,061 bytes |
| `large-body` | `POST /large-body` (JSON **16,388 bytes**) | Body 200 item `{id,name,note:'payload-'.repeat(4),value:(i*17)%1000}`; response `{ count: 200, total: 92300, ok: true }` (200/201) |
| `streaming` | `GET /stream` | 200 `text/plain; charset=utf-8`, **65,536 bytes** = 8 chunk × 8,192 bytes `'0123456789abcdef'.repeat(512)`; conformance kiểm tra exact content + content-type + byte count |

Cách hiện thực `streaming` (giữ bản chất stream, không buffer toàn bộ):

- Orbit, Elysia, Hono, Raw Bun.serve (fetch/routes): trả `Response` với `ReadableStream` 8 chunk. Chunk 8KB được encode sẵn một lần ở module level (`STREAM_BYTES`) và enqueue lại cho mỗi request.
- Fastify: `Readable.from(8 chunk)` (mỗi chunk là một `Buffer` 8KB dựng sẵn).
- Express, Raw node:http: `res.write(buffer)` 8 lần rồi `res.end()` (Node tự chunked).
- NestJS (Express + Fastify): `StreamableFile(Readable.from(...))` — chạy đúng
  trên cả Nest 12.7.6 và bản 12.0.4 trong workspace; conformance kiểm tra đủ
  header/byte count/hash.

## Methodology (công bằng & tái lập được)

- **Conformance trước khi đo:** mỗi target phải trả đúng status + JSON/bytes cho
  cả 11 scenario (bỏ qua timestamp) thì mới được đo. Nếu lệch, runner báo lỗi và
  bỏ qua target đó — tránh đo nhầm response 404 hay payload khác nhau.
  Tổng: **110 checks** (10 × 11).
- **Free ephemeral port:** mỗi target khởi động trên một cổng trống lấy từ OS
  (`PORT` env), không đụng cổng cố định.
- **Warmup + best-of-N:** mỗi scenario chạy 1 lượt warmup rồi N lượt đo; kết quả
  `requestsPerSec` là lượt cao nhất; JSON giữ `runs[]`, `runsMin`, `runsMax`,
  `runsMedian` và `spread = runsMax / runsMin` (1.0 khi N=1).
- **Latency & lỗi:** avg, p50, p90, p99, p99.9, max (ms) từ histogram của
  autocannon; `errors`, `timeouts`, `non2xx`; `throughput` (bytes/s).
- **Host load:** `os.loadavg()` (1m/5m/15m) ghi lúc bắt đầu/kết thúc run
  (`meta.host.loadAvgAtStart/End`) và trước/sau từng scenario (`results[].loadAvg`).
  Dùng để phát hiện run bị nhiễu — luôn ưu tiên **tỷ lệ trong cùng run**.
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
  thuộc máy — luôn chạy lại trên máy bạn để so sánh. Run trên máy đang tải nặng
  (load ~4+) có thể lệch 20–40% giữa các target; ghi lại load average và so sánh
  tỷ lệ trong run thay vì số tuyệt đối giữa các run.
- **Dependency & version:** `orbit-cli/benchmarks` cài `@galaxy-stack/orbit-core` và
  `@galaxy-stack/orbit-common` từ npm (semver trong `package.json`); bản
  `packages/benchmarks` dùng `workspace:*`. Các framework khác (elysia, hono,
  fastify, express, NestJS…) được **pin đúng version trong `package.json`**; runner
  đọc version thực tế từ `node_modules` và ghi vào `meta.targets[].version` mỗi lần
  chạy (kèm `meta.methodology.tool` = version autocannon phát hiện được).
- **Conformance-only:** `bun run src/runner.ts --conformance-only` chỉ chạy 110
  request mẫu (10 targets × 11 scenarios) rồi in `Conformance: 110/110 passed`,
  exit code 1 nếu có lỗi — dùng trước mỗi run canonical.
- **Canonical protocol:** `bash scripts/run-canonical.sh` chạy lần lượt: conformance
  110/110 → core suite 10×11 (`--duration=4 --runs=3 --warmup=2` mặc định, hoặc
  `DURATION=6` khi host load < ~6 lúc bắt đầu; host load > ~8 thì giữ 4s) → sweep `hello-world,large-body` (connections 10/50,
  pipelining 1/10) → streaming recheck → tùy chọn Orbit-only recheck. Mỗi phần ghi
  file JSON+MD riêng (`-final`, `-final-sweep`, `-final-stream-recheck`,
  `-final-orbit-recheck`); load average đầu/cuối run nằm ở `meta.host.loadAvgAtStart`
  /`loadAvgAtEnd`, từng scenario ở `results[].loadAvg`.

## Kết quả

### Run canonical gần nhất (đầy đủ 10 targets)

Run canonical đầy đủ gần nhất với **10 targets × 8 scenarios** là
`benchmark-2026-12-18T17-34-59-978Z-final` (autocannon 7.15.0, 6s × best-of-2,
Orbit 0.3.2/0.2.1). Run này **chưa** có 3 scenario mới và metrics mở rộng; nó
được giữ làm baseline lịch sử. Số liệu tóm tắt (req/s):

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

Cold start & memory (cùng run): Orbit 108ms / RSS idle 21.4MB / loaded 51.7MB;
NestJS Express 1,122ms / 88.3MB; NestJS Fastify 1,630ms / 100.8MB; raw Bun fetch
103ms / 13.9MB.

> **⚠️ Host load caveat của run 2026-12-18:** run đo trên máy tải nặng (load
> ~10–14), nhiều target giảm 20–41% so với run 08:37Z trong khi Fastify/Express/
> NestJS Express tăng 4–59% trên cùng code — cross-run deltas do host noise. Chi
> tiết + recheck chỉ Orbit: `results/benchmark-2026-12-18T17-34-59-978Z-final.md`
> và `results/README.md`.

### Baseline trước tối ưu (2026-12-23 06:58Z, runner mới 10 targets × 11 scenarios)

Run `benchmark-2026-12-23T06-58-48-496Z-preopt-11b` (autocannon 7.15.0, 10 conn,
pipelining 1, 2s × best-of-2, 1s warmup, load 1m ~7–8, dao động 4.8–16.5 trong run)
đo **10 targets × 11 scenarios** trên workspace build (`orbit-core 0.3.2` +
`orbit-common 0.2.1`, chưa có tối ưu mới; 110/110 conformance, 0 errors/timeouts/
non-2xx). Orbit: hello-world 37,124 / json-serialization 41,488 / path-params
37,760 / query-params 28,556 / body-parsing 26,200 / db-sqlite 31,956 / db-list
20,608 / db-insert 23,000 / large-json 4,044 / large-body 9,908 / streaming 9,652
req/s. Xếp hạng trong run: hạng 1 ở streaming (1.06× NestJS Express); hạng 2 ở
json-serialization, path-params, db-list, large-body; hạng 3 ở hello-world,
db-sqlite, db-insert; hạng 5 ở body-parsing, large-json; hạng 6 ở query-params.
Orbit thắng 11/11 trước Express, NestJS Express, NestJS Fastify; 10/11 trước
Fastify, Raw node:http; 8/11 trước Hono, Raw Bun routes; 5/11 trước Raw Bun fetch;
2/11 trước Elysia. Đây là mốc so sánh "trước tối ưu" cho A/B sau khi core/common
được tối ưu; run canonical mới (11 scenarios, runner mới, Orbit bản publish tiếp
theo) sẽ được ghi sau khi package được publish và lead chốt lịch. Baseline nhanh
cũ hơn `benchmark-2026-12-23T03-06-42-850Z-preopt` (4 targets × 5 scenarios, runner
cũ) vẫn được giữ làm mốc lịch sử.

### Tối ưu core/common (A/B trên workspace build)

Trước khi publish bản tối ưu, core/common được đo A/B trên bản workspace
(`packages/benchmarks`, cùng bộ dependency mới: autocannon 9.0.0, elysia 1.4.34,
hono 4.13.28, fastify 5.12.10, express 5.3.0, NestJS 12.7.6; 10 targets × 11
scenarios, 110/110 conformance, 2s × best-of-2, host load dao động mạnh nên chỉ so
sánh **tỷ lệ trong cùng run**; chi tiết + bảng đầy đủ ở `results/ab-notes.md`):

| Snapshot | File | Thay đổi | Geo mean ratio (Orbit / best competitor) |
|---|---|---|---|
| Pre-opt | `benchmark-2026-12-23T07-13-35-907Z-preopt-11c` | dist cũ (0.3.2/0.2.1), deps mới | baseline |
| Phase-1 | `benchmark-2026-12-23T07-25-42-172Z-phase1-11` | feature wiring (module re-exports, forwardRef, param shorthand, setGlobalPrefix, host routing, HttpStatus/exceptions/applyDecorators/mixin) — **chưa có Phase-2 perf** | **+17.4%** (nhiễu host cao; per-target không nhất quán) |
| Phase-2 (workspace) | `benchmark-2026-12-23T08-10-15-896Z-phase2-11` | tối ưu hot path (ALS skip, cache HTTP metadata, lazy OrbitResponse/Headers, telemetry gate, query parser, shared JSON Headers); Orbit chạy ở load 6.9–11.3 | run ratio nhiễu bởi run-order/load → dùng in-process A/B: hello −40%, path −43%, query −52%, body −27%, db-insert −18% (µs/req); xem `results/ab-notes.md` |
| Canonical | `benchmark-2026-12-23T...-final` | bản publish trên npm (orbit-core 0.4.0 / orbit-common 0.3.0) | (điền sau) |

**Phase-1 (feature wiring + fast path nhỏ):** pipeline fast path bỏ qua
`ExecutionContext` khi không có guard/interceptor/filter/pipe; lazy parse
query/body/header + sync param fast path; cache metadata param theo
controller+method; static-route index + indexed global routing; host matcher chỉ
chạy khi có route giới hạn host; giữ nguyên response fast path.

**Phase-2 (hot path):** bỏ ALS request scope + REQUEST binding khi không có
provider REQUEST/TRANSIENT-scoped; cache HTTP metadata (`@HttpCode`/`@Header`/
`@Redirect`/`@Render`) theo handler, bỏ 4 lần `Reflect.getMetadata` khi không
dùng; lazy `OrbitResponse` + lazy Headers map; gate telemetry (`Date.now`/object/
emit) sau listener check; giảm closure/await mỗi request trong
`RequestHandler.handle`; query-string parser nhanh hơn; shared immutable Headers
cho JSON response; ít microtask hơn trong dispatch.

Các số Phase-1 chỉ nên đọc là "không regress, xu hướng cải thiện" vì host load
giữa 2 run khác nhau (11c avg 1m ~10.2, phase1 avg ~8.2, spike tới 30). Run
`phase2-11` có Orbit chạy ở load 6.9–11.3 trong khi competitor chạy sau đó khi
load hạ — ratio trong-run bị thiên lệch bởi thứ tự chạy, nên **không** dùng
`compare.mjs` của run này để kết luận regress/improve. Bằng chứng load-independent
là A/B in-process của core2 (cùng process, interleaved, 5 vòng): dispatch
µs/req hello 7.50→4.52 (−40%), path 9.42→5.39 (−43%), query 16.11→7.78 (−52%),
body 9.73→7.09 (−27%), db-insert 13.35→10.97 (−18%), db-list noise; component
A/B: ALS skip −67%, cached controller read −52%, lazy OrbitResponse −72%, HTTP
metadata cache −89%, query parser −58%, shared JSON Headers −34%, telemetry gate
−64%. Run canonical (bản publish, 4–6s × best-of-3, cửa sổ yên tĩnh) là so sánh
end-to-end sạch cho bảng kết quả công bố.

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
- **Scenario nâng cao:** `large-json` đo chi phí serialize + truyền payload ~51KB
  (CPU/JSON chứ không chỉ routing); `large-body` đo parse body 16KB + tổng hợp;
  `streaming` đo đường truyền 64KB chia 8 chunk (băng thông + backpressure).
  Với các scenario này throughput tính theo request/s (mỗi request ~51–64KB), nên
  so sánh `throughput` (bytes/s) song song khi cần.
- **Sweep:** dùng để xem điểm bão hoà theo connections/pipelining; đọc cả
  `p99.9` (latency đuôi) chứ không chỉ req/s. Pipelining làm tăng req/s nhưng
  tăng latency đuôi — chọn cấu hình theo mục tiêu.
- **Host load:** chỉ so sánh các target trong **cùng một run JSON**; cross-run
  chỉ nên so sánh khi cả hai run được đo trên máy yên tĩnh với cùng flags và ghi
  rõ `loadAvg`.

## Reference (EN): JSON schema & flags

### Result JSON (backward-compatible additions; old parsers keep working)

```jsonc
{
  "meta": {
    "generatedAt": "ISO-8601",
    "host": { "platform", "arch", "release", "cpu", "cores", "totalMemGb",
              "loadAvgAtStart": [1, 5, 15], "loadAvgAtEnd": [1, 5, 15] },
    "runtimes": { "bun", "node" },
    "methodology": { "connections", "durationSec", "runs", "warmupSec",
                     "pipelining", "tool", "dbPath", "note" },
    "sweep": { "durationSec", "runs", "warmupSec",
               "groups": [{ "scenario", "axis", "values" }] }, // only with a sweep flag
    "targets": [{ "name", "runtime", "version", "group" }],
    "scenarios": ["hello-world", "..."]
  },
  "conformance": [{ "framework", "scenario", "ok", "status?", "detail?" }],
  "results": [{
    "framework", "scenario",
    "requestsPerSec",                       // best-of-N max
    "latencyAvg", "latencyP50", "latencyP90", "latencyP99", "latencyP99_9", "latencyMax",
    "throughput", "errors", "timeouts", "non2xx",
    "runs": [/* every measured req/s */],
    "runsMin", "runsMax", "runsMedian", "spread",   // spread = runsMax / runsMin
    "connections", "pipelining",
    "loadAvg": { "before": [1, 5, 15], "after": [1, 5, 15] }
  }],
  "coldStarts": [{ "framework", "coldStart", "rssIdle", "rssLoaded", "version?" }],
  "sweep": [{                               // only when a sweep flag is used
    "scenario", "axis": "connections" | "pipelining", "values": [1, 10, 50],
    "connections?", "pipelining?",          // the fixed axis for this group
    "results": [/* BenchmarkResult[] */]
  }]
}
```

### Flags (defaults unchanged)

- Existing: `--connections=10`, `--duration=10`, `--runs=3`,
  `--warmup=min(2,max(1,duration/3))`, `--scenario=a,b`, `--targets=Orbit,Fastify`,
  `--label=final`, `--conformance-only`.
- New: `--pipelining=N` (default 1); `--connections-sweep=v1,v2,...`;
  `--pipelining-sweep=v1,v2,...`; `--sweep="scenario:v1,v2;scenario2:v3"`;
  `--sweep-scenarios=a,b`; `--sweep-duration=SEC`; `--sweep-runs=N`;
  `--sweep-warmup=SEC`.
- Sweeps only run when one of `--connections-sweep`, `--pipelining-sweep` or
  `--sweep` is present. Scenario selection for `--connections-sweep` /
  `--pipelining-sweep`: `--scenario`, else `--sweep-scenarios`, else
  `hello-world,json-serialization,db-sqlite`.
- Every sweep point uses the scenario's URL/payload and gets its own warmup +
  best-of-N. With `--pipelining=N`, `--connections-sweep` sweeps connections
  at that fixed pipelining; `--pipelining-sweep` sweeps pipelining at
  `--connections`.

### Advanced scenarios (byte-identical in all 10 servers)

- `large-json`: `GET /large` → 200 JSON, exactly **51,061 bytes**: 250 items
  (`id`, `name`, `email`, `active`, `score`, `tags`, `meta.created`,
  `meta.nested.{a,b}`) + `summary {count:250, ok:true, version:'1.0'}`.
- `large-body`: `POST /large-body` with 16,388-byte JSON body (200 items,
  `batch:'large-body'`) → `{count:200, total:92300, ok:true}` (200 or 201).
- `streaming`: `GET /stream` → 200 `text/plain; charset=utf-8`, exactly
  **65,536 bytes**: 8 × 8,192-byte chunks of `'0123456789abcdef'.repeat(512)`.
  Streamed (ReadableStream / Node Readable / chunked writes), not buffered.

## Lịch sử kết quả

`results/` giữ các run cũ làm baseline lịch sử: 15 run 2026-09-22/23 (runner cũ,
best-of-3 × 10s), 4 run canonical 2026-12-17/18 (8 scenarios, autocannon 7.15.0),
các run preopt/phase1 2026-12-23 (10 targets × 11 scenarios) và các file
`coldstart-*.json`. Xem chỉ mục ngắn gọn tại `results/README.md`; ghi chú A/B
tối ưu (working notes) tại `results/ab-notes.md`.

- **2026-12-18 17:34Z — `benchmark-2026-12-18T17-34-59-978Z-final`**: run
  canonical đầy đủ gần nhất (10 targets × 8 scenarios, Orbit 0.3.2/0.2.1);
  **host load ~10–14** — dùng tỷ lệ trong run; kèm
  `benchmark-2026-12-18T17-37-33-934Z-orbit-recheck`.
- **2026-12-17 08:37Z — `benchmark-2026-12-17T08-37-32-516Z-final`**: run đầu
  tiên trên package đã publish (Orbit 0.3.0/0.2.0), 10 targets × 8 scenarios.
- **2026-12-17 02:43Z — `benchmark-2026-12-17T02-43-22-631Z-final`**: run
  workspace build 0.2.4 + thay đổi chưa release.
- **2026-12-23 07:25Z — `benchmark-2026-12-23T07-25-42-172Z-phase1-11`**: snapshot
  A/B sau Phase-1 (10 targets × 11 scenarios, 110/110, workspace build, autocannon
  9.0.0, 2s × best-of-2) — xem `results/ab-notes.md`.
- **2026-12-23 07:13Z — `benchmark-2026-12-23T07-13-35-907Z-preopt-11c`**: baseline
  trước tối ưu với bộ dependency mới (autocannon 9.0.0, elysia 1.4.34, hono 4.13.28,
  fastify 5.12.10, express 5.3.0, NestJS 12.7.6), dist cũ — baseline chính cho A/B
  Phase-1/Phase-2.
- **2026-12-23 06:58Z — `benchmark-2026-12-23T06-58-48-496Z-preopt-11b`**: baseline
  trước tối ưu với runner mới (10 targets × 11 scenarios, 110/110 conformance,
  workspace build, autocannon 7.15.0 + dependency cũ, 2s × best-of-2).
- **2026-12-23 03:06Z — `benchmark-2026-12-23T03-06-42-850Z-preopt`**: baseline
  trước tối ưu sớm (4 targets × 5 scenarios, runner cũ, workspace build).
- **2026-09-22/23**: các run cũ (best-of-3 × 10s, npx autocannon, không warmup)
  có số hello-world cao hơn; chỉ nên so sánh tương quan trong cùng một run.
