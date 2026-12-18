import { spawn, type Subprocess } from 'bun';
import { mkdir, writeFile, access } from 'fs/promises';
import { join, resolve } from 'path';
import { createServer } from 'node:net';
import { cpus, totalmem, platform, release, arch } from 'node:os';

/**
 * Orbit Benchmark Runner — canonical suite.
 *
 * 10 targets x 8 scenarios. Each target listens on a free ephemeral port,
 * responses are checked for conformance before measuring, autocannon runs a
 * warmup pass then N measured passes (best-of-N), and cold start + RSS are
 * recorded. Results are written as JSON + Markdown under results/.
 */

export interface BenchmarkConfig {
  name: string;
  short: string;
  command: string[];
  runtime: 'bun' | 'node';
  version?: string;
  group: 'framework' | 'baseline';
}

export interface BenchmarkResult {
  framework: string;
  scenario: string;
  requestsPerSec: number;
  latencyAvg: number;
  latencyP50: number;
  latencyP99: number;
  latencyMax: number;
  throughput: number;
  errors: number;
  timeouts: number;
  runs: number[];
}

export interface ColdStartResult {
  framework: string;
  coldStart: number;
  rssIdle: number | null;
  rssLoaded: number | null;
  version?: string;
}

export interface ConformanceResult {
  framework: string;
  scenario: string;
  ok: boolean;
  status?: number;
  detail?: string;
}

interface ScenarioConfig {
  name: string;
  path: string;
  method: 'GET' | 'POST';
  body?: object;
  headers?: Record<string, string>;
  /** Expected normalized response body for conformance (timestamps removed). */
  expect: (body: any) => string | null;
  /** Accepted HTTP statuses (default: [200]). POST create routes accept 200 or 201. */
  statuses?: number[];
}

const ROOT = resolve(import.meta.dir, '..');

/** Locate the local autocannon binary (workspace hoisting puts it in a parent node_modules). */
async function findAutocannon(): Promise<string> {
  const candidates = [
    resolve(ROOT, 'node_modules/.bin/autocannon'),
    resolve(ROOT, '../node_modules/.bin/autocannon'),
    resolve(ROOT, '../../node_modules/.bin/autocannon'),
  ];
  for (const candidate of candidates) {
    try {
      await access(candidate);
      return candidate;
    } catch {
      // try next
    }
  }
  // Fall back to PATH lookup (npx-installed global autocannon)
  return 'autocannon';
}
let AUTOCANNON = 'autocannon';

const frameworks: BenchmarkConfig[] = [
  {
    name: 'Orbit',
    short: 'Orbit',
    command: ['bun', 'run', 'servers/orbit.ts'],
    runtime: 'bun',
    version: 'orbit-core 0.3.2 + orbit-common 0.2.1',
    group: 'framework',
  },
  {
    name: 'Elysia',
    short: 'Elysia',
    command: ['bun', 'run', 'servers/elysia.ts'],
    runtime: 'bun',
    version: 'elysia 1.4.30',
    group: 'framework',
  },
  {
    name: 'Hono',
    short: 'Hono',
    command: ['bun', 'run', 'servers/hono.ts'],
    runtime: 'bun',
    version: 'hono 4.13.8',
    group: 'framework',
  },
  {
    name: 'Fastify',
    short: 'Fastify',
    command: ['node', 'servers/fastify.mjs'],
    runtime: 'node',
    version: 'fastify 5.12.5',
    group: 'framework',
  },
  {
    name: 'Express',
    short: 'Express',
    command: ['node', 'servers/express.mjs'],
    runtime: 'node',
    version: 'express 5.2.1',
    group: 'framework',
  },
  {
    name: 'NestJS Express',
    short: 'NestJS Express',
    command: ['node', 'compiled/nestjs-express.js'],
    runtime: 'node',
    version: 'nestjs 12.0.4 + express 5.2.1',
    group: 'framework',
  },
  {
    name: 'NestJS Fastify',
    short: 'NestJS Fastify',
    command: ['node', 'compiled/nestjs-fastify.js'],
    runtime: 'node',
    version: 'nestjs 12.0.4 + fastify 5.12.5',
    group: 'framework',
  },
  {
    name: 'Raw Bun.serve (fetch)',
    short: 'Raw Bun fetch',
    command: ['bun', 'run', 'servers/raw-bun.ts'],
    runtime: 'bun',
    version: 'Bun.serve fetch handler',
    group: 'baseline',
  },
  {
    name: 'Raw Bun.serve (routes)',
    short: 'Raw Bun routes',
    command: ['bun', 'run', 'servers/raw-bun-routes.ts'],
    runtime: 'bun',
    version: 'Bun.serve routes table',
    group: 'baseline',
  },
  {
    name: 'Raw node:http',
    short: 'Raw node:http',
    command: ['node', 'servers/raw-node.mjs'],
    runtime: 'node',
    version: 'node:http + node:sqlite',
    group: 'baseline',
  },
];

const stripTimestamps = (value: any): any => {
  if (Array.isArray(value)) return value.map(stripTimestamps);
  if (value && typeof value === 'object') {
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(value)) {
      if (k === 'createdAt' || k === 'lastLogin') continue;
      out[k] = stripTimestamps(v);
    }
    return out;
  }
  return value;
};

const jsonExpect = (expected: any) => (body: any): string | null => {
  const got = JSON.stringify(stripTimestamps(body));
  const want = JSON.stringify(expected);
  return got === want ? null : `expected ${want}, got ${got}`;
};

const scenarios: ScenarioConfig[] = [
  {
    name: 'hello-world',
    path: '/',
    method: 'GET',
    expect: jsonExpect({ message: 'Hello World!' }),
  },
  {
    name: 'json-serialization',
    path: '/json',
    method: 'GET',
    expect: jsonExpect({
      id: 1,
      name: 'John Doe',
      email: 'john@example.com',
      age: 30,
      address: { street: '123 Main St', city: 'New York', country: 'USA', zip: '10001' },
      tags: ['developer', 'typescript', 'bun'],
      metadata: { loginCount: 42, preferences: { theme: 'dark', notifications: true } },
    }),
  },
  {
    name: 'path-params',
    path: '/users/123',
    method: 'GET',
    expect: jsonExpect({ id: '123', name: 'User 123' }),
  },
  {
    name: 'query-params',
    path: '/search?q=test&page=1&limit=10',
    method: 'GET',
    expect: jsonExpect({ q: 'test', page: 1, limit: 10 }),
  },
  {
    name: 'body-parsing',
    path: '/users',
    method: 'POST',
    body: { name: 'John Doe', email: 'john@example.com', age: 30 },
    headers: { 'Content-Type': 'application/json' },
    statuses: [200, 201],
    expect: (body: any): string | null => {
      if (!body || typeof body.id !== 'number') return `expected numeric id, got ${JSON.stringify(body)}`;
      const { id, ...rest } = body;
      return jsonExpect({ name: 'John Doe', email: 'john@example.com', age: 30 })(rest);
    },
  },
  {
    name: 'db-sqlite',
    path: '/db/users/42',
    method: 'GET',
    expect: jsonExpect({ id: 42, name: 'User 42', email: 'user42@example.com', age: 62 }),
  },
  {
    name: 'db-list',
    path: '/db/users',
    method: 'GET',
    expect: (body: any): string | null => {
      if (!Array.isArray(body)) return `expected array, got ${typeof body}`;
      if (body.length !== 50) return `expected 50 rows, got ${body.length}`;
      const first = body[0];
      if (first?.id !== 1 || first?.name !== 'User 1' || first?.email !== 'user1@example.com' || first?.age !== 21) {
        return `unexpected first row: ${JSON.stringify(first)}`;
      }
      return null;
    },
  },
  {
    name: 'db-insert',
    path: '/db/users',
    method: 'POST',
    body: { name: 'John Doe', email: 'john@example.com', age: 30 },
    headers: { 'Content-Type': 'application/json' },
    statuses: [200, 201],
    expect: (body: any): string | null => {
      if (!body || typeof body.id !== 'number') return `expected numeric id, got ${JSON.stringify(body)}`;
      return jsonExpect({ name: 'John Doe', email: 'john@example.com', age: 30 })({
        name: body.name,
        email: body.email,
        age: body.age,
      });
    },
  },
];

function arg(name: string): string | undefined {
  const prefix = `--${name}=`;
  return process.argv.slice(2).find((a) => a.startsWith(prefix))?.slice(prefix.length);
}

async function freePort(): Promise<number> {
  return new Promise((resolvePort, reject) => {
    const srv = createServer();
    srv.once('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      srv.close(() => resolvePort(port));
    });
  });
}

interface AutocannonResult {
  requestsPerSec: number;
  latencyAvg: number;
  latencyP50: number;
  latencyP99: number;
  latencyMax: number;
  throughput: number;
  errors: number;
  timeouts: number;
}

async function runAutocannon(
  url: string,
  options: {
    method: string;
    body?: string;
    headers?: Record<string, string>;
    connections: number;
    duration: number;
  }
): Promise<AutocannonResult> {
  const args = [
    '-c', String(options.connections),
    '-d', String(options.duration),
    '-j',
    '-m', options.method,
  ];
  if (options.body) args.push('-b', options.body);
  if (options.headers) {
    for (const [k, v] of Object.entries(options.headers)) args.push('-H', `${k}: ${v}`);
  }
  args.push(url);

  const proc = spawn([AUTOCANNON, ...args], { stdout: 'pipe', stderr: 'pipe' });
  const timeoutMs = (options.duration + 20) * 1000;
  const timer = setTimeout(() => {
    try { proc.kill('SIGKILL'); } catch {}
  }, timeoutMs);
  const output = await new Response(proc.stdout).text();
  const stderr = await new Response(proc.stderr).text();
  await proc.exited;
  clearTimeout(timer);

  try {
    const result = JSON.parse(output);
    return {
      requestsPerSec: result.requests?.average || 0,
      latencyAvg: result.latency?.average || 0,
      latencyP50: result.latency?.p50 || 0,
      latencyP99: result.latency?.p99 || 0,
      latencyMax: result.latency?.max || 0,
      throughput: result.throughput?.average || 0,
      errors: result.errors || 0,
      timeouts: result.timeouts || 0,
    };
  } catch {
    throw new Error(`Failed to parse autocannon output: ${(output || stderr).slice(0, 300)}`);
  }
}

async function waitForServer(port: number, proc: Subprocess, timeout = 20000): Promise<boolean> {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    if (proc.exitCode !== null) return false;
    try {
      const res = await fetch(`http://127.0.0.1:${port}/health`);
      if (res.ok) return true;
    } catch {
      // not ready yet
    }
    await Bun.sleep(100);
  }
  return false;
}

async function stopServer(proc: Subprocess): Promise<void> {
  if (proc.exitCode !== null) return;
  try { proc.kill('SIGTERM'); } catch {}
  const exited = await Promise.race([
    proc.exited.then(() => true),
    Bun.sleep(2000).then(() => false),
  ]);
  if (!exited) {
    try { proc.kill('SIGKILL'); } catch {}
    await proc.exited.catch(() => {});
  }
}

async function rssMb(pid: number | undefined): Promise<number | null> {
  if (!pid) return null;
  try {
    const ps = spawn(['ps', '-o', 'rss=', '-p', String(pid)], { stdout: 'pipe', stderr: 'ignore' });
    const out = await new Response(ps.stdout).text();
    await ps.exited;
    const kb = parseInt(out.trim(), 10);
    return Number.isFinite(kb) && kb > 0 ? Math.round((kb / 1024) * 10) / 10 : null;
  } catch {
    return null;
  }
}

async function checkConformance(
  framework: BenchmarkConfig,
  port: number,
  scenario: ScenarioConfig
): Promise<ConformanceResult> {
  try {
    const res = await fetch(`http://127.0.0.1:${port}${scenario.path}`, {
      method: scenario.method,
      headers: scenario.body ? { 'Content-Type': 'application/json', ...(scenario.headers ?? {}) } : scenario.headers,
      body: scenario.body ? JSON.stringify(scenario.body) : undefined,
    });
    const text = await res.text();
    let body: any;
    try {
      body = text ? JSON.parse(text) : undefined;
    } catch {
      return { framework: framework.name, scenario: scenario.name, ok: false, status: res.status, detail: `non-JSON body: ${text.slice(0, 100)}` };
    }
    const accepted = scenario.statuses ?? [200];
    if (!accepted.includes(res.status)) {
      return { framework: framework.name, scenario: scenario.name, ok: false, status: res.status, detail: `status ${res.status}: ${text.slice(0, 100)}` };
    }
    const mismatch = scenario.expect(body);
    if (mismatch) {
      return { framework: framework.name, scenario: scenario.name, ok: false, status: res.status, detail: mismatch };
    }
    return { framework: framework.name, scenario: scenario.name, ok: true, status: res.status };
  } catch (error: any) {
    return { framework: framework.name, scenario: scenario.name, ok: false, detail: error?.message ?? String(error) };
  }
}

function fmt(n: number): string {
  return Math.round(n).toLocaleString('en-US');
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${Math.round(bytes)}B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)}KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)}MB`;
}

interface RunMetadata {
  generatedAt: string;
  host: {
    platform: string;
    arch: string;
    release: string;
    cpu: string;
    cores: number;
    totalMemGb: number;
  };
  runtimes: { bun: string; node: string };
  methodology: {
    connections: number;
    durationSec: number;
    runs: number;
    warmupSec: number;
    tool: string;
    dbPath: string;
    note: string;
  };
  targets: { name: string; runtime: string; version?: string; group: string }[];
  scenarios: string[];
}

function generateMarkdown(
  meta: RunMetadata,
  results: BenchmarkResult[],
  coldStarts: ColdStartResult[],
  conformance: ConformanceResult[]
): string {
  let md = '# Orbit Benchmark Results\n\n';
  md += `Generated: ${meta.generatedAt}\n\n`;
  md += `Host: ${meta.host.cpu} (${meta.host.cores} cores), ${meta.host.totalMemGb}GB RAM, ${meta.host.platform} ${meta.host.release} ${meta.host.arch}\n\n`;
  md += `Runtimes: Bun ${meta.runtimes.bun}, Node.js ${meta.runtimes.node}\n\n`;
  md += `Methodology: autocannon ${meta.methodology.tool}, ${meta.methodology.connections} connections, ${meta.methodology.durationSec}s per run, best of ${meta.methodology.runs} runs after ${meta.methodology.warmupSec}s warmup. ${meta.methodology.note}\n\n`;

  md += '## Targets\n\n| Target | Runtime | Stack | Group |\n|---|---|---|---|\n';
  for (const t of meta.targets) {
    md += `| ${t.name} | ${t.runtime} | ${t.version ?? ''} | ${t.group} |\n`;
  }
  md += '\n';

  const failed = conformance.filter((c) => !c.ok);
  md += '## Conformance\n\n';
  md += failed.length === 0
    ? `All ${conformance.length} target/scenario checks passed before measurement.\n\n`
    : `**${failed.length} check(s) failed:**\n\n` +
      failed.map((c) => `- ${c.framework} / ${c.scenario}: ${c.detail}`).join('\n') + '\n\n';

  md += '## Requests per second (higher is better)\n\n';
  const scenarioNames = [...new Set(results.map((r) => r.scenario))];
  for (const scenario of scenarioNames) {
    const rows = results.filter((r) => r.scenario === scenario).sort((a, b) => b.requestsPerSec - a.requestsPerSec);
    if (rows.length === 0) continue;
    const best = rows[0].requestsPerSec;
    md += `### ${scenario}\n\n`;
    md += '| Target | Req/sec | % of best | Latency avg | Latency p99 | Throughput | Errors |\n';
    md += '|---|---:|---:|---:|---:|---:|---:|\n';
    for (const r of rows) {
      const pct = best > 0 ? Math.round((r.requestsPerSec / best) * 100) : 0;
      const bold = r.requestsPerSec === best;
      md += `| ${bold ? '**' + r.framework + '**' : r.framework} | ${bold ? '**' + fmt(r.requestsPerSec) + '**' : fmt(r.requestsPerSec)} | ${pct}% | ${r.latencyAvg.toFixed(2)}ms | ${r.latencyP99.toFixed(2)}ms | ${formatBytes(r.throughput)}/s | ${r.errors} |\n`;
    }
    md += '\n';
  }

  md += '## Cold start and memory\n\n';
  md += '| Target | Cold start | RSS idle | RSS loaded |\n|---|---:|---:|---:|\n';
  const sortedCold = [...coldStarts].sort((a, b) => a.coldStart - b.coldStart);
  for (const c of sortedCold) {
    md += `| ${c.framework} | ${c.coldStart}ms | ${c.rssIdle != null ? c.rssIdle.toFixed(1) + 'MB' : 'n/a'} | ${c.rssLoaded != null ? c.rssLoaded.toFixed(1) + 'MB' : 'n/a'} |\n`;
  }
  md += '\n';
  md += `> ${meta.methodology.note}\n`;
  return md;
}

async function nodeVersion(): Promise<string> {
  try {
    const p = spawn(['node', '-v'], { stdout: 'pipe', stderr: 'ignore' });
    const out = await new Response(p.stdout).text();
    await p.exited;
    return out.trim().replace(/^v/, '');
  } catch {
    return 'unknown';
  }
}

async function main() {
  const connections = parseInt(arg('connections') || '10', 10);
  const duration = parseInt(arg('duration') || '10', 10);
  const runs = parseInt(arg('runs') || '3', 10);
  const warmup = parseInt(arg('warmup') || String(Math.min(2, Math.max(1, Math.floor(duration / 3)))), 10);
  const scenarioFilter = arg('scenario');
  const targetsFilter = arg('targets')?.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  const label = arg('label');
  const conformanceOnly = process.argv.includes('--conformance-only');

  const selectedFrameworks = targetsFilter
    ? frameworks.filter((f) => targetsFilter.includes(f.name.toLowerCase()) || targetsFilter.includes(f.short.toLowerCase()))
    : frameworks;
  const selectedScenarios = scenarioFilter
    ? scenarios.filter((s) => scenarioFilter.split(',').includes(s.name))
    : scenarios;

  const metaBase = {
    connections,
    durationSec: duration,
    runs,
    warmupSec: warmup,
    tool: '7.15.0',
    dbPath: '/db/users/42',
    note: 'All servers share the same SQLite schema, seed data (users 1-100), prepared statements and payloads; Orbit runs with security: false to match other frameworks (security headers are opt-in plugins elsewhere). Database scenarios use bun:sqlite / node:sqlite respectively; raw baselines use the same runtime-native SQLite binding. Values are best-of-N after warmup; timestamps excluded from conformance.',
  };

  const cpu = cpus()[0]?.model?.trim() || 'unknown CPU';
  const meta: RunMetadata = {
    generatedAt: new Date().toISOString(),
    host: {
      platform: platform(),
      arch: arch(),
      release: release(),
      cpu,
      cores: cpus().length,
      totalMemGb: Math.round((totalmem() / 1024 ** 3) * 10) / 10,
    },
    runtimes: { bun: Bun.version, node: await nodeVersion() },
    methodology: metaBase,
    targets: selectedFrameworks.map((f) => ({ name: f.name, runtime: f.runtime, version: f.version, group: f.group })),
    scenarios: selectedScenarios.map((s) => s.name),
  };

  AUTOCANNON = await findAutocannon();

  console.log('\nOrbit Benchmark Suite');
  console.log(`Targets: ${selectedFrameworks.length} | Scenarios: ${selectedScenarios.length} | ${connections} connections | ${duration}s x best-of-${runs} (warmup ${warmup}s)\n`);

  const results: BenchmarkResult[] = [];
  const coldStarts: ColdStartResult[] = [];
  const conformance: ConformanceResult[] = [];

  for (const framework of selectedFrameworks) {
    const port = await freePort();
    console.log(`Starting ${framework.name} (port ${port})...`);

    const bootStart = Date.now();
    const proc = spawn(framework.command, {
      cwd: ROOT,
      env: { ...process.env, PORT: String(port) },
      stdout: 'ignore',
      stderr: 'ignore',
    });

    const ready = await waitForServer(port, proc);
    if (!ready) {
      console.log(`  FAILED to start ${framework.name}`);
      await stopServer(proc);
      continue;
    }
    const coldStart = Date.now() - bootStart;
    const rssIdle = await rssMb(proc.pid);
    console.log(`  ready in ${coldStart}ms (idle RSS ${rssIdle ?? 'n/a'}MB)`);

    let allPassed = true;
    for (const scenario of selectedScenarios) {
      const conf = await checkConformance(framework, port, scenario);
      conformance.push(conf);
      if (!conf.ok) {
        allPassed = false;
        console.log(`  conformance FAILED ${scenario.name}: ${conf.detail}`);
      }
    }
    if (!allPassed) {
      console.log('  skipping measurements due to conformance failure');
      await stopServer(proc);
      continue;
    }
    console.log(`  conformance: ${selectedScenarios.length}/${selectedScenarios.length} scenarios OK`);
    if (conformanceOnly) {
      coldStarts.push({ framework: framework.name, coldStart, rssIdle, rssLoaded: null, version: framework.version });
      await stopServer(proc);
      continue;
    }

    for (const scenario of selectedScenarios) {
      const url = `http://127.0.0.1:${port}${scenario.path}`;
      const acOptions = {
        method: scenario.method,
        body: scenario.body ? JSON.stringify(scenario.body) : undefined,
        headers: scenario.headers,
        connections,
        duration,
      };

      // warmup (not recorded)
      try {
        await runAutocannon(url, { ...acOptions, duration: warmup });
      } catch {
        // warmup failures are not fatal; measured runs decide
      }

      const perRun: number[] = [];
      let best: BenchmarkResult | null = null;
      for (let i = 0; i < runs; i++) {
        try {
          const r = await runAutocannon(url, acOptions);
          perRun.push(r.requestsPerSec);
          if (!best || r.requestsPerSec > best.requestsPerSec) {
            best = { framework: framework.name, scenario: scenario.name, ...r, runs: [] };
          }
        } catch (error: any) {
          console.log(`  run ${i + 1} failed for ${scenario.name}: ${error?.message ?? error}`);
        }
        if (runs > 1 && i < runs - 1) await Bun.sleep(400);
      }
      if (best) {
        best.runs = perRun;
        results.push(best);
        console.log(`  ${scenario.name.padEnd(20)} ${fmt(best.requestsPerSec).padStart(10)} req/s  (runs: ${perRun.map((x) => fmt(x)).join(', ')})`);
      }
    }

    const rssLoaded = await rssMb(proc.pid);
    coldStarts.push({ framework: framework.name, coldStart, rssIdle, rssLoaded, version: framework.version });
    await stopServer(proc);
  }

  if (conformanceOnly) {
    console.log(`\nConformance: ${conformance.filter((c) => c.ok).length}/${conformance.length} passed`);
    const failed = conformance.filter((c) => !c.ok);
    if (failed.length) process.exit(1);
    return;
  }

  await mkdir(join(ROOT, 'results'), { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const suffix = label ? `-${label}` : '';
  const jsonPath = join(ROOT, 'results', `benchmark-${stamp}${suffix}.json`);
  const mdPath = join(ROOT, 'results', `benchmark-${stamp}${suffix}.md`);

  const payload = { meta, conformance, results, coldStarts };
  await writeFile(jsonPath, JSON.stringify(payload, null, 2));
  await writeFile(mdPath, generateMarkdown(meta, results, coldStarts, conformance));
  console.log(`\nResults saved to:
  ${jsonPath}
  ${mdPath}`);

  console.log('\nSummary (req/s):');
  for (const scenario of selectedScenarios) {
    const rows = results.filter((r) => r.scenario === scenario.name).sort((a, b) => b.requestsPerSec - a.requestsPerSec);
    if (!rows.length) continue;
    console.log(`\n${scenario.name}:`);
    rows.forEach((r, i) => {
      console.log(`  ${i === 0 ? '*' : ' '} ${r.framework.padEnd(24)} ${fmt(r.requestsPerSec).padStart(10)}`);
    });
  }
}

if (import.meta.main) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}