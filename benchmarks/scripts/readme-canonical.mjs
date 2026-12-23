#!/usr/bin/env bun
/**
 * Compose the canonical "Kết quả" README section from the canonical run files:
 *   bun run scripts/readme-canonical.mjs \
 *     results/benchmark-<stamp>-final.json \
 *     results/benchmark-<stamp>-final-sweep.json \
 *     results/benchmark-<stamp>-final-stream-recheck.json \
 *     [--out=/tmp/section.md] [--orbit=Orbit]
 *
 * Reads the JSON (source of truth) and prints Markdown tables + metadata
 * bullets that can be pasted into README.md (orbit-cli + packages copies).
 */
import { readFileSync, writeFileSync } from 'node:fs';

const files = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const outArg = process.argv.find((a) => a.startsWith('--out='))?.slice('--out='.length);
const orbitName = process.argv.find((a) => a.startsWith('--orbit='))?.slice('--orbit='.length) || 'Orbit';
if (!files.length) {
  console.error('Usage: bun run scripts/readme-canonical.mjs <final.json> [sweep.json] [stream-recheck.json] [--out=file] [--orbit=Orbit]');
  process.exit(1);
}
const core = JSON.parse(readFileSync(files[0], 'utf8'));
const sweep = files[1] ? JSON.parse(readFileSync(files[1], 'utf8')) : null;
const stream = files[2] ? JSON.parse(readFileSync(files[2], 'utf8')) : null;
const fmt = (n) => Math.round(n).toLocaleString('en-US');
const get = (data, fw, sc) => data.results.find((r) => r.framework === fw && r.scenario === sc);
const scenarios = core.meta.scenarios;
const targets = core.meta.targets.map((t) => t.name);
const ordered = [orbitName, ...targets.filter((t) => t !== orbitName)];
const out = [];
const L = (s = '') => out.push(s);
const fileBase = (p) => p.split('/').pop().replace(/\.(json|md)$/, '');

const conformanceOk = core.conformance.filter((c) => c.ok).length;
const totals = core.results.reduce((a, r) => ({ errors: a.errors + (r.errors || 0), timeouts: a.timeouts + (r.timeouts || 0), non2xx: a.non2xx + (r.non2xx || 0) }), { errors: 0, timeouts: 0, non2xx: 0 });
const orbitTarget = core.meta.targets.find((t) => t.name === orbitName);

L('### Run canonical 2026-12-23 — 10 targets × 11 scenarios (bản publish)');
L();
L('- **Files:** ' + files.map((f) => '`' + fileBase(f) + '.json` / `.md`').join('; '));
L('- **Orbit packages:** `' + (orbitTarget?.version || '?') + '` (npm)');
L('- **Methodology (core):** autocannon ' + core.meta.methodology.tool + ', ' + core.meta.methodology.connections + ' connections, pipelining ' + (core.meta.methodology.pipelining ?? 1) + ', ' + core.meta.methodology.durationSec + 's × best-of-' + core.meta.methodology.runs + ' (warmup ' + core.meta.methodology.warmupSec + 's)');
if (sweep?.meta?.sweep) L('- **Methodology (sweep):** ' + sweep.meta.sweep.durationSec + 's × best-of-' + sweep.meta.sweep.runs + ' (warmup ' + sweep.meta.sweep.warmupSec + 's); groups: ' + sweep.meta.sweep.groups.map((g) => '`' + g.scenario + '` ' + g.axis + ' ' + g.values.join('/')).join('; '));
L('- **Host:** ' + core.meta.host.cpu + ' (' + core.meta.host.cores + ' cores), ' + core.meta.host.totalMemGb + 'GB RAM, ' + core.meta.host.platform + ' ' + core.meta.host.release + ' ' + core.meta.host.arch + '; Bun ' + core.meta.runtimes.bun + ', Node.js ' + core.meta.runtimes.node);
L('- **Host load average (1m / 5m / 15m):** start ' + core.meta.host.loadAvgAtStart.map((x) => x.toFixed(2)).join(' / ') + ', end ' + core.meta.host.loadAvgAtEnd.map((x) => x.toFixed(2)).join(' / '));
L('- **Conformance:** ' + conformanceOk + '/' + core.conformance.length + ' passed trước khi đo; errors ' + totals.errors + ', timeouts ' + totals.timeouts + ', non-2xx ' + totals.non2xx + ' trên ' + core.results.length + ' kết quả.');
if (stream) {
  const s = stream.results.find((r) => r.scenario === 'streaming' && r.framework === orbitName);
  if (s) L('- **Streaming recheck:** `' + fileBase(files[2]) + '.json` — Orbit ' + fmt(s.requestsPerSec) + ' req/s (spread ' + (s.spread ?? 1).toFixed(2) + '×; runs ' + s.runs.map(fmt).join(', ') + ').');
}
L();
L('> **Host load caveat:** đo trên host có tải; luôn so sánh **tỷ lệ trong cùng run** (các bảng dưới) thay vì số tuyệt đối giữa các run. Load 1m đầu/cuối run và từng scenario nằm ở `meta.host` / `results[].loadAvg`.');
L();

L('#### Targets & dependency versions');
L();
L('| Target | Version đã cài | Group |');
L('|---|---|---|');
for (const t of core.meta.targets) L('| ' + (t.name === orbitName ? '**' + t.name + '**' : t.name) + ' | ' + t.version + ' | ' + t.group + ' |');
L();

L('#### Requests/sec — 10 targets × 11 scenarios (higher is better)');
L();
L('| Scenario | ' + ordered.map((t) => (t === orbitName ? '**' + t + '**' : t)).join(' | ') + ' |');
L('|---|' + ordered.map(() => '---:').join('|') + '|');
for (const sc of scenarios) {
  const rows = ordered.map((t) => ({ t, r: get(core, t, sc) })).filter((x) => x.r);
  const best = Math.max(...rows.map((x) => x.r.requestsPerSec));
  L('| `' + sc + '` | ' + ordered.map((t) => {
    const r = get(core, t, sc);
    if (!r) return '—';
    const s = fmt(r.requestsPerSec);
    return r.requestsPerSec === best ? '**' + s + '**' : s;
  }).join(' | ') + ' |');
}
L();
L('Cold start & RSS (cùng run): ' + [...core.coldStarts].sort((a, b) => a.coldStart - b.coldStart).map((c) => c.framework + ' ' + c.coldStart + 'ms/' + (c.rssIdle ?? 0).toFixed(1) + 'MB idle/' + (c.rssLoaded ?? 0).toFixed(1) + 'MB loaded').join('; ') + '.');
L();

L('#### Orbit vs best competitor (within-run)');
L();
L('| Scenario | Orbit req/s | Best competitor | Best req/s | Orbit ratio | Orbit rank | Orbit latency p99 / p99.9 | Competitor p99 / p99.9 | Orbit spread |');
L('|---|---:|---|---:|---:|---:|---|---|---:|');
for (const sc of scenarios) {
  const rows = targets.map((t) => ({ t, r: get(core, t, sc) })).filter((x) => x.r).sort((a, b) => b.r.requestsPerSec - a.r.requestsPerSec);
  const orbitIdx = rows.findIndex((x) => x.t === orbitName);
  const orbit = rows[orbitIdx];
  const bestOther = rows.find((x) => x.t !== orbitName);
  if (!orbit || !bestOther) continue;
  const ratio = orbit.r.requestsPerSec / bestOther.r.requestsPerSec;
  L('| `' + sc + '` | ' + fmt(orbit.r.requestsPerSec) + ' | ' + bestOther.t + ' | ' + fmt(bestOther.r.requestsPerSec) + ' | ' + ratio.toFixed(2) + '× | ' + (orbitIdx + 1) + '/' + rows.length + ' | ' + orbit.r.latencyP99 + ' / ' + orbit.r.latencyP99_9 + 'ms | ' + bestOther.r.latencyP99 + ' / ' + bestOther.r.latencyP99_9 + 'ms | ' + (orbit.r.spread ?? 1).toFixed(2) + '× |');
}
L();
// wins summary
L('Orbit wins per opponent: ' + targets.filter((t) => t !== orbitName).map((t) => {
  const pairs = scenarios.map((sc) => ({ o: get(core, orbitName, sc), x: get(core, t, sc) })).filter((p) => p.o && p.x);
  return t + ' ' + pairs.filter((p) => p.o.requestsPerSec > p.x.requestsPerSec).length + '/' + pairs.length;
}).join('; ') + '.');
L();

if (sweep?.sweep?.length) {
  L('#### Sweep — connections & pipelining');
  L();
  const cols = ordered.filter((t) => sweep.sweep.some((g) => g.results.some((r) => r.framework === t)));
  for (const group of sweep.sweep) {
    const fixed = group.axis === 'connections' ? 'pipelining ' + (group.pipelining ?? sweep.meta.methodology.pipelining) : 'connections ' + (group.connections ?? sweep.meta.methodology.connections);
    L('##### `' + group.scenario + '` — ' + group.axis + ' sweep (' + fixed + ')');
    L();
    const cell = (t, v, field) => {
      const r = group.results.find((x) => x.framework === t && x.scenario === group.scenario && (group.axis === 'connections' ? x.connections === v : x.pipelining === v));
      return r ? r[field] : undefined;
    };
    L('| ' + group.axis + ' | ' + cols.map((t) => (t === orbitName ? '**' + t + '**' : t)).join(' | ') + ' |');
    L('|---:|' + cols.map(() => '---:').join('|') + '|');
    for (const v of group.values) {
      const vals = cols.map((t) => cell(t, v, 'requestsPerSec')).filter((x) => x !== undefined);
      const best = vals.length ? Math.max(...vals) : 0;
      L('| ' + v + ' | ' + cols.map((t) => {
        const val = cell(t, v, 'requestsPerSec');
        if (val === undefined) return '—';
        return val === best ? '**' + fmt(val) + '**' : fmt(val);
      }).join(' | ') + ' |');
    }
    L();
    L('p99.9 (ms): ' + cols.map((t) => t + ' ' + group.values.map((v) => {
      const val = cell(t, v, 'latencyP99_9');
      return val === undefined ? '—' : val.toFixed(0);
    }).join('/')).join('; ') + '.');
    L();
  }
}

const text = out.join('\n') + '\n';
if (outArg) {
  writeFileSync(outArg, text);
  console.log('Wrote ' + outArg + ' (' + text.length + ' bytes)');
} else {
  console.log(text);
}
