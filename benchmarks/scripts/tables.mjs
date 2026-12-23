#!/usr/bin/env bun
/**
 * Render README-ready Markdown tables from a benchmark result JSON.
 *
 * Usage: bun run scripts/tables.mjs <result.json> [--orbit=Orbit] [--md]
 *
 * Sections:
 *  - metadata (host, load, tool, flags, versions)
 *  - req/s matrix (rows = scenarios, columns = targets; Orbit first, best bold)
 *  - Orbit rank + ratio vs best competitor
 *  - Orbit latency (avg/p99/p99.9) vs best competitor
 *  - cold start + RSS idle/loaded
 *  - sweep tables (req/s and p99.9) when the JSON has sweep[]
 */
import { readFileSync } from 'node:fs';

const file = process.argv[2];
const orbitName = process.argv.find((a) => a.startsWith('--orbit='))?.slice('--orbit='.length) || 'Orbit';
if (!file) {
  console.error('Usage: bun run scripts/tables.mjs <result.json> [--orbit=Orbit]');
  process.exit(1);
}
const data = JSON.parse(readFileSync(file, 'utf8'));
const { meta, results, coldStarts, conformance } = data;
const sweep = data.sweep || [];
const scenarios = meta.scenarios || [...new Set(results.map((r) => r.scenario))];
const targets = meta.targets.map((t) => t.name);
const ordered = [orbitName, ...targets.filter((t) => t !== orbitName)].filter((t) => targets.includes(t));
const fmt = (n) => Math.round(n).toLocaleString('en-US');
const get = (fw, sc) => results.find((r) => r.framework === fw && r.scenario === sc);
const out = [];
const L = (s = '') => out.push(s);

L('### Metadata');
L();
L('- Run: `' + file.split('/').pop() + '`');
L('- Generated: ' + meta.generatedAt);
L('- Host: ' + meta.host.cpu + ' (' + meta.host.cores + ' cores), ' + meta.host.totalMemGb + 'GB RAM, ' + meta.host.platform + ' ' + meta.host.release + ' ' + meta.host.arch);
L('- Runtimes: Bun ' + meta.runtimes.bun + ', Node.js ' + meta.runtimes.node);
L('- Host load average (1m/5m/15m): start ' + meta.host.loadAvgAtStart.join(' / ') + ', end ' + meta.host.loadAvgAtEnd.join(' / '));
L('- Methodology: autocannon ' + meta.methodology.tool + ', ' + meta.methodology.connections + ' connections, pipelining ' + (meta.methodology.pipelining ?? 1) + ', ' + meta.methodology.durationSec + 's x best-of-' + meta.methodology.runs + ' (warmup ' + meta.methodology.warmupSec + 's)');
L('- Conformance: ' + conformance.filter((c) => c.ok).length + '/' + conformance.length + ' passed; errors/timeouts/non-2xx: ' + results.reduce((a, r) => a + (r.errors || 0) + (r.timeouts || 0) + (r.non2xx || 0), 0));
if (meta.sweep) L('- Sweep methodology: ' + meta.sweep.durationSec + 's x best-of-' + meta.sweep.runs + ' (warmup ' + meta.sweep.warmupSec + 's); groups: ' + meta.sweep.groups.map((g) => g.scenario + ' ' + g.axis + '=' + g.values.join(',')).join('; '));
L();
L('### Targets');
L();
L('| Target | Version | Group |');
L('|---|---|---|');
for (const t of meta.targets) L('| ' + (t.name === orbitName ? '**' + t.name + '**' : t.name) + ' | ' + t.version + ' | ' + t.group + ' |');
L();

L('### Requests/sec (higher is better)');
L();
L('| Scenario | ' + ordered.map((t) => (t === orbitName ? '**' + t + '**' : t)).join(' | ') + ' |');
L('|---|' + ordered.map(() => '---:').join('|') + '|');
for (const sc of scenarios) {
  const rows = ordered.map((t) => ({ t, r: get(t, sc) })).filter((x) => x.r);
  const best = Math.max(...rows.map((x) => x.r.requestsPerSec));
  const cells = ordered.map((t) => {
    const r = get(t, sc);
    if (!r) return '—';
    const s = fmt(r.requestsPerSec);
    return r.requestsPerSec === best ? '**' + s + '**' : s;
  });
  L('| `' + sc + '` | ' + cells.join(' | ') + ' |');
}
L();

L('### Orbit vs best competitor (within-run ratio)');
L();
L('| Scenario | Orbit req/s | Best competitor | Best req/s | Orbit ratio | Orbit rank | Orbit p99 / p99.9 | Competitor p99 / p99.9 |');
L('|---|---:|---|---:|---:|---:|---|---|');
for (const sc of scenarios) {
  const rows = targets.map((t) => ({ t, r: get(t, sc) })).filter((x) => x.r).sort((a, b) => b.r.requestsPerSec - a.r.requestsPerSec);
  const orbitIdx = rows.findIndex((x) => x.t === orbitName);
  const orbit = rows[orbitIdx];
  const bestOther = rows.find((x) => x.t !== orbitName);
  if (!orbit || !bestOther) continue;
  const ratio = orbit.r.requestsPerSec / bestOther.r.requestsPerSec;
  L('| `' + sc + '` | ' + fmt(orbit.r.requestsPerSec) + ' | ' + bestOther.t + ' | ' + fmt(bestOther.r.requestsPerSec) + ' | ' + ratio.toFixed(2) + '× | ' + (orbitIdx + 1) + '/' + rows.length + ' | ' + orbit.r.latencyP99 + ' / ' + orbit.r.latencyP99_9 + 'ms | ' + bestOther.r.latencyP99 + ' / ' + bestOther.r.latencyP99_9 + 'ms |');
}
L();

L('### Cold start & memory');
L();
L('| Target | Cold start | RSS idle | RSS loaded |');
L('|---|---:|---:|---:|');
for (const c of [...coldStarts].sort((a, b) => a.coldStart - b.coldStart)) {
  L('| ' + (c.framework === orbitName ? '**' + c.framework + '**' : c.framework) + ' | ' + c.coldStart + 'ms | ' + (c.rssIdle ?? 0).toFixed(1) + 'MB | ' + (c.rssLoaded ?? 0).toFixed(1) + 'MB |');
}
L();

if (sweep.length) {
  L('### Sweeps');
  L();
  const cols = ordered.filter((t) => sweep.some((g) => g.results.some((r) => r.framework === t)));
  for (const group of sweep) {
    const fixed = group.axis === 'connections' ? 'pipelining ' + (group.pipelining ?? meta.methodology.pipelining) : 'connections ' + (group.connections ?? meta.methodology.connections);
    L('#### `' + group.scenario + '` — ' + group.axis + ' sweep (' + fixed + ')');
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
      const cells = cols.map((t) => {
        const val = cell(t, v, 'requestsPerSec');
        if (val === undefined) return '—';
        return val === best ? '**' + fmt(val) + '**' : fmt(val);
      });
      L('| ' + v + ' | ' + cells.join(' | ') + ' |');
    }
    L();
    L('p99.9 latency (ms):');
    L();
    L('| ' + group.axis + ' | ' + cols.map((t) => (t === orbitName ? '**' + t + '**' : t)).join(' | ') + ' |');
    L('|---:|' + cols.map(() => '---:').join('|') + '|');
    for (const v of group.values) {
      const vals = cols.map((t) => cell(t, v, 'latencyP99_9')).filter((x) => x !== undefined);
      const best = vals.length ? Math.min(...vals) : 0;
      const cells = cols.map((t) => {
        const val = cell(t, v, 'latencyP99_9');
        if (val === undefined) return '—';
        return val === best ? '**' + val.toFixed(0) + '**' : val.toFixed(0);
      });
      L('| ' + v + ' | ' + cells.join(' | ') + ' |');
    }
    L();
  }
}
console.log(out.join('\n'));
