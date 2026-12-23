import { describe, test, expect } from 'bun:test';
import {
  transformImports,
  transformFactoryMethods,
  transformPlatformAdapters,
  transformTypeOrmToDb,
  transformPassportToAuth,
  transformBcryptToBun,
  transformClassValidator,
  transformThrottler,
  findThrottlerGaps,
  summarizeThrottlerGaps,
  transformAll,
} from './transformers';

describe('transformImports', () => {
  test('splits @nestjs/common into orbit-core (route/DI) and orbit-common (params/exceptions)', () => {
    const { code, changes } = transformImports(
      `import { Controller, Get, Body, HttpCode } from '@nestjs/common';`,
    );
    // Controller/Get only exist in orbit-core; Body/HttpCode only in orbit-common.
    expect(code).toContain(`import { Controller, Get } from '@galaxy-stack/orbit-core';`);
    expect(code).toContain(`import { Body, HttpCode } from '@galaxy-stack/orbit-common';`);
    expect(code).not.toContain('@nestjs/common');
    expect(changes.some(c => c.includes('@nestjs/common') && c.includes('split'))).toBe(true);
  });

  test('sends an all-core @nestjs/common import to orbit-core alone', () => {
    const { code, changes } = transformImports(
      `import { Module, Injectable, Inject } from '@nestjs/common';`,
    );
    expect(code).toBe(`import { Module, Injectable, Inject } from '@galaxy-stack/orbit-core';`);
    expect(code).not.toContain('orbit-common');
    expect(changes).toContain('Import: @nestjs/common → @galaxy-stack/orbit-core');
  });

  test('sends an all-common @nestjs/common import to orbit-common alone', () => {
    const { code, changes } = transformImports(
      `import { Body, Param, UseGuards, Catch, NotFoundException } from '@nestjs/common';`,
    );
    expect(code).toBe(`import { Body, Param, UseGuards, Catch, NotFoundException } from '@galaxy-stack/orbit-common';`);
    expect(code).not.toContain('orbit-core');
    expect(changes).toContain('Import: @nestjs/common → @galaxy-stack/orbit-common');
  });

  test('preserves type-only imports and aliases when splitting', () => {
    const { code } = transformImports(
      `import type { Module as M, Body as B } from '@nestjs/common';`,
    );
    expect(code).toContain("import type { Module as M } from '@galaxy-stack/orbit-core';");
    expect(code).toContain("import type { Body as B } from '@galaxy-stack/orbit-common';");
  });

  test('does not rewrite TypeORM/Mongoose/Sequelize imports (no drop-in export exists)', () => {
    const src = `import { TypeOrmModule } from '@nestjs/typeorm';\nimport { MongooseModule } from '@nestjs/mongoose';\nimport { SequelizeModule } from '@nestjs/sequelize';`;
    const { code, changes, warnings } = transformImports(src);
    expect(code).toBe(src);
    expect(changes).toHaveLength(0);
    expect(warnings).toHaveLength(0);
  });

  test('maps platform adapters to orbit-platform-bun and warns', () => {
    const { code, warnings } = transformImports(
      `import { ExpressAdapter } from '@nestjs/platform-express';`,
    );
    expect(code).toContain("from '@galaxy-stack/orbit-platform-bun'");
    expect(warnings.some(w => w.includes('Platform adapter'))).toBe(true);
  });

  test('maps @nestjs/core to orbit-core', () => {
    const { code } = transformImports(
      `import { NestFactory } from "@nestjs/core";`,
    );
    expect(code).toContain(`from '@galaxy-stack/orbit-core'`);
  });

  test('maps jwt and passport both to orbit-auth', () => {
    const { code } = transformImports(
      `import { JwtService } from '@nestjs/jwt';\nimport { Passport } from '@nestjs/passport';`,
    );
    expect((code.match(/orbit-auth/g) || []).length).toBe(2);
  });

  test('leaves unrelated imports untouched', () => {
    const src = `import { something } from 'my-lib';`;
    const { code, changes } = transformImports(src);
    expect(code).toBe(src);
    expect(changes).toHaveLength(0);
  });

  test('does not rewrite substring-embedded package names', () => {
    // '@nestjs/common-extra' should not become '@galaxy-stack/orbit-common-extra'
    const { code } = transformImports(
      `import { x } from '@nestjs/common-extra';`,
    );
    expect(code).toContain(`from '@nestjs/common-extra'`);
  });

  test('routes API versioning symbols from @nestjs/common to orbit-core', () => {
    const { code } = transformImports(
      `import { Controller, Version, VERSION_NEUTRAL, VersioningType, VersioningOptions, Body } from '@nestjs/common';`,
    );
    expect(code).toContain(
      "import { Controller, Version, VERSION_NEUTRAL, VersioningType, VersioningOptions } from '@galaxy-stack/orbit-core';",
    );
    expect(code).toContain("import { Body } from '@galaxy-stack/orbit-common';");
  });

  test('maps forwardRef from @nestjs/common to orbit-core (single import with Inject)', () => {
    const { code, changes } = transformImports(
      `import { Inject, Injectable, forwardRef } from '@nestjs/common';`,
    );
    expect(code).toBe("import { Inject, Injectable, forwardRef } from '@galaxy-stack/orbit-core';");
    expect(code).not.toContain('orbit-common');
    expect(changes).toContain('Import: @nestjs/common → @galaxy-stack/orbit-core');
  });

  test('keeps constructor @Inject(forwardRef(() => X)) wiring untouched on the core import', () => {
    const src = [
      "import { Inject, Injectable, forwardRef } from '@nestjs/common';",
      "import { CatsService } from './cats.service';",
      '@Injectable()',
      'export class CatsService {',
      '  constructor(@Inject(forwardRef(() => CatsService)) private readonly cats: CatsService) {}',
      '}',
    ].join('\n');
    const { code, warnings } = transformImports(src);
    expect(code).toContain("import { Inject, Injectable, forwardRef } from '@galaxy-stack/orbit-core';");
    expect(code).toContain('@Inject(forwardRef(() => CatsService))');
    expect(warnings).toHaveLength(0);
  });

  test('routes host routing and middleware symbols from @nestjs/common to orbit-core', () => {
    const { code, changes } = transformImports(
      `import { Controller, Get, HostParam, RequestMethod, type MiddlewareConsumer, type NestModule, Body } from '@nestjs/common';`,
    );
    expect(code).toContain(
      "import { Controller, Get, HostParam, RequestMethod, type MiddlewareConsumer, type NestModule } from '@galaxy-stack/orbit-core';",
    );
    expect(code).toContain("import { Body } from '@galaxy-stack/orbit-common';");
    expect(changes).toContain('Import: @nestjs/common → @galaxy-stack/orbit-core + @galaxy-stack/orbit-common (split)');
  });

  test('maps @nestjs/cqrs and keeps supported symbols', () => {
    const { code, changes, warnings } = transformImports(
      `import { CqrsModule, CommandBus, QueryBus, EventBus, Saga, ofType, AggregateRoot, EventPublisher, type ICommand, type IQuery, type IEvent, type ISaga } from '@nestjs/cqrs';`,
    );
    expect(code).toContain(
      "import { CqrsModule, CommandBus, QueryBus, EventBus, Saga, ofType, AggregateRoot, EventPublisher, type ICommand, type IQuery, type IEvent, type ISaga } from '@galaxy-stack/orbit-cqrs';",
    );
    expect(code).not.toContain('@nestjs/cqrs');
    expect(changes).toContain('Import: @nestjs/cqrs → @galaxy-stack/orbit-cqrs');
    expect(warnings).toHaveLength(0);
  });

  test('drops CQRS symbols with no Orbit equivalent and explains each one', () => {
    const { code, warnings, changes } = transformImports(
      `import { CommandBus, Command, Query, Publishable, WithAggregateRoot, InvalidEventsHandlerException, AsyncContext } from '@nestjs/cqrs';`,
    );
    expect(code).toContain("import { CommandBus } from '@galaxy-stack/orbit-cqrs';");
    // Dropped symbols appear only in the explanatory comment, not in the import.
    expect(code.split('\n')[0]).not.toContain('Command,');
    expect(code.split('\n')[0]).not.toContain('Publishable');
    expect(code).toContain(
      '// Dropped unsupported @nestjs/cqrs symbols: Command, Query, Publishable, WithAggregateRoot, InvalidEventsHandlerException, AsyncContext (see migration warnings)',
    );
    expect(changes).toContain('Import: dropped unsupported @nestjs/cqrs symbols (Command, Query, Publishable, WithAggregateRoot, InvalidEventsHandlerException, AsyncContext)');
    for (const name of ['Command', 'Query', 'Publishable', 'WithAggregateRoot', 'InvalidEventsHandlerException', 'AsyncContext']) {
      expect(warnings.some(w => w.includes(`@nestjs/cqrs: ${name} is not exported by @galaxy-stack/orbit-cqrs`))).toBe(true);
    }
    expect(warnings.some(w => w.includes('ICommand'))).toBe(true);
    expect(warnings.some(w => w.includes('AggregateRoot'))).toBe(true);
  });

  test('drops a whole @nestjs/cqrs import when no symbol exists in Orbit', () => {
    const { code, warnings, changes } = transformImports(
      `import { Command, Query } from '@nestjs/cqrs';`,
    );
    expect(code).toBe('// Removed unsupported @nestjs/cqrs symbols: Command, Query — see migration warnings');
    expect(warnings).toHaveLength(2);
    expect(changes).toContain('Import: dropped unsupported @nestjs/cqrs symbols (Command, Query)');
  });

  test('warns that CqrsModuleOptions has a different shape but keeps the import', () => {
    const { code, warnings } = transformImports(
      `import { CqrsModule, CqrsModuleOptions } from '@nestjs/cqrs';`,
    );
    expect(code).toContain("import { CqrsModule, CqrsModuleOptions } from '@galaxy-stack/orbit-cqrs';");
    expect(warnings.some(w => w.includes('different shape') && w.includes('rethrowUnhandled'))).toBe(true);
  });

  test('maps namespace imports and warns that not every symbol exists', () => {
    const { code, changes, warnings } = transformImports(
      `import * as cqrs from '@nestjs/cqrs';`,
    );
    expect(code).toBe("import * as cqrs from '@galaxy-stack/orbit-cqrs';");
    expect(changes).toContain('Import: @nestjs/cqrs → @galaxy-stack/orbit-cqrs');
    expect(warnings.some(w => w.includes('namespace import mapped'))).toBe(true);
  });

  test('maps @nestjs/mapped-types and drops class-validator helpers', () => {
    const { code, warnings, changes } = transformImports(
      `import { PartialType, PickType, OmitType, IntersectionType, applyIsOptionalDecorator, inheritValidationMetadata } from '@nestjs/mapped-types';`,
    );
    expect(code).toContain(
      "import { PartialType, PickType, OmitType, IntersectionType } from '@galaxy-stack/orbit-mapped-types';",
    );
    expect(code.split('\n')[0]).not.toContain('applyIsOptionalDecorator');
    expect(warnings.some(w => w.includes('@nestjs/mapped-types: applyIsOptionalDecorator'))).toBe(true);
    expect(warnings.some(w => w.includes('@nestjs/mapped-types: inheritValidationMetadata'))).toBe(true);
    expect(changes.some(c => c.includes('dropped unsupported @nestjs/mapped-types symbols'))).toBe(true);
  });

  test('splits Swagger mapped-type helpers out of @nestjs/swagger', () => {
    const { code, changes, warnings } = transformImports(
      `import { ApiTags, ApiProperty, ApiExtraModels, PartialType, PickType, OmitType, IntersectionType } from '@nestjs/swagger';`,
    );
    expect(code).toContain("import { ApiTags, ApiProperty } from '@galaxy-stack/orbit-swagger';");
    expect(code).toContain("import { PartialType, PickType, OmitType, IntersectionType } from '@galaxy-stack/orbit-mapped-types';");
    expect(changes).toContain('Import: @nestjs/swagger → @galaxy-stack/orbit-swagger + @galaxy-stack/orbit-mapped-types (split)');
    expect(warnings.some(w => w.includes('@nestjs/swagger: ApiExtraModels is not exported'))).toBe(true);
    expect(warnings.some(w => w.includes('extraModels'))).toBe(true);
  });

  test('warns about Swagger helpers with no Orbit equivalent (DeepPartialType, getSchemaPath)', () => {
    const { code, warnings } = transformImports(
      `import { DeepPartialType, DeepPartial, getSchemaPath, ApiHideProperty } from '@nestjs/swagger';`,
    );
    expect(code).toBe('// Removed unsupported @nestjs/swagger symbols: DeepPartialType, DeepPartial, getSchemaPath, ApiHideProperty — see migration warnings');
    expect(warnings.some(w => w.includes('DeepPartialType') && w.includes('no Orbit equivalent'))).toBe(true);
    expect(warnings.some(w => w.includes('getSchemaPath'))).toBe(true);
    expect(warnings.some(w => w.includes('ApiHideProperty') && w.includes('OmitType'))).toBe(true);
  });

  test('keeps Swagger-only imports mapped when no mapped-type helper is present', () => {
    const { code, warnings } = transformImports(
      `import { ApiOperation, ApiResponse, ApiBearerAuth } from '@nestjs/swagger';`,
    );
    expect(code).toBe("import { ApiOperation, ApiResponse, ApiBearerAuth } from '@galaxy-stack/orbit-swagger';");
    expect(warnings).toHaveLength(0);
  });
});

describe('transformFactoryMethods', () => {
  test('rewrites NestFactory.create to OrbitFactory.create', () => {
    const { code, changes } = transformFactoryMethods(
      `const app = await NestFactory.create(AppModule);`,
    );
    expect(code).toContain('OrbitFactory.create(AppModule)');
    expect(code).not.toContain('BunFactory');
    expect(changes).toContain('NestFactory → OrbitFactory');
  });

  test('warns on microservice and application-context factories instead of inventing APIs', () => {
    const { code, warnings } = transformFactoryMethods(
      `NestFactory.createMicroservice(AppModule);\nNestFactory.createApplicationContext(AppModule);`,
    );
    expect(code).not.toContain('OrbitFactory.createMicroservice');
    expect(code).not.toContain('OrbitFactory.createApplicationContext');
    expect(warnings.some(w => w.includes('MicroserviceFactory.create'))).toBe(true);
    expect(warnings.some(w => w.includes('createApplicationContext'))).toBe(true);
  });

  test('renames the NestFactory import when part of the file still uses NestFactory', () => {
    const src = [
      `import { NestFactory } from '@nestjs/core';`,
      `const app = await NestFactory.create(AppModule);`,
      `NestFactory.createMicroservice(AppModule);`,
    ].join('\n');
    const { code, warnings } = transformFactoryMethods(src);
    expect(code).toContain("import { OrbitFactory } from '@nestjs/core'");
    expect(code).toContain('OrbitFactory.create(AppModule)');
    expect(warnings.some(w => w.includes('NestFactory is not exported'))).toBe(true);
  });

  test('strips the NestFactory type argument that OrbitFactory.create does not accept', () => {
    const { code, changes } = transformFactoryMethods(
      `const app = await NestFactory.create<NestExpressApplication>(AppModule);`,
    );
    expect(code).toContain('OrbitFactory.create(AppModule)');
    expect(code).not.toContain('<NestExpressApplication>');
    expect(changes).toContain('Removed type argument from OrbitFactory.create');
  });

  test('preserves app.setGlobalPrefix(prefix, { exclude }) without warnings', () => {
    const src = [
      "const app = await NestFactory.create(AppModule);",
      "app.setGlobalPrefix('api');",
      "app.setGlobalPrefix('api', { exclude: ['health', { path: 'metrics', method: RequestMethod.GET }] });",
    ].join('\n');
    const { code, warnings } = transformFactoryMethods(src);
    expect(code).toContain("app.setGlobalPrefix('api');");
    expect(code).toContain(
      "app.setGlobalPrefix('api', { exclude: ['health', { path: 'metrics', method: RequestMethod.GET }] });",
    );
    expect(warnings).toHaveLength(0);
  });

  test('idempotent on already-migrated code', () => {
    const src = `await OrbitFactory.create(AppModule);`;
    const { code, changes } = transformFactoryMethods(src);
    expect(code).toBe(src);
    expect(changes).toHaveLength(0);
  });
});

describe('transformPlatformAdapters', () => {
  test('rewrites NestExpressApplication to OrbitApplication', () => {
    const { code, changes } = transformPlatformAdapters(
      `async function boot(app: NestExpressApplication) {}`,
    );
    expect(code).toContain('OrbitApplication');
    expect(changes).toContain('Platform type updated');
  });

  test('rewrites NestFastifyApplication to OrbitApplication', () => {
    const { code } = transformPlatformAdapters(
      `const app: NestFastifyApplication;`,
    );
    expect(code).toContain('OrbitApplication');
    expect(code).not.toContain('NestFastifyApplication');
  });

  test('warns on adapter constructors needing manual review', () => {
    const { warnings } = transformPlatformAdapters(
      `new FastifyAdapter()`,
    );
    expect(warnings.some(w => w.includes('manual review'))).toBe(true);
  });
});

describe('transformTypeOrmToDb', () => {
  test('warns on TypeORM usage without changing code', () => {
    const src = `TypeOrmModule.forFeature([User])`;
    const { code, warnings } = transformTypeOrmToDb(src);
    expect(code).toBe(src);
    expect(warnings.some(w => w.includes('orbit-database'))).toBe(true);
  });

  test('warns on getRepository usage', () => {
    const { warnings } = transformTypeOrmToDb(`getRepository(User)`);
    expect(warnings.some(w => w.includes('getRepository') && w.includes('DrizzleRepository'))).toBe(true);
  });

  test('warns on @InjectRepository and names the real DATA_SOURCE replacement', () => {
    const { warnings } = transformTypeOrmToDb(`constructor(@InjectRepository(User) repo: Repository<User>) {}`);
    expect(warnings.some(w => w.includes('@Inject(DATA_SOURCE)'))).toBe(true);
    expect(warnings.some(w => w.includes('replace with @InjectDatabase'))).toBe(false);
  });

  test('leads the @InjectRepository warning with constructor DI and forFeature (orbit-database 0.1.13+)', () => {
    const { warnings } = transformTypeOrmToDb(`constructor(@InjectRepository(User) repo: Repository<User>) {}`);
    const warning = warnings.find(w => w.includes('@InjectRepository'))!;
    expect(warning).toContain('constructor-parameter decorator');
    expect(warning).toContain('DatabaseModule.forFeature([Entity], tableMap)');
    expect(warning).toContain('getRepositoryToken(Entity)');
    expect(warning).toContain('Property-decorated @InjectRepository records metadata only');
    expect(warning.indexOf('constructor-parameter decorator')).toBeLessThan(warning.indexOf('Manual alternative'));
  });

  test('leads the getRepository warning with @InjectRepository constructor DI', () => {
    const { warnings } = transformTypeOrmToDb(`getRepository(User)`);
    const warning = warnings.find(w => w.includes('getRepository usage'))!;
    expect(warning).toContain('prefer @InjectRepository(Entity) constructor DI');
    expect(warning).toContain('DatabaseModule.forFeature([Entity], tableMap)');
    expect(warning).toContain('DrizzleRepository');
  });
});

describe('transformPassportToAuth', () => {
  test('rewrites jwt strategy guard to the DI-provided JwtAuthGuard', () => {
    const { code, changes, warnings } = transformPassportToAuth(
      `@UseGuards(AuthGuard('jwt'))`,
    );
    expect(code).toContain('@UseGuards(JwtAuthGuard)');
    expect(changes).toContain("AuthGuard('jwt') → JwtAuthGuard from @galaxy-stack/orbit-auth");
    expect(warnings.some(w => w.includes('AuthModule.forRoot'))).toBe(true);
    expect(warnings.some(w => w.includes('401/403'))).toBe(true);
  });

  test('renames the orbit-auth AuthGuard import to JwtAuthGuard when only jwt is used', () => {
    const { code, changes } = transformPassportToAuth(
      "import { AuthGuard } from '@galaxy-stack/orbit-auth';\n@UseGuards(AuthGuard('jwt'))",
    );
    expect(code).toContain("import { JwtAuthGuard } from '@galaxy-stack/orbit-auth';");
    expect(code).toContain('@UseGuards(JwtAuthGuard)');
    expect(changes).toContain('Import: AuthGuard → JwtAuthGuard from @galaxy-stack/orbit-auth');
  });

  test('keeps AuthGuard and adds JwtAuthGuard when both usages exist', () => {
    const { code } = transformPassportToAuth(
      "import { AuthGuard } from '@galaxy-stack/orbit-auth';\n@UseGuards(AuthGuard('jwt')) class A { @UseGuards(AuthGuard) m() {} }",
    );
    expect(code).toContain("import { AuthGuard, JwtAuthGuard } from '@galaxy-stack/orbit-auth';");
    expect(code).toContain('@UseGuards(JwtAuthGuard)');
    expect(code).toContain('@UseGuards(AuthGuard)');
  });

  test('rewrites local strategy guard to AuthGuard and warns a custom guard is required', () => {
    const { code, warnings } = transformPassportToAuth(`AuthGuard('local')`);
    expect(code).toBe('AuthGuard');
    expect(warnings.some(w => w.includes('custom guard'))).toBe(true);
  });

  test('normalizes non-JWT strategies and warns that a custom guard is required', () => {
    const { code, warnings } = transformPassportToAuth(`AuthGuard('saml')`);
    expect(code).toBe('AuthGuard');
    expect(warnings.some(w => w.includes('custom guard'))).toBe(true);
  });
});

describe('transformBcryptToBun', () => {
  test('rewrites bcrypt.hash with cost to Bun.password.hash', () => {
    const { code, changes } = transformBcryptToBun(
      `const h = await bcrypt.hash(password, 10);`,
    );
    expect(code).toContain('await Bun.password.hash(password)');
    expect(code).not.toContain('bcrypt.hash');
    expect(changes).toContain('bcrypt → Bun.password');
  });

  test('rewrites bcrypt.compare to Bun.password.verify', () => {
    const { code } = transformBcryptToBun(
      `const ok = await bcrypt.compare(plain, hash);`,
    );
    expect(code).toContain('await Bun.password.verify(plain, hash)');
  });

  test('comments out the bcrypt import', () => {
    const { code } = transformBcryptToBun(
      `import * as bcrypt from 'bcrypt';\nawait bcrypt.hash(pw, 10);`,
    );
    expect(code).toContain('// Removed bcrypt import');
  });

  test('comments out default and named bcrypt imports too', () => {
    const def = transformBcryptToBun(`import bcrypt from "bcrypt";\nawait bcrypt.hash(pw, 10);`);
    expect(def.code).toContain('// Removed bcrypt import');
    const named = transformBcryptToBun(`import { hash } from 'bcrypt';\nconst h = await hash(pw, 10);`);
    expect(named.code).toContain('// Removed bcrypt import');
    expect(named.warnings).toHaveLength(0);
  });

  test('warns when unrewritten bcrypt calls remain', () => {
    const { code, warnings } = transformBcryptToBun(`const salt = await bcrypt.genSalt(10);`);
    expect(code).toContain('bcrypt.genSalt');
    expect(warnings.some(w => w.includes('Remaining bcrypt usage'))).toBe(true);
  });
});

describe('transformClassValidator', () => {
  test('warns on class-validator without changing code', () => {
    const src = `import { IsString } from 'class-validator';`;
    const { code, warnings } = transformClassValidator(src);
    expect(code).toBe(src);
    expect(warnings.some(w => w.includes('Zod'))).toBe(true);
  });
});

describe('transformThrottler', () => {
  test('leaves supported NestJS throttler features untouched with no warnings', () => {
    const src = [
      "import { ThrottlerModule, Throttle, SkipThrottle, ThrottlerGuard } from '@nestjs/throttler';",
      'ThrottlerModule.forRoot([',
      "  { name: 'short', ttl: 1, limit: 3, blockDuration: 10, ipv6SubnetPrefix: 64 },",
      "  { name: 'long', ttl: 60, limit: 100 },",
      ']);',
      '@Throttle({ short: { limit: 2, ttl: 5, blockDuration: 30 } })',
      '@SkipThrottle({ long: true })',
      'export class UsersController {}',
      'ThrottlerModule.forRootAsync({ useFactory: () => ({ throttlers: [{ limit: 10, ttl: 60 }], ipv6SubnetPrefix: 48 }) });',
    ].join('\n');
    const { code, changes, warnings } = transformThrottler(src);
    expect(code).toBe(src);
    expect(changes).toHaveLength(0);
    expect(warnings).toHaveLength(0);
  });

  test('leaves host routing, forwardRef and parameter pipe shorthand untouched', () => {
    const src = [
      "import { Controller, Get, HostParam, Inject, forwardRef, Body, Query } from '@nestjs/common';",
      "@Controller({ host: ':sub.example.com', path: 'stats' })",
      'export class StatsController {',
      "  @Get({ path: 'summary', host: 'api.example.com' })",
      "  summary(@HostParam('sub') sub: string) {}",
      "  @Get('typed')",
      "  typed(@Body({ pipes: [], schema: createSchema }) body: unknown, @Query(TrimPipe) q: string) {}",
      '}',
      '@Injectable()',
      'export class CatsService { constructor(@Inject(forwardRef(() => CatsService)) cats: CatsService) {} }',
    ].join('\n');
    const { warnings } = transformThrottler(src);
    expect(warnings).toHaveLength(0);
    const all = transformAll(src);
    expect(all.warnings).toHaveLength(0);
    expect(all.code).toContain(`@Controller({ host: ':sub.example.com', path: 'stats' })`);
    expect(all.code).toContain("import { Controller, Get, HostParam, Inject, forwardRef } from '@galaxy-stack/orbit-core';");
  });

  test('warns about millisecond ttl/blockDuration and suggests seconds', () => {
    const src = [
      "import { ThrottlerModule } from '@nestjs/throttler';",
      'ThrottlerModule.forRoot([{ name: \'short\', ttl: 60000, limit: 3 }]);',
      'ThrottlerModule.forRoot({ ttl: 15 * 60 * 1000, blockDuration: 300000 });',
    ].join('\n');
    const gaps = findThrottlerGaps(src);
    expect(gaps).toHaveLength(1);
    expect(gaps[0].kind).toBe('time-units');
    if (gaps[0].kind === 'time-units') {
      expect(gaps[0].values).toEqual([
        { option: 'ttl', raw: '60000', seconds: '60' },
        { option: 'ttl', raw: '15 * 60 * 1000', seconds: '900' },
        { option: 'blockDuration', raw: '300000', seconds: '300' },
      ]);
    }
    const { code, warnings } = transformThrottler(src);
    expect(code).toBe(src);
    expect(warnings.some(w => w.includes('milliseconds in NestJS') && w.includes('60000') && w.includes('60 s'))).toBe(true);
    expect(warnings.some(w => w.includes('15 * 60 * 1000') && w.includes('900 s'))).toBe(true);
    expect(warnings.some(w => w.includes('300000') && w.includes('300 s'))).toBe(true);
  });

  test('does not flag another module ttl in the same file or already-migrated Orbit values', () => {
    const mixed = [
      "import { ThrottlerModule } from '@nestjs/throttler';",
      "import { CacheModule } from '@nestjs/cache-manager';",
      'CacheModule.register({ ttl: 60000 });',
      'ThrottlerModule.forRoot([{ name: \'short\', ttl: 1, limit: 3 }]);',
    ].join('\n');
    expect(findThrottlerGaps(mixed)).toHaveLength(0);

    const migrated = [
      "import { ThrottlerModule, ThrottlerMemoryStorage } from '@galaxy-stack/orbit-throttler';",
      'ThrottlerModule.forRoot({ ttl: 60, blockDuration: 300, throttlers: [{ limit: 10, ttl: 60 }] });',
    ].join('\n');
    expect(findThrottlerGaps(migrated)).toHaveLength(0);
  });

  test('warns about NestJS time helpers (millisecond return values, not exported)', () => {
    const src = [
      "import { ThrottlerModule, seconds, minutes } from '@nestjs/throttler';",
      'ThrottlerModule.forRoot({ ttl: seconds(60), limit: 10 });',
    ].join('\n');
    const { warnings } = transformThrottler(src);
    expect(warnings.some(w => w.includes('seconds()') && w.includes('minutes()') && w.includes('milliseconds'))).toBe(true);
  });

  test('warns about generateKey option and Nest-style overrides, not Orbit keyGenerator overrides', () => {
    const optionSrc = [
      "import { ThrottlerModule } from '@nestjs/throttler';",
      'ThrottlerModule.forRoot({ throttlers: [{ limit: 1, ttl: 60 }], generateKey: (ctx, tracker, name) => name });',
    ].join('\n');
    expect(findThrottlerGaps(optionSrc).map(g => g.kind)).toEqual(['key-generation']);
    expect(transformThrottler(optionSrc).warnings.some(w => w.includes('keyGenerator(context, suffix?)'))).toBe(true);

    const nestOverride = [
      "import { ThrottlerGuard } from '@nestjs/throttler';",
      'export class G extends ThrottlerGuard {',
      "  protected generateKey(context: ExecutionContext, suffix: string, name: string): string { return 'x'; }",
      '}',
    ].join('\n');
    const overrideWarnings = transformThrottler(nestOverride).warnings;
    expect(overrideWarnings.some(w => w.includes('generateKey override') && w.includes('keyGenerator'))).toBe(true);

    const orbitOverride = [
      "import { ThrottlerGuard, type ThrottlerContext } from '@galaxy-stack/orbit-throttler';",
      'export class G extends ThrottlerGuard {',
      '  protected generateKey(context: ThrottlerContext, tracker: string, suffix?: string) { return tracker; }',
      '}',
    ].join('\n');
    expect(findThrottlerGaps(orbitOverride)).toHaveLength(0);
  });

  test('warns about setHeaders, ThrottlerStorageService and custom storage shapes', () => {
    const src = [
      "import { ThrottlerModule, ThrottlerStorageService } from '@nestjs/throttler';",
      'ThrottlerModule.forRoot({ throttlers: [{ limit: 1, ttl: 60 }], setHeaders: false, storage: new ThrottlerStorageService() });',
    ].join('\n');
    const kinds = findThrottlerGaps(src).map(g => g.kind);
    expect(kinds).toContain('headers');
    expect(kinds).toContain('storage-service');

    const custom = [
      "import { ThrottlerStorage, ThrottlerModule } from '@nestjs/throttler';",
      'export class CustomStorage implements ThrottlerStorage {',
      '  async increment(key: string, ttl: number, limit: number, blockDuration: number, name: string) { return { totalHits: 1, timeToExpire: 1, isBlocked: false, timeToBlockExpire: 0 }; }',
      '}',
      'ThrottlerModule.forRoot({ throttlers: [], storage: new CustomStorage() });',
    ].join('\n');
    const customWarnings = transformThrottler(custom).warnings;
    expect(customWarnings.some(w => w.includes('Custom throttler storage') && w.includes('expiresAt'))).toBe(true);
    expect(customWarnings.some(w => w.includes('implements ThrottlerStorage'))).toBe(true);
  });

  test('reports NestJS throttler exports that orbit-throttler does not provide', () => {
    const src = [
      "import { ThrottlerModule, InjectThrottlerOptions, throttlerMessage, getStorageToken } from '@nestjs/throttler';",
      'ThrottlerModule.forRoot({ limit: 10, ttl: 1 });',
    ].join('\n');
    const { warnings } = transformThrottler(src);
    expect(warnings.some(w => w.includes('InjectThrottlerOptions') && w.includes('@Inject(THROTTLER_OPTIONS)'))).toBe(true);
    expect(warnings.some(w => w.includes('throttlerMessage') && w.includes('errorMessage'))).toBe(true);
    expect(warnings.some(w => w.includes('getStorageToken') && w.includes('THROTTLER_STORAGE'))).toBe(true);
    // The whole import is rewritten to orbit-throttler and the gaps stay visible.
    const all = transformAll(src);
    expect(all.code).toContain("import { ThrottlerModule, InjectThrottlerOptions, throttlerMessage, getStorageToken } from '@galaxy-stack/orbit-throttler';");
    expect(all.warnings.some(w => w.includes('not provided by @galaxy-stack/orbit-throttler'))).toBe(true);
  });

  test('summarizeThrottlerGaps produces concise analyze lines', () => {
    const src = [
      "import { ThrottlerModule, ThrottlerStorageService } from '@nestjs/throttler';",
      'ThrottlerModule.forRoot({ throttlers: [{ limit: 1, ttl: 60000 }], setHeaders: false, storage: new ThrottlerStorageService() });',
    ].join('\n');
    const lines = summarizeThrottlerGaps(findThrottlerGaps(src));
    expect(lines.some(l => l.includes('Throttler time units') && l.includes('ttl: 60000 → 60 s'))).toBe(true);
    expect(lines.some(l => l.includes('setHeaders'))).toBe(true);
    expect(lines.some(l => l.includes('ThrottlerStorageService'))).toBe(true);
  });

  test('ignores commented-out throttler options and files without throttler usage', () => {
    expect(findThrottlerGaps('const x = 1;')).toHaveLength(0);
    expect(findThrottlerGaps('// TTL is 60000 in the old config\nconst ttl = 5;')).toHaveLength(0);
    expect(
      findThrottlerGaps("import { ThrottlerModule } from '@nestjs/throttler';\n// ThrottlerModule.forRoot({ ttl: 60000 });\nThrottlerModule.forRoot({ ttl: 60, limit: 10 });"),
    ).toHaveLength(0);
  });
});

describe('transformAll', () => {
  test('runs every transformer in one pass', () => {
    const src = [
      `import { Controller, Body } from '@nestjs/common';`,
      `import { NestFactory } from '@nestjs/core';`,
      `const app = await NestFactory.create(AppModule);`,
      `await bcrypt.hash(pw, 12);`,
    ].join('\n');

    const { code, changes, warnings } = transformAll(src);
    expect(code).toContain(`import { Controller } from '@galaxy-stack/orbit-core';`);
    expect(code).toContain(`import { Body } from '@galaxy-stack/orbit-common';`);
    expect(code).toContain('OrbitFactory.create');
    expect(code).toContain('Bun.password.hash(pw)');
    expect(changes.length).toBeGreaterThanOrEqual(3);
    expect(warnings).toEqual([]);
  });

  test('collects warnings from multiple transformers', () => {
    const src = [
      `TypeOrmModule.forFeature([User])`,
      `import { IsEmail } from 'class-validator';`,
    ].join('\n');
    const { warnings } = transformAll(src);
    expect(warnings.length).toBeGreaterThanOrEqual(2);
  });

  test('is idempotent on already-migrated code', () => {
    const src = `import { Controller } from '@galaxy-stack/orbit-common';`;
    const first = transformAll(src);
    const second = transformAll(first.code);
    expect(second.code).toBe(first.code);
    expect(second.changes).toHaveLength(0);
  });
});
