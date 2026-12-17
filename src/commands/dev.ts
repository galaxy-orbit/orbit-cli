import { spawn as bunSpawn, Transpiler } from 'bun';
import chalk from 'chalk';
import { exists, readFile } from 'fs/promises';
import type { SpawnFn, SpawnedProcess } from './build';

export interface DevOptions {
  port?: string;
  entry?: string;
  transpile?: boolean;
  /** Injectable spawn for tests (defaults to Bun.spawn). */
  spawnFn?: SpawnFn;
  /** Injectable exit for signal tests (defaults to process.exit). */
  exitFn?: (code: number) => void;
}

const transpiler = new Transpiler({
  loader: 'tsx',
  target: 'bun',
  trimUnusedImports: true,
});

async function transpileFile(filePath: string): Promise<{ code: string; time: number } | null> {
  try {
    const start = performance.now();
    const source = await readFile(filePath, 'utf-8');
    const code = transpiler.transformSync(source);
    const time = performance.now() - start;
    return { code, time };
  } catch (error) {
    return null;
  }
}

export function devArgs(entryFile: string): string[] {
  return ['run', '--watch', entryFile];
}

export function installSignalHandlers(
  proc: SpawnedProcess,
  exitFn: (code: number) => void = (code) => process.exit(code)
): () => void {
  const stop = () => {
    proc.kill?.();
    exitFn(0);
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
  return () => {
    process.off('SIGINT', stop);
    process.off('SIGTERM', stop);
  };
}

export async function devCommand(options: DevOptions): Promise<void> {
  const entryFile = options.entry || 'src/main.ts';

  if (!(await exists(entryFile))) {
    console.log(chalk.red(`Entry file not found: ${entryFile}`));
    console.log(chalk.yellow('Make sure you are in a Orbit project directory.'));
    return;
  }

  console.log(chalk.cyan('Starting development server with hot reload...'));
  console.log(chalk.gray(`Entry: ${entryFile}`));

  if (options.transpile) {
    const result = await transpileFile(entryFile);
    if (result) {
      console.log(chalk.green(`Transpiled ${entryFile} in ${result.time.toFixed(2)}ms`));
    } else {
      console.log(chalk.yellow(`Could not transpile ${entryFile}`));
    }
  }

  if (options.port) {
    process.env.PORT = options.port;
  }

  const spawnFn: SpawnFn = options.spawnFn ?? (bunSpawn as unknown as SpawnFn);
  let proc: SpawnedProcess | undefined;
  let removeSignals: (() => void) | undefined;
  try {
    proc = spawnFn(['bun', ...devArgs(entryFile)], {
      stdout: 'inherit',
      stderr: 'inherit',
      stdin: 'inherit',
    });
    removeSignals = installSignalHandlers(proc, options.exitFn);
    const exitCode = await proc.exited;
    if (typeof exitCode === 'number' && exitCode !== 0) process.exitCode = exitCode;
  } catch (error) {
    console.error(chalk.red('Failed to start development server'));
    console.error(error);
    process.exitCode = 1;
  } finally {
    removeSignals?.();
  }
}

export { transpiler, transpileFile };
