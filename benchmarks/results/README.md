# Benchmark results index

Thư mục này chứa JSON + Markdown của từng lần chạy canonical
`orbit-cli/benchmarks`, cùng các file `coldstart-*.json` lịch sử từ 2026-09-22/23.
Runner hiện tại: **10 targets × 11 scenarios**, autocannon 9.0.0, 10 connections,
warmup + best-of-N × 4–10s (canonical 2026-12-23: 6s × best-of-3), có `--pipelining`
và sweep connections/pipelining; conformance check **110/110** trước khi đo. JSON backward-compatible: các field cũ
(`requestsPerSec`, `latencyAvg`, `latencyP50`, `latencyP99`, `latencyMax`,
`throughput`, `errors`, `timeouts`, `runs`, `connections`) giữ nguyên, thêm
`latencyP90`, `latencyP99_9`, `non2xx`, `runsMin/Max/Median`, `spread`,
`pipelining`, `loadAvg`; sweep nằm ở `sweep[]` (chỉ có khi truyền flag sweep).

Bản tóm tắt gọn cho lead/docs (versions, flags, load, bảng Orbit-vs-best, sweep, caveats): [`canonical-summary.md`](canonical-summary.md).

## Các run chính

| Run (UTC) | Files | Orbit packages | Ghi chú |
|---|---|---|---|
| 2026-12-23 09:24Z | `benchmark-2026-12-23T09-24-33-034Z-final-orbit-041.{json,md}` | `@galaxy-stack/orbit-core@0.4.1` + `@galaxy-stack/orbit-common@0.3.0` (npm) | Parity recheck Orbit-only (9 scenarios, 6s × best-of-2, load 5.43→5.77, 9/9 conformance); 0.4.1 là patch re-export-only, cùng hot path. |
| 2026-12-23 09:21Z | `benchmark-2026-12-23T09-21-57-839Z-final-stream-recheck.{json,md}` | `@galaxy-stack/orbit-core@0.4.0` + `@galaxy-stack/orbit-common@0.3.0` (npm) | Streaming recheck (10 targets, 1 scenario, 6s × best-of-3, load 5.06→6.50, 10/10 conformance): Orbit 9,339 req/s (spread 1.03×; rank 5/10, 0.90× Raw node:http). |
| 2026-12-23 09:18Z | `benchmark-2026-12-23T09-18-12-362Z-final-sweep.{json,md}` | `@galaxy-stack/orbit-core@0.4.0` + `@galaxy-stack/orbit-common@0.3.0` (npm) | Sweep (10 targets × 2 scenarios × 4 groups, 3s × best-of-2, load 7.50→5.06, 20/20 conformance): `hello-world` + `large-body`; connections 10/50, pipelining 1/10. Orbit best ở `hello-world` connections 10/50 (45,093 / 43,205). |
| 2026-12-23 09:04Z | `benchmark-2026-12-23T09-04-17-356Z-final.{json,md}` | `@galaxy-stack/orbit-core@0.4.0` + `@galaxy-stack/orbit-common@0.3.0` (npm) | **Canonical mới nhất**: 10 targets × 11 scenarios, 110/110 conformance, 0 errors/timeouts/non-2xx, autocannon 9.0.0, 10 conn, 6s × best-of-3 (warmup 2s), load 1m 5.94→7.80 (Orbit scenarios 5.66–7.93). Host load caveat: Orbit chạy đầu scenario, raw baselines chạy sau ở load thấp hơn (avg 5.06/5.20) → đọc tỷ lệ trong-run thận trọng. |
| 2026-12-18 17:34Z | `benchmark-2026-12-18T17-34-59-978Z-final.json` / `.md` | `@galaxy-stack/orbit-core@0.3.2` + `@galaxy-stack/orbit-common@0.2.1` (npm) | Canonical 2026-12-18 (trước khi có metrics mở rộng + 3 scenario nâng cao, 8 scenarios); 80/80 conformance, 0 errors/timeouts. **Đo trên host đang tải nặng (load ~10–14)** — xem caveat dưới. |
| 2026-12-18 17:37Z | `benchmark-2026-12-18T17-37-33-934Z-orbit-recheck.json` / `.md` | `@galaxy-stack/orbit-core@0.3.2` + `@galaxy-stack/orbit-common@0.2.1` (npm) | Recheck chỉ Orbit (8 scenarios), chạy ngay sau run full để ước lượng độ nhiễu host. |
| 2026-12-23 06:58Z | `benchmark-2026-12-23T06-58-48-496Z-preopt-11b.json` / `.md` | workspace build (`orbit-core 0.3.2` + `orbit-common 0.2.1`, chưa có tối ưu mới) | **Baseline trước tối ưu** với runner mới: 10 targets × 11 scenarios, 110/110 conformance, 0 errors/timeouts/non-2xx, autocannon 7.15.0 (workspace), 2s × best-of-2, load ~7–8 (1m dao động 4.8–16.5 trong run). Dùng để so sánh tỷ lệ Orbit-vs-competitor sau tối ưu. |
| 2026-12-23 08:12Z | `benchmark-2026-12-23T08-12-08-746Z-phase2-orbit-quiet.{json,md}` | workspace build — Phase-2 core `4b675cde` (patched), common `eaee71a9` | Orbit-only (11 scenarios), 2s × best-of-2, load 1m 3.7→6.1; quiet-window check, no within-run competitor; xem `ab-notes.md`. |
| 2026-12-23 08:10Z | `benchmark-2026-12-23T08-10-15-896Z-phase2-11.{json,md}` | workspace build — Phase-2 core `4f7fab74` (pre-patch), common `eaee71a9` | Snapshot A/B Phase-2: 10 targets × 11 scenarios, 110/110, autocannon 9.0.0, 2s × best-of-2, 0 errors, Orbit chạy ở load 1m 6.9–11.3 (run-order + spike bias) → **không dùng ratio của run này làm kết luận**; xem `ab-notes.md`. |
| 2026-12-23 07:58Z | `benchmark-2026-12-23T07-58-19-527Z-phase1-11b.{json,md}` | workspace build — Phase-1 core `c37de57f`, common `eaee71a9` | Phase-1 reference trong cửa sổ load thấp hơn (Orbit 2.5–4.4, 1m start 2.51; 10 targets × 11 scenarios, 110/110, 2s × best-of-2). |
| 2026-12-23 07:25Z | `benchmark-2026-12-23T07-25-42-172Z-phase1-11.json` / `.md` | workspace build — **Phase-1** (core sha `c37de57f`, common sha `eaee71a9`; features, chưa có Phase-2 perf) | Snapshot A/B sau Phase-1: 10 targets × 11 scenarios, 110/110, autocannon 9.0.0, 2s × best-of-2, 0 errors/timeouts/non-2xx, load 1m 9.2→13.4 (dao động 4.5–29.9). Không phải run canonical; xem `ab-notes.md` cho so sánh trong-run với preopt-11c (+17.4% geo mean ratio, nhiễu cao). |
| 2026-12-23 07:13Z | `benchmark-2026-12-23T07-13-35-907Z-preopt-11c.json` / `.md` | workspace build — **dist cũ** (`orbit-core 0.3.2` + `orbit-common 0.2.1`), **deps mới** | Baseline trước tối ưu với đúng bộ dependency của run canonical (autocannon 9.0.0, elysia 1.4.34, hono 4.13.28, fastify 5.12.10, express 5.3.0, NestJS 12.7.6): 10 targets × 11 scenarios, 110/110, 2s × best-of-2, load 1m 6.5→10.4 (dao động 6.4–18.0). Dùng làm baseline chính cho A/B Phase-1/Phase-2. |
| 2026-12-23 03:06Z | `benchmark-2026-12-23T03-06-42-850Z-preopt.json` / `.md` | workspace build (`0.3.2` + `0.2.1`) | Baseline trước tối ưu sớm: 4 targets × 5 scenarios (runner cũ, autocannon 7.15.0, 3s × best-of-2). Giữ làm mốc lịch sử; các run 11 scenarios (preopt-11b/11c, phase1-11/11b, phase2-11, canonical -final) thay thế nó cho A/B và số canonical. |
| 2026-12-17 08:37Z | `benchmark-2026-12-17T08-37-32-516Z-final.json` / `.md` | `@galaxy-stack/orbit-core@0.3.0` + `@galaxy-stack/orbit-common@0.2.0` (npm) | Canonical trước đó, đo trên máy yên tĩnh hơn; dùng làm baseline lịch sử. |
| 2026-12-17 02:43Z | `benchmark-2026-12-17T02-43-22-631Z-final.json` / `.md` | workspace build (0.2.4 + thay đổi chưa release) | Run trước khi publish; giữ để đối chiếu. |

Các run 2026-09-22/23 (best-of-3 × 10s, npx autocannon, không warmup) và
`coldstart-*.json` được giữ nguyên làm lịch sử; xem bảng chi tiết và phân tích
trong [../README.md](../README.md).

> **Lưu ý về bản quyền số liệu:** run preopt-11b đo trên workspace copy với
> autocannon 7.15.0 và dependency cũ hơn (`orbit-cli/benchmarks` đã bump lên
> autocannon 9.0.0 + framework mới hơn), nên **chỉ so sánh tỷ lệ trong cùng run**
> hoặc giữa các run cùng bộ dependency; không so sánh tuyệt đối với run canonical
> dùng autocannon 9.0.0.

## Ghi chú A/B tối ưu (workspace)

`ab-notes.md` ghi lại các snapshot A/B trên workspace build (preopt-11b, preopt-11c, phase1-11, phase2-11) với bảng tỷ lệ trong-run Orbit/best-competitor, nhận xét về độ nhiễu host và protocol canonical. Đây là **working notes**, không phải bảng kết quả công bố; số canonical nằm trong run `-final` và README.


## Caveat: các run A/B 2026-12-23 (preopt-11b/11c, phase1-11)

Các run A/B trên workspace dùng 2s × best-of-2 và đo trong lúc host load dao động
mạnh (1m avg ~8–10, có lúc 18–30; 8 logical cores). Vì vậy **không so sánh req/s
tuyệt đối giữa các run này**; dùng tỷ lệ trong-run Orbit/best-competitor và
`scripts/compare.mjs` (in geo-mean ratio change + per-target). Chi tiết bảng
so sánh và nhận xét nằm ở [`ab-notes.md`](ab-notes.md). Run canonical (sau khi
publish) dùng 4–6s × best-of-3 để giảm phương sai.

## Canonical run 2026-12-23 09:04Z — host load & ordering caveat

Run canonical (`-final`) đo trên host có tải nền: load 1m đầu 5.94 → cuối 7.80
(5m 6.41→6.21; 15m 6.47→5.90), autocannon 9.0.0, 10 conn, 6s × best-of-3,
110/110 conformance, 0 errors/timeouts/non-2xx. **Orbit chạy đầu mỗi scenario** ở
load 5.66–7.93 (avg 6.41), còn Raw Bun.serve fetch/routes chạy ở avg 5.06/5.20
(sau Orbit) và Fastify có lúc 11.44, Raw node:http có lúc 9.36 — tỷ lệ Orbit/raw
baseline bị thiên lệch một phần bởi thứ tự chạy + load từng target, không nên
over-claim. Orbit spreads: 1.04–1.26× cho hầu hết scenario; `path-params` 1.61×
(36,481 best of runs 36,481 / 22,683 / 31,648), `streaming` 1.51× (5,842 / 8,581 /
8,844) — đọc kèm `runs[]` trong JSON. Streaming recheck riêng (`-final-stream-recheck`)
cho Orbit 9,339 req/s (spread 1.03×), xác nhận streaming ổn định hơn khi chạy riêng.
Sweep chạy ở load ~5–7.5 (start 7.50 → end 5.06).
## Caveat: run 2026-12-18 17:34Z bị nhiễu host

Run 2026-12-18 17:34Z được đo khi máy đang tải nặng (load average ~10–14; Chrome,
ctx2, VS Code và các session khác chạy song song). So với run 2026-12-17 08:37Z
cùng flags, nhiều target giảm 20–41% (Raw Bun fetch/routes −33%, Elysia tới −22%,
NestJS Fastify tới −41%, Orbit −15% hello-world / −35% db-insert), trong khi
Fastify/Express/NestJS Express lại tăng 4–59% — tức chênh lệch cross-run bị chi
phối bởi host noise, **không phải Orbit regressed**. So sánh **tỷ lệ trong cùng
run** (các bảng trong `benchmark-2026-12-18T17-34-59-978Z-final.md`). Recheck
chỉ Orbit lúc 00:37 +07 (load ~13) cho hello-world 27,363 / json 23,701 /
path-params 29,795 / query-params 23,997 / body-parsing 21,141 / db-sqlite
24,979 / db-list 14,485 / db-insert 18,503 req/s — cao hơn run full 0.3.2 ở
8/8 scenario (host load giảm nhẹ), và so với run 08:37Z cao hơn ở 5/8, thấp hơn
nhẹ ở hello −1.6% / body −1.8% / db-insert −15.1%.

## Caveat: run 2026-12-23 06:58Z (preopt-11b)

Đo trên host đang tải (load 1m ~7–8 lúc bắt đầu/kết thúc, dao động 4.8–16.5
trong run; 8 logical cores), 2s × best-of-2 nên spread khá cao. Orbit
`db-sqlite` spread 1.34× (31,956 / 23,792); các scenario nâng cao ổn định hơn
(`large-json` 1.03×, `large-body` 1.13×, `streaming` 1.06× với streaming đã
chuẩn hoá pre-built chunk ở mọi server). Khi so sánh trước/sau tối ưu, dùng
best-of-2/3 × 3s+ và đối chiếu tỷ lệ Orbit-vs-competitor trong cùng run; xem
chi tiết từng run trong JSON (`runs`, `runsMin/Max/Median`, `spread`,
`loadAvg`) và chạy `bun run scripts/summarize.mjs <result.json>` để in bảng
tóm tắt.

Khuyến nghị: chạy lại full suite trên máy yên tĩnh (best-of-3 × 10s) trước khi
công bố số tuyệt đối cross-run.
