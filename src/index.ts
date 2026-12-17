#!/usr/bin/env bun

import { Command, InvalidArgumentError } from 'commander';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  newProjectCommand,
  PROJECT_TEMPLATES,
  type ProjectTemplate,
} from './commands/new';
import { generateCommand } from './commands/generate';
import { devCommand } from './commands/dev';
import { buildCommand } from './commands/build';
import { testCommand } from './commands/test';
import { createMigrateCommand } from './commands/migrate';
import { ORBIT_PACKAGE_FALLBACK } from './utils/orbit-versions';

function readCliVersion(): string {
  try {
    const packageJsonPath = fileURLToPath(new URL('../package.json', import.meta.url));
    const parsed = JSON.parse(readFileSync(packageJsonPath, 'utf8')) as { version?: unknown };
    return typeof parsed.version === 'string' && parsed.version.length > 0 ? parsed.version : '0.0.0';
  } catch {
    return '0.0.0';
  }
}

export const CLI_VERSION = readCliVersion();

export function parseTemplate(value: string): ProjectTemplate {
  const normalized = value.trim().toLowerCase();
  if (!(PROJECT_TEMPLATES as readonly string[]).includes(normalized)) {
    throw new InvalidArgumentError(
      `Template must be one of: ${PROJECT_TEMPLATES.join(', ')}`,
    );
  }
  return normalized as ProjectTemplate;
}

export function showInfo(): void {
  const rows: Array<[string, string]> = [
    ['Bun', Bun.version],
    ['OS', process.platform],
    ['Architecture', process.arch],
    ['Template defaults', `${ORBIT_PACKAGE_FALLBACK.core} (core), ${ORBIT_PACKAGE_FALLBACK.common} (common)`],
  ];
  const width = Math.max(...rows.map(([label]) => label.length));
  console.log(`Orbit CLI ${CLI_VERSION}\n`);
  console.log('Runtime');
  for (const [label, value] of rows) {
    console.log(`  ${label.padEnd(width)} : ${value}`);
  }
  console.log(`
Commands
  new <name>              Create a new Orbit project (${PROJECT_TEMPLATES.join(', ')})
  generate <type> <name>  Generate a component
  dev                     Start the development server with hot reload
  build                   Build the application for production
  test                    Run the test suite
  migrate [path]          Migrate a NestJS project to Orbit
  info                    Display CLI and environment information

Migrate subcommands
  analyze [path]          Analyze a NestJS project for migration
  imports [path]          Rewrite NestJS imports to Orbit packages

Generate schematics
  controller (co)         service (s)           module (mo)
  guard (gu)              pipe (pi)             interceptor (in)
  middleware (mi)         filter (f)            resource (res)
  resolver (r)            graphql-resource (gql)
  handler (h)             microservice-resource (ms)
`);
}

export function createProgram(): Command {
  const program = new Command();

  program
    .name('orbit')
    .description('Orbit CLI - a NestJS-style framework for Bun')
    .version(CLI_VERSION);

  program
    .command('new <name>')
    .alias('n')
    .description('Create a new Orbit project')
    .option('-d, --directory <directory>', 'Specify the destination directory')
    .option(
      '-t, --template <template>',
      `Project template (${PROJECT_TEMPLATES.join(', ')})`,
      parseTemplate,
      'api',
    )
    .option('--skip-install', 'Skip package installation')
    .action(newProjectCommand);

  program
    .command('generate <schematic> <name>')
    .alias('g')
    .description(
      'Generate a component (controller, service, module, guard, pipe, interceptor, middleware, filter, resource, resolver, graphql-resource, handler, microservice-resource)',
    )
    .option('-p, --path <path>', 'Specify the path (default: src)')
    .option('--flat', 'Do not generate a directory')
    .option('--no-spec', 'Do not generate spec file')
    .option('-d, --dry-run', 'Preview changes without writing files')
    .option('--skip-import', 'Do not add to nearest module')
    .option('-m, --module <module>', 'Specify the module to add to')
    .action(generateCommand);

  program
    .command('dev')
    .alias('d')
    .description('Start development server with hot reload')
    .option('-p, --port <port>', 'Specify the port')
    .option('-e, --entry <entry>', 'Specify entry file (default: src/main.ts)')
    .option('--transpile', 'Transpile the entry file once and report timing')
    .action(devCommand);

  program
    .command('build')
    .alias('b')
    .description('Build the application for production')
    .option('-e, --entry <entry>', 'Specify entry file (default: src/main.ts)')
    .option('-o, --outdir <outdir>', 'Specify output directory (default: dist)')
    .option('--minify', 'Minify the output')
    .action(buildCommand);

  program
    .command('test')
    .alias('t')
    .description('Run tests')
    .option('-w, --watch', 'Watch mode')
    .option('-c, --coverage', 'Collect coverage')
    .option('-p, --pattern <pattern>', 'Test file pattern')
    .action(testCommand);

  program.addCommand(createMigrateCommand());

  program
    .command('info')
    .alias('i')
    .description('Display CLI and environment information')
    .action(showInfo);

  return program;
}

if (import.meta.main) {
  createProgram().parse();
}
