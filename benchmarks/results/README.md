# Benchmark results index

Thư mục này chứa JSON + Markdown của từng lần chạy canonical
`orbit-cli/benchmarks`, cùng các file `coldstart-*.json` lịch sử từ 2026-09-22/23.
Runner hiện tại: 10 targets × 8 scenarios, autocannon 7.15.0, 10 connections,
warmup 1s + best-of-2 × 6s (flags: `--connections=10 --duration=6 --runs=2 --warmup=1 --label=final`),
conformance check 80/80 trước khi đo.

## Các run chính

| Run (UTC) | Files | Orbit packages | Ghi chú |
|---|---|---|---|
| 2026-12-18 17:34Z | `benchmark-2026-12-18T17-34-59-978Z-final.json` / `.md` | `@galaxy-stack/orbit-core@0.3.2` + `@galaxy-stack/orbit-common@0.2.1` (npm) | Canonical mới nhất; 80/80 conformance, 0 errors/timeouts. **Đo trên host đang tải nặng (load ~10–14)** — xem caveat dưới. |
| 2026-12-18 17:37Z | `benchmark-2026-12-18T17-37-33-934Z-orbit-recheck.json` / `.md` | `@galaxy-stack/orbit-core@0.3.2` + `@galaxy-stack/orbit-common@0.2.1` (npm) | Recheck chỉ Orbit (8 scenarios), chạy ngay sau run full để ước lượng độ nhiễu host. |
| 2026-12-17 08:37Z | `benchmark-2026-12-17T08-37-32-516Z-final.json` / `.md` | `@galaxy-stack/orbit-core@0.3.0` + `@galaxy-stack/orbit-common@0.2.0` (npm) | Canonical trước đó, đo trên máy yên tĩnh hơn; dùng làm baseline lịch sử. |
| 2026-12-17 02:43Z | `benchmark-2026-12-17T02-43-22-631Z-final.json` / `.md` | workspace build (0.2.4 + thay đổi chưa release) | Run trước khi publish; giữ để đối chiếu. |

Các run 2026-09-22/23 (best-of-3 × 10s, npx autocannon, không warmup) và
`coldstart-*.json` được giữ nguyên làm lịch sử; xem bảng chi tiết và phân tích
trong [../README.md](../README.md).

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

Khuyến nghị: chạy lại full suite trên máy yên tĩnh (best-of-3 × 10s) trước khi
công bố số tuyệt đối cross-run.
