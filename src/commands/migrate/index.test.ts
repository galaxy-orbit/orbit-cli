import { describe, test, expect, afterAll } from 'bun:test';
import { mkdtempSync, mkdirSync, existsSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  runMigration,
  migrateFile,
  migratePackageJson,
  migrateMainTs,
  migrateImports,
  analyzeProject,
  findTypeScriptFiles,
} from './index';

const dirs: string[] = [];
afterAll(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});

function tmp(): string {
  const dir = mkdtempSync(join(tmpdir(), 'orbit-migrate-'));
  dirs.push(dir);
  return dir;
}

function makeNestProject(): string {
  const dir = tmp();
  mkdirSync(join(dir, 'src'), { recursive: true });
  writeFileSync(join(dir, 'package.json'), JSON.stringify({
    name: 'nest-app',
    dependencies: {
      '@nestjs/common': '^10.0.0',
      '@nestjs/core': '^10.0.0',
      '@nestjs/platform-express': '^10.0.0',
      '@nestjs/typeorm': '^10.0.0',
      '@nestjs/jwt': '^10.0.0',
      bcrypt: '^5.0.0',
      'class-validator': '^0.14.0',
      'reflect-metadata': '^0.2.2',
    },
    devDependencies: {
      '@nestjs/testing': '^10.0.0',
      '@nestjs/cli': '^10.0.0',
      '@nestjs/schematics': '^10.0.0',
      typescript: '^5.0.0',
    },
  }, null, 2));
  writeFileSync(join(dir, 'src', 'main.ts'), [
    "import 'reflect-metadata';",
    "import { NestFactory } from '@nestjs/core';",
    "import { AppModule } from './app.module';",
    'async function bootstrap() {',
    '  const app = await NestFactory.create(AppModule);',
    '  await app.listen(3000);',
    '}',
    'bootstrap();',
  ].join('\n'));
  writeFileSync(join(dir, 'src', 'app.module.ts'), [
    "import { Module } from '@nestjs/common';",
    "import { TypeOrmModule } from '@nestjs/typeorm';",
    '',
    '@Module({',
    '  imports: [TypeOrmModule.forRoot()],',
    '})',
    'export class AppModule {}',
  ].join('\n'));
  writeFileSync(join(dir, 'src', 'users.controller.ts'), [
    "import { Controller, Get, Post, Body, HttpCode, UseGuards } from '@nestjs/common';",
    "import { AuthGuard } from '@nestjs/passport';",
    '',
    "@Controller('users')",
    'export class UsersController {',
    "  @Get() findAll() { return []; }",
    '  @Post() @HttpCode(201) create(@Body() body: unknown) { return body; }',
    "  @UseGuards(AuthGuard('jwt'))",
    "  @Get('me') me() { return {}; }",
    '}',
  ].join('\n'));
  writeFileSync(join(dir, 'src', 'auth.service.ts'), [
    "import * as bcrypt from 'bcrypt';",
    'export class AuthService {',
    '  async hash(password: string) {',
    '    const salt = await bcrypt.genSalt(10);',
    '    return bcrypt.hash(password, 10);',
    '  }',
    '}',
  ].join('\n'));
  writeFileSync(join(dir, 'types.d.ts'), 'declare const x: number;');
  mkdirSync(join(dir, 'node_modules', 'pkg'), { recursive: true });
  writeFileSync(join(dir, 'node_modules', 'pkg', 'index.ts'), 'throw new Error("not migrated");');
  mkdirSync(join(dir, 'dist'), { recursive: true });
  writeFileSync(join(dir, 'dist', 'main.js'), 'built');
  return dir;
}

describe('findTypeScriptFiles', () => {
  test('walks .ts files, skipping node_modules, dist, .git and .d.ts', () => {
    const dir = makeNestProject();
    const files = findTypeScriptFiles(dir).map(f => f.slice(dir.length + 1)).sort();
    expect(files).toEqual(['package.json', 'src/app.module.ts', 'src/auth.service.ts', 'src/main.ts', 'src/users.controller.ts'].filter(f => f.endsWith('.ts')).sort());
  });

  test('returns [] for a missing directory', () => {
    expect(findTypeScriptFiles('/nonexistent/orbit/migrate')).toEqual([]);
  });
});

describe('migrateFile', () => {
  test('transforms imports, factory, bcrypt and writes a .bak backup', () => {
    const dir = makeNestProject();
    const mainPath = join(dir, 'src', 'main.ts');
    const before = readFileSync(mainPath, 'utf-8');
    const result = migrateFile(mainPath, dir);
    const after = readFileSync(mainPath, 'utf-8');

    expect(result.changes.length).toBeGreaterThan(0);
    expect(after).toContain("from '@galaxy-stack/orbit-core'");
    expect(after).toContain('OrbitFactory.create(AppModule)');
    expect(after).not.toContain('NestFactory');
    expect(readFileSync(mainPath + '.bak', 'utf-8')).toBe(before);
  });

  test('splits @nestjs/common imports in a controller across orbit-core and orbit-common', () => {
    const dir = makeNestProject();
    const controllerPath = join(dir, 'src', 'users.controller.ts');
    const result = migrateFile(controllerPath, dir);
    const after = readFileSync(controllerPath, 'utf-8');

    expect(after).toContain("import { Controller, Get, Post } from '@galaxy-stack/orbit-core';");
    expect(after).toContain("import { Body, HttpCode, UseGuards } from '@galaxy-stack/orbit-common';");
    expect(after).toContain("import { JwtAuthGuard } from '@galaxy-stack/orbit-auth';");
    expect(after).toContain('@UseGuards(JwtAuthGuard)');
    expect(after).not.toContain('AuthGuard(\'jwt\')');
    expect(result.warnings.some(w => w.includes('AuthModule.forRoot'))).toBe(true);
  });

  test('skips backups with skipBackup and writes nothing on dry-run', () => {
    const dir = makeNestProject();
    const mainPath = join(dir, 'src', 'main.ts');
    const dry = migrateFile(mainPath, dir, { dryRun: true });
    expect(dry.changes.length).toBeGreaterThan(0);
    expect(readFileSync(mainPath, 'utf-8')).toContain('NestFactory.create');
    expect(existsSync(mainPath + '.bak')).toBe(false);

    migrateFile(mainPath, dir, { skipBackup: true });
    expect(existsSync(mainPath + '.bak')).toBe(false);
    expect(readFileSync(mainPath, 'utf-8')).toContain('OrbitFactory.create');
  });

  test('preserves supported NestJS features: setGlobalPrefix, host routing, forwardRef, pipe shorthand', () => {
    const dir = makeNestProject();
    const mainPath = join(dir, 'src', 'main.ts');
    writeFileSync(mainPath, [
      "import 'reflect-metadata';",
      "import { NestFactory } from '@nestjs/core';",
      'async function bootstrap() {',
      '  const app = await NestFactory.create(AppModule);',
      "  app.setGlobalPrefix('api', { exclude: ['health'] });",
      '  await app.listen(3000);',
      '}',
      'bootstrap();',
    ].join('\n'));
    const mainResult = migrateFile(mainPath, dir);
    const mainAfter = readFileSync(mainPath, 'utf-8');
    expect(mainAfter).toContain("app.setGlobalPrefix('api', { exclude: ['health'] });");
    expect(mainAfter).toContain('OrbitFactory.create(AppModule)');
    expect(mainResult.warnings.some(w => w.includes('setGlobalPrefix'))).toBe(false);

    const diPath = join(dir, 'src', 'cats.service.ts');
    writeFileSync(diPath, [
      "import { Inject, Injectable, forwardRef } from '@nestjs/common';",
      "import { CatsService } from './cats.service';",
      '@Injectable()',
      'export class CatsService {',
      '  constructor(@Inject(forwardRef(() => CatsService)) private readonly cats: CatsService) {}',
      '}',
    ].join('\n'));
    const diResult = migrateFile(diPath, dir);
    const diAfter = readFileSync(diPath, 'utf-8');
    expect(diAfter).toContain("import { Inject, Injectable, forwardRef } from '@galaxy-stack/orbit-core';");
    expect(diAfter).toContain('@Inject(forwardRef(() => CatsService))');
    expect(diResult.warnings).toHaveLength(0);

    const hostPath = join(dir, 'src', 'stats.controller.ts');
    writeFileSync(hostPath, [
      "import { Controller, Get, HostParam, Body } from '@nestjs/common';",
      "@Controller({ host: ':sub.example.com', path: 'stats' })",
      'export class StatsController {',
      "  @Get({ path: 'summary', host: 'api.example.com' })",
      "  summary(@HostParam('sub') sub: string) { return sub; }",
      "  @Post('typed') typed(@Body({ pipes: [], schema: createSchema }) body: unknown) { return body; }",
      '}',
    ].join('\n'));
    const hostResult = migrateFile(hostPath, dir);
    const hostAfter = readFileSync(hostPath, 'utf-8');
    expect(hostAfter).toContain("import { Controller, Get, HostParam } from '@galaxy-stack/orbit-core';");
    expect(hostAfter).toContain("import { Body } from '@galaxy-stack/orbit-common';");
    expect(hostAfter).toContain("@Controller({ host: ':sub.example.com', path: 'stats' })");
    expect(hostAfter).toContain("@Get({ path: 'summary', host: 'api.example.com' })");
    expect(hostAfter).toContain('@Body({ pipes: [], schema: createSchema })');
    expect(hostResult.warnings).toHaveLength(0);
  });

  test('migrates throttler imports, preserves supported options and warns about semantic gaps', () => {
    const dir = makeNestProject();
    const throttlerPath = join(dir, 'src', 'app.module.ts');
    writeFileSync(throttlerPath, [
      "import { Module } from '@nestjs/common';",
      "import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';",
      '@Module({',
      '  imports: [',
      '    ThrottlerModule.forRoot([',
      "      { name: 'short', ttl: 1000, limit: 3, blockDuration: 5000, ipv6SubnetPrefix: 64 },",
      '    ]),',
      '    ThrottlerModule.forRootAsync({ useFactory: () => ({ throttlers: [{ limit: 10, ttl: 60000 }], setHeaders: false }) }),',
      '  ],',
      '  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],',
      '})',
      'export class AppModule {}',
    ].join('\n'));
    const result = migrateFile(throttlerPath, dir);
    const after = readFileSync(throttlerPath, 'utf-8');
    expect(after).toContain("import { ThrottlerModule, ThrottlerGuard } from '@galaxy-stack/orbit-throttler';");
    expect(after).toContain("import { Module } from '@galaxy-stack/orbit-core';");
    // Array form, blockDuration, ipv6SubnetPrefix and forRootAsync are preserved as-is.
    expect(after).toContain("{ name: 'short', ttl: 1000, limit: 3, blockDuration: 5000, ipv6SubnetPrefix: 64 }");
    expect(after).toContain('ThrottlerModule.forRootAsync({ useFactory: () => ({ throttlers: [{ limit: 10, ttl: 60000 }], setHeaders: false }) })');
    // Genuine semantic gaps are reported: ms -> seconds and unsupported setHeaders.
    expect(result.warnings.some(w => w.includes('Throttler time units') && w.includes('ttl: 1000 (→ 1 s)') && w.includes('blockDuration: 5000 (→ 5 s)'))).toBe(true);
    expect(result.warnings.some(w => w.includes('ttl: 60000 (→ 60 s)'))).toBe(true);
    expect(result.warnings.some(w => w.includes('Throttler setHeaders is not supported'))).toBe(true);
    // Re-running the migration does not re-report migrated code as newly broken.
    const second = migrateFile(throttlerPath, dir, { skipBackup: true });
    expect(second.changes).toHaveLength(0);
    // The already-migrated file still carries ms-looking values (60000), so the
    // gap warning stays visible until the values are converted.
    expect(second.warnings.some(w => w.includes('ttl: 60000 (→ 60 s)'))).toBe(true);
  });

  test('reports TypeORM and remaining bcrypt usage as warnings', () => {
    const dir = makeNestProject();
    const modulePath = join(dir, 'src', 'app.module.ts');
    const moduleResult = migrateFile(modulePath, dir);
    expect(moduleResult.warnings.some(w => w.includes('TypeORM'))).toBe(true);
    // TypeOrmModule import must NOT be rewritten to a non-existent orbit-database export.
    expect(readFileSync(modulePath, 'utf-8')).toContain("from '@nestjs/typeorm'");

    const authPath = join(dir, 'src', 'auth.service.ts');
    const authResult = migrateFile(authPath, dir);
    expect(authResult.warnings.some(w => w.includes('bcrypt'))).toBe(true);
    const authAfter = readFileSync(authPath, 'utf-8');
    expect(authAfter).toContain('// Removed bcrypt import');
    expect(authAfter).not.toContain("from 'bcrypt'");
  });
});

describe('migratePackageJson', () => {
  test('replaces nest dependencies with pinned orbit packages and drops nest tooling', () => {
    const dir = makeNestProject();
    const pkgPath = join(dir, 'package.json');
    expect(migratePackageJson(pkgPath)).toBe(true);
    const pkg = JSON.parse(readFileSync(pkgPath, 'utf-8'));

    expect(pkg.dependencies['@nestjs/common']).toBeUndefined();
    expect(pkg.dependencies['@nestjs/core']).toBeUndefined();
    expect(pkg.dependencies['@nestjs/platform-express']).toBeUndefined();
    // TypeORM has no drop-in Orbit export: the dependency is kept for manual review.
    expect(pkg.dependencies['@nestjs/typeorm']).toBe('^10.0.0');
    expect(pkg.dependencies['@galaxy-stack/orbit-core']).toBe('^0.4.0');
    expect(pkg.dependencies['@galaxy-stack/orbit-common']).toBe('^0.3.0');
    expect(pkg.dependencies['@galaxy-stack/orbit-platform-bun']).toBe('latest');
    expect(pkg.dependencies['@galaxy-stack/orbit-auth']).toBe('latest');
    expect(pkg.dependencies['@nestjs/jwt']).toBeUndefined();
    expect(pkg.dependencies['reflect-metadata']).toBe('^0.2.2');
    expect(pkg.devDependencies['@nestjs/testing']).toBeUndefined();
    expect(pkg.devDependencies['@galaxy-stack/orbit-testing']).toBe('latest');
    expect(pkg.devDependencies['@nestjs/cli']).toBeUndefined();
    expect(pkg.devDependencies['@nestjs/schematics']).toBeUndefined();
    expect(pkg.devDependencies.typescript).toBe('^5.0.0');
  });

  test('is idempotent: a second run reports no change', () => {
    const dir = makeNestProject();
    const pkgPath = join(dir, 'package.json');
    expect(migratePackageJson(pkgPath)).toBe(true);
    expect(migratePackageJson(pkgPath)).toBe(false);
  });

  test('dry-run reports a change without writing', () => {
    const dir = makeNestProject();
    const pkgPath = join(dir, 'package.json');
    const before = readFileSync(pkgPath, 'utf-8');
    expect(migratePackageJson(pkgPath, { dryRun: true })).toBe(true);
    expect(readFileSync(pkgPath, 'utf-8')).toBe(before);
  });

  test('reports no change for a project with no NestJS dependencies (no stray reflect-metadata)', () => {
    const dir = tmp();
    const pkgPath = join(dir, 'package.json');
    const source = JSON.stringify({ name: 'plain', dependencies: { zod: '^3.0.0' } }, null, 2);
    writeFileSync(pkgPath, source);
    expect(migratePackageJson(pkgPath)).toBe(false);
    expect(readFileSync(pkgPath, 'utf-8')).toBe(source);
  });

  test('handles malformed package.json without throwing', () => {
    const dir = tmp();
    const pkgPath = join(dir, 'package.json');
    writeFileSync(pkgPath, '{not json');
    expect(migratePackageJson(pkgPath)).toBe(false);
  });

  test('maps CQRS, mapped-types and Swagger packages to their Orbit equivalents', () => {
    const dir = tmp();
    const pkgPath = join(dir, 'package.json');
    writeFileSync(pkgPath, JSON.stringify({
      name: 'cqrs-app',
      dependencies: {
        '@nestjs/common': '^11.0.0',
        '@nestjs/core': '^11.0.0',
        '@nestjs/cqrs': '^11.0.0',
        '@nestjs/mapped-types': '^2.0.5',
        '@nestjs/swagger': '^11.0.0',
      },
    }, null, 2));

    expect(migratePackageJson(pkgPath)).toBe(true);
    const pkg = JSON.parse(readFileSync(pkgPath, 'utf-8'));
    expect(pkg.dependencies['@nestjs/cqrs']).toBeUndefined();
    expect(pkg.dependencies['@nestjs/mapped-types']).toBeUndefined();
    expect(pkg.dependencies['@nestjs/swagger']).toBeUndefined();
    expect(pkg.dependencies['@galaxy-stack/orbit-cqrs']).toBe('latest');
    expect(pkg.dependencies['@galaxy-stack/orbit-mapped-types']).toBe('latest');
    expect(pkg.dependencies['@galaxy-stack/orbit-swagger']).toBe('latest');
    expect(pkg.dependencies['@galaxy-stack/orbit-core']).toBe('^0.4.0');
    expect(pkg.dependencies['@galaxy-stack/orbit-common']).toBe('^0.3.0');
    expect(migratePackageJson(pkgPath)).toBe(false);
  });
});

describe('migrateMainTs', () => {
  test('rewrites the NestFactory import and create call, returning false when unchanged', () => {
    const dir = tmp();
    const mainPath = join(dir, 'main.ts');
    writeFileSync(mainPath, "import { NestFactory } from '@nestjs/core';\nawait NestFactory.create(AppModule);\n");
    expect(migrateMainTs(mainPath)).toBe(true);
    const out = readFileSync(mainPath, 'utf-8');
    expect(out).toContain("import { OrbitFactory } from '@galaxy-stack/orbit-core';");
    expect(out).toContain('await OrbitFactory.create(AppModule);');
    expect(migrateMainTs(mainPath)).toBe(false);
  });

  test('dry-run leaves the file untouched', () => {
    const dir = tmp();
    const mainPath = join(dir, 'main.ts');
    const source = "import { NestFactory } from '@nestjs/core';\nawait NestFactory.create(AppModule);\n";
    writeFileSync(mainPath, source);
    expect(migrateMainTs(mainPath, { dryRun: true })).toBe(true);
    expect(readFileSync(mainPath, 'utf-8')).toBe(source);
  });
});

describe('runMigration', () => {
  test('migrates a NestJS project end to end and reports counts', async () => {
    const dir = makeNestProject();
    const report = await runMigration(dir);
    expect(report).not.toBeNull();
    expect(report!.totalFiles).toBe(4);
    expect(report!.modifiedFiles).toBeGreaterThanOrEqual(3);
    expect(report!.summary.importsUpdated).toBeGreaterThan(0);
    expect(report!.summary.configUpdated).toBe(1);
    expect(report!.summary.warnings).toBeGreaterThan(0);

    const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf-8'));
    expect(pkg.dependencies['@galaxy-stack/orbit-core']).toBe('^0.4.0');
    expect(readFileSync(join(dir, 'src', 'main.ts'), 'utf-8')).toContain('OrbitFactory.create');
    expect(readFileSync(join(dir, 'src', 'main.ts'), 'utf-8')).not.toContain('NestFactory');
  });

  test('dry-run leaves every file and package.json untouched', async () => {
    const dir = makeNestProject();
    const pkgBefore = readFileSync(join(dir, 'package.json'), 'utf-8');
    const controllerBefore = readFileSync(join(dir, 'src', 'users.controller.ts'), 'utf-8');
    const report = await runMigration(dir, { dryRun: true });
    expect(report).not.toBeNull();
    expect(report!.modifiedFiles).toBeGreaterThan(0);
    expect(readFileSync(join(dir, 'package.json'), 'utf-8')).toBe(pkgBefore);
    expect(readFileSync(join(dir, 'src', 'users.controller.ts'), 'utf-8')).toBe(controllerBefore);
    expect(existsSync(join(dir, 'src', 'main.ts.bak'))).toBe(false);
  });

  test('returns null for a missing path', async () => {
    expect(await runMigration('/nonexistent/orbit/project')).toBeNull();
  });

  test('returns null when package.json is missing', async () => {
    const dir = tmp();
    expect(await runMigration(dir)).toBeNull();
  });

  test('--verbose prints per-file change details', async () => {
    const dir = makeNestProject();
    const logs: string[] = [];
    const log = console.log;
    console.log = (...args: unknown[]) => { logs.push(args.map(String).join(' ')); };
    try {
      await runMigration(dir, { verbose: true, skipBackup: true });
    } finally {
      console.log = log;
    }
    expect(logs.join('\n')).toContain('Files:');
  });
});

describe('migrateImports', () => {
  test('rewrites only imports, splitting @nestjs/common, and respects dry-run', async () => {
    const dir = makeNestProject();
    const mainPath = join(dir, 'src', 'main.ts');
    const before = readFileSync(mainPath, 'utf-8');
    const logs: string[] = [];
    const log = console.log;
    console.log = (...args: unknown[]) => { logs.push(args.map(String).join(' ')); };

    await migrateImports(dir, { dryRun: true });
    expect(readFileSync(mainPath, 'utf-8')).toBe(before);
    expect(logs.join('\n')).toContain('[dry-run]');

    await migrateImports(dir);
    const after = readFileSync(mainPath, 'utf-8');
    expect(after).toContain("from '@galaxy-stack/orbit-core'");
    // Only package specifiers change here: symbol renames are left to the full migration.
    expect(after).toContain('NestFactory.create(AppModule)');

    const controller = readFileSync(join(dir, 'src', 'users.controller.ts'), 'utf-8');
    expect(controller).toContain("import { Controller, Get, Post } from '@galaxy-stack/orbit-core';");
    expect(controller).toContain("import { Body, HttpCode, UseGuards } from '@galaxy-stack/orbit-common';");
    console.log = log;
  });

  test('reports a missing path', async () => {
    const logs: string[] = [];
    const log = console.log;
    console.log = (...args: unknown[]) => { logs.push(args.map(String).join(' ')); };
    try {
      await migrateImports('/nonexistent/orbit/project');
    } finally {
      console.log = log;
    }
    expect(logs.join('\n')).toContain('Project path not found');
  });
});

describe('analyzeProject', () => {
  test('reports dependencies, manual-review issues and compatibility', async () => {
    const dir = makeNestProject();
    mkdirSync(join(dir, 'src'), { recursive: true });
    writeFileSync(join(dir, 'src', 'passport.strategy.ts'), "import { PassportStrategy } from '@nestjs/passport';\nexport class JwtStrategy extends PassportStrategy(){}\n");
    writeFileSync(join(dir, 'src', 'create-user.dto.ts'), "import { IsString } from 'class-validator';\nexport class CreateUserDto { @IsString() name: string; }\n");
    const logs: string[] = [];
    const log = console.log;
    console.log = (...args: unknown[]) => { logs.push(args.map(String).join(' ')); };
    try {
      await analyzeProject(dir);
    } finally {
      console.log = log;
    }
    const out = logs.join('\n');
    expect(out).toContain('@nestjs/common → @galaxy-stack/orbit-core + @galaxy-stack/orbit-common');
    expect(out).toContain('@nestjs/typeorm (manual review needed)');
    expect(out).toContain('TypeORM usage');
    expect(out).toContain('bcrypt');
    expect(out).toContain('class-validator');
    expect(out).toContain('PassportStrategy');
    expect(out).toContain('Medium');
  });

  test('flags CQRS, Swagger mapped types, throttler gaps and NestJS-only helpers for review', async () => {
    const dir = tmp();
    mkdirSync(join(dir, 'src'), { recursive: true });
    writeFileSync(join(dir, 'package.json'), JSON.stringify({
      name: 'advanced',
      dependencies: { '@nestjs/cqrs': '^11.0.0', '@nestjs/swagger': '^11.0.0', '@nestjs/throttler': '^6.4.0' },
    }));
    writeFileSync(join(dir, 'src', 'main.ts'), "app.setGlobalPrefix('api');\n");
    writeFileSync(join(dir, 'src', 'app.module.ts'), [
      "import { ThrottlerModule, ThrottlerStorageService } from '@nestjs/throttler';",
      'export class AppModule {}',
      "ThrottlerModule.forRoot({ ttl: 60000, setHeaders: false, storage: new ThrottlerStorageService() });",
    ].join('\n'));
    writeFileSync(join(dir, 'src', 'heroes.saga.ts'), [
      "import { Saga, ofType, CqrsModule } from '@nestjs/cqrs';",
      'export class HeroesSaga {}',
      'export class CreateHeroCommand {}',
      'export class GetHeroQuery {}',
    ].join('\n'));
    writeFileSync(join(dir, 'src', 'update-hero.dto.ts'), [
      "import { PartialType } from '@nestjs/swagger';",
      "import { DeepPartialType } from '@nestjs/swagger';",
      'export class UpdateHeroDto extends PartialType(CreateHeroDto) {}',
    ].join('\n'));

    const logs: string[] = [];
    const log = console.log;
    console.log = (...args: unknown[]) => { logs.push(args.map(String).join(' ')); };
    try {
      await analyzeProject(dir);
    } finally {
      console.log = log;
    }
    const out = logs.join('\n');
    // setGlobalPrefix is supported by Orbit and must no longer be flagged.
    expect(out).not.toContain('setGlobalPrefix - mount routes under a controller path instead');
    expect(out).not.toContain('setGlobalPrefix');
    expect(out).toContain('CqrsModule - use CqrsModule.forRoot()');
    expect(out).toContain('@nestjs/cqrs Command/Query classes');
    expect(out).toContain('NestJS-only CQRS/Swagger helper');
    expect(out).toContain('Swagger mapped-type helpers - import from @galaxy-stack/orbit-mapped-types');
    expect(out).toContain('@nestjs/cqrs → @galaxy-stack/orbit-cqrs');
    expect(out).toContain('@nestjs/swagger → @galaxy-stack/orbit-swagger');
    expect(out).toContain('@nestjs/throttler → @galaxy-stack/orbit-throttler');
    expect(out).toContain('Throttler time units - NestJS ttl/blockDuration are milliseconds, Orbit uses seconds (ttl: 60000 → 60 s)');
    expect(out).toContain('Throttler setHeaders is not supported');
    expect(out).toContain('ThrottlerStorageService is not exported by orbit-throttler');
    expect(out).toContain('Medium');
  });

  test('reports High compatibility for supported NestJS features (prefix, host routing, forwardRef, param pipes, throttler options)', async () => {
    const dir = tmp();
    mkdirSync(join(dir, 'src'), { recursive: true });
    writeFileSync(join(dir, 'package.json'), JSON.stringify({
      name: 'supported-features',
      dependencies: { '@nestjs/common': '^11.0.0', '@nestjs/core': '^11.0.0', '@nestjs/throttler': '^6.4.0' },
    }));
    writeFileSync(join(dir, 'src', 'main.ts'), [
      "import { NestFactory } from '@nestjs/core';",
      'const app = await NestFactory.create(AppModule);',
      "app.setGlobalPrefix('api', { exclude: ['health'] });",
    ].join('\n'));
    writeFileSync(join(dir, 'src', 'stats.controller.ts'), [
      "import { Controller, Get, HostParam, Body } from '@nestjs/common';",
      "@Controller({ host: ':sub.example.com', path: 'stats' })",
      'export class StatsController {',
      "  @Get({ path: 'summary', host: 'api.example.com' })",
      "  summary(@HostParam('sub') sub: string) { return sub; }",
      "  @Get('typed') typed(@Body({ pipes: [], schema: createSchema }) body: unknown) { return body; }",
      '}',
    ].join('\n'));
    writeFileSync(join(dir, 'src', 'app.module.ts'), [
      "import { Module } from '@nestjs/common';",
      "import { ThrottlerModule } from '@nestjs/throttler';",
      '@Module({ imports: [ThrottlerModule.forRoot([{ name: \'short\', ttl: 1, limit: 3, blockDuration: 10, ipv6SubnetPrefix: 64 }])] })',
      'export class AppModule {}',
    ].join('\n'));

    const logs: string[] = [];
    const log = console.log;
    console.log = (...args: unknown[]) => { logs.push(args.map(String).join(' ')); };
    try {
      await analyzeProject(dir);
    } finally {
      console.log = log;
    }
    const out = logs.join('\n');
    expect(out).not.toContain('Items Requiring Manual Review');
    expect(out).not.toContain('Throttler time units');
    expect(out).not.toContain('setGlobalPrefix');
    expect(out).toContain('High');
  });

  test('reports High compatibility for a clean project', async () => {
    const dir = tmp();
    writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: 'clean', dependencies: {} }));
    const logs: string[] = [];
    const log = console.log;
    console.log = (...args: unknown[]) => { logs.push(args.map(String).join(' ')); };
    try {
      await analyzeProject(dir);
    } finally {
      console.log = log;
    }
    expect(logs.join('\n')).toContain('High');
  });

  test('handles missing path, missing package.json and invalid package.json', async () => {
    const logs: string[] = [];
    const log = console.log;
    console.log = (...args: unknown[]) => { logs.push(args.map(String).join(' ')); };
    const dir = tmp();
    writeFileSync(join(dir, 'package.json'), '{bad');
    const empty = tmp();
    let missingPath = false;
    let missingPkg = false;
    try {
      missingPath = await analyzeProject('/nonexistent/orbit/project');
      missingPkg = await analyzeProject(empty);
      await analyzeProject(dir);
    } finally {
      console.log = log;
    }
    const out = logs.join('\n');
    expect(missingPath).toBe(false);
    expect(missingPkg).toBe(false);
    expect(out).toContain('Project path not found');
    expect(out).toContain('No package.json found');
    expect(out).toContain('Invalid package.json');
  });
});

describe('findTypeScriptFiles and verbose reporting', () => {
  test('finds nested .ts files and skips node_modules, dist, .git and .d.ts', () => {
    const dir = tmp();
    mkdirSync(join(dir, 'src', 'users'), { recursive: true });
    mkdirSync(join(dir, 'node_modules', 'pkg'), { recursive: true });
    mkdirSync(join(dir, 'dist'), { recursive: true });
    mkdirSync(join(dir, '.git'), { recursive: true });
    mkdirSync(join(dir, '.orbit-backup'), { recursive: true });
    writeFileSync(join(dir, 'src', 'main.ts'), '');
    writeFileSync(join(dir, 'src', 'users', 'users.controller.ts'), '');
    writeFileSync(join(dir, 'src', 'types.d.ts'), '');
    writeFileSync(join(dir, 'node_modules', 'pkg', 'index.ts'), '');
    writeFileSync(join(dir, 'dist', 'main.ts'), '');
    writeFileSync(join(dir, '.git', 'hook.ts'), '');
    writeFileSync(join(dir, '.orbit-backup', 'main.ts'), '');

    const files = findTypeScriptFiles(dir).map(file => file.slice(dir.length + 1)).sort();
    expect(files).toEqual(['src/main.ts', join('src', 'users', 'users.controller.ts')]);
  });

  test('returns what it has for a non-existent directory instead of throwing', () => {
    expect(findTypeScriptFiles('/definitely/not/a/real/dir')).toEqual([]);
  });

  test('verbose migration lists per-file changes and warnings', async () => {
    const dir = makeNestProject();
    const logs: string[] = [];
    const log = console.log;
    console.log = (...args: unknown[]) => { logs.push(args.map(String).join(' ')); };
    try {
      const report = await runMigration(dir, { verbose: true, skipBackup: true });
      expect(report).not.toBeNull();
      expect(report!.modifiedFiles).toBeGreaterThan(0);
      expect(report!.summary.importsUpdated).toBeGreaterThan(0);
      expect(report!.summary.warnings).toBeGreaterThan(0);
    } finally {
      console.log = log;
    }
    const out = logs.join('\n');
    expect(out).toContain('Files:');
    expect(out).toContain('Warnings:');
    expect(out).toContain('package.json');
  });

  test('runMigration reports failure for a missing directory', async () => {
    const logs: string[] = [];
    const log = console.log;
    console.log = (...args: unknown[]) => { logs.push(args.map(String).join(' ')); };
    try {
      const report = await runMigration('/nonexistent/orbit/project');
      expect(report).toBeNull();
    } finally {
      console.log = log;
    }
    expect(logs.join('\n')).not.toContain('Starting migration...');
  });
});
