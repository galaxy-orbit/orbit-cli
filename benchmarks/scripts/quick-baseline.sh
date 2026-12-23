#!/bin/bash
# Quick baseline on the workspace copy (packages/benchmarks), using the current
# workspace build of @galaxy-stack/orbit-core + orbit-common.
#
# Usage:
#   bash scripts/quick-baseline.sh                  # full 10 targets x 11 scenarios, 3s x best-of-2
#   DURATION=5 RUNS=3 bash scripts/quick-baseline.sh
#   TARGETS='Orbit,Elysia,Hono,NestJS Express,NestJS Fastify,Raw Bun.serve (routes)' ...
#   LABEL=preopt bash scripts/quick-baseline.sh
#
# The script records the workspace package versions + host load average, runs
# the canonical runner and prints the Orbit-vs-competitor summary.
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
bench_dir="$(cd "$here/.." && pwd)"
cd "$bench_dir"

DURATION="${DURATION:-3}"
RUNS="${RUNS:-2}"
WARMUP="${WARMUP:-1}"
LABEL="${LABEL:-quick-baseline}"
TARGETS="${TARGETS:-}"
SCENARIO="${SCENARIO:-}"

pkgver() {
  # Resolve a package's version using Bun's resolver (handles hoisted workspace node_modules).
  bun -e "try { const p = Bun.resolveSync(process.argv[1] + '/package.json', process.cwd()); console.log((await Bun.file(p).json()).version); } catch { console.log('?'); }" "$1" 2>/dev/null || echo '?'
}

echo "== Orbit benchmark quick baseline =="
echo "dir:       $bench_dir"
echo "date:      $(date '+%Y-%m-%d %H:%M:%S %Z')"
echo "host load: $(uptime | sed 's/.*load averages*: //')"
echo "runtime:   bun $(bun -v), node $(node -v), autocannon $(pkgver autocannon)"
echo "orbit:     core $(pkgver @galaxy-stack/orbit-core) + common $(pkgver @galaxy-stack/orbit-common) (workspace)"
echo "targets:   elysia $(pkgver elysia), hono $(pkgver hono), fastify $(pkgver fastify), express $(pkgver express), nestjs $(pkgver @nestjs/core)"
echo "flags:     duration=${DURATION}s runs=${RUNS} warmup=${WARMUP}s label=${LABEL} targets=${TARGETS:-all} scenario=${SCENARIO:-all}"
echo

args=(--duration="$DURATION" --runs="$RUNS" --warmup="$WARMUP" --label="$LABEL")
if [ -n "$TARGETS" ]; then args+=(--targets="$TARGETS"); fi
if [ -n "$SCENARIO" ]; then args+=(--scenario="$SCENARIO"); fi

bun run src/runner.ts "${args[@]}" | tee "/tmp/orbit-baseline-${LABEL}.log"

result="$(ls -t results/benchmark-*-"${LABEL}".json | head -1)"
echo
echo "== Summary: $result =="
bun run scripts/summarize.mjs "$result"
