import { spawn as bunSpawn } from 'bun';
import chalk from 'chalk';
import type { SpawnFn } from './build';

export interface TestOptions {
  watch?: boolean;
  coverage?: boolean;
  pattern?: string;
  /** Injectable spawn for tests (defaults to Bun.spawn). */
  spawnFn?: SpawnFn;
  /** Injectable exit-code sink for tests (defaults to process.exitCode). */
  setExitCode?: (code: number) => void;
}

export function testArgs(options: TestOptions): string[] {
  const args = ['test'];
  if (options.watch) args.push('--watch');
  if (options.coverage) args.push('--coverage');
  if (options.pattern) args.push(options.pattern);
  return args;
}

export async function testCommand(options: TestOptions): Promise<void> {
  console.log(chalk.cyan('Running tests...'));

  const spawnFn: SpawnFn = options.spawnFn ?? (bunSpawn as unknown as SpawnFn);
  const setExitCode = options.setExitCode ?? ((code: number) => {
    process.exitCode = code;
  });

  try {
    const proc = spawnFn(['bun', ...testArgs(options)], {
      stdout: 'inherit',
      stderr: 'inherit',
      stdin: 'inherit',
    });
    const exitCode = await proc.exited;
    // Never call process.exit() here: returning the code lets the CLI flush output and
    // keeps testCommand callable in-process.
    setExitCode(typeof exitCode === 'number' ? exitCode : 1);
  } catch (error) {
    console.error(chalk.red('Failed to run tests'));
    console.error(error);
    setExitCode(1);
  }
}
