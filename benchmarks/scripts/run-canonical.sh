#!/bin/bash
# Canonical benchmark run (orbit-cli/benchmarks) — full suite + sweep + streaming recheck.
#
# Run ONLY after the new @galaxy-stack/orbit-core / orbit-common are published to npm
# and orbit-cli/benchmarks/package.json has been bumped + `bun install`ed.
#
# Usage:
#   bash scripts/run-canonical.sh                 # label=final, 4s x best-of-3 (default)
#   DURATION=6 LABEL=final bash scripts/run-canonical.sh   # when host load < ~6 at start
#   ORBIT_RECHECK=1 bash scripts/run-canonical.sh # adds Orbit-only noise recheck
#   SKIP_SWEEP=1 ...                              # skip sweep run
#
# Produces (in results/):
#   benchmark-<stamp>-<LABEL>.{json,md}                10 targets x 11 scenarios
#   benchmark-<stamp>-<LABEL>-sweep.{json,md}          hello-world + large-body, conn 10/50 & pipe 1/10
#   benchmark-<stamp>-<LABEL>-stream-recheck.{json,md} streaming only, 6s x best-of-3
#   benchmark-<stamp>-<LABEL>-orbit-recheck.{json,md}  optional Orbit-only recheck
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
bench_dir="$(cd "$here/.." && pwd)"
cd "$bench_dir"

DURATION="${DURATION:-4}"
RUNS="${RUNS:-3}"
WARMUP="${WARMUP:-2}"
SWEEP_DURATION="${SWEEP_DURATION:-3}"
SWEEP_RUNS="${SWEEP_RUNS:-2}"
SWEEP_WARMUP="${SWEEP_WARMUP:-1}"
STREAM_DURATION="${STREAM_DURATION:-6}"
STREAM_RUNS="${STREAM_RUNS:-3}"
LABEL="${LABEL:-final}"
ORBIT_RECHECK="${ORBIT_RECHECK:-0}"
SKIP_SWEEP="${SKIP_SWEEP:-0}"
SKIP_STREAM_RECHECK="${SKIP_STREAM_RECHECK:-0}"

pkgver() {
  bun -e "try { const p = Bun.resolveSync(process.argv[1] + '/package.json', process.cwd()); console.log((await Bun.file(p).json()).version); } catch { console.log('?'); }" "$1" 2>/dev/null || echo '?'
}

echo "== Orbit canonical benchmark run =="
echo "dir:       $bench_dir"
echo "date:      $(date '+%Y-%m-%d %H:%M:%S %Z')"
echo "host load: $(uptime | sed 's/.*load averages*: //')"
echo "runtime:   bun $(bun -v), node $(node -v), autocannon $(pkgver autocannon)"
echo "orbit:     core $(pkgver @galaxy-stack/orbit-core) + common $(pkgver @galaxy-stack/orbit-common) (npm)"
echo "targets:   elysia $(pkgver elysia), hono $(pkgver hono), fastify $(pkgver fastify), express $(pkgver express), nestjs $(pkgver @nestjs/core)"
echo "npm view:  core $(npm view @galaxy-stack/orbit-core version 2>/dev/null || echo '?'), common $(npm view @galaxy-stack/orbit-common version 2>/dev/null || echo '?')"
echo "flags:     core ${DURATION}s x best-of-${RUNS} (warmup ${WARMUP}s) | sweep ${SWEEP_DURATION}s x best-of-${SWEEP_RUNS} | label ${LABEL}"
echo

echo "== 1. Conformance (110/110 expected) =="
bun run src/runner.ts --conformance-only | tee "/tmp/orbit-canonical-${LABEL}-conformance.log"
echo

echo "== 2. Core suite: 10 targets x 11 scenarios =="
bun run src/runner.ts --connections=10 --duration="$DURATION" --runs="$RUNS" --warmup="$WARMUP" --label="$LABEL" | tee "/tmp/orbit-canonical-${LABEL}.log"
echo

if [ "$SKIP_SWEEP" != "1" ]; then
  echo "== 3. Sweep: hello-world + large-body (connections 10,50; pipelining 1,10) =="
  bun run src/runner.ts \
    --scenario=hello-world,large-body \
    --sweep-scenarios=hello-world,large-body \
    --connections-sweep=10,50 \
    --pipelining-sweep=1,10 \
    --connections=10 --duration="$SWEEP_DURATION" --runs="$SWEEP_RUNS" --warmup="$SWEEP_WARMUP" \
    --sweep-duration="$SWEEP_DURATION" --sweep-runs="$SWEEP_RUNS" --sweep-warmup="$SWEEP_WARMUP" \
    --label="${LABEL}-sweep" | tee "/tmp/orbit-canonical-${LABEL}-sweep.log"
  echo
fi

if [ "$SKIP_STREAM_RECHECK" != "1" ]; then
  echo "== 4. Streaming recheck =="
  bun run src/runner.ts --scenario=streaming --connections=10 --duration="$STREAM_DURATION" --runs="$STREAM_RUNS" --warmup="$WARMUP" --label="${LABEL}-stream-recheck" | tee "/tmp/orbit-canonical-${LABEL}-stream-recheck.log"
  echo
fi

if [ "$ORBIT_RECHECK" = "1" ]; then
  echo "== 5. Orbit-only noise recheck =="
  bun run src/runner.ts --targets=Orbit --connections=10 --duration="$DURATION" --runs="$RUNS" --warmup="$WARMUP" --label="${LABEL}-orbit-recheck" | tee "/tmp/orbit-canonical-${LABEL}-orbit-recheck.log"
  echo
fi

echo "== Result files =="
ls -t results/benchmark-*-"${LABEL}"*.json | head -10
echo
CORE_JSON="$(ls -t results/benchmark-*-"${LABEL}".json | head -1)"
echo "== Summary: $CORE_JSON =="
bun run scripts/summarize.mjs "$CORE_JSON"
