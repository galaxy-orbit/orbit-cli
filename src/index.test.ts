import { describe, test, expect, afterAll } from 'bun:test';
import { mkdtempSync, existsSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createProgram, showInfo, CLI_VERSION, parseTemplate } from './index';
import { newProjectCommand, PROJECT_TEMPLATES } from './commands/new';
import { createMigrateCommand } from './commands/migrate';
import { InvalidArgumentError } from 'commander';
import { readFileSync as readPkg } from 'node:fs';

const pkg = JSON.parse(readPkg(join(import.meta.dir, '..', 'package.json'), 'utf-8')) as { version: string };

const root = join(import.meta.dir, '..');
const roots: string[] = [];
afterAll(() => {
  for (const dir of roots) rmSync(dir, { recursive: true, force: true });
});

function tmp(): string {
  const dir = mkdtempSync(join(tmpdir(), 'orbit-cli-entry-'));
  roots.push(dir);
  return dir;
}

async function runCli(args: string[], cwd: string = root): Promise<{ code: number; stdout: string; stderr: string }> {
  const proc = Bun.spawn(['bun', join(root, 'src/index.ts'), ...args], {
    cwd,
    stdout: 'pipe',
    stderr: 'pipe',
    env: { ...process.env, NO_COLOR: '1' },
  });
  const [stdout, stderr, code] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ]);
  return { code, stdout, stderr };
}

describe('CLI entry point', () => {
  test('--version reports the package.json version, not a hardcoded literal', async () => {
    const result = await runCli(['--version']);
    expect(result.code).toBe(0);
    expect(result.stdout.trim()).toBe(pkg.version);
    expect(CLI_VERSION).toBe(pkg.version);
    expect(result.stdout).not.toContain('0.0.1');
  }, 30000);

  test('--help lists every registered command including migrate', async () => {
    const result = await runCli(['--help']);
    expect(result.code).toBe(0);
    for (const command of ['new', 'generate', 'dev', 'build', 'test', 'migrate', 'info']) {
      expect(result.stdout).toContain(command);
    }
    const newHelp = await runCli(['new', '--help']);
    expect(newHelp.stdout).toContain('--template <template>');
    expect(newHelp.stdout).toContain('api, graphql, microservice');
  }, 30000);

  test('program registers migrate with its subcommands', () => {
    const program = createProgram();
    const migrate = program.commands.find(c => c.name() === 'migrate');
    expect(migrate).toBeDefined();
    expect(migrate!.commands.map(c => c.name()).sort()).toEqual(['analyze', 'imports']);
    expect(migrate!.options.map(o => o.long).sort()).toEqual(['--dry-run', '--skip-backup', '--verbose']);
  });

  test('migrate --help prints usage and subcommands', async () => {
    const result = await runCli(['migrate', '--help']);
    expect(result.code).toBe(0);
    expect(result.stdout).toContain('Migrate a NestJS project to Orbit');
    expect(result.stdout).toContain('analyze');
    expect(result.stdout).toContain('imports');
    expect(result.stdout).toContain('--dry-run');
  }, 30000);

  test('info reports the CLI version, runtime details and every command', async () => {
    const result = await runCli(['info']);
    expect(result.code).toBe(0);
    expect(result.stdout).toContain(`Orbit CLI ${pkg.version}`);
    expect(result.stdout).not.toContain('0.0.1');
    expect(result.stdout).toContain(`Bun`);
    expect(result.stdout).toContain(Bun.version);
    expect(result.stdout).toContain(process.platform);
    expect(result.stdout).toContain(process.arch);
    for (const command of ['new', 'generate', 'dev', 'build', 'test', 'migrate', 'info']) {
      expect(result.stdout).toContain(command);
    }
    expect(result.stdout).toContain('analyze');
    expect(result.stdout).toContain('imports');
  }, 30000);

  test('showInfo can be called directly without exiting', () => {
    expect(typeof showInfo).toBe('function');
  });

  test('an unknown --template exits non-zero with the valid options', async () => {
    const result = await runCli(['new', 'bad-template-app', '--template', 'bogus', '--skip-install']);
    expect(result.code).not.toBe(0);
    expect(result.stderr).toContain('Template must be one of: api, graphql, microservice');
    expect(existsSync(join(root, 'bad-template-app'))).toBe(false);
  }, 30000);
});

describe('orbit new --template', () => {
  test('default (api) scaffold contains the HTTP app skeleton', async () => {
    const dir = join(tmp(), 'api-app');
    await newProjectCommand('api-app', {
      directory: dir,
      skipInstall: true,
      orbitVersions: { core: '^0.3.0', common: '^0.2.0' },
    });
    expect(existsSync(join(dir, 'src/app.controller.ts'))).toBe(true);
    expect(existsSync(join(dir, 'src/app.resolver.ts'))).toBe(false);
    expect(existsSync(join(dir, 'src/app.handler.ts'))).toBe(false);
    const main = readFileSync(join(dir, 'src/main.ts'), 'utf-8');
    expect(main).toContain('process.env.PORT ?? 3000');
    const pkgJson = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf-8'));
    expect(Object.keys(pkgJson.dependencies)).toEqual([
      '@galaxy-stack/orbit-core',
      '@galaxy-stack/orbit-common',
      'reflect-metadata',
    ]);
  }, 30000);

  test('graphql scaffold wires GraphQLModule and mounts the handler', async () => {
    const dir = join(tmp(), 'gql-app');
    await newProjectCommand('gql-app', {
      directory: dir,
      template: 'graphql',
      skipInstall: true,
      orbitVersions: { core: '^0.3.0', common: '^0.2.0' },
      templateVersions: { graphql: '^0.1.16', graphqlPeer: '^16.9.0' },
    });
    const main = readFileSync(join(dir, 'src/main.ts'), 'utf-8');
    const module = readFileSync(join(dir, 'src/app.module.ts'), 'utf-8');
    const resolver = readFileSync(join(dir, 'src/app.resolver.ts'), 'utf-8');
    const pkgJson = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf-8'));

    expect(module).toContain('GraphQLModule.forRoot(');
    expect(module).toContain('resolvers: [AppResolver]');
    expect(module).toContain('security: { maxDepth: 10, maxComplexity: 1000, maxAliases: 30 }');
    expect(main).toContain("resolve<GraphQLHandler>('GraphQLHandler')");
    expect(main).toContain("pathname !== '/graphql'");
    expect(main).not.toContain('app.handle');
    expect(resolver).toContain('@Resolver()');
    expect(resolver).toContain('@Query(() => [Greeting])');
    expect(resolver).toContain('@Mutation(() => Greeting)');
    expect(resolver).not.toContain('PartialType');
    // orbit-graphql 0.1.16 supports the exported ID symbol and keeps @InputType() class
    // names as-is (CreateGreetingInput stays CreateGreetingInput).
    expect(resolver).toContain('  ID,');
    expect(resolver).toContain('@Field(() => ID)');
    expect(resolver).not.toContain("() => 'ID'");
    expect(resolver).toContain('@InputType()');
    expect(resolver).not.toContain("@InputType('CreateGreeting')");
    expect(resolver).toContain('private readonly items: Greeting[]');
    expect(resolver).toContain('return this.items;');
    expect(resolver).not.toContain('this.greetings');
    expect(pkgJson.dependencies['@galaxy-stack/orbit-graphql']).toBe('^0.1.16');
    expect(pkgJson.dependencies.graphql).toBe('^16.9.0');
  }, 30000);

  test('microservice scaffold uses MessagePattern/EventPattern and real transport wiring', async () => {
    const dir = join(tmp(), 'ms-app');
    await newProjectCommand('ms-app', {
      directory: dir,
      template: 'microservice',
      skipInstall: true,
      orbitVersions: { core: '^0.3.0', common: '^0.2.0' },
      templateVersions: { microservices: '^0.1.11', microservicesTcp: '^0.1.10' },
    });
    const main = readFileSync(join(dir, 'src/main.ts'), 'utf-8');
    const handler = readFileSync(join(dir, 'src/app.handler.ts'), 'utf-8');
    const pkgJson = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf-8'));

    expect(main).toContain("import '@galaxy-stack/orbit-microservices-tcp'");
    expect(main).toContain('MicroserviceFactory.create');
    expect(main).toContain('Transport.TCP');
    expect(main).toContain('bindHandlers');
    expect(handler).toContain("@MessagePattern('hello')");
    expect(handler).toContain("@EventPattern('user.created')");
    expect(handler).not.toContain('MessageHandler');
    expect(handler).not.toContain('EventHandler');
    expect(pkgJson.dependencies['@galaxy-stack/orbit-microservices']).toBe('^0.1.11');
    expect(pkgJson.dependencies['@galaxy-stack/orbit-microservices-tcp']).toBe('^0.1.10');
  }, 30000);

  test('exposes exactly the documented template names', () => {
    expect([...PROJECT_TEMPLATES]).toEqual(['api', 'graphql', 'microservice']);
  });
});

describe('generated templates use the published package surface', () => {
  test('resolver template avoids the nonexistent PartialType helper', async () => {
    const { graphqlResourceTemplate } = await import('./templates');
    const files = graphqlResourceTemplate('user-profile', 'UserProfile');
    expect(files.input).not.toContain('PartialType');
    expect(files.resolver).toContain("type: () => CreateUserProfileInput");
    expect(files.resolver).toContain("type: () => UpdateUserProfileInput");
    expect(files.resolver).toContain('constructor(private readonly userProfileService: UserProfileService) {}');
    expect(files.resolver).not.toContain('new UserProfileService()');
    expect(files.resolver).toContain('@Args(\'id\', { type: () => ID })');
    expect(files.entity).toContain('@Field(() => ID)');
    expect(files.input).toContain('@InputType()');
    expect(files.input).not.toContain("@InputType('CreateUserProfile')");
    expect(files.module).toContain('providers: [UserProfileResolver, UserProfileService]');
  });

  test('microservice resource registers the TCP client through ClientsModule', async () => {
    const { microserviceResourceTemplate } = await import('./templates');
    const files = microserviceResourceTemplate('user-profile', 'UserProfile');
    expect(files.module).toContain('ClientsModule.register');
    expect(files.module).toContain("import '@galaxy-stack/orbit-microservices-tcp';");
    expect(files.module).toContain('USERPROFILE_CLIENT');
    expect(files.client).toContain('@Inject(USERPROFILE_CLIENT)');
    expect(files.handler).toContain("@MessagePattern('userProfile.findAll')");
  });

  test('resource controller imports parameter decorators from orbit-common', async () => {
    const { resourceTemplate } = await import('./templates');
    const files = resourceTemplate('user-profile', 'UserProfile');
    const controllerImport = files.controller.split('\n')[0];
    expect(controllerImport).toContain('@galaxy-stack/orbit-core');
    expect(files.controller).toContain("import { Body, Param } from '@galaxy-stack/orbit-common'");
  });

  test('filter template imports Catch from orbit-common', async () => {
    const { filterTemplate } = await import('./templates');
    const content = filterTemplate('http-exception', 'HttpException');
    expect(content).toContain("import { Catch } from '@galaxy-stack/orbit-common'");
  });

  test('filter template is a catch-all selective with instanceof and falls through with undefined', async () => {
    const { filterTemplate } = await import('./templates');
    const content = filterTemplate('http-exception', 'HttpException');
    expect(content).toContain('if (!(exception instanceof HttpException)) return undefined;');
    expect(content).toContain('@Catch()\n@Injectable()');
    expect(content).toContain("import { Injectable, HttpException } from '@galaxy-stack/orbit-core';");
    expect(content).not.toContain('context.getResponse()');
  });
});

describe('parseTemplate', () => {
  test('normalizes case and whitespace', () => {
    expect(parseTemplate('  GraphQL ')).toBe('graphql');
    expect(parseTemplate('API')).toBe('api');
    expect(parseTemplate('microservice')).toBe('microservice');
  });
  test('rejects unknown templates with InvalidArgumentError listing options', () => {
    try {
      parseTemplate('nest');
      throw new Error('expected throw');
    } catch (error) {
      expect(error).toBeInstanceOf(InvalidArgumentError);
      expect((error as Error).message).toContain(PROJECT_TEMPLATES.join(', '));
    }
  });
});

describe('createMigrateCommand', () => {
  test('registers path argument, options, and analyze/imports subcommands', () => {
    const cmd = createMigrateCommand();
    expect(cmd.name()).toBe('migrate');
    const argNames = cmd.registeredArguments.map(a => a.name());
    expect(argNames).toEqual(['path']);
    expect(cmd.options.map(o => o.long).sort()).toEqual(['--dry-run', '--skip-backup', '--verbose']);
    expect(cmd.commands.map(c => c.name()).sort()).toEqual(['analyze', 'imports']);
    const imports = cmd.commands.find(c => c.name() === 'imports')!;
    expect(imports.options.map(o => o.long)).toEqual(['--dry-run']);
  });
});

describe('program metadata', () => {
  test('registers aliases for every command', () => {
    const program = createProgram();
    const aliases = Object.fromEntries(program.commands.map(c => [c.name(), c.aliases()]));
    expect(aliases.new).toEqual(['n']);
    expect(aliases.generate).toEqual(['g']);
    expect(aliases.dev).toEqual(['d']);
    expect(aliases.build).toEqual(['b']);
    expect(aliases.test).toEqual(['t']);
    expect(aliases.info).toEqual(['i']);
    expect(aliases.migrate).toEqual([]);
  });
  test('generate help lists resolver and multi-file schematics', () => {
    const program = createProgram();
    const generate = program.commands.find(c => c.name() === 'generate')!;
    const description = generate.description();
    for (const name of ['controller', 'service', 'module', 'guard', 'pipe', 'interceptor', 'middleware', 'filter', 'resource', 'resolver', 'handler']) {
      expect(description).toContain(name);
    }
  });
  test('CLI_VERSION is a semver read from package.json', () => {
    expect(CLI_VERSION).toMatch(/^\d+\.\d+\.\d+/);
  });
  test('showInfo prints runtime and generated schematics without throwing', () => {
    const logs: string[] = [];
    const log = console.log;
    console.log = (...args: unknown[]) => { logs.push(args.map(String).join(' ')); };
    try { showInfo(); } finally { console.log = log; }
    const out = logs.join('\n');
    expect(out).toContain('graphql-resource (gql)');
    expect(out).toContain('microservice-resource (ms)');
    expect(out).toContain('Template defaults');
  });
});