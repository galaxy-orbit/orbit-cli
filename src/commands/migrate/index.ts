import { Command } from 'commander';
import { existsSync, readFileSync, writeFileSync, readdirSync, statSync, realpathSync } from 'fs';
import { join, relative, resolve } from 'path';
import chalk from 'chalk';
import ora from 'ora';
import {
  transformAll,
  transformImports,
  findThrottlerGaps,
  summarizeThrottlerGaps,
  NEST_IMPORT_MAP,
} from './transformers';
import { ORBIT_PACKAGE_FALLBACK } from '../../utils/orbit-versions';

export interface MigrationResult {
  file: string;
  changes: string[];
  warnings: string[];
}

export interface MigrationOptions {
  dryRun?: boolean;
  verbose?: boolean;
  skipBackup?: boolean;
}

export interface MigrationReport {
  totalFiles: number;
  modifiedFiles: number;
  results: MigrationResult[];
  summary: {
    decoratorsUpdated: number;
    importsUpdated: number;
    configUpdated: number;
    warnings: number;
  };
}

/** NestJS package -> Orbit dependency. @nestjs/common is expanded to core + common. */
function orbitDependencyFor(nestPackage: string): string[] {
  if (nestPackage === '@nestjs/common') {
    return ['@galaxy-stack/orbit-core', '@galaxy-stack/orbit-common'];
  }
  const mapped = NEST_IMPORT_MAP[nestPackage];
  return mapped ? [mapped] : [];
}

const PINNED_VERSIONS: Record<string, string> = {
  '@galaxy-stack/orbit-core': ORBIT_PACKAGE_FALLBACK.core,
  '@galaxy-stack/orbit-common': ORBIT_PACKAGE_FALLBACK.common,
};

export function createMigrateCommand(): Command {
  const migrate = new Command('migrate');

  migrate
    .description('Migrate a NestJS project to Orbit')
    .argument('[path]', 'Path to NestJS project', '.')
    .option('--dry-run', 'Preview changes without modifying files')
    .option('--verbose', 'Show detailed output')
    .option('--skip-backup', 'Skip creating backup files')
    .action(async (projectPath: string, options: MigrationOptions) => {
      const report = await runMigration(projectPath, options);
      if (report === null) process.exitCode = 1;
    });

  migrate
    .command('analyze')
    .description('Analyze a NestJS project for migration compatibility')
    .argument('[path]', 'Path to NestJS project', '.')
    .action(async (projectPath: string) => {
      const ok = await analyzeProject(projectPath);
      if (!ok) process.exitCode = 1;
    });

  migrate
    .command('imports')
    .description('Update only import statements')
    .argument('[path]', 'Path to project', '.')
    .option('--dry-run', 'Preview changes')
    .action(async (projectPath: string, options: { dryRun?: boolean }) => {
      const updated = await migrateImports(projectPath, options);
      if (updated === null) process.exitCode = 1;
    });

  return migrate;
}

export async function runMigration(projectPath: string, options: MigrationOptions = {}): Promise<MigrationReport | null> {
  const spinner = ora('Starting migration...').start();

  const absolutePath = resolve(process.cwd(), projectPath);

  if (!existsSync(absolutePath)) {
    spinner.fail(`Project path not found: ${absolutePath}`);
    return null;
  }

  const packageJsonPath = join(absolutePath, 'package.json');
  if (!existsSync(packageJsonPath)) {
    spinner.fail('No package.json found. Is this a valid project?');
    return null;
  }

  spinner.text = 'Analyzing project...';

  const report: MigrationReport = {
    totalFiles: 0,
    modifiedFiles: 0,
    results: [],
    summary: {
      decoratorsUpdated: 0,
      importsUpdated: 0,
      configUpdated: 0,
      warnings: 0,
    },
  };

  const tsFiles = findTypeScriptFiles(absolutePath);
  report.totalFiles = tsFiles.length;

  spinner.text = `Processing ${tsFiles.length} TypeScript files...`;

  for (const file of tsFiles) {
    const result = migrateFile(file, absolutePath, options);

    if (result.changes.length > 0 || result.warnings.length > 0) {
      report.results.push(result);

      if (result.changes.length > 0) {
        report.modifiedFiles++;
      }

      for (const change of result.changes) {
        if (change.toLowerCase().includes('import')) report.summary.importsUpdated++;
        if (change.toLowerCase().includes('decorator') || change.includes('Platform type')) {
          report.summary.decoratorsUpdated++;
        }
      }

      report.summary.warnings += result.warnings.length;
    }
  }

  spinner.text = 'Updating package.json...';
  const packageChanged = migratePackageJson(packageJsonPath, options);
  if (packageChanged) report.summary.configUpdated++;

  const mainTsPath = join(absolutePath, 'src', 'main.ts');
  if (existsSync(mainTsPath)) {
    spinner.text = 'Updating main.ts bootstrap...';
    migrateMainTs(mainTsPath, options);
  }

  spinner.succeed(options.dryRun ? 'Migration preview complete!' : 'Migration complete!');

  console.log('\n' + chalk.bold(options.dryRun ? 'Migration Report (dry run)' : 'Migration Report'));
  console.log('─'.repeat(50));
  console.log(`Total files scanned: ${report.totalFiles}`);
  console.log(`Files ${options.dryRun ? 'that would be modified' : 'modified'}: ${report.modifiedFiles}`);
  console.log(`Imports ${options.dryRun ? 'that would be updated' : 'updated'}: ${report.summary.importsUpdated}`);
  console.log(`package.json ${options.dryRun ? 'would be updated' : 'updated'}: ${packageChanged ? 'yes' : 'no'}`);
  console.log(`Warnings: ${chalk.yellow(report.summary.warnings)}`);

  if (options.verbose && report.results.length > 0) {
    console.log('\n' + chalk.bold('Files:'));
    for (const result of report.results) {
      console.log(`  ${relative(absolutePath, result.file)} (${result.changes.length} changes, ${result.warnings.length} warnings)`);
      for (const change of result.changes) console.log(`    ${chalk.green('✓')} ${change}`);
    }
  }

  if (report.summary.warnings > 0) {
    console.log('\n' + chalk.yellow('Warnings:'));
    for (const result of report.results) {
      for (const warning of result.warnings) {
        console.log(`  ${chalk.yellow('⚠')} ${relative(absolutePath, result.file)}: ${warning}`);
      }
    }
  }

  if (options.dryRun) {
    console.log('\n' + chalk.cyan('This was a dry run. No files were modified.'));
    console.log('Run without --dry-run to apply changes.');
  }

  console.log('\n' + chalk.green('Next steps:'));
  console.log('1. Review the changes made to your project');
  console.log('2. Run: bun install');
  console.log('3. Run: bun run dev');
  console.log('4. Check the Orbit docs for any manual adjustments');

  return report;
}

/**
 * Transform one TypeScript file through the shared transformers. Pure apart from
 * the optional backup + write.
 */
export function migrateFile(
  filePath: string,
  projectRoot: string,
  options: MigrationOptions = {}
): MigrationResult {
  const result: MigrationResult = {
    file: filePath,
    changes: [],
    warnings: [],
  };

  const original = readFileSync(filePath, 'utf-8');
  const transformed = transformAll(original);

  if (transformed.code !== original) {
    result.changes.push(...transformed.changes);
  }
  for (const warning of transformed.warnings) {
    if (!result.warnings.includes(warning)) result.warnings.push(warning);
  }

  if (transformed.code !== original && !options.dryRun) {
    if (!options.skipBackup) {
      writeFileSync(filePath + '.bak', original);
    }
    writeFileSync(filePath, transformed.code);
  }

  return result;
}

export function migratePackageJson(packageJsonPath: string, options: { dryRun?: boolean } = {}): boolean {
  let pkg: Record<string, any>;
  try {
    pkg = JSON.parse(readFileSync(packageJsonPath, 'utf-8'));
  } catch {
    return false;
  }
  if (pkg === null || typeof pkg !== 'object' || Array.isArray(pkg)) return false;

  const dependencies = (pkg.dependencies ?? {}) as Record<string, string>;
  const devDependencies = (pkg.devDependencies ?? {}) as Record<string, string>;

  const newDeps: Record<string, string> = {};
  const removeDeps: string[] = [];

  for (const dep of Object.keys(dependencies)) {
    if (!dep.startsWith('@nestjs/')) continue;
    const mapped = orbitDependencyFor(dep);
    if (mapped.length === 0) continue;
    for (const orbitDep of mapped) {
      newDeps[orbitDep] = PINNED_VERSIONS[orbitDep] ?? 'latest';
    }
    removeDeps.push(dep);
  }

  // Only touch the dependency block when there was something NestJS to migrate.
  if (removeDeps.length > 0) {
    newDeps['reflect-metadata'] = dependencies['reflect-metadata'] ?? '^0.2.2';
  }
  const removedDev = Object.keys(devDependencies).some(
    dep => dep === '@nestjs/testing' || dep === '@nestjs/cli' || dep === '@nestjs/schematics',
  );
  if (removeDeps.length === 0 && !removedDev) return false;

  const nextDevDependencies = { ...devDependencies };
  let devChanged = false;
  for (const dep of Object.keys(devDependencies)) {
    if (dep === '@nestjs/testing') {
      delete nextDevDependencies[dep];
      nextDevDependencies['@galaxy-stack/orbit-testing'] = 'latest';
      devChanged = true;
    }
  }
  for (const dropped of ['@nestjs/cli', '@nestjs/schematics']) {
    if (dropped in nextDevDependencies) {
      delete nextDevDependencies[dropped];
      devChanged = true;
    }
  }

  const nextDependencies: Record<string, string> = { ...dependencies };
  for (const dep of removeDeps) delete nextDependencies[dep];
  Object.assign(nextDependencies, newDeps);

  const depsChanged =
    removeDeps.length > 0 ||
    Object.entries(newDeps).some(([key, value]) => dependencies[key] !== value);

  if (!depsChanged && !devChanged) return false;
  if (options.dryRun) return true;

  pkg.dependencies = nextDependencies;
  if (pkg.devDependencies !== undefined || Object.keys(nextDevDependencies).length > 0) {
    pkg.devDependencies = nextDevDependencies;
  }
  writeFileSync(packageJsonPath, JSON.stringify(pkg, null, 2) + '\n');
  return true;
}

export function migrateMainTs(mainTsPath: string, options: { dryRun?: boolean } = {}): boolean {
  const original = readFileSync(mainTsPath, 'utf-8');
  let content = original;

  content = content.replace(
    /import\s*\{\s*NestFactory\s*\}\s*from\s*['"]@nestjs\/core['"];?/g,
    "import { OrbitFactory } from '@galaxy-stack/orbit-core';"
  );
  content = content.replace(/NestFactory\.create(?!Microservice|ApplicationContext)\b/g, 'OrbitFactory.create');

  if (content === original) return false;
  if (!options.dryRun) {
    writeFileSync(mainTsPath, content);
  }
  return true;
}

export async function analyzeProject(projectPath: string): Promise<boolean> {
  const absolutePath = resolve(process.cwd(), projectPath);

  console.log(chalk.bold('\nNestJS to Orbit Migration Analysis\n'));
  console.log('─'.repeat(50));

  if (!existsSync(absolutePath)) {
    console.log(chalk.red(`Project path not found: ${absolutePath}`));
    return false;
  }

  const packageJsonPath = join(absolutePath, 'package.json');
  if (!existsSync(packageJsonPath)) {
    console.log(chalk.red('No package.json found'));
    return false;
  }

  let pkg: Record<string, any>;
  try {
    pkg = JSON.parse(readFileSync(packageJsonPath, 'utf-8'));
  } catch {
    console.log(chalk.red('Invalid package.json'));
    return false;
  }

  const nestDeps = [
    ...Object.keys(pkg.dependencies || {}),
    ...Object.keys(pkg.devDependencies || {}),
  ].filter(d => d.startsWith('@nestjs/'));

  console.log(chalk.bold('NestJS Dependencies Found:'));
  for (const dep of nestDeps) {
    const mapped = orbitDependencyFor(dep);
    if (mapped.length > 0) {
      console.log(`  ${chalk.green('✓')} ${dep} → ${mapped.join(' + ')}`);
    } else {
      console.log(`  ${chalk.yellow('?')} ${dep} (manual review needed)`);
    }
  }

  const tsFiles = findTypeScriptFiles(absolutePath);
  console.log(`\n${chalk.bold('TypeScript Files:')} ${tsFiles.length}`);

  const issues: string[] = [];

  for (const file of tsFiles) {
    const content = readFileSync(file, 'utf-8');
    const rel = relative(absolutePath, file);

    if (content.includes('TypeOrmModule')) {
      issues.push(`${rel}: TypeORM usage - migrate to Drizzle`);
    }
    if (content.includes('MongooseModule')) {
      issues.push(`${rel}: Mongoose usage - migrate to Drizzle MongoDB`);
    }
    if (content.includes('bcrypt')) {
      issues.push(`${rel}: bcrypt - can use Bun.password instead`);
    }
    if (content.includes('class-validator')) {
      issues.push(`${rel}: class-validator - migrate to Zod + orbit-validation`);
    }
    if (content.includes('PassportStrategy')) {
      issues.push(`${rel}: PassportStrategy - migrate to orbit-auth AuthGuard`);
    }
    // Supported by Orbit and intentionally not flagged: app.setGlobalPrefix(prefix,
    // { exclude }), host routing (@Controller({ host }), @Get({ path, host }),
    // @HostParam), constructor @Inject(forwardRef(() => X)), parameter pipe
    // shorthand (@Body(pipe), @Body({ pipes, schema }), @Query(pipe)) and
    // throttler blockDuration / IPv6 / array module options.
    for (const issue of summarizeThrottlerGaps(findThrottlerGaps(content))) {
      issues.push(`${rel}: ${issue}`);
    }
    if (/\bCqrsModule\b/.test(content)) {
      issues.push(
        `${rel}: CqrsModule - use CqrsModule.forRoot() to register handlers, and keep saga providers singleton`,
      );
    }
    if (
      content.includes('@nestjs/cqrs') &&
      /(class\s+[A-Za-z0-9_]*(Command|Query)\b|\b(Command|Query)\s*<)/.test(content)
    ) {
      issues.push(
        `${rel}: @nestjs/cqrs Command/Query classes - use plain classes implementing ICommand/IQuery`,
      );
    }
    if (/\b(DeepPartialType|DeepPartial|AsyncContext|Publishable|WithAggregateRoot)\b/.test(content)) {
      issues.push(`${rel}: NestJS-only CQRS/Swagger helper (DeepPartial, AsyncContext, Publishable, ...) - no Orbit equivalent`);
    }
    if (content.includes('@nestjs/swagger') && /\b(PartialType|PickType|OmitType|IntersectionType)\b/.test(content)) {
      issues.push(
        `${rel}: Swagger mapped-type helpers - import from @galaxy-stack/orbit-mapped-types`,
      );
    }
  }

  if (issues.length > 0) {
    console.log(`\n${chalk.bold(chalk.yellow('Items Requiring Manual Review:'))}`);
    for (const issue of issues) {
      console.log(`  ${chalk.yellow('⚠')} ${issue}`);
    }
  }

  console.log(`\n${chalk.bold('Migration Compatibility:')} ${issues.length === 0 ? chalk.green('High') : chalk.yellow('Medium')}`);
  console.log(`\nRun ${chalk.cyan('orbit migrate')} to start the migration.`);
  return true;
}

export async function migrateImports(projectPath: string, options: { dryRun?: boolean } = {}): Promise<number | null> {
  const absolutePath = resolve(process.cwd(), projectPath);
  if (!existsSync(absolutePath)) {
    console.log(chalk.red(`Project path not found: ${absolutePath}`));
    return null;
  }

  const tsFiles = findTypeScriptFiles(absolutePath);

  let updatedCount = 0;

  for (const file of tsFiles) {
    const original = readFileSync(file, 'utf-8');
    // Only import statements are rewritten here; the shared transformer handles
    // the @nestjs/common split so route decorators land in orbit-core.
    const { code } = transformImports(original);

    if (code !== original) {
      updatedCount++;
      if (!options.dryRun) {
        writeFileSync(file, code);
      }
      console.log(`${options.dryRun ? '[dry-run] ' : ''}Updated: ${relative(absolutePath, file)}`);
    }
  }

  console.log(`\nUpdated ${updatedCount} files.`);
  return updatedCount;
}

export function findTypeScriptFiles(dir: string, files: string[] = [], visited: Set<string> = new Set()): string[] {
  let realDir: string;
  try {
    realDir = realpathSync(dir);
  } catch {
    return files;
  }
  // A symlink pointing at an ancestor would otherwise recurse forever.
  if (visited.has(realDir)) return files;
  visited.add(realDir);

  let entries: string[];
  try {
    entries = readdirSync(dir);
  } catch {
    return files;
  }

  for (const entry of entries) {
    if (entry === 'node_modules' || entry === 'dist' || entry === '.git' || entry === '.orbit-backup') continue;

    const fullPath = join(dir, entry);
    let stat;
    try {
      stat = statSync(fullPath);
    } catch {
      continue;
    }

    if (stat.isDirectory()) {
      findTypeScriptFiles(fullPath, files, visited);
    } else if (entry.endsWith('.ts') && !entry.endsWith('.d.ts')) {
      files.push(fullPath);
    }
  }

  return files;
}
