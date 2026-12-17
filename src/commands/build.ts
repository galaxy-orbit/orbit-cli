import { spawn as bunSpawn } from 'bun';
import chalk from 'chalk';
import ora from 'ora';
import { exists } from 'fs/promises';

export interface BuildOptions {
  entry?: string;
  outdir?: string;
  minify?: boolean;
  /** Injectable spawn for tests (defaults to Bun.spawn). */
  spawnFn?: SpawnFn;
}

export interface SpawnedProcess {
  exited: Promise<number>;
  stdout?: unknown;
  stderr?: unknown;
  kill?: () => void;
}

export type SpawnFn = (cmd: string[], options?: Record<string, unknown>) => SpawnedProcess;

export function buildArgs(entry: string, outdir: string, minify = false): string[] {
  const args = ['build', entry, '--outdir', outdir, '--target', 'bun'];
  if (minify) args.push('--minify');
  return args;
}

async function readStream(stream: unknown): Promise<string> {
  if (stream === undefined || stream === null || typeof stream === 'number') return '';
  try {
    return await new Response(stream as ReadableStream<Uint8Array>).text();
  } catch {
    return '';
  }
}

export async function buildCommand(options: BuildOptions): Promise<void> {
  const entryFile = options.entry || 'src/main.ts';
  const outDir = options.outdir || 'dist';

  if (!(await exists(entryFile))) {
    console.log(chalk.red(`Entry file not found: ${entryFile}`));
    console.log(chalk.yellow('Make sure you are in a Orbit project directory.'));
    return;
  }

  const spinner = ora('Building application...').start();

  try {
    const spawnFn: SpawnFn = options.spawnFn ?? (bunSpawn as unknown as SpawnFn);
    const proc = spawnFn(['bun', ...buildArgs(entryFile, outDir, Boolean(options.minify))], {
      stdout: 'pipe',
      stderr: 'pipe',
    });

    // Drain both pipes while the process runs so a chatty build cannot block on a full pipe.
    const [exitCode, stdout, stderr] = await Promise.all([
      proc.exited,
      readStream(proc.stdout),
      readStream(proc.stderr),
    ]);

    if (exitCode === 0) {
      spinner.succeed(chalk.green(`Build complete: ${outDir}/`));
      console.log(chalk.gray(`  Entry: ${entryFile}`));
      console.log(chalk.gray(`  Output: ${outDir}/`));
    } else {
      spinner.fail(chalk.red(`Build failed (exit code ${exitCode})`));
      if (stderr.trim().length > 0) console.error(stderr.trim());
      else if (stdout.trim().length > 0) console.error(stdout.trim());
      process.exitCode = 1;
    }
  } catch (error) {
    spinner.fail(chalk.red('Build failed'));
    console.error(error);
    process.exitCode = 1;
  }
}
