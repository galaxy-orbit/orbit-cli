import { describe, test, expect, afterAll } from 'bun:test';
import { mkdtempSync, mkdirSync, existsSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  generateCommand,
  resolveSchematic,
  isKnownSchematic,
  toKebabCase,
  toPascalCase,
  shouldUpdateModule,
  getImportName,
  getArrayName,
  getRelativeImportPath,
  generateSpecFile,
} from './generate';
import { newProjectCommand, normalizeProjectName } from './new';
import { resolveTemplateVersions, resolveOrbitVersions, TEMPLATE_PACKAGE_FALLBACK } from '../utils/orbit-versions';

const dirs: string[] = [];
afterAll(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});

function tmp(): string {
  const dir = mkdtempSync(join(tmpdir(), 'orbit-gen-'));
  dirs.push(dir);
  return dir;
}

describe('generate helpers', () => {
  test('case conversion handles kebab, snake, camel and spaced input', () => {
    expect(toKebabCase('UserProfile')).toBe('user-profile');
    expect(toKebabCase('user_profile')).toBe('user-profile');
    expect(toKebabCase('user profile')).toBe('user-profile');
    expect(toKebabCase('HTTPServer')).toBe('http-server');
    expect(toKebabCase('--weird__Name--')).toBe('weird-name');
    expect(toPascalCase('user-profile')).toBe('UserProfile');
    expect(toPascalCase('user_profile')).toBe('UserProfile');
  });

  test('aliases resolve and unknown schematics are rejected', () => {
    expect(resolveSchematic('co')).toBe('controller');
    expect(resolveSchematic('ms')).toBe('microservice-resource');
    expect(resolveSchematic('controller')).toBe('controller');
    expect(isKnownSchematic('controller')).toBe(true);
    expect(isKnownSchematic('res')).toBe(true);
    expect(isKnownSchematic('gql')).toBe(true);
    expect(isKnownSchematic('nope')).toBe(false);
  });

  test('module registration rules map schematics to arrays', () => {
    expect(shouldUpdateModule('controller')).toBe(true);
    expect(shouldUpdateModule('guard')).toBe(true);
    expect(shouldUpdateModule('resolver')).toBe(false);
    expect(getImportName('controller', 'User')).toBe('UserController');
    expect(getImportName('interceptor', 'Logging')).toBe('LoggingInterceptor');
    expect(getImportName('custom', 'Foo')).toBe('FooCustom');
    expect(getArrayName('controller')).toBe('controllers');
    expect(getArrayName('module')).toBe('imports');
    expect(getArrayName('service')).toBe('providers');
  });

  test('relative import paths never contain a .ts extension or Windows separators', () => {
    expect(getRelativeImportPath('src/app.module.ts', 'src/users/users.controller.ts')).toBe('./users/users.controller');
    expect(getRelativeImportPath(join('src', 'users', 'users.module.ts'), join('src', 'users', 'users.service.ts'))).toBe('./users.service');
  });

  test('spec files import the generated class and constructor', () => {
    const spec = generateSpecFile('service', 'user', 'User');
    expect(spec).toContain('import { UserService } from \'./user.service\';');
    expect(spec).toContain('new UserService()');
    expect(spec).toContain("from 'bun:test'");
  });

  test('controller specs instantiate the controller with a service stub', () => {
    const spec = generateSpecFile('controller', 'user', 'User');
    expect(spec).toContain("import { UserController } from './user.controller';");
    expect(spec).toContain('new UserController({ findAll: () => [] } as any)');
    expect(spec).toContain('beforeEach');
  });

  test('resolver specs stub the injected service; handler specs need no arguments', () => {
    const resolverSpec = generateSpecFile('resolver', 'user', 'User');
    expect(resolverSpec).toContain('new UserResolver({} as any)');
    expect(resolverSpec).toContain('beforeEach');
    expect(generateSpecFile('handler', 'user', 'User')).toContain('new UserHandler()');
  });
});

describe('generateCommand — single-file schematics', () => {
  test('generates every standard schematic without errors', async () => {
    const dir = tmp();
    const silent = console.log;
    const err = console.error;
    console.log = () => {};
    console.error = () => {};
    try {
      for (const schematic of ['controller', 'service', 'module', 'guard', 'pipe', 'interceptor', 'middleware', 'filter', 'resolver', 'handler']) {
        await generateCommand(schematic, 'user-profile', { path: dir, spec: true, skipImport: true });
        expect(existsSync(join(dir, 'user-profile', `user-profile.${schematic}.ts`))).toBe(true);
        expect(existsSync(join(dir, 'user-profile', `user-profile.${schematic}.spec.ts`))).toBe(true);
      }
    } finally {
      console.log = silent;
      console.error = err;
    }
  });

  test('skips existing files instead of overwriting', async () => {
    const dir = tmp();
    const target = join(dir, 'user', 'user.service.ts');
    mkdirSync(join(dir, 'user'), { recursive: true });
    writeFileSync(target, '// custom content');
    const logs: string[] = [];
    const silent = console.log;
    console.log = (...args: unknown[]) => { logs.push(args.map(String).join(' ')); };
    try {
      await generateCommand('service', 'user', { path: dir, spec: false, skipImport: true });
    } finally {
      console.log = silent;
    }
    expect(readFileSync(target, 'utf-8')).toBe('// custom content');
    expect(logs.join('\n')).toContain('SKIP');
  });

  test('auto-imports a generated controller into the nearest module (controllers + providers)', async () => {
    const dir = tmp();
    const src = join(dir, 'src');
    mkdirSync(join(src, 'users'), { recursive: true });
    writeFileSync(join(src, 'app.module.ts'), [
      "import { Module } from '@galaxy-stack/orbit-core';",
      '',
      '@Module({',
      '  controllers: [],',
      '  providers: [],',
      '})',
      'export class AppModule {}',
      '',
    ].join('\n'));

    const silent = console.log;
    console.log = () => {};
    try {
      await generateCommand('controller', 'invoice', { path: src });
      await generateCommand('service', 'invoice', { path: src });
    } finally {
      console.log = silent;
    }

    const moduleText = readFileSync(join(src, 'app.module.ts'), 'utf-8');
    expect(moduleText).toContain("import { InvoiceController } from './invoice/invoice.controller';");
    expect(moduleText).toContain("import { InvoiceService } from './invoice/invoice.service';");
    expect(moduleText).toContain('controllers: [InvoiceController]');
    expect(moduleText).toContain('providers: [InvoiceService]');
  });

  test('honours an explicit --module target', async () => {
    const dir = tmp();
    writeFileSync(join(dir, 'custom.module.ts'), '@Module({ providers: [] })\nexport class CustomModule {}\n');
    const silent = console.log;
    console.log = () => {};
    try {
      await generateCommand('guard', 'roles', { path: dir, module: join(dir, 'custom.module.ts') });
    } finally {
      console.log = silent;
    }
    const text = readFileSync(join(dir, 'custom.module.ts'), 'utf-8');
    expect(text).toContain("import { RolesGuard } from './roles/roles.guard';");
    expect(text).toContain('providers: [RolesGuard]');
  });

  test('dry-run prints planned files and module edits without creating anything', async () => {
    const dir = tmp();
    const src = join(dir, 'src');
    mkdirSync(src, { recursive: true });
    writeFileSync(join(src, 'app.module.ts'), '@Module({ controllers: [] })\nexport class AppModule {}\n');
    const logs: string[] = [];
    const silent = console.log;
    console.log = (...args: unknown[]) => { logs.push(args.map(String).join(' ')); };
    try {
      await generateCommand('controller', 'order', { path: src, dryRun: true });
    } finally {
      console.log = silent;
    }
    expect(existsSync(join(src, 'order'))).toBe(false);
    expect(logs.join('\n')).toContain('Files to create:');
    expect(logs.join('\n')).toContain('CREATE');
    expect(logs.join('\n')).toContain('UPDATE');
    expect(readFileSync(join(src, 'app.module.ts'), 'utf-8')).not.toContain('OrderController');
  });

  test('unknown schematic and empty names fail without throwing', async () => {
    const dir = tmp();
    const silent = console.log;
    const err = console.error;
    const prevExit = process.exitCode;
    console.log = () => {};
    console.error = () => {};
    try {
      await generateCommand('bogus', 'x', { path: dir, skipImport: true });
      expect(process.exitCode as number | undefined).toBe(1);
      process.exitCode = 0;
      await generateCommand('service', '---', { path: dir, skipImport: true });
      expect(process.exitCode as number | undefined).toBe(1);
      expect(existsSync(join(dir, 'x'))).toBe(false);
    } finally {
      console.log = silent;
      console.error = err;
      process.exitCode = prevExit ?? 0;
    }
  });

  test('resolver schematic emits the entity and input files it imports', async () => {
    const dir = tmp();
    const silent = console.log;
    console.log = () => {};
    try {
      await generateCommand('resolver', 'user', { path: dir, spec: false, skipImport: true });
    } finally {
      console.log = silent;
    }
    expect(existsSync(join(dir, 'user', 'user.resolver.ts'))).toBe(true);
    expect(existsSync(join(dir, 'user', 'user.service.ts'))).toBe(true);
    expect(existsSync(join(dir, 'user', 'user.entity.ts'))).toBe(true);
    expect(existsSync(join(dir, 'user', 'user.input.ts'))).toBe(true);
    expect(existsSync(join(dir, 'user', 'user.resolver.spec.ts'))).toBe(false);
  });

  test('--no-spec maps to options.spec === false', async () => {
    const dir = tmp();
    const silent = console.log;
    console.log = () => {};
    try {
      await generateCommand('pipe', 'trim', { path: dir, flat: true, spec: false, skipImport: true });
    } finally {
      console.log = silent;
    }
    expect(existsSync(join(dir, 'trim.pipe.ts'))).toBe(true);
    expect(existsSync(join(dir, 'trim.pipe.spec.ts'))).toBe(false);
  });
});

describe('generateCommand — multi-file resources', () => {
  test('resource writes controller, service, module, dto and registers the module', async () => {
    const dir = tmp();
    const src = join(dir, 'src');
    mkdirSync(src, { recursive: true });
    writeFileSync(join(src, 'app.module.ts'), '@Module({ imports: [] })\nexport class AppModule {}\n');
    const silent = console.log;
    console.log = () => {};
    try {
      await generateCommand('res', 'invoice', { path: src });
    } finally {
      console.log = silent;
    }
    const base = join(src, 'invoice');
    for (const file of ['controller', 'service', 'module', 'dto']) {
      expect(existsSync(join(base, `invoice.${file}.ts`))).toBe(true);
    }
    const appModule = readFileSync(join(src, 'app.module.ts'), 'utf-8');
    expect(appModule).toContain("import { InvoiceModule } from './invoice/invoice.module';");
    expect(appModule).toContain('imports: [InvoiceModule]');
  });

  test('graphql-resource writes resolver, service, entity, input, module', async () => {
    const dir = tmp();
    const silent = console.log;
    console.log = () => {};
    try {
      await generateCommand('gql', 'product', { path: dir, skipImport: true });
    } finally {
      console.log = silent;
    }
    for (const file of ['resolver', 'service', 'entity', 'input', 'module']) {
      expect(existsSync(join(dir, 'product', `product.${file}.ts`))).toBe(true);
    }
    expect(readFileSync(join(dir, 'product', 'product.input.ts'), 'utf-8')).toContain('@InputType()');
  });

  test('multi-file resources skip existing files instead of overwriting them', async () => {
    const dir = tmp();
    const silent = console.log;
    const logs: string[] = [];
    console.log = (...args: unknown[]) => { logs.push(args.map(String).join(' ')); };
    try {
      await generateCommand('res', 'invoice', { path: dir, skipImport: true });
      const target = join(dir, 'invoice', 'invoice.controller.ts');
      await Bun.write(target, '// edited by hand');
      await generateCommand('res', 'invoice', { path: dir, skipImport: true });
    } finally {
      console.log = silent;
    }
    expect(readFileSync(join(dir, 'invoice', 'invoice.controller.ts'), 'utf-8')).toBe('// edited by hand');
    expect(logs.join('\n')).toContain('SKIP');
  });

  test('microservice-resource writes handler, service, module, client and dry-run writes nothing', async () => {
    const dir = tmp();
    const silent = console.log;
    console.log = () => {};
    try {
      await generateCommand('ms', 'billing', { path: dir, dryRun: true });
      expect(existsSync(join(dir, 'billing'))).toBe(false);
      await generateCommand('microservice-resource', 'billing', { path: dir, skipImport: true });
    } finally {
      console.log = silent;
    }
    for (const file of ['handler', 'service', 'module', 'client']) {
      expect(existsSync(join(dir, 'billing', `billing.${file}.ts`))).toBe(true);
    }
  });
});

describe('newProjectCommand — edge cases and offline fallbacks', () => {
  test('normalizes and rejects invalid project names', () => {
    expect(normalizeProjectName(' my-app ')).toBe('my-app');
    expect(normalizeProjectName('MyApp')).toBeNull();
    expect(normalizeProjectName('')).toBeNull();
    expect(normalizeProjectName('-leading')).toBeNull();
    expect(normalizeProjectName('a'.repeat(215))).toBeNull();
  });

  test('unknown template fails with exit code 1 and writes nothing', async () => {
    const dir = join(tmp(), 'bad-template');
    const silent = console.log;
    const err = console.error;
    const prevExit = process.exitCode;
    console.log = () => {};
    console.error = () => {};
    try {
      await newProjectCommand('bad-template', { directory: dir, template: 'bogus' as any, skipInstall: true, orbitVersions: { core: '^0.3.0', common: '^0.2.0' } });
      expect(process.exitCode).toBe(1);
      expect(existsSync(dir)).toBe(false);
    } finally {
      console.log = silent;
      console.error = err;
      process.exitCode = prevExit ?? 0;
    }
  });

  test('existing directory fails cleanly without overwriting', async () => {
    const root = tmp();
    const dir = join(root, 'existing');
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'keep.txt'), 'keep');
    const silent = console.log;
    const err = console.error;
    const prevExit = process.exitCode;
    console.log = () => {};
    console.error = () => {};
    try {
      await newProjectCommand('existing', { directory: dir, skipInstall: true, orbitVersions: { core: '^0.3.0', common: '^0.2.0' } });
      expect(process.exitCode).toBe(1);
      expect(readFileSync(join(dir, 'keep.txt'), 'utf-8')).toBe('keep');
      expect(existsSync(join(dir, 'package.json'))).toBe(false);
    } finally {
      console.log = silent;
      console.error = err;
      process.exitCode = prevExit ?? 0;
    }
  });

  test('invalid project name fails cleanly', async () => {
    const root = tmp();
    const silent = console.log;
    const err = console.error;
    const prevExit = process.exitCode;
    console.log = () => {};
    console.error = () => {};
    try {
      await newProjectCommand('Bad Name', { directory: join(root, 'bad'), skipInstall: true, orbitVersions: { core: '^0.3.0', common: '^0.2.0' } });
      expect(process.exitCode).toBe(1);
      expect(existsSync(join(root, 'bad'))).toBe(false);
    } finally {
      console.log = silent;
      console.error = err;
      process.exitCode = prevExit ?? 0;
    }
  });

  test('runs the installer injection and tolerates a failing one', async () => {
    const root = tmp();
    const silent = console.log;
    console.log = () => {};
    try {
      const okDir = join(root, 'ok-install');
      let installedIn: string | null = null;
      await newProjectCommand('ok-install', {
        directory: okDir,
        orbitVersions: { core: '^0.3.0', common: '^0.2.0' },
        installFn: async (cwd) => { installedIn = cwd; return 0; },
      });
      expect(installedIn as string | null).toBe(okDir);

      const failDir = join(root, 'fail-install');
      await newProjectCommand('fail-install', {
        directory: failDir,
        orbitVersions: { core: '^0.3.0', common: '^0.2.0' },
        installFn: async () => 1,
      });
      expect(existsSync(join(failDir, 'package.json'))).toBe(true);

      const throwDir = join(root, 'throw-install');
      await newProjectCommand('throw-install', {
        directory: throwDir,
        orbitVersions: { core: '^0.3.0', common: '^0.2.0' },
        installFn: async () => { throw new Error('network down'); },
      });
      expect(existsSync(join(throwDir, 'package.json'))).toBe(true);
    } finally {
      console.log = silent;
    }
  });

  test('graphql template README documents the /graphql curl and microservice README documents TCP', async () => {
    const root = tmp();
    const silent = console.log;
    console.log = () => {};
    try {
      await newProjectCommand('gql-readme', {
        directory: join(root, 'gql-readme'), template: 'graphql', skipInstall: true,
        orbitVersions: { core: '^0.3.0', common: '^0.2.0' }, templateVersions: { graphql: '^0.1.16', graphqlPeer: '^16.9.0' },
      });
      await newProjectCommand('ms-readme', {
        directory: join(root, 'ms-readme'), template: 'microservice', skipInstall: true,
        orbitVersions: { core: '^0.4.1', common: '^0.3.0' }, templateVersions: { microservices: '^0.1.12', microservicesTcp: '^0.1.11' },
      });
    } finally {
      console.log = silent;
    }
    const gqlReadme = readFileSync(join(root, 'gql-readme', 'README.md'), 'utf-8');
    expect(gqlReadme).toContain('POST /graphql');
    expect(gqlReadme).toContain('└── app.resolver.ts');
    const msReadme = readFileSync(join(root, 'ms-readme', 'README.md'), 'utf-8');
    expect(msReadme).toContain('PORT');
    expect(msReadme).toContain('├── app.handler.ts');
    expect(msReadme).toContain('└── app.service.ts');
    const msMain = readFileSync(join(root, 'ms-readme', 'src', 'main.ts'), 'utf-8');
    expect(msMain).toContain('SIGINT');
    expect(msMain).toContain('server.close()');
  });
});

describe('resolveTemplateVersions', () => {
  test('api template needs no extra packages', async () => {
    expect(await resolveTemplateVersions('api')).toEqual({});
  });

  test('graphql resolves orbit-graphql from the registry and keeps the graphql peer range', async () => {
    const fetchImpl = (async (url: string) => ({
      ok: true,
      json: async () => ({ version: String(url).includes('orbit-graphql') ? '9.9.9' : '1.0.0' }),
    })) as unknown as typeof fetch;
    const versions = await resolveTemplateVersions('graphql', { fetch: fetchImpl });
    expect(versions).toEqual({ graphql: '^9.9.9', graphqlPeer: TEMPLATE_PACKAGE_FALLBACK.graphqlPeer });
  });

  test('microservice resolves both transport packages and falls back offline', async () => {
    const fetchImpl = (async (url: string) => ({
      ok: true,
      json: async () => ({ version: String(url).includes('tcp') ? '2.2.2' : '3.3.3' }),
    })) as unknown as typeof fetch;
    const online = await resolveTemplateVersions('microservice', { fetch: fetchImpl });
    expect(online).toEqual({ microservices: '^3.3.3', microservicesTcp: '^2.2.2' });

    const offline = (async () => { throw new Error('offline'); }) as unknown as typeof fetch;
    const fallback = await resolveTemplateVersions('microservice', { fetch: offline });
    expect(fallback).toEqual({
      microservices: TEMPLATE_PACKAGE_FALLBACK.microservices,
      microservicesTcp: TEMPLATE_PACKAGE_FALLBACK.microservicesTcp,
    });
  });

  test('non-ok HTTP responses and invalid versions fall back to pinned ranges', async () => {
    const notOk = (async () => ({ ok: false, json: async () => ({ version: '1.2.3' }) })) as unknown as typeof fetch;
    expect(await resolveTemplateVersions('graphql', { fetch: notOk })).toEqual({
      graphql: TEMPLATE_PACKAGE_FALLBACK.graphql,
      graphqlPeer: TEMPLATE_PACKAGE_FALLBACK.graphqlPeer,
    });
    const malformed = (async () => ({ ok: true, json: async () => ({ version: 'not-a-version' }) })) as unknown as typeof fetch;
    expect(await resolveOrbitVersions({ fetch: malformed })).toEqual({ core: '^0.4.1', common: '^0.3.0' });
  });

  test('a hanging registry is aborted by the timeout', async () => {
    const hang = ((_url: string, init?: { signal?: AbortSignal }) => new Promise((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
    })) as unknown as typeof fetch;
    const versions = await resolveTemplateVersions('graphql', { fetch: hang, timeoutMs: 20 });
    expect(versions.graphql).toBe(TEMPLATE_PACKAGE_FALLBACK.graphql);
  });
});
