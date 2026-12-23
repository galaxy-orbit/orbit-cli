#!/usr/bin/env bun
/**
 * Compare two benchmark result JSON files (e.g. pre-opt baseline vs post-opt)
 * using within-run ratios, which stay meaningful even when host load differs.
 *
 * Usage: bun run scripts/compare.mjs <baseline.json> <candidate.json> [--orbit=Orbit]
 *
 * For each scenario it prints Orbit req/s in both runs, Orbit's ratio vs the
 * best competitor in each run (the headline number), and the per-target ratio
 * Orbit/candidate across all scenarios (geometric mean = geometric ratio).
 */
import { readFileSync } from 'node:fs';

const args = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const orbitName = process.argv.find((a) => a.startsWith('--orbit='))?.slice('--orbit='.length) || 'Orbit';
if (args.length < 2) {
  console.error('Usage: bun run scripts/compare.mjs <baseline.json> <candidate.json> [--orbit=Orbit]');
  process.exit(1);
}
const [basePath, candPath] = args;
const base = JSON.parse(readFileSync(basePath, 'utf8'));
const cand = JSON.parse(readFileSync(candPath, 'utf8'));
const fmt = (n) => Math.round(n).toLocaleString('en-US');
const pct = (r) => (r >= 1 ? '+' : '') + ((r - 1) * 100).toFixed(1) + '%';
const geo = (xs) => Math.exp(xs.reduce((a, x) => a + Math.log(x), 0) / xs.length);

const scenarios = (cand.meta.scenarios || [...new Set(cand.results.map((r) => r.scenario))]).filter((sc) =>
  cand.results.some((r) => r.scenario === sc && r.framework === orbitName)
);
const get = (data, fw, sc) => data.results.find((r) => r.framework === fw && r.scenario === sc);
const targets = (cand.meta.targets || []).map((t) => t.name);

console.log('BASELINE :', basePath);
console.log('  generated', base.meta.generatedAt, '| tool', base.meta.methodology.tool, '|', base.meta.methodology.durationSec + 's x best-of-' + base.meta.methodology.runs, '| load', JSON.stringify(base.meta.host.loadAvgAtStart), '->', JSON.stringify(base.meta.host.loadAvgAtEnd));
console.log('  Orbit   :', base.meta.targets.find((t) => t.name === orbitName)?.version);
console.log('CANDIDATE:', candPath);
console.log('  generated', cand.meta.generatedAt, '| tool', cand.meta.methodology.tool, '|', cand.meta.methodology.durationSec + 's x best-of-' + cand.meta.methodology.runs, '| load', JSON.stringify(cand.meta.host.loadAvgAtStart), '->', JSON.stringify(cand.meta.host.loadAvgAtEnd));
console.log('  Orbit   :', cand.meta.targets.find((t) => t.name === orbitName)?.version);

const ratioOf = (data, sc) => {
  const rows = data.results.filter((r) => r.scenario === sc).sort((a, b) => b.requestsPerSec - a.requestsPerSec);
  const orbit = rows.find((r) => r.framework === orbitName);
  const bestOther = rows.find((r) => r.framework !== orbitName);
  return orbit && bestOther ? { orbit: orbit.requestsPerSec, best: bestOther.requestsPerSec, bestName: bestOther.framework, ratio: orbit.requestsPerSec / bestOther.requestsPerSec } : null;
};

console.log('\n=== ORBIT req/s + within-run ratio vs best competitor ===');
console.log('scenario'.padEnd(22) + 'base Orbit'.padStart(12) + 'base ratio'.padStart(12) + '  cand Orbit'.padStart(12) + 'cand ratio'.padStart(12) + '  ratio Δ'.padStart(10) + '  Orbit Δ'.padStart(10));
let geoRatios = [];
for (const sc of scenarios) {
  const b = ratioOf(base, sc);
  const c = ratioOf(cand, sc);
  if (!b || !c) continue;
  geoRatios.push(c.ratio / b.ratio);
  console.log(
    sc.padEnd(22) +
    fmt(b.orbit).padStart(12) +
    (b.ratio.toFixed(2) + '×').padStart(12) +
    fmt(c.orbit).padStart(14) +
    (c.ratio.toFixed(2) + '×').padStart(12) +
    pct(c.ratio / b.ratio).padStart(10) +
    pct(c.orbit / b.orbit).padStart(10)
  );
}
console.log('Geometric mean of ratio change (within-run):', pct(geo(geoRatios)), '(>1 = Orbit improved relative to best competitor; ~1 = host noise)');

console.log('\n=== ORBIT vs EACH TARGET — ratio of (Orbit/target) candidate ÷ baseline ===');
console.log('target'.padEnd(24) + 'base wins'.padStart(10) + 'cand wins'.padStart(10) + 'geo ratio Δ'.padStart(13) + 'base geo'.padStart(10) + 'cand geo'.padStart(10));
for (const t of targets.filter((x) => x !== orbitName)) {
  const pairs = scenarios.map((sc) => ({ sc, b: get(base, orbitName, sc)?.requestsPerSec, bt: get(base, t, sc)?.requestsPerSec, c: get(cand, orbitName, sc)?.requestsPerSec, ct: get(cand, t, sc)?.requestsPerSec })).filter((p) => p.b && p.bt && p.c && p.ct);
  if (!pairs.length) continue;
  const baseRatios = pairs.map((p) => p.b / p.bt);
  const candRatios = pairs.map((p) => p.c / p.ct);
  const baseWins = pairs.filter((p) => p.b > p.bt).length;
  const candWins = pairs.filter((p) => p.c > p.ct).length;
  console.log(
    t.padEnd(24) +
    (baseWins + '/' + pairs.length).padStart(10) +
    (candWins + '/' + pairs.length).padStart(10) +
    pct(geo(candRatios) / geo(baseRatios)).padStart(13) +
    geo(baseRatios).toFixed(2).padStart(10) +
    geo(candRatios).toFixed(2).padStart(10)
  );
}
