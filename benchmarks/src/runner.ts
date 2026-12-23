import { spawn, type Subprocess } from 'bun';
import { mkdir, writeFile, access } from 'fs/promises';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'path';
import { createServer } from 'node:net';
import { cpus, totalmem, platform, release, arch, loadavg } from 'node:os';

/**
 * Orbit Benchmark Runner — canonical suite.
 *
 * 10 targets x 11 scenarios. Each target listens on a free ephemeral port,
 * responses are checked for conformance before measuring, autocannon runs a
 * warmup pass then N measured passes (best-of-N), and cold start + RSS + host
 * load average are recorded. Optional concurrency/pipelining sweep groups are
 * measured while each target is still running. Results are written as JSON +
 * Markdown under results/.
 *
 * Keep the scenario payload generators in this file byte-identical with
 * servers/*.ts|mjs (large-json, large-body, streaming).
 */

export interface BenchmarkConfig {
  name: string;
  short: string;
  command: string[];
  runtime: 'bun' | 'node';
  version?: string;
  group: 'framework' | 'baseline';
}

export interface LoadAvgSample {
  before: [number, number, number];
  after: [number, number, number];
}

export interface BenchmarkResult {
  framework: string;
  scenario: string;
  requestsPerSec: number;
  latencyAvg: number;
  latencyP50: number;
  latencyP90: number;
  latencyP99: number;
  latencyP99_9: number;
  latencyMax: number;
  throughput: number;
  errors: number;
  timeouts: number;
  non2xx: number;
  runs: number[];
  runsMin: number;
  runsMax: number;
  runsMedian: number;
  /** run-to-run spread: runsMax / runsMin (1 when a single run) */
  spread: number;
  connections: number;
  pipelining: number;
  loadAvg: LoadAvgSample;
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

export type SweepAxis = 'connections' | 'pipelining';

export interface SweepGroup {
  scenario: string;
  axis: SweepAxis;
  values: number[];
  /** Fixed connections when axis === 'pipelining'. */
  connections?: number;
  /** Fixed pipelining when axis === 'connections'. */
  pipelining?: number;
  results: BenchmarkResult[];
}

interface ScenarioConfig {
  name: string;
  path: string;
  method: 'GET' | 'POST';
  body?: object;
  headers?: Record<string, string>;
  /** Expected normalized JSON response body for conformance (timestamps removed). */
  expect?: (body: any) => string | null;
  /** Raw (non-JSON) conformance check, e.g. the streaming scenario. */
  expectRaw?: (text: string, info: { bytes: number; contentType: string; status: number }) => string | null;
  /** Expected exact response payload size in bytes (for large-json). */
  expectedBytes?: number;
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

/** Read the installed version of a dependency from node_modules (Bun resolver). */
function pkgVersion(name: string): string | undefined {
  try {
    const path = Bun.resolveSync(`${name}/package.json`, ROOT);
    const pkg = JSON.parse(readFileSync(path, 'utf8'));
    return typeof pkg.version === 'string' ? pkg.version : undefined;
  } catch {
    return undefined;
  }
}

function targetVersion(name: string, fallback: string | undefined): string | undefined {
  switch (name) {
    case 'Orbit': {
      const core = pkgVersion('@galaxy-stack/orbit-core');
      const common = pkgVersion('@galaxy-stack/orbit-common');
      return core && common ? `orbit-core ${core} + orbit-common ${common}` : fallback;
    }
    case 'Elysia':
      return pkgVersion('elysia') ? `elysia ${pkgVersion('elysia')}` : fallback;
    case 'Hono':
      return pkgVersion('hono') ? `hono ${pkgVersion('hono')}` : fallback;
    case 'Fastify':
      return pkgVersion('fastify') ? `fastify ${pkgVersion('fastify')}` : fallback;
    case 'Express':
      return pkgVersion('express') ? `express ${pkgVersion('express')}` : fallback;
    case 'NestJS Express': {
      const nest = pkgVersion('@nestjs/core');
      const express = pkgVersion('express');
      return nest && express ? `nestjs ${nest} + express ${express}` : fallback;
    }
    case 'NestJS Fastify': {
      const nest = pkgVersion('@nestjs/core');
      const fastify = pkgVersion('fastify');
      return nest && fastify ? `nestjs ${nest} + fastify ${fastify}` : fallback;
    }
    default:
      return fallback;
  }
}

const frameworks: BenchmarkConfig[] = [
  {
    name: 'Orbit',
    short: 'Orbit',
    command: ['bun', 'run', 'servers/orbit.ts'],
    runtime: 'bun',
    version: 'orbit-core + orbit-common',
    group: 'framework',
  },
  {
    name: 'Elysia',
    short: 'Elysia',
    command: ['bun', 'run', 'servers/elysia.ts'],
    runtime: 'bun',
    version: 'elysia',
    group: 'framework',
  },
  {
    name: 'Hono',
    short: 'Hono',
    command: ['bun', 'run', 'servers/hono.ts'],
    runtime: 'bun',
    version: 'hono',
    group: 'framework',
  },
  {
    name: 'Fastify',
    short: 'Fastify',
    command: ['node', 'servers/fastify.mjs'],
    runtime: 'node',
    version: 'fastify',
    group: 'framework',
  },
  {
    name: 'Express',
    short: 'Express',
    command: ['node', 'servers/express.mjs'],
    runtime: 'node',
    version: 'express',
    group: 'framework',
  },
  {
    name: 'NestJS Express',
    short: 'NestJS Express',
    command: ['node', 'compiled/nestjs-express.js'],
    runtime: 'node',
    version: 'nestjs + express',
    group: 'framework',
  },
  {
    name: 'NestJS Fastify',
    short: 'NestJS Fastify',
    command: ['node', 'compiled/nestjs-fastify.js'],
    runtime: 'node',
    version: 'nestjs + fastify',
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

// ---------------------------------------------------------------------------
// Advanced scenario payloads (keep in sync with every server in servers/)
// ---------------------------------------------------------------------------

/** ~51KB deterministic nested JSON payload (250 items). */
function makeLargeJsonPayload() {
  const items = [];
  for (let i = 0; i < 250; i++) {
    items.push({
      id: i + 1,
      name: 'Item ' + (i + 1),
      email: 'item' + (i + 1) + '@example.com',
      active: i % 2 === 0,
      score: (i * 37) % 100,
      tags: ['alpha', i % 3 === 0 ? 'even' : 'odd', 'group-' + (i % 10)],
      meta: { created: '2024-01-01T00:00:00.000Z', nested: { a: i, b: 'x'.repeat(16) } },
    });
  }
  return { summary: { count: 250, ok: true, version: '1.0' }, items };
}

/** ~16KB JSON request body (200 items) for POST /large-body. */
function makeLargeBody() {
  const items = [];
  for (let i = 0; i < 200; i++) {
    items.push({ id: i + 1, name: 'Item ' + (i + 1), note: 'payload-'.repeat(4), value: (i * 17) % 1000 });
  }
  return { batch: 'large-body', items };
}

/** 8KB text chunk repeated 8x -> 64KB stream body. */
const STREAM_CHUNK = '0123456789abcdef'.repeat(512);
const STREAM_CHUNKS = 8;

const LARGE_JSON_BYTES = new TextEncoder().encode(JSON.stringify(makeLargeJsonPayload())).length;
const LARGE_BODY_BYTES = new TextEncoder().encode(JSON.stringify(makeLargeBody())).length;
const LARGE_BODY_TOTAL = makeLargeBody().items.reduce((sum, item) => sum + item.value, 0);
const STREAM_BYTES = new TextEncoder().encode(STREAM_CHUNK).length * STREAM_CHUNKS;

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
  {
    name: 'large-json',
    path: '/large',
    method: 'GET',
    expectedBytes: LARGE_JSON_BYTES,
    expect: (body: any): string | null => {
      const want = JSON.stringify(makeLargeJsonPayload());
      const got = JSON.stringify(body);
      if (got === want) return null;
      return `large-json payload mismatch (got ${got.length} chars, want ${want.length})`;
    },
  },
  {
    name: 'large-body',
    path: '/large-body',
    method: 'POST',
    body: makeLargeBody(),
    headers: { 'Content-Type': 'application/json' },
    // NestJS defaults POST handlers to 201 Created; same rule as body-parsing/db-insert.
    statuses: [200, 201],
    expect: jsonExpect({ count: 200, total: LARGE_BODY_TOTAL, ok: true }),
  },
  {
    name: 'streaming',
    path: '/stream',
    method: 'GET',
    expectRaw: (text, info) => {
      if (!info.contentType.toLowerCase().startsWith('text/plain')) {
        return `expected text/plain content-type, got "${info.contentType}"`;
      }
      if (info.bytes !== STREAM_BYTES) return `expected ${STREAM_BYTES} bytes, got ${info.bytes}`;
      const want = STREAM_CHUNK.repeat(STREAM_CHUNKS);
      if (text.length !== want.length) return `expected ${want.length} chars, got ${text.length}`;
      if (text !== want) return 'streamed body mismatch';
      return null;
    },
  },
];

function arg(name: string): string | undefined {
  const prefix = `--${name}=`;
  return process.argv.slice(2).find((a) => a.startsWith(prefix))?.slice(prefix.length);
}

function intArg(name: string, fallback: number, min = 1): number {
  const raw = arg(name);
  if (raw === undefined) return fallback;
  const value = parseInt(raw, 10);
  if (!Number.isFinite(value) || value < min) {
    throw new Error(`Invalid --${name}=${raw} (expected an integer >= ${min})`);
  }
  return value;
}

function intListArg(name: string, raw: string, min = 1): number[] {
  const values = raw.split(',').map((s) => parseInt(s.trim(), 10));
  if (values.length === 0 || values.some((n) => !Number.isFinite(n) || n < min)) {
    throw new Error(`Invalid --${name}=${raw} (expected comma-separated integers >= ${min})`);
  }
  return values;
}

async function freePort(): Promise<number> {
  return new Promise((resolvePort, reject) => {
    const srv = createServer();
    srv.once('error', reject);
    // Listen on all interfaces (not just 127.0.0.1): Node's http server binds ::,
    // so a port that is only free on IPv4 can still collide at startup.
    srv.listen(0, () => {
      const addr = srv.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      srv.close(() => resolvePort(port));
    });
  });
}

/**
 * Spawn a target server on a freshly allocated port, retrying with a new port
 * if the OS handed us one that collides at bind time (e.g. an outbound
 * autocannon/fetch connection already owns it in the ephemeral range).
 */
async function startServer(framework: Framework, attempts = 3): Promise<{ proc: Subprocess; port: number; coldStart: number } | null> {
  for (let attempt = 1; attempt <= attempts; attempt++) {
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
    if (ready) return { proc, port, coldStart: Date.now() - bootStart };
    await stopServer(proc);
    if (attempt < attempts) {
      console.log(`  port ${port} failed to start, retrying with a new port (${attempt}/${attempts})`);
    }
  }
  return null;
}

interface AutocannonResult {
  requestsPerSec: number;
  latencyAvg: number;
  latencyP50: number;
  latencyP90: number;
  latencyP99: number;
  latencyP99_9: number;
  latencyMax: number;
  throughput: number;
  errors: number;
  timeouts: number;
  non2xx: number;
}

async function runAutocannon(
  url: string,
  options: {
    method: string;
    body?: string;
    headers?: Record<string, string>;
    connections: number;
    duration: number;
    pipelining: number;
  }
): Promise<AutocannonResult> {
  const args = [
    '-c', String(options.connections),
    '-d', String(options.duration),
    '-j',
    '-m', options.method,
  ];
  if (options.pipelining > 1) args.push('-p', String(options.pipelining));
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
      latencyP90: result.latency?.p90 || 0,
      latencyP99: result.latency?.p99 || 0,
      latencyP99_9: result.latency?.p99_9 || 0,
      latencyMax: result.latency?.max || 0,
      throughput: result.throughput?.average || 0,
      errors: result.errors || 0,
      timeouts: result.timeouts || 0,
      non2xx: result.non2xx || 0,
    };
  } catch {
    throw new Error(`Failed to parse autocannon output: ${(output || stderr).slice(0, 300)}`);
  }
}

async function autocannonVersion(): Promise<string> {
  try {
    const proc = spawn([AUTOCANNON, '--version'], { stdout: 'pipe', stderr: 'ignore' });
    const out = await new Response(proc.stdout).text();
    await proc.exited;
    const match = out.match(/(\d+\.\d+\.\d+)/);
    if (match) return match[1];
  } catch {
    // fall through
  }
  return 'unknown';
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

function loadAvgNow(): [number, number, number] {
  const [one, five, fifteen] = loadavg();
  return [Math.round(one * 100) / 100, Math.round(five * 100) / 100, Math.round(fifteen * 100) / 100];
}

function summarizeRuns(perRun: number[]): { runsMin: number; runsMax: number; runsMedian: number; spread: number } {
  const sorted = [...perRun].sort((a, b) => a - b);
  const runsMin = sorted[0] ?? 0;
  const runsMax = sorted[sorted.length - 1] ?? 0;
  const mid = Math.floor(sorted.length / 2);
  const runsMedian = sorted.length % 2 === 1 ? sorted[mid] : ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
  const spread = runsMin > 0 ? Math.round((runsMax / runsMin) * 1000) / 1000 : 1;
  return { runsMin, runsMax, runsMedian, spread };
}

function truncate(text: string, max = 200): string {
  return text.length > max ? text.slice(0, max) + '…' : text;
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
    const buf = new Uint8Array(await res.arrayBuffer());
    const text = new TextDecoder().decode(buf);
    const accepted = scenario.statuses ?? [200];
    if (!accepted.includes(res.status)) {
      return { framework: framework.name, scenario: scenario.name, ok: false, status: res.status, detail: `status ${res.status}: ${truncate(text, 120)}` };
    }
    if (scenario.expectRaw) {
      const mismatch = scenario.expectRaw(text, {
        bytes: buf.byteLength,
        contentType: res.headers.get('content-type') ?? '',
        status: res.status,
      });
      if (mismatch) return { framework: framework.name, scenario: scenario.name, ok: false, status: res.status, detail: mismatch };
      return { framework: framework.name, scenario: scenario.name, ok: true, status: res.status };
    }
    let body: any;
    try {
      body = text ? JSON.parse(text) : undefined;
    } catch {
      return { framework: framework.name, scenario: scenario.name, ok: false, status: res.status, detail: `non-JSON body: ${truncate(text, 100)}` };
    }
    if (scenario.expectedBytes !== undefined && buf.byteLength !== scenario.expectedBytes) {
      return {
        framework: framework.name,
        scenario: scenario.name,
        ok: false,
        status: res.status,
        detail: `expected ${scenario.expectedBytes} bytes, got ${buf.byteLength}`,
      };
    }
    const mismatch = scenario.expect?.(body);
    if (mismatch) {
      return { framework: framework.name, scenario: scenario.name, ok: false, status: res.status, detail: truncate(mismatch) };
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

interface SweepSpec {
  scenario: string;
  axis: SweepAxis;
  values: number[];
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
    loadAvgAtStart?: [number, number, number];
    loadAvgAtEnd?: [number, number, number];
  };
  runtimes: { bun: string; node: string };
  methodology: {
    connections: number;
    durationSec: number;
    runs: number;
    warmupSec: number;
    pipelining?: number;
    tool: string;
    dbPath: string;
    note: string;
  };
  sweep?: {
    durationSec: number;
    runs: number;
    warmupSec: number;
    groups: { scenario: string; axis: SweepAxis; values: number[] }[];
  };
  targets: { name: string; runtime: string; version?: string; group: string }[];
  scenarios: string[];
}

function formatLoadAvg(load?: [number, number, number]): string {
  return load ? load.map((n) => n.toFixed(2)).join(' / ') : 'n/a';
}

function sweepMatrix(
  meta: RunMetadata,
  group: SweepGroup,
  pick: (r: BenchmarkResult) => number,
  format: (n: number) => string,
  lowerIsBetter: boolean
): string {
  const targets = meta.targets;
  const axisHeader = group.axis === 'connections' ? 'Connections' : 'Pipelining';
  let md = `| ${axisHeader} | ${targets.map((t) => t.name).join(' | ')} |\n`;
  md += `|---:|${targets.map(() => '---:').join('|')}|\n`;
  for (const value of group.values) {
    const cells = targets.map((t) => {
      const r = group.results.find(
        (x) => x.framework === t.name && x.scenario === group.scenario &&
          (group.axis === 'connections' ? x.connections === value : x.pipelining === value)
      );
      return r ? pick(r) : undefined;
    });
    const defined = cells.filter((v): v is number => v !== undefined);
    const best = defined.length ? (lowerIsBetter ? Math.min(...defined) : Math.max(...defined)) : undefined;
    const row = cells.map((v) => {
      if (v === undefined) return 'n/a';
      return v === best ? `**${format(v)}**` : format(v);
    });
    md += `| ${value} | ${row.join(' | ')} |\n`;
  }
  return md + '\n';
}

function generateMarkdown(
  meta: RunMetadata,
  results: BenchmarkResult[],
  coldStarts: ColdStartResult[],
  conformance: ConformanceResult[],
  sweepGroups: SweepGroup[] = []
): string {
  let md = '# Orbit Benchmark Results\n\n';
  md += `Generated: ${meta.generatedAt}\n\n`;
  md += `Host: ${meta.host.cpu} (${meta.host.cores} cores), ${meta.host.totalMemGb}GB RAM, ${meta.host.platform} ${meta.host.release} ${meta.host.arch}\n\n`;
  md += `Runtimes: Bun ${meta.runtimes.bun}, Node.js ${meta.runtimes.node}\n\n`;
  md += `Host load average (1m / 5m / 15m): start ${formatLoadAvg(meta.host.loadAvgAtStart)}, end ${formatLoadAvg(meta.host.loadAvgAtEnd)}\n\n`;
  md += `Methodology: autocannon ${meta.methodology.tool}, ${meta.methodology.connections} connections, pipelining ${meta.methodology.pipelining ?? 1}, ${meta.methodology.durationSec}s per run, best of ${meta.methodology.runs} runs after ${meta.methodology.warmupSec}s warmup. ${meta.methodology.note}\n\n`;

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
  md += 'Latencies are milliseconds. Req/sec is the best of N measured runs (warmup excluded); Spread = runsMax / runsMin across those runs; full per-run values and min/median/max are in the JSON.\n\n';
  const scenarioNames = [...new Set(results.map((r) => r.scenario))];
  for (const scenario of scenarioNames) {
    const rows = results.filter((r) => r.scenario === scenario).sort((a, b) => b.requestsPerSec - a.requestsPerSec);
    if (rows.length === 0) continue;
    const best = rows[0].requestsPerSec;
    md += `### ${scenario}\n\n`;
    md += '| Target | Req/sec | % of best | avg | p50 | p90 | p99 | p99.9 | max | Throughput | Errors | non-2xx | Spread |\n';
    md += '|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|\n';
    for (const r of rows) {
      const pct = best > 0 ? Math.round((r.requestsPerSec / best) * 100) : 0;
      const bold = r.requestsPerSec === best;
      const lat = (n: number | undefined) => `${(n ?? 0).toFixed(2)}ms`;
      md += `| ${bold ? '**' + r.framework + '**' : r.framework} | ${bold ? '**' + fmt(r.requestsPerSec) + '**' : fmt(r.requestsPerSec)} | ${pct}% | ${lat(r.latencyAvg)} | ${lat(r.latencyP50)} | ${lat(r.latencyP90)} | ${lat(r.latencyP99)} | ${lat(r.latencyP99_9)} | ${lat(r.latencyMax)} | ${formatBytes(r.throughput)}/s | ${r.errors} | ${r.non2xx ?? 0} | ${(r.spread ?? 1).toFixed(2)}× |\n`;
    }
    md += '\n';
  }

  if (sweepGroups.length > 0) {
    md += '## Concurrency and pipelining sweep results\n\n';
    md += 'Each point uses the same URL/payload as the scenario and its own warmup + best-of-N runs. Requests/sec (higher is better) and p99.9 latency (lower is better); bold = best for that row; full data in the JSON `sweep[].results`.\n\n';
    for (const group of sweepGroups) {
      const fixed = group.axis === 'connections'
        ? `pipelining ${group.pipelining ?? 1}`
        : `connections ${group.connections ?? meta.methodology.connections}`;
      md += `### ${group.scenario} — ${group.axis} sweep (${fixed})\n\n`;
      md += 'Requests/sec:\n\n';
      md += sweepMatrix(meta, group, (r) => r.requestsPerSec, (n) => fmt(n), false);
      md += 'Latency p99.9 (ms):\n\n';
      md += sweepMatrix(meta, group, (r) => r.latencyP99_9, (n) => `${n.toFixed(2)}ms`, true);
    }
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

function parseSweepSpecs(connections: number, pipelining: number): SweepSpec[] {
  const specs: SweepSpec[] = [];
  const addSpec = (scenario: string, axis: SweepAxis, values: number[]) => {
    const existing = specs.find((s) => s.scenario === scenario && s.axis === axis);
    if (existing) {
      for (const v of values) if (!existing.values.includes(v)) existing.values.push(v);
      existing.values.sort((a, b) => a - b);
    } else {
      specs.push({ scenario, axis, values: [...new Set(values)].sort((a, b) => a - b) });
    }
  };

  const rawSweep = arg('sweep');
  if (rawSweep) {
    for (const rawPart of rawSweep.split(';')) {
      const part = rawPart.trim();
      if (!part) continue;
      const colon = part.lastIndexOf(':');
      if (colon <= 0) throw new Error(`Invalid --sweep entry "${part}" (expected scenario:v1,v2,...)`);
      const scenarioName = part.slice(0, colon).trim();
      const values = intListArg('sweep', part.slice(colon + 1));
      addSpec(scenarioName, 'connections', values);
    }
  }

  const scenarioFilter = arg('scenario');
  const sweepScenariosRaw = arg('sweep-scenarios');
  const defaultSweepScenarios = ['hello-world', 'json-serialization', 'db-sqlite'];
  const sweepScenarios = sweepScenariosRaw
    ? sweepScenariosRaw.split(',').map((s) => s.trim()).filter(Boolean)
    : scenarioFilter
      ? scenarioFilter.split(',').map((s) => s.trim()).filter(Boolean)
      : defaultSweepScenarios;

  const connectionsSweep = arg('connections-sweep');
  if (connectionsSweep) {
    const values = intListArg('connections-sweep', connectionsSweep);
    for (const scenarioName of sweepScenarios) addSpec(scenarioName, 'connections', values);
  }
  const pipeliningSweep = arg('pipelining-sweep');
  if (pipeliningSweep) {
    const values = intListArg('pipelining-sweep', pipeliningSweep);
    for (const scenarioName of sweepScenarios) addSpec(scenarioName, 'pipelining', values);
  }
  return specs;
}

async function main() {
  const connections = intArg('connections', 10);
  const duration = intArg('duration', 10);
  const runs = intArg('runs', 3);
  const warmup = intArg('warmup', Math.min(2, Math.max(1, Math.floor(duration / 3))), 0);
  const pipelining = intArg('pipelining', 1);
  const scenarioFilter = arg('scenario');
  const targetsFilter = arg('targets')?.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  const label = arg('label');
  const conformanceOnly = process.argv.includes('--conformance-only');

  const sweepDuration = intArg('sweep-duration', duration);
  const sweepRuns = intArg('sweep-runs', runs);
  const sweepWarmup = intArg('sweep-warmup', warmup, 0);

  const selectedFrameworks = (targetsFilter
    ? frameworks.filter((f) => targetsFilter.includes(f.name.toLowerCase()) || targetsFilter.includes(f.short.toLowerCase()))
    : frameworks
  ).map((f) => ({ ...f, version: targetVersion(f.name, f.version) }));

  if (selectedFrameworks.length === 0) {
    throw new Error(`No targets matched --targets=${arg('targets')} (available: ${frameworks.map((f) => f.name).join(', ')})`);
  }

  const selectedScenarios = scenarioFilter
    ? scenarios.filter((s) => scenarioFilter.split(',').map((x) => x.trim()).includes(s.name))
    : scenarios;
  if (selectedScenarios.length === 0) {
    throw new Error(`No scenarios matched --scenario=${scenarioFilter} (available: ${scenarios.map((s) => s.name).join(', ')})`);
  }

  const sweepSpecs = conformanceOnly ? [] : parseSweepSpecs(connections, pipelining);
  for (const spec of sweepSpecs) {
    if (!scenarios.some((s) => s.name === spec.scenario)) {
      throw new Error(`Unknown scenario in sweep: ${spec.scenario} (available: ${scenarios.map((s) => s.name).join(', ')})`);
    }
  }
  const conformanceScenarios = conformanceOnly
    ? selectedScenarios
    : scenarios.filter((s) =>
        selectedScenarios.some((x) => x.name === s.name) || sweepSpecs.some((sp) => sp.scenario === s.name)
      );

  const sweepGroups: SweepGroup[] = sweepSpecs.map((spec) => ({
    scenario: spec.scenario,
    axis: spec.axis,
    values: [...spec.values],
    ...(spec.axis === 'connections' ? { pipelining } : { connections }),
    results: [],
  }));

  const loadAvgAtStart = loadAvgNow();
  const cpu = cpus()[0]?.model?.trim() || 'unknown CPU';
  const toolVersion = await autocannonVersion();
  const meta: RunMetadata = {
    generatedAt: new Date().toISOString(),
    host: {
      platform: platform(),
      arch: arch(),
      release: release(),
      cpu,
      cores: cpus().length,
      totalMemGb: Math.round((totalmem() / 1024 ** 3) * 10) / 10,
      loadAvgAtStart,
    },
    runtimes: { bun: Bun.version, node: await nodeVersion() },
    methodology: {
      connections,
      durationSec: duration,
      runs,
      warmupSec: warmup,
      pipelining,
      tool: toolVersion,
      dbPath: '/db/users/42',
      note: `All servers share the same SQLite schema, seed data (users 1-100), prepared statements and payloads; Orbit runs with security: false to match other frameworks (security headers are opt-in plugins elsewhere). Database scenarios use bun:sqlite / node:sqlite respectively; raw baselines use the same runtime-native SQLite binding. large-json returns a ~${Math.round(LARGE_JSON_BYTES / 1024)}KB (250-item) payload, large-body posts a ~${Math.round(LARGE_BODY_BYTES / 1024)}KB (200-item) payload, streaming sends ${STREAM_BYTES / 1024}KB in 8 chunks; the same payload generators are copied byte-for-byte into every server. Values are best-of-N after warmup; timestamps excluded from conformance. Host load average (1m/5m/15m) is recorded before and after each scenario.`,
    },
    ...(sweepSpecs.length
      ? {
          sweep: {
            durationSec: sweepDuration,
            runs: sweepRuns,
            warmupSec: sweepWarmup,
            groups: sweepSpecs.map((s) => ({ scenario: s.scenario, axis: s.axis, values: s.values })),
          },
        }
      : {}),
    targets: selectedFrameworks.map((f) => ({ name: f.name, runtime: f.runtime, version: f.version, group: f.group })),
    scenarios: conformanceScenarios.map((s) => s.name),
  };

  AUTOCANNON = await findAutocannon();

  console.log('\nOrbit Benchmark Suite');
  console.log(`Targets: ${selectedFrameworks.length} | Scenarios: ${selectedScenarios.length} | ${connections} connections | pipelining ${pipelining} | ${duration}s x best-of-${runs} (warmup ${warmup}s)`);
  if (sweepSpecs.length) {
    console.log(`Sweeps: ${sweepSpecs.map((s) => `${s.scenario}:${s.axis}=${s.values.join(',')}`).join('; ')} | ${sweepDuration}s x best-of-${sweepRuns} (warmup ${sweepWarmup}s)`);
  }
  console.log(`Autocannon: ${toolVersion} | Host load: ${formatLoadAvg(loadAvgAtStart)}\n`);

  const results: BenchmarkResult[] = [];
  const coldStarts: ColdStartResult[] = [];
  const conformance: ConformanceResult[] = [];

  const measure = async (
    framework: BenchmarkConfig,
    scenario: ScenarioConfig,
    port: number,
    opts: { connections: number; duration: number; runs: number; warmup: number; pipelining: number }
  ): Promise<BenchmarkResult | null> => {
    const url = `http://127.0.0.1:${port}${scenario.path}`;
    const acOptions = {
      method: scenario.method,
      body: scenario.body ? JSON.stringify(scenario.body) : undefined,
      headers: scenario.headers,
      connections: opts.connections,
      duration: opts.duration,
      pipelining: opts.pipelining,
    };

    // warmup (not recorded)
    try {
      await runAutocannon(url, { ...acOptions, duration: opts.warmup });
    } catch {
      // warmup failures are not fatal; measured runs decide
    }

    const perRun: number[] = [];
    let best: AutocannonResult | null = null;
    const loadBefore = loadAvgNow();
    for (let i = 0; i < opts.runs; i++) {
      try {
        const r = await runAutocannon(url, acOptions);
        perRun.push(r.requestsPerSec);
        if (!best || r.requestsPerSec > best.requestsPerSec) best = r;
      } catch (error: any) {
        console.log(`  run ${i + 1} failed for ${scenario.name}: ${error?.message ?? error}`);
      }
      if (opts.runs > 1 && i < opts.runs - 1) await Bun.sleep(400);
    }
    const loadAfter = loadAvgNow();
    if (!best) return null;
    const stats = summarizeRuns(perRun);
    return {
      framework: framework.name,
      scenario: scenario.name,
      ...best,
      runs: perRun,
      ...stats,
      connections: opts.connections,
      pipelining: opts.pipelining,
      loadAvg: { before: loadBefore, after: loadAfter },
    };
  };

  for (const framework of selectedFrameworks) {
    const started = await startServer(framework);
    if (!started) {
      console.log(`  FAILED to start ${framework.name}`);
      continue;
    }
    const { proc, port, coldStart } = started;
    const rssIdle = await rssMb(proc.pid);
    console.log(`  ready in ${coldStart}ms (idle RSS ${rssIdle ?? 'n/a'}MB)`);

    let allPassed = true;
    for (const scenario of conformanceScenarios) {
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
    console.log(`  conformance: ${conformanceScenarios.length}/${conformanceScenarios.length} scenarios OK`);
    if (conformanceOnly) {
      coldStarts.push({ framework: framework.name, coldStart, rssIdle, rssLoaded: null, version: framework.version });
      await stopServer(proc);
      continue;
    }

    for (const scenario of selectedScenarios) {
      const best = await measure(framework, scenario, port, {
        connections,
        duration,
        runs,
        warmup,
        pipelining,
      });
      if (best) {
        results.push(best);
        console.log(
          `  ${scenario.name.padEnd(20)} ${fmt(best.requestsPerSec).padStart(10)} req/s  (p99 ${best.latencyP99}ms, p99.9 ${best.latencyP99_9}ms; runs: ${best.runs.map((x) => fmt(x)).join(', ')})`
        );
      }
    }

    for (const spec of sweepSpecs) {
      const group = sweepGroups.find((g) => g.scenario === spec.scenario && g.axis === spec.axis)!;
      const scenario = scenarios.find((s) => s.name === spec.scenario)!;
      for (const value of spec.values) {
        const sweepConnections = spec.axis === 'connections' ? value : connections;
        const sweepPipelining = spec.axis === 'pipelining' ? value : pipelining;
        const best = await measure(framework, scenario, port, {
          connections: sweepConnections,
          duration: sweepDuration,
          runs: sweepRuns,
          warmup: sweepWarmup,
          pipelining: sweepPipelining,
        });
        if (best) {
          group.results.push(best);
          console.log(
            `  sweep ${spec.scenario} ${spec.axis}=${value}  ${fmt(best.requestsPerSec).padStart(10)} req/s  (p99.9 ${best.latencyP99_9}ms; runs: ${best.runs.map((x) => fmt(x)).join(', ')})`
          );
        }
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

  meta.host.loadAvgAtEnd = loadAvgNow();

  await mkdir(join(ROOT, 'results'), { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const suffix = label ? `-${label}` : '';
  const jsonPath = join(ROOT, 'results', `benchmark-${stamp}${suffix}.json`);
  const mdPath = join(ROOT, 'results', `benchmark-${stamp}${suffix}.md`);

  const payload = {
    meta,
    conformance,
    results,
    coldStarts,
    ...(sweepGroups.length ? { sweep: sweepGroups } : {}),
  };
  await writeFile(jsonPath, JSON.stringify(payload, null, 2));
  await writeFile(mdPath, generateMarkdown(meta, results, coldStarts, conformance, sweepGroups));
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
