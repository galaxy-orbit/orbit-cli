#!/usr/bin/env bun
/**
 * Summarize a benchmark result JSON: within-run ranks, Orbit vs best competitor
 * ratios, losses, spread/variance stats, p99.9 latency and sweep tables.
 *
 * Usage: bun run scripts/summarize.mjs results/benchmark-....json [--orbit=Orbit]
 */
import { readFileSync } from 'node:fs';

const file = process.argv[2];
if (!file) {
  console.error('Usage: bun run scripts/summarize.mjs <result.json> [--orbit=Orbit]');
  process.exit(1);
}
const orbitName = process.argv.find((a) => a.startsWith('--orbit='))?.slice('--orbit='.length) || 'Orbit';
const data = JSON.parse(readFileSync(file, 'utf8'));
const { meta, results, coldStarts, conformance } = data;
const sweep = data.sweep || [];
const scenarios = meta.scenarios || [...new Set(results.map((r) => r.scenario))];
const targets = meta.targets.map((t) => t.name);
const fmt = (n) => Math.round(n).toLocaleString('en-US');
const pct = (a, b) => (b > 0 ? ((a / b) * 100).toFixed(0) + '%' : 'n/a');
const get = (fw, sc) => results.find((r) => r.framework === fw && r.scenario === sc);

console.log('RUN:', file);
console.log('generatedAt:', meta.generatedAt);
console.log('Orbit version:', meta.targets.find((t) => t.name === orbitName)?.version);
console.log('Host:', meta.host.cpu, '(' + meta.host.cores + ' cores),', meta.host.totalMemGb + 'GB');
console.log('Host load avg (1m/5m/15m): start', JSON.stringify(meta.host.loadAvgAtStart), 'end', JSON.stringify(meta.host.loadAvgAtEnd));
console.log('Methodology:', JSON.stringify(meta.methodology));
console.log('Conformance:', conformance.filter((c) => c.ok).length + '/' + conformance.length, '| results:', results.length, '| coldStarts:', coldStarts.length);
const errs = results.reduce((a, r) => a + (r.errors || 0) + (r.timeouts || 0) + (r.non2xx || 0), 0);
console.log('errors+timeouts+non2xx:', errs);
if (sweep.length) console.log('Sweep groups:', sweep.map((g) => g.scenario + ':' + g.axis + '=' + g.values.join(',')).join('; '));

console.log('\n=== PER-SCENARIO (req/s, within-run) ===');
const losses = [];
for (const sc of scenarios) {
  const rows = targets.map((t) => ({ t, r: get(t, sc) })).filter((x) => x.r).sort((a, b) => b.r.requestsPerSec - a.r.requestsPerSec);
  if (!rows.length) continue;
  const orbit = rows.find((x) => x.t === orbitName);
  const others = rows.filter((x) => x.t !== orbitName);
  const bestOther = others[0];
  const rank = rows.findIndex((x) => x.t === orbitName) + 1;
  const ratio = orbit && bestOther ? orbit.r.requestsPerSec / bestOther.r.requestsPerSec : 0;
  const loss = ratio < 1;
  if (loss) losses.push({ sc, ratio, orbit: orbit.r.requestsPerSec, best: bestOther.r.requestsPerSec, bestName: bestOther.t });
  console.log(`\n${sc} — Orbit rank ${rank}/${rows.length}, ${orbit ? fmt(orbit.r.requestsPerSec) : 'n/a'} req/s, best competitor ${bestOther.t} ${fmt(bestOther.r.requestsPerSec)} (${ratio.toFixed(2)}×${loss ? ' LOSS' : ''})`);
  if (orbit) {
    console.log(`  Orbit latency: avg ${orbit.r.latencyAvg}ms p50 ${orbit.r.latencyP50} p90 ${orbit.r.latencyP90} p99 ${orbit.r.latencyP99} p99.9 ${orbit.r.latencyP99_9} max ${orbit.r.latencyMax}ms | spread ${(orbit.r.spread ?? 1).toFixed(2)}× | runs ${orbit.r.runs.map(fmt).join(', ')}`);
  }
  console.log('  ' + rows.map((x, i) => `${i + 1}.${x.t}=${fmt(x.r.requestsPerSec)}`).join(' | '));
}

console.log('\n=== ORBIT vs EACH TARGET (wins/11, ratio range) ===');
for (const t of targets.filter((x) => x !== orbitName)) {
  const pairs = scenarios.map((sc) => ({ sc, o: get(orbitName, sc)?.requestsPerSec, x: get(t, sc)?.requestsPerSec })).filter((p) => p.o && p.x);
  if (!pairs.length) continue;
  const wins = pairs.filter((p) => p.o > p.x).length;
  const ratios = pairs.map((p) => p.o / p.x);
  console.log(`${t.padEnd(24)} wins ${wins}/${pairs.length}  ratio ${Math.min(...ratios).toFixed(2)}–${Math.max(...ratios).toFixed(2)}×`);
}

console.log('\n=== LOSSES vs BEST COMPETITOR ===');
if (!losses.length) console.log('None — Orbit leads every measured scenario.');
else for (const l of losses) console.log(`${l.sc}: Orbit ${fmt(l.orbit)} vs ${l.bestName} ${fmt(l.best)} (${l.ratio.toFixed(2)}×, -${((1 - l.ratio) * 100).toFixed(1)}%)`);

console.log('\n=== SPREAD (runsMax/runsMin across N runs) ===');
const spreads = results.filter((r) => r.spread !== undefined).map((r) => ({ fw: r.framework, sc: r.scenario, sp: r.spread, runs: r.runs }));
if (spreads.length) {
  const sorted = spreads.map((s) => s.sp).sort((a, b) => a - b);
  const median = sorted.length % 2 ? sorted[(sorted.length - 1) / 2] : (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2;
  console.log(`pairs ${spreads.length} | median ${median.toFixed(2)}× | >1.25×: ${spreads.filter((s) => s.sp > 1.25).length} | >1.5×: ${spreads.filter((s) => s.sp > 1.5).length} | max ${Math.max(...sorted).toFixed(2)}×`);
  const top = [...spreads].sort((a, b) => b.sp - a.sp).slice(0, 8);
  for (const s of top) console.log(`  ${s.fw.padEnd(24)} ${s.sc.padEnd(20)} ${s.sp.toFixed(2)}× runs: ${s.runs.map(fmt).join(', ')}`);
  console.log('Orbit spreads:');
  for (const s of spreads.filter((x) => x.fw === orbitName).sort((a, b) => b.sp - a.sp)) console.log(`  ${s.sc.padEnd(20)} ${s.sp.toFixed(2)}× runs: ${s.runs.map(fmt).join(', ')}`);
}

console.log('\n=== LATENCY p99.9 (ms): Orbit vs highest-req/s competitor ===');
for (const sc of scenarios) {
  const rows = targets.map((t) => ({ t, r: get(t, sc) })).filter((x) => x.r).sort((a, b) => b.r.requestsPerSec - a.r.requestsPerSec);
  const orbit = rows.find((x) => x.t === orbitName);
  const bestOther = rows.find((x) => x.t !== orbitName);
  if (!orbit || !bestOther) continue;
  console.log(`${sc.padEnd(20)} Orbit ${orbit.r.latencyP99_9}ms (p99 ${orbit.r.latencyP99}) | ${bestOther.t} ${bestOther.r.latencyP99_9}ms (p99 ${bestOther.r.latencyP99})`);
}

if (coldStarts?.length) {
  console.log('\n=== COLD START & RSS ===');
  for (const c of [...coldStarts].sort((a, b) => a.coldStart - b.coldStart)) {
    console.log(`${c.framework.padEnd(24)} ${String(c.coldStart + 'ms').padStart(7)} idle ${(c.rssIdle ?? 0).toFixed(1)}MB loaded ${(c.rssLoaded ?? 0).toFixed(1)}MB`);
  }
}

if (sweep.length) {
  console.log('\n=== SWEEPS ===');
  for (const group of sweep) {
    const values = group.values;
    const fixed = group.axis === 'connections' ? 'pipelining ' + (group.pipelining ?? meta.methodology.pipelining) : 'connections ' + (group.connections ?? meta.methodology.connections);
    console.log(`\n${group.scenario} — ${group.axis} sweep (${fixed})`);
    const cell = (t, v, field) => {
      const r = group.results.find((x) => x.framework === t && x.scenario === group.scenario && (group.axis === 'connections' ? x.connections === v : x.pipelining === v));
      return r ? r[field] : undefined;
    };
    const cols = targets.filter((t) => group.results.some((r) => r.framework === t));
    console.log('  req/s:      ' + cols.map((t) => t + '=' + values.map((v) => fmt(cell(t, v, 'requestsPerSec') ?? 0)).join('/')).join('  '));
    console.log('  p99.9 (ms): ' + cols.map((t) => t + '=' + values.map((v) => (cell(t, v, 'latencyP99_9') ?? 0).toFixed(0)).join('/')).join('  '));
    for (const v of values) {
      const rows = cols.map((t) => ({ t, r: cell(t, v, 'requestsPerSec') })).filter((x) => x.r !== undefined).sort((a, b) => b.r - a.r);
      if (!rows.length) continue;
      const orbit = rows.find((x) => x.t === orbitName);
      const best = rows[0];
      console.log(`  ${group.axis}=${v}: best ${best.t} ${fmt(best.r)} | Orbit ${orbit ? fmt(orbit.r) + ' (' + (orbit.r / best.r).toFixed(2) + '×)' : 'n/a'}`);
    }
  }
}
