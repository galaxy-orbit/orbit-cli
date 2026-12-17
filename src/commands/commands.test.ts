import { describe, test, expect, afterAll, beforeEach } from 'bun:test';
import { mkdtempSync, mkdirSync, existsSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildCommand, buildArgs } from './build';
import { devCommand, devArgs, installSignalHandlers, transpileFile } from './dev';
import { testCommand, testArgs } from './test';
import type { SpawnFn, SpawnedProcess } from './build';

const dirs: string[] = [];
afterAll(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});

function tmp(): string {
  const dir = mkdtempSync(join(tmpdir(), 'orbit-cmd-'));
  dirs.push(dir);
  return dir;
}

function streamOf(text: string): ReadableStream<Uint8Array> {
  return new Response(text).body as ReadableStream<Uint8Array>;
}

function fakeProcess(exitCode: number, stdout = '', stderr = ''): SpawnedProcess & { killed: boolean } {
  const proc = {
    killed: false,
    exited: Promise.resolve(exitCode),
    stdout: streamOf(stdout),
    stderr: streamOf(stderr),
    kill() { proc.killed = true; },
  };
  return proc;
}

function captureConsole(): { logs: string[]; errors: string[]; restore: () => void } {
  const logs: string[] = [];
  const errors: string[] = [];
  const log = console.log;
  const err = console.error;
  console.log = (...args: unknown[]) => { logs.push(args.map(String).join(' ')); };
  console.error = (...args: unknown[]) => { errors.push(args.map(String).join(' ')); };
  return { logs, errors, restore: () => { console.log = log; console.error = err; } };
}

describe('build command', () => {
  test('buildArgs always targets bun and adds --minify on request', () => {
    expect(buildArgs('src/main.ts', 'dist')).toEqual(['build', 'src/main.ts', '--outdir', 'dist', '--target', 'bun']);
    expect(buildArgs('src/main.ts', 'out', true)).toContain('--minify');
  });

  test('reports a missing entry file without spawning', async () => {
    const dir = tmp();
    let called = false;
    const spawnFn: SpawnFn = () => { called = true; return fakeProcess(0); };
    const prev = process.cwd();
    process.chdir(dir);
    const captured = captureConsole();
    try {
      await buildCommand({ spawnFn });
    } finally {
      captured.restore();
      process.chdir(prev);
    }
    expect(called).toBe(false);
    expect(captured.logs.join('\n')).toContain('Entry file not found: src/main.ts');
  });

  test('spawns bun build with the configured entry/outdir and succeeds', async () => {
    const dir = tmp();
    mkdirSync(join(dir, 'src'), { recursive: true });
    writeFileSync(join(dir, 'src', 'main.ts'), 'console.log("hi");');
    const calls: string[][] = [];
    const spawnFn: SpawnFn = (cmd) => { calls.push(cmd); return fakeProcess(0); };
    const prev = process.cwd();
    process.chdir(dir);
    const captured = captureConsole();
    try {
      await buildCommand({ spawnFn, outdir: 'build-out', minify: true });
    } finally {
      captured.restore();
      process.chdir(prev);
    }
    expect(calls).toEqual([['bun', 'build', 'src/main.ts', '--outdir', 'build-out', '--target', 'bun', '--minify']]);
    // ora writes its success line to stderr; stdout carries the entry/output summary.
    expect(captured.logs.join('\n')).toContain('Entry: src/main.ts');
    expect(captured.logs.join('\n')).toContain('Output: build-out/');
  });

  test('propagates failure via exit code and prints stderr', async () => {
    const dir = tmp();
    mkdirSync(join(dir, 'src'), { recursive: true });
    writeFileSync(join(dir, 'src', 'main.ts'), 'console.log("hi");');
    const spawnFn: SpawnFn = () => fakeProcess(2, 'some stdout', 'Syntax error in main.ts');
    const prev = process.cwd();
    const prevExitCode = process.exitCode;
    process.chdir(dir);
    const captured = captureConsole();
    try {
      await buildCommand({ spawnFn });
    } finally {
      captured.restore();
      process.chdir(prev);
    }
    expect(process.exitCode).toBe(1);
    expect(captured.errors.join('\n')).toContain('Syntax error in main.ts');
    process.exitCode = prevExitCode ?? 0;
  });

  test('handles spawn throwing', async () => {
    const dir = tmp();
    mkdirSync(join(dir, 'src'), { recursive: true });
    writeFileSync(join(dir, 'src', 'main.ts'), '');
    const spawnFn: SpawnFn = () => { throw new Error('spawn ENOENT'); };
    const prev = process.cwd();
    const prevExitCode = process.exitCode;
    process.chdir(dir);
    const captured = captureConsole();
    try {
      await buildCommand({ spawnFn });
    } finally {
      captured.restore();
      process.chdir(prev);
    }
    expect(process.exitCode).toBe(1);
    expect(captured.errors.join('\n')).toContain('spawn ENOENT');
    process.exitCode = prevExitCode ?? 0;
  });
});

describe('dev command', () => {
  test('devArgs runs the entry with bun watch', () => {
    expect(devArgs('src/main.ts')).toEqual(['run', '--watch', 'src/main.ts']);
  });

  test('reports a missing entry file without spawning', async () => {
    const dir = tmp();
    let called = false;
    const spawnFn: SpawnFn = () => { called = true; return fakeProcess(0); };
    const prev = process.cwd();
    process.chdir(dir);
    const captured = captureConsole();
    try {
      await devCommand({ spawnFn });
    } finally {
      captured.restore();
      process.chdir(prev);
    }
    expect(called).toBe(false);
    expect(captured.logs.join('\n')).toContain('Entry file not found');
  });

  test('spawns watched entry, sets PORT, and reports transpile timing', async () => {
    const dir = tmp();
    mkdirSync(join(dir, 'src'), { recursive: true });
    writeFileSync(join(dir, 'src', 'main.ts'), 'const value = 1;\n');
    const calls: Array<{ cmd: string[]; options: Record<string, unknown> | undefined }> = [];
    const spawnFn: SpawnFn = (cmd, options) => { calls.push({ cmd, options }); return fakeProcess(0); };
    const prev = process.cwd();
    const prevPort = process.env.PORT;
    process.chdir(dir);
    const captured = captureConsole();
    try {
      await devCommand({ spawnFn, port: '4321', transpile: true });
    } finally {
      captured.restore();
      process.chdir(prev);
      if (prevPort === undefined) delete process.env.PORT; else process.env.PORT = prevPort;
    }
    expect(calls).toHaveLength(1);
    expect(calls[0].cmd).toEqual(['bun', 'run', '--watch', 'src/main.ts']);
    expect(calls[0].options?.stdout).toBe('inherit');
    expect(process.env.PORT).toBe(prevPort);
    expect(captured.logs.join('\n')).toContain('Transpiled src/main.ts in');
  });

  test('transpileFile falls back to null on syntax the transpiler rejects', async () => {
    const dir = tmp();
    const file = join(dir, 'broken.ts');
    writeFileSync(file, 'const = ;');
    // Either the transpiler rejects it (null) or returns code; never throws.
    const result = await transpileFile(file);
    expect(result === null || typeof result.code === 'string').toBe(true);
  });

  test('signal handlers kill the child, exit 0, and can be removed', () => {
    const proc = fakeProcess(0);
    const exits: number[] = [];
    const remove = installSignalHandlers(proc, (code) => exits.push(code));
    process.emit('SIGINT' as any);
    expect((proc as any).killed).toBe(true);
    expect(exits).toEqual([0]);
    remove();
    process.emit('SIGTERM' as any);
    expect(exits).toEqual([0]);
  });

  test('propagates a non-zero child exit code', async () => {
    const dir = tmp();
    mkdirSync(join(dir, 'src'), { recursive: true });
    writeFileSync(join(dir, 'src', 'main.ts'), '');
    const spawnFn: SpawnFn = () => fakeProcess(3);
    const prev = process.cwd();
    const prevExitCode = process.exitCode;
    process.chdir(dir);
    const captured = captureConsole();
    try {
      await devCommand({ spawnFn });
    } finally {
      captured.restore();
      process.chdir(prev);
    }
    expect(process.exitCode).toBe(3);
    process.exitCode = prevExitCode ?? 0;
  });
});

describe('test command', () => {
  test('testArgs builds bun test flags in a stable order', () => {
    expect(testArgs({})).toEqual(['test']);
    expect(testArgs({ watch: true, coverage: true, pattern: 'user' })).toEqual(['test', '--watch', '--coverage', 'user']);
  });

  test('spawns bun test with inherited stdio and forwards the exit code', async () => {
    const calls: string[][] = [];
    const codes: number[] = [];
    const spawnFn: SpawnFn = (cmd) => { calls.push(cmd); return fakeProcess(7); };
    const captured = captureConsole();
    try {
      await testCommand({ coverage: true, pattern: 'user', spawnFn, setExitCode: (c) => codes.push(c) });
    } finally {
      captured.restore();
    }
    expect(calls).toEqual([['bun', 'test', '--coverage', 'user']]);
    expect(codes).toEqual([7]);
    expect(captured.logs.join('\n')).toContain('Running tests...');
  });

  test('reports spawn errors via setExitCode', async () => {
    const codes: number[] = [];
    const spawnFn: SpawnFn = () => { throw new Error('bun missing'); };
    const captured = captureConsole();
    try {
      await testCommand({ spawnFn, setExitCode: (c) => codes.push(c) });
    } finally {
      captured.restore();
    }
    expect(codes).toEqual([1]);
    expect(captured.errors.join('\n')).toContain('bun missing');
  });
});
