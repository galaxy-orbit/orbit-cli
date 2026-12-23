export interface TransformResult {
  code: string;
  changes: string[];
  warnings: string[];
}

/**
 * Package-level import rewrites. `@nestjs/common` is handled separately
 * (splitCommonImport) because its symbols live in two Orbit packages.
 * `@nestjs/typeorm` / `mongoose` / `sequelize` are intentionally NOT rewritten:
 * there is no drop-in `TypeOrmModule` export in orbit-database, so rewriting the
 * path would only turn a compile error into a runtime "export not found". They are
 * reported as warnings instead.
 *
 * `@nestjs/cqrs`, `@nestjs/mapped-types` and `@nestjs/swagger` map at package
 * level, but some of their symbols do not exist in Orbit. transformImports warns
 * about those symbols and rewrites the Swagger mapped-type helpers to
 * orbit-mapped-types, so unsupported imports are not silently turned into
 * runtime "export not found" errors.
 */
export const NEST_IMPORT_MAP: Readonly<Record<string, string>> = Object.freeze({
  '@nestjs/core': '@galaxy-stack/orbit-core',
  '@nestjs/config': '@galaxy-stack/orbit-config',
  '@nestjs/graphql': '@galaxy-stack/orbit-graphql',
  '@nestjs/microservices': '@galaxy-stack/orbit-microservices',
  '@nestjs/websockets': '@galaxy-stack/orbit-websockets',
  '@nestjs/schedule': '@galaxy-stack/orbit-schedule',
  '@nestjs/terminus': '@galaxy-stack/orbit-terminus',
  '@nestjs/throttler': '@galaxy-stack/orbit-throttler',
  '@nestjs/jwt': '@galaxy-stack/orbit-auth',
  '@nestjs/passport': '@galaxy-stack/orbit-auth',
  '@nestjs/cache-manager': '@galaxy-stack/orbit-cache',
  '@nestjs/swagger': '@galaxy-stack/orbit-swagger',
  '@nestjs/cqrs': '@galaxy-stack/orbit-cqrs',
  '@nestjs/mapped-types': '@galaxy-stack/orbit-mapped-types',
  '@nestjs/testing': '@galaxy-stack/orbit-testing',
  '@nestjs/platform-express': '@galaxy-stack/orbit-platform-bun',
  '@nestjs/platform-fastify': '@galaxy-stack/orbit-platform-bun',
});

/**
 * Symbols imported from `@nestjs/common` that actually live in
 * `@galaxy-stack/orbit-core` (route/DI/core decorators and API versioning).
 * Everything else from `@nestjs/common` (parameter decorators, enhancers,
 * exceptions, Catch, ...) lives in `@galaxy-stack/orbit-common`.
 */
export const CORE_COMMON_SYMBOLS: ReadonlySet<string> = new Set([
  'Controller',
  'Get',
  'Post',
  'Put',
  'Patch',
  'Delete',
  'Head',
  'Options',
  'All',
  'Module',
  'Global',
  'Injectable',
  'Inject',
  // forwardRef also exists in orbit-common, but constructor circular DI is
  // written as `@Inject(forwardRef(() => X))`; keeping both in orbit-core makes
  // that a single import (matching the docs), and the container's
  // isForwardReference accepts the structural `{ forwardRef }` shape from
  // either package.
  'forwardRef',
  'Optional',
  'Scope',
  // Host routing, middleware interfaces and RequestMethod. All are also
  // exported by orbit-common, but the docs import them from orbit-core (core
  // re-exports them from 0.4.1 onward) — keep them in the same import as
  // Controller/Module. MiddlewareConsumer and NestModule are type-only
  // interfaces in both packages; RequestMethod is a runtime enum.
  'HostParam',
  'RequestMethod',
  'MiddlewareConsumer',
  'NestModule',

  // API versioning (orbit-core 0.3.2+). orbit-common exports Version/VERSION_NEUTRAL
  // too, but VersioningType/VersioningOptions only exist in orbit-core.
  'Version',
  'VERSION_NEUTRAL',
  'VersioningType',
  'VersioningOptions',
]);

const PLATFORM_IMPORTS = new Set(['@nestjs/platform-express', '@nestjs/platform-fastify']);

/** Mapped-type helpers re-exported by NestJS's Swagger package (not by orbit-swagger). */
export const SWAGGER_MAPPED_TYPE_SYMBOLS: ReadonlySet<string> = new Set([
  'PartialType',
  'PickType',
  'OmitType',
  'IntersectionType',
]);

/** Swagger mapped-type helpers with no Orbit equivalent. */
export const SWAGGER_UNSUPPORTED_MAPPED_SYMBOLS: ReadonlySet<string> = new Set([
  'DeepPartialType',
  'DeepPartial',
]);

/**
 * Commonly used `@nestjs/swagger` decorators/helpers that orbit-swagger 0.1.x
 * does not export. Type-only OpenAPI interfaces are not listed: they only exist
 * in the NestJS typings and are not needed at runtime.
 */
export const SWAGGER_UNSUPPORTED_SYMBOLS: Readonly<Record<string, string>> = Object.freeze({
  ApiExtraModels: 'pass { extraModels: [Dto] } as the third argument to SwaggerModule.createDocument(app, config, options)',
  getSchemaPath: 'not exported; write "#/components/schemas/<Name>" refs manually',
  ApiHideProperty: 'not supported; derive a separate response DTO with OmitType() instead',
  ApiConsumes: 'not supported; describe content types in @ApiBody({ description })',
  ApiProduces: 'not supported; SwaggerExplorer emits application/json',
  ApiHeader: "use @ApiParam({ name, in: 'header' })",
  ApiHeaders: "use @ApiParam({ name, in: 'header' }) for each header",
  ApiBasicAuth: "configure DocumentBuilder.addBasicAuth() and reference it with @ApiSecurity('basic')",
  ApiCookieAuth: "configure DocumentBuilder.addApiKey() and reference it with @ApiSecurity(name)",
  ApiOAuth2: "configure DocumentBuilder.addOAuth2() and reference it with @ApiSecurity(name, scopes)",
  ApiDefaultResponse: 'not supported; use @ApiResponse({ status: ..., description })',
  ApiContinueResponse: 'not supported; use @ApiResponse({ status: 103, ... })',
  ApiResponseProperty: 'not supported; use @ApiProperty() / @ApiPropertyOptional()',
  ApiExtension: 'not supported',
  ApiSchema: 'not supported',
  ApiLink: 'not supported',
  ApiCallbacks: 'not supported',
  ApiWebhook: 'not supported',
  generateSchema: 'not exported',
  refs: 'not exported',
});

/** `@nestjs/mapped-types` helpers that depend on class-validator (Orbit has no class-validator). */
export const MAPPED_TYPES_UNSUPPORTED_SYMBOLS: Readonly<Record<string, string>> = Object.freeze({
  applyIsOptionalDecorator: 'Orbit has no class-validator; use PartialType() or @ApiPropertyOptional()',
  applyValidateIfDefinedDecorator: 'Orbit has no class-validator; validate with Zod + orbit-validation',
  inheritValidationMetadata: 'Orbit has no class-validator; validation metadata is not inherited',
});

/**
 * `@nestjs/cqrs` symbols that orbit-cqrs does not export (or exports under a
 * different shape). Mapping the import path without this warning would turn a
 * compile error into a runtime "export not found".
 */
export const CQRS_UNSUPPORTED_SYMBOLS: Readonly<Record<string, string>> = Object.freeze({
  Command: 'implement ICommand on a plain class instead (CommandResult<T> is type-only)',
  Query: 'implement IQuery on a plain class instead (QueryResult<T> is type-only)',
  CommandResult: 'type-only helper; annotate the command handler result explicitly',
  QueryResult: 'type-only helper; annotate the query handler result explicitly',
  IQueryResult: 'type-only marker; annotate the query handler result explicitly',
  CommandHandlerType: 'type-only helper; use ICommandHandler',
  QueryHandlerType: 'type-only helper; use IQueryHandler',
  EventHandlerType: 'type-only helper; use IEventHandler',
  AsyncContext: 'Orbit has no async-context scope; pass data on the command/query/event',
  ASYNC_CONTEXT_ATTRIBUTE: 'Orbit has no async-context scope',
  AbstractConstructor: 'use a constructor type instead (Type / abstract new (...args: any[]) => T)',
  IAggregateRoot: 'use AggregateRoot',
  ICommandBus: 'use CommandBus',
  IQueryBus: 'use QueryBus',
  IEventBus: 'use EventBus',
  ICommandPublisher: 'use CommandBus',
  IQueryPublisher: 'use QueryBus',
  IEventPublisher: 'use EventPublisher',
  IUnhandledExceptionPublisher: 'use UnhandledExceptionBus',
  IMessageSource: 'Orbit has no message-source abstraction',
  EventIdProvider: 'event ids are not configurable in orbit-cqrs',
  EventOperator: 'use an RxJS OperatorFunction from rxjs',
  Publishable: 'use EventPublisher.mergeClassContext(Class)',
  WithAggregateRoot: 'extend AggregateRoot or use EventPublisher.mergeClassContext(Class)',
  InvalidEventsHandlerException: 'Orbit exports InvalidEventHandlerException (singular)',
  UnhandledExceptionInfo: 'UnhandledExceptionBus listeners receive the Error itself',
  CqrsModuleOptionsFactory: 'use CqrsModule.forRootAsync({ inject, useFactory })',
});

/**
 * `@nestjs/cqrs` symbols that orbit-cqrs exports with a different shape. The
 * import is kept, but the migration report flags the shape difference.
 */
export const CQRS_COMPAT_WARNINGS: Readonly<Record<string, string>> = Object.freeze({
  CqrsModuleOptions:
    'orbit-cqrs accepts only { handlers?, sagas?, global? }; commandPublisher/eventPublisher/queryPublisher/unhandledExceptionPublisher/eventIdProvider/rethrowUnhandled/sagaErrorStrategy are not supported',
});

/** Packages whose named imports are inspected symbol-by-symbol before mapping. */
const INSPECTED_IMPORT_PACKAGES = ['@nestjs/cqrs', '@nestjs/mapped-types', '@nestjs/swagger'] as const;
type InspectedImportPackage = (typeof INSPECTED_IMPORT_PACKAGES)[number];

type ImportDecision = { target: string | null; warning?: string };

function planInspectedImport(nestPackage: InspectedImportPackage, name: string): ImportDecision {
  if (nestPackage === '@nestjs/cqrs') {
    const unsupported = CQRS_UNSUPPORTED_SYMBOLS[name];
    if (unsupported !== undefined) {
      return {
        target: null,
        warning: `@nestjs/cqrs: ${name} is not exported by @galaxy-stack/orbit-cqrs — ${unsupported}`,
      };
    }
    const compat = CQRS_COMPAT_WARNINGS[name];
    if (compat !== undefined) {
      return {
        target: '@galaxy-stack/orbit-cqrs',
        warning: `@nestjs/cqrs: ${name} exists in @galaxy-stack/orbit-cqrs with a different shape — ${compat}`,
      };
    }
    return { target: '@galaxy-stack/orbit-cqrs' };
  }

  if (nestPackage === '@nestjs/mapped-types') {
    const unsupported = MAPPED_TYPES_UNSUPPORTED_SYMBOLS[name];
    if (unsupported !== undefined) {
      return {
        target: null,
        warning: `@nestjs/mapped-types: ${name} is not exported by @galaxy-stack/orbit-mapped-types — ${unsupported}`,
      };
    }
    return { target: '@galaxy-stack/orbit-mapped-types' };
  }

  // @nestjs/swagger
  if (SWAGGER_MAPPED_TYPE_SYMBOLS.has(name)) {
    return { target: '@galaxy-stack/orbit-mapped-types' };
  }
  if (SWAGGER_UNSUPPORTED_MAPPED_SYMBOLS.has(name)) {
    return {
      target: null,
      warning: `@nestjs/swagger: ${name} is not exported by @galaxy-stack/orbit-swagger and has no Orbit equivalent — @galaxy-stack/orbit-mapped-types ships PartialType/PickType/OmitType/IntersectionType only`,
    };
  }
  const swaggerUnsupported = SWAGGER_UNSUPPORTED_SYMBOLS[name];
  if (swaggerUnsupported !== undefined) {
    return {
      target: null,
      warning: `@nestjs/swagger: ${name} is not exported by @galaxy-stack/orbit-swagger — ${swaggerUnsupported}`,
    };
  }
  return { target: '@galaxy-stack/orbit-swagger' };
}

/**
 * Rewrite a named import from an inspected package, routing each specifier to
 * the Orbit package that actually exports it and dropping symbols with no
 * Orbit counterpart (each drop produces a warning with guidance).
 */
function rewriteInspectedImport(
  result: string,
  changes: string[],
  warnings: string[],
): string {
  for (const nestPackage of INSPECTED_IMPORT_PACKAGES) {
    const namedImport = new RegExp(
      `import\\s*(type\\s+)?\\{([^}]*)\\}\\s*from\\s*['"]${escapeRegex(nestPackage)}['"];?`,
      'g',
    );
    result = result.replace(namedImport, (_match, typeKeyword: string | undefined, raw: string) => {
      const keyword = typeKeyword ?? '';
      const groups: Array<{ target: string; specifiers: string[] }> = [];
      const dropped: string[] = [];

      for (const specifier of splitSpecifiers(raw)) {
        const name = specifierName(specifier);
        const decision = planInspectedImport(nestPackage, name);
        if (decision.warning !== undefined) warnings.push(decision.warning);
        if (decision.target === null) {
          dropped.push(name);
          continue;
        }
        let group = groups.find(g => g.target === decision.target);
        if (!group) {
          group = { target: decision.target, specifiers: [] };
          groups.push(group);
        }
        group.specifiers.push(specifier);
      }

      const lines: string[] = [];
      for (const group of groups) {
        lines.push(`import ${keyword}{ ${group.specifiers.join(', ')} } from '${group.target}';`);
      }
      // Leave a comment listing every dropped symbol so the now-missing
      // identifiers are easy to trace back to the migration report.
      if (dropped.length > 0) {
        const prefix = groups.length > 0 ? '// Dropped unsupported' : '// Removed unsupported';
        const suffix = groups.length > 0 ? ' (see migration warnings)' : ' — see migration warnings';
        lines.push(`${prefix} ${nestPackage} symbol${dropped.length > 1 ? 's' : ''}: ${dropped.join(', ')}${suffix}`);
      }
      const targets = groups.map(g => g.target);
      if (targets.length > 1) {
        changes.push(`Import: ${nestPackage} → ${targets.join(' + ')} (split)`);
      } else if (targets.length === 1) {
        changes.push(`Import: ${nestPackage} → ${targets[0]}`);
      }
      if (dropped.length > 0) {
        changes.push(
          `Import: dropped unsupported ${nestPackage} symbol${dropped.length > 1 ? 's' : ''} (${dropped.join(', ')})`,
        );
      }
      return lines.join('\n');
    });

    // Namespace imports cannot be inspected per symbol: map the path and warn.
    const namespaceImport = new RegExp(
      `(import\\s+(?:type\\s+)?\\*\\s+as\\s+\\w+\\s+from\\s+['"])${escapeRegex(nestPackage)}(['"])`,
      'g',
    );
    const withNamespaceMapped = result.replace(
      namespaceImport,
      `$1${NEST_IMPORT_MAP[nestPackage]}$2`,
    );
    if (withNamespaceMapped !== result) {
      result = withNamespaceMapped;
      changes.push(`Import: ${nestPackage} → ${NEST_IMPORT_MAP[nestPackage]}`);
      warnings.push(
        `${nestPackage}: namespace import mapped to ${NEST_IMPORT_MAP[nestPackage]}, but not every NestJS symbol exists there — prefer named imports so unsupported symbols are reported`,
      );
    }
  }
  return result;
}

function splitSpecifiers(raw: string): string[] {
  return raw
    .split(',')
    .map(part => part.trim())
    .filter(part => part.length > 0);
}

function specifierName(specifier: string): string {
  return specifier.replace(/^type\s+/, '').split(/\s+as\s+/)[0].trim();
}

export function transformImports(code: string): TransformResult {
  const changes: string[] = [];
  const warnings: string[] = [];
  let result = code;

  // Split `@nestjs/common` imports across orbit-core (route/DI decorators) and
  // orbit-common (parameter/method decorators, exceptions, Catch). Importing
  // Controller/Get/Module from orbit-common throws at runtime because those are
  // only exported by orbit-core.
  const commonImport = /import\s*(type\s+)?\{([^}]*)\}\s*from\s*['"]@nestjs\/common['"];?/g;
  result = result.replace(commonImport, (_match, typeKeyword: string | undefined, raw: string) => {
    const keyword = typeKeyword ?? '';
    const core: string[] = [];
    const common: string[] = [];
    for (const specifier of splitSpecifiers(raw)) {
      if (CORE_COMMON_SYMBOLS.has(specifierName(specifier))) core.push(specifier);
      else common.push(specifier);
    }
    const lines: string[] = [];
    if (core.length > 0) lines.push(`import ${keyword}{ ${core.join(', ')} } from '@galaxy-stack/orbit-core';`);
    if (common.length > 0) lines.push(`import ${keyword}{ ${common.join(', ')} } from '@galaxy-stack/orbit-common';`);
    if (core.length > 0 && common.length > 0) {
      changes.push(`Import: @nestjs/common → @galaxy-stack/orbit-core + @galaxy-stack/orbit-common (split)`);
    } else if (core.length > 0) {
      changes.push(`Import: @nestjs/common → @galaxy-stack/orbit-core`);
    } else {
      changes.push(`Import: @nestjs/common → @galaxy-stack/orbit-common`);
    }
    return lines.join('\n');
  });

  // Packages with partial Orbit equivalents are rewritten symbol by symbol so
  // unsupported imports are reported instead of becoming runtime errors.
  result = rewriteInspectedImport(result, changes, warnings);

  const inspected = new Set<string>(INSPECTED_IMPORT_PACKAGES);
  for (const [from, to] of Object.entries(NEST_IMPORT_MAP)) {
    if (inspected.has(from)) continue;
    const regex = new RegExp(`from\\s+['"]${escapeRegex(from)}['"]`, 'g');
    if (regex.test(result)) {
      result = result.replace(regex, `from '${to}'`);
      changes.push(`Import: ${from} → ${to}`);
      if (PLATFORM_IMPORTS.has(from)) {
        warnings.push('Platform adapter changed. Review Bun.serve() usage.');
      }
    }
  }

  return { code: result, changes, warnings };
}

export function transformFactoryMethods(code: string): TransformResult {
  const changes: string[] = [];
  const warnings: string[] = [];
  let result = code;

  if (/NestFactory\.createMicroservice\b/.test(result)) {
    warnings.push(
      'NestFactory.createMicroservice has no Orbit equivalent — use MicroserviceFactory.create from @galaxy-stack/orbit-microservices (import a transport package before creating the server)',
    );
  }

  if (/NestFactory\.createApplicationContext\b/.test(result)) {
    warnings.push(
      'NestFactory.createApplicationContext has no Orbit equivalent — boot OrbitFactory.create and call app.close()',
    );
  }

  // `app.setGlobalPrefix(prefix, { exclude? })` is supported by Orbit's
  // OrbitApplication (version prefix -> controller path -> method path -> global
  // prefix), so the call is left untouched. Host-based routing, constructor
  // `@Inject(forwardRef(() => X))`, parameter pipe shorthand and throttler
  // options are likewise supported and preserved by the migration.
  if (/NestFactory\.create\b/.test(result)) {
    result = result.replace(/NestFactory\.create(?!Microservice|ApplicationContext)\b/g, 'OrbitFactory.create');
    changes.push('NestFactory → OrbitFactory');
  }

  // OrbitFactory.create is not generic: drop NestFactory's <NestExpressApplication> style type argument.
  if (/OrbitFactory\.create<[^>]+>\(/.test(result)) {
    result = result.replace(/OrbitFactory\.create<[^>]+>\(/g, 'OrbitFactory.create(');
    changes.push('Removed type argument from OrbitFactory.create');
  }

  // Rename the imported symbol too, otherwise the file calls OrbitFactory.create without importing it.
  const usesOrbitFactory = /\bOrbitFactory\.create\b/.test(result);
  const stillUsesNestFactory = /\bNestFactory\s*\./.test(result.replace(/^\s*import\s[^;]+;?\s*$/gm, ''));
  if (usesOrbitFactory) {
    const renamed = result.replace(
      /(import\s*(?:type\s*)?\{[^}]*?)\bNestFactory\b([^}]*\}\s*from\s*['"](?:@galaxy-stack\/orbit-core|@nestjs\/core)['"])/,
      '$1OrbitFactory$2',
    );
    if (renamed !== result) {
      result = renamed;
      changes.push('Import: NestFactory → OrbitFactory');
    }
  }
  if (stillUsesNestFactory) {
    warnings.push(
      'NestFactory is not exported by @galaxy-stack/orbit-core — replace the remaining NestFactory usage (see warnings above) and fix its import',
    );
  }

  return { code: result, changes, warnings };
}

export function transformPlatformAdapters(code: string): TransformResult {
  const changes: string[] = [];
  const warnings: string[] = [];
  let result = code;

  const platformPatterns = [
    { pattern: /NestExpressApplication/g, replacement: 'OrbitApplication' },
    { pattern: /NestFastifyApplication/g, replacement: 'OrbitApplication' },
    { pattern: /FastifyAdapter/g, replacement: '' },
    { pattern: /ExpressAdapter/g, replacement: '' },
  ];

  for (const { pattern, replacement } of platformPatterns) {
    if (pattern.test(result)) {
      pattern.lastIndex = 0;
      if (replacement) {
        result = result.replace(pattern, replacement);
        changes.push(`Platform type updated`);
      } else {
        warnings.push('Platform adapter usage detected - manual review needed');
      }
    }
  }

  return { code: result, changes, warnings };
}

export function transformTypeOrmToDb(code: string): TransformResult {
  const changes: string[] = [];
  const warnings: string[] = [];
  let result = code;

  if (result.includes('TypeOrmModule')) {
    warnings.push('TypeORM detected - consider migrating to @galaxy-stack/orbit-database (Drizzle)');
  }

  if (result.includes('MongooseModule')) {
    warnings.push('Mongoose detected - migrate to @galaxy-stack/orbit-database (Drizzle); there is no MongooseModule export');
  }

  if (result.includes('@InjectRepository')) {
    warnings.push(
      '@InjectRepository usage - @galaxy-stack/orbit-database 0.1.13+ supports @InjectRepository(Entity) as a constructor-parameter decorator: import { InjectRepository, Repository } from \'@galaxy-stack/orbit-database\' and register the entity with DatabaseModule.forFeature([Entity], tableMap), which provides REPOSITORY_<Entity> (the same token getRepositoryToken(Entity) returns). Property-decorated @InjectRepository records metadata only and does not inject - use @Inject(getRepositoryToken(Entity)). Manual alternative: @Inject(DATA_SOURCE) + dataSource.registerTable(Entity, drizzleTable), then dataSource.getRepository(Entity).'
    );
  }

  if (result.includes('getRepository')) {
    warnings.push(
      'getRepository usage - prefer @InjectRepository(Entity) constructor DI (orbit-database 0.1.13+) with DatabaseModule.forFeature([Entity], tableMap); or inject @Inject(DATA_SOURCE), register the Drizzle table with dataSource.registerTable(Entity, drizzleTable) and call BunDataSource.getRepository(entity). DrizzleRepository from @galaxy-stack/orbit-database is the underlying repository class.'
    );
  }

  return { code: result, changes, warnings };
}

export function transformPassportToAuth(code: string): TransformResult {
  const changes: string[] = [];
  const warnings: string[] = [];
  let result = code;

  if (result.includes('PassportStrategy')) {
    warnings.push('PassportStrategy detected - use @galaxy-stack/orbit-auth guards instead');
  }

  if (/AuthGuard\(['"][^'"]+['"]\)/.test(result)) {
    // @galaxy-stack/orbit-auth@0.1.11 registers a ready-to-use JwtAuthGuard in DI
    // (it reads the Authorization: Bearer header, sets request.user and enforces
    // @Public()/@Roles()). Rejections are HttpExceptions, so the core pipeline
    // answers 401/403 without a filter. Other Passport strategies still need a
    // custom guard.
    const strategies = new Set<string>();
    result = result.replace(/AuthGuard\(['"]([^'"]+)['"]\)/g, (_match, strategy: string) => {
      strategies.add(strategy);
      return strategy === 'jwt' ? 'JwtAuthGuard' : 'AuthGuard';
    });
    if (strategies.has('jwt')) {
      changes.push('AuthGuard(\'jwt\') → JwtAuthGuard from @galaxy-stack/orbit-auth');
      warnings.push(
        'Configure AuthModule.forRoot({ jwt: { secret } }) and @UseGuards(JwtAuthGuard) from @galaxy-stack/orbit-auth; UnauthorizedException/ForbiddenException map to 401/403 automatically',
      );
      // Make sure the orbit-auth import exposes JwtAuthGuard.
      const authImport = /import\s*\{([^}]*)\}\s*from\s*['"]@galaxy-stack\/orbit-auth['"];?/;
      const match = result.match(authImport);
      if (match) {
        const specs = splitSpecifiers(match[1]);
        const remainingAuthGuard = /\bAuthGuard\b/.test(
          result.replace(/^\s*import\s[^;]+;?\s*$/gm, '').replace(/\bJwtAuthGuard\b/g, ''),
        );
        const next = specs
          .filter(s => !(s === 'AuthGuard' && !remainingAuthGuard))
          .concat(specs.includes('JwtAuthGuard') ? [] : ['JwtAuthGuard']);
        if (next.length !== specs.length || !specs.includes('JwtAuthGuard')) {
          result = result.replace(authImport, (full, _raw: string) => {
            if (full.includes(' as ')) return full; // aliased imports need manual review
            return `import { ${next.join(', ')} } from '@galaxy-stack/orbit-auth';`;
          });
          if (specs.includes('AuthGuard') && !remainingAuthGuard) {
            changes.push('Import: AuthGuard → JwtAuthGuard from @galaxy-stack/orbit-auth');
          } else if (!specs.includes('JwtAuthGuard')) {
            changes.push('Import: added JwtAuthGuard from @galaxy-stack/orbit-auth');
          }
        }
      }
    }
    const manual = [...strategies].filter(s => s !== 'jwt');
    if (manual.length > 0) {
      warnings.push(
        `Passport strategies (${manual.join(', ')}) need a custom guard — @galaxy-stack/orbit-auth only ships the JWT guard (JwtAuthGuard)`,
      );
    }
  }

  return { code: result, changes, warnings };
}

export function transformBcryptToBun(code: string): TransformResult {
  const changes: string[] = [];
  const warnings: string[] = [];
  let result = code;

  if (result.includes('bcrypt')) {
    const bcryptPatterns = [
      { pattern: /await\s+bcrypt\.hash\(([^,]+),\s*\d+\)/g, replacement: 'await Bun.password.hash($1)' },
      { pattern: /await\s+bcrypt\.compare\(([^,]+),\s*([^)]+)\)/g, replacement: 'await Bun.password.verify($1, $2)' },
    ];

    for (const { pattern, replacement } of bcryptPatterns) {
      if (pattern.test(result)) {
        result = result.replace(pattern, replacement);
        changes.push('bcrypt → Bun.password');
      }
    }

    // Comment out every import shape (namespace, default, named) so the removed
    // package is not referenced by an unresolved import.
    const importPattern = /^\s*import\s+(?:[^'"]+\s+from\s+)?['"]bcrypt['"];?\s*$/gm;
    if (importPattern.test(result)) {
      result = result.replace(importPattern, '// Removed bcrypt import - using Bun.password');
    }

    const withoutComments = result.replace(/\/\/.*$/gm, '');
    if (/\bbcrypt\b/.test(withoutComments)) {
      warnings.push('Remaining bcrypt usage needs manual migration to Bun.password (hash/verify are async)');
    }
  }

  return { code: result, changes, warnings };
}

export function transformClassValidator(code: string): TransformResult {
  const changes: string[] = [];
  const warnings: string[] = [];
  let result = code;

  if (result.includes('class-validator') || result.includes('class-transformer')) {
    warnings.push('class-validator detected - consider using Zod with @galaxy-stack/orbit-validation');
  }

  return { code: result, changes, warnings };
}

/**
 * Throttler configuration that changes meaning between NestJS and Orbit.
 * The migration preserves the code (there is no safe automatic rewrite), so
 * every gap reported here still needs a manual edit.
 */
export type ThrottlerGap =
  | {
      kind: 'time-units';
      values: Array<{ option: 'ttl' | 'blockDuration'; raw: string; seconds: string }>;
    }
  | { kind: 'time-helpers'; helpers: string[] }
  | { kind: 'key-generation'; source: string }
  | { kind: 'headers' }
  | { kind: 'storage-service' }
  | { kind: 'custom-storage'; reasons: string[] }
  | { kind: 'missing-symbols'; symbols: Array<{ name: string; hint: string }> };

const THROTTLER_TIME_HELPERS = ['seconds', 'minutes', 'hours', 'days', 'weeks'] as const;

/**
 * NestJS `@nestjs/throttler` exports that orbit-throttler does not provide.
 * They are reported (not silently left to fail at runtime); replacements are
 * manual because several are decorators/tokens whose shape changed.
 */
export const THROTTLER_UNSUPPORTED_SYMBOLS: Readonly<Record<string, string>> = Object.freeze({
  InjectThrottlerOptions: 'use @Inject(THROTTLER_OPTIONS) from @galaxy-stack/orbit-throttler',
  InjectThrottlerStorage: 'use @Inject(THROTTLER_STORAGE) from @galaxy-stack/orbit-throttler',
  throttlerMessage: "use a string message (the default is 'Too Many Requests') or the errorMessage option",
  getOptionsToken: 'Orbit uses the fixed THROTTLER_OPTIONS symbol (there is no per-module token factory)',
  getStorageToken: 'Orbit uses the fixed THROTTLER_STORAGE symbol (there is no per-module token factory)',
  DEFAULT_SWEEP_INTERVAL:
    'not exported; new ThrottlerMemoryStorage(cleanupIntervalMs) takes the sweep interval (default 60000 ms)',
  ThrottlerGetTrackerFunction: 'use the ThrottlerGetTracker type',
  ThrottlerGenerateKeyFunction: 'use the ThrottlerKeyGenerator type',
  ThrottlerSkipIfFunction: 'use the ThrottlerSkipIf type',
  Resolvable: 'use ThrottlerResolvable<T>',
});

/**
 * Remove comments only. Import paths survive so package detection and symbol
 * extraction work; option scanning uses the string-stripped variant below.
 */
function stripCommentsForThrottlerDetection(code: string): string {
  return code
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1');
}

/**
 * Remove comments and simple string literals so commented-out options and
 * message strings are not reported as configuration.
 */
function stripForThrottlerDetection(code: string): string {
  return stripCommentsForThrottlerDetection(code)
    .replace(/'(?:[^'\\\n]|\\.)*'/g, "''")
    .replace(/"(?:[^"\\\n]|\\.)*"/g, '""');
}

function importedNamesFrom(code: string, packageName: string): string[] {
  const names: string[] = [];
  const importRe = new RegExp(
    `import\\s*(?:type\\s+)?\\{([^}]*)\\}\\s*from\\s*['"]${escapeRegex(packageName)}['"]`,
    'g',
  );
  for (const match of code.matchAll(importRe)) {
    for (const specifier of splitSpecifiers(match[1])) {
      names.push(specifierName(specifier));
    }
  }
  return names;
}

function looksLikeNestMilliseconds(value: number, nestImport: boolean): boolean {
  if (!Number.isFinite(value) || value < 1000) return false;
  // In a NestJS-origin file every value >= 1000 is almost certainly ms.
  if (nestImport) return true;
  // Already-migrated files (orbit-throttler import): only keep warning for
  // values that strongly look like ms (e.g. 60000, 300000), so legitimate
  // Orbit values such as 3600 s (1 hour) are not flagged on a re-run.
  return value >= 60000 && value % 1000 === 0;
}

function formatSeconds(value: number): string {
  const seconds = value / 1000;
  return Number.isInteger(seconds) ? String(seconds) : String(Number(seconds.toFixed(3)));
}

/** Return the text between a balanced pair of brackets starting at `openIndex`. */
function balancedSlice(source: string, openIndex: number): string {
  const open = source[openIndex];
  const close = open === '(' ? ')' : open === '[' ? ']' : '}';
  let depth = 0;
  for (let i = openIndex; i < source.length; i++) {
    if (source[i] === open) depth++;
    else if (source[i] === close) {
      depth--;
      if (depth === 0) return source.slice(openIndex, i + 1);
    }
  }
  return source.slice(openIndex);
}

/**
 * Extract only the throttler-owned option regions of a file so a shared
 * `ttl` option from another module (e.g. CacheModule) in the same file is not
 * misreported as a throttler time unit:
 * - `ThrottlerModule.forRoot(...)` / `ThrottlerModule.forRootAsync(...)`
 * - `@Throttle(...)`
 * - `throttlers: [...]`
 * Falls back to the whole (string-stripped) source when options live in a
 * separate constant.
 */
function throttlerOptionRegions(cleaned: string): string[] {
  const regions: string[] = [];
  const markers = [/ThrottlerModule\.forRoot\s*\(/g, /ThrottlerModule\.forRootAsync\s*\(/g, /@Throttle\s*\(/g, /\bthrottlers\s*:\s*\[/g];
  for (const marker of markers) {
    for (const match of cleaned.matchAll(marker)) {
      const text = match[0];
      const last = text[text.length - 1];
      const openIndex = (match.index ?? 0) + text.length - 1;
      if (last !== '(' && last !== '[') continue;
      regions.push(balancedSlice(cleaned, openIndex));
    }
  }
  return regions.length > 0 ? regions : [cleaned];
}

/**
 * Detect genuine NestJS -> Orbit throttler semantic gaps in one file.
 * Supported features (array form, blockDuration, ipv6SubnetPrefix,
 * forRootAsync, named tiers, function values, getTracker/skipIf/ignoreUserAgents)
 * produce no gaps.
 */
export function findThrottlerGaps(code: string): ThrottlerGap[] {
  // Imports are read from the comment-free source (string literals intact);
  // option values and storage usage from the string-stripped source.
  const withoutComments = stripCommentsForThrottlerDetection(code);
  const cleaned = stripForThrottlerDetection(code);
  const nestImport = /from\s+['"]@nestjs\/throttler['"]/.test(withoutComments);
  const orbitImport = /from\s+['"]@galaxy-stack\/orbit-throttler['"]/.test(withoutComments);
  const usesThrottler =
    nestImport ||
    orbitImport ||
    /\b(?:ThrottlerModule|ThrottlerGuard|ThrottlerException|ThrottlerMemoryStorage|ThrottlerRedisStorage|ThrottlerStorageService|ThrottlerStorage)\b/.test(cleaned) ||
    /\b(?:Throttle|SkipThrottle)\s*\(/.test(cleaned) ||
    /\bthrottlers\s*:/.test(cleaned);
  if (!usesThrottler) return [];

  const gaps: ThrottlerGap[] = [];

  // 1. Time units: NestJS uses milliseconds, Orbit uses seconds. Handle plain
  // numbers ("ttl: 60000") and arithmetic chains ("ttl: 60 * 1000", "15 * 60 * 1000").
  const values: Array<{ option: 'ttl' | 'blockDuration'; raw: string; seconds: string }> = [];
  const numericOptionRe =
    /\b(ttl|blockDuration)\s*:\s*(?:(\d[\d_]*(?:\.\d+)?(?:\s*\*\s*\d[\d_]*(?:\.\d+)?)+)|(\d[\d_]*(?:\.\d+)?))\b/g;
  for (const region of throttlerOptionRegions(cleaned)) {
    for (const match of region.matchAll(numericOptionRe)) {
      const option = match[1] as 'ttl' | 'blockDuration';
      const expression = match[2];
      const raw = expression !== undefined ? expression.replace(/\s+/g, ' ').trim() : match[3];
      const value =
        expression !== undefined
          ? expression
              .split('*')
              .map(part => Number(part.trim().replace(/_/g, '')))
              .reduce((product, n) => product * n, 1)
          : Number(raw.replace(/_/g, ''));
      if (!looksLikeNestMilliseconds(value, nestImport)) continue;
      const entry = { option, raw, seconds: formatSeconds(value) };
      if (!values.some(v => v.option === entry.option && v.raw === entry.raw)) values.push(entry);
    }
  }
  if (values.length > 0) gaps.push({ kind: 'time-units', values });

  // 2. NestJS time helpers (seconds/minutes/...) return milliseconds and are not exported by Orbit.
  const throttlerImports = [
    ...importedNamesFrom(withoutComments, '@nestjs/throttler'),
    ...importedNamesFrom(withoutComments, '@galaxy-stack/orbit-throttler'),
  ];
  const helpers = [...new Set(throttlerImports.filter(name => (THROTTLER_TIME_HELPERS as readonly string[]).includes(name)))];
  if (helpers.length > 0) gaps.push({ kind: 'time-helpers', helpers });

  // 2b. Other NestJS throttler exports that orbit-throttler does not provide.
  const unsupportedSymbols: Array<{ name: string; hint: string }> = [];
  for (const name of [...new Set(throttlerImports)]) {
    const hint = THROTTLER_UNSUPPORTED_SYMBOLS[name];
    if (hint !== undefined) unsupportedSymbols.push({ name, hint });
  }
  if (unsupportedSymbols.length > 0) gaps.push({ kind: 'missing-symbols', symbols: unsupportedSymbols });

  // 3. Key generation: NestJS generateKey option / guard override -> keyGenerator(context, suffix?).
  const keySources: string[] = [];
  if (/\bgenerateKey\s*:/.test(cleaned)) keySources.push('generateKey option');
  const overrideMatch =
    /(?:protected\s+|public\s+|private\s+)?(?:async\s+)?generateKey\s*\(([^)]*)\)\s*(?::\s*[^{;=]+)?\{/.exec(cleaned);
  if (overrideMatch) {
    const params = overrideMatch[1]
      .split(',')
      .map(param => param.trim().replace(/^\.\.\./, '').split(/[?:=]/)[0].trim())
      .filter(Boolean);
    const second = params[1] ?? '';
    const third = params[2] ?? '';
    // NestJS signature is generateKey(context, suffix, name); Orbit's protected
    // helper is generateKey(context, tracker, suffix?). Use parameter names and
    // arity to avoid flagging an already-adapted Orbit override.
    const thirdIsName = /^name\b/.test(third);
    const thirdIsRequired = third !== '' && !third.includes('?') && !third.includes('=');
    const nestStyleOverride =
      second === 'suffix' ||
      thirdIsName ||
      (nestImport && (second === '' || thirdIsRequired || !/tracker|throttler|counter/i.test(second)));
    if (nestStyleOverride) keySources.push('generateKey override');
  }
  if (keySources.length > 0) gaps.push({ kind: 'key-generation', source: keySources.join(' + ') });

  // 4. Header customization: NestJS setHeaders option/callback is not supported.
  if (/\bsetHeaders\b/.test(cleaned)) gaps.push({ kind: 'headers' });

  // 5. Storage classes.
  if (/\bThrottlerStorageService\b/.test(cleaned)) gaps.push({ kind: 'storage-service' });

  const storageReasons: string[] = [];
  // A custom storage in a file that already uses the Orbit record shape
  // (expiresAt) is assumed migrated; don't keep flagging it on re-runs.
  const orbitStorageShape = (orbitImport || !nestImport) && /\bexpiresAt\b/.test(cleaned);
  if (!orbitStorageShape && /\bimplements\s+ThrottlerStorage\b/.test(cleaned)) {
    storageReasons.push('implements ThrottlerStorage');
  }
  const storageOptionRe = /\bstorage\s*:\s*(?:new\s+)?([A-Za-z_$][\w$]*)/g;
  for (const match of cleaned.matchAll(storageOptionRe)) {
    const target = match[1];
    if (['ThrottlerMemoryStorage', 'ThrottlerRedisStorage', 'ThrottlerStorageService', 'this', 'null', 'undefined'].includes(target)) {
      continue;
    }
    const reason = `storage: ${target}`;
    if (!storageReasons.includes(reason)) storageReasons.push(reason);
  }
  if (!orbitStorageShape && storageReasons.length > 0) {
    gaps.push({ kind: 'custom-storage', reasons: storageReasons });
  }

  return gaps;
}

/** Format one throttler gap as a full migration warning (used by `migrate`). */
export function formatThrottlerGapWarning(gap: ThrottlerGap): string {
  switch (gap.kind) {
    case 'time-units': {
      const list = gap.values.map(v => `${v.option}: ${v.raw} (→ ${v.seconds} s)`).join(', ');
      return `Throttler time units: ttl/blockDuration are milliseconds in NestJS but SECONDS in Orbit — convert ${list} (or use the object form with Orbit units).`;
    }
    case 'time-helpers':
      return `Throttler time helpers: ${gap.helpers.map(h => `${h}()`).join('/')} ${gap.helpers.length === 1 ? 'returns' : 'return'} milliseconds and ${gap.helpers.length === 1 ? 'is' : 'are'} not exported by @galaxy-stack/orbit-throttler — Orbit uses seconds directly (e.g. replace seconds(60) with 60 and drop the helper import).`;
    case 'key-generation':
      return `Throttler key generation: NestJS ${gap.source} has no direct equivalent — use the keyGenerator(context, suffix?) option (module / tier / @Throttle); suffix is undefined for the default tier, otherwise the tier name. The protected generateKey(context, tracker, suffix?) method still exists for subclasses, but Orbit keys are readable (Class-handler-tracker[-tier]) and no longer sha256-hashed, so existing buckets do not carry over.`;
    case 'headers':
      return `Throttler setHeaders is not supported in Orbit — the guard always writes X-RateLimit-Limit/Remaining/Reset (tier-suffixed for named tiers) and Retry-After headers; remove setHeaders and use middleware/interceptor if you need different headers.`;
    case 'storage-service':
      return `ThrottlerStorageService is not exported by @galaxy-stack/orbit-throttler — use ThrottlerMemoryStorage (the default) or ThrottlerRedisStorage and update the import/provider. Custom storages implement increment(key, ttl, limit?, blockDuration?, throttlerName?), get(key), reset(key) returning { totalHits, expiresAt, isBlocked, timeToExpire, timeToBlockExpire? }.`;
    case 'custom-storage':
      return `Custom throttler storage (${gap.reasons.join(', ')}) must follow Orbit's storage contract: increment(key, ttl, limit?, blockDuration?, throttlerName?), get(key), reset(key) returning { totalHits, expiresAt, isBlocked, timeToExpire, timeToBlockExpire? } — NestJS's record has no expiresAt and its increment requires all five arguments. Use ThrottlerMemoryStorage (default) or ThrottlerRedisStorage when possible.`;
    case 'missing-symbols':
      return `@nestjs/throttler exports not provided by @galaxy-stack/orbit-throttler: ${gap.symbols
        .map(s => `${s.name} — ${s.hint}`)
        .join('; ')}`;
  }
}

/**
 * Report NestJS throttler semantic gaps without rewriting the code. Supported
 * features (array-form module options, blockDuration, ipv6SubnetPrefix,
 * forRootAsync, named tiers, function-valued limits/ttls, keyGenerator,
 * getTracker, skipIf, ignoreUserAgents) produce no warnings.
 */
export function transformThrottler(code: string): TransformResult {
  return {
    code,
    changes: [],
    warnings: findThrottlerGaps(code).map(formatThrottlerGapWarning),
  };
}


/**
 * Compact one-line summary of throttler gaps for `orbit migrate analyze`.
 * Keeps the analyze output scannable while still naming every gap.
 */
export function summarizeThrottlerGaps(gaps: ThrottlerGap[]): string[] {
  return gaps.map(gap => {
    switch (gap.kind) {
      case 'time-units':
        return `Throttler time units - NestJS ttl/blockDuration are milliseconds, Orbit uses seconds (${gap.values
          .map(v => `${v.option}: ${v.raw} → ${v.seconds} s`)
          .join(', ')})`;
      case 'time-helpers':
        return `Throttler time helpers (${gap.helpers.join(', ')}) return milliseconds and are not exported by orbit-throttler - use seconds directly`;
      case 'key-generation':
        return `Throttler ${gap.source} - use keyGenerator(context, suffix?) instead (Orbit keys are readable, no sha256)`;
      case 'headers':
        return 'Throttler setHeaders is not supported - Orbit always writes X-RateLimit-* and Retry-After headers';
      case 'storage-service':
        return 'ThrottlerStorageService is not exported by orbit-throttler - use ThrottlerMemoryStorage / ThrottlerRedisStorage';
      case 'custom-storage':
        return `Custom throttler storage (${gap.reasons.join(', ')}) - Orbit storages need increment/get/reset returning { totalHits, expiresAt, isBlocked, timeToExpire }`;
      case 'missing-symbols':
        return `@nestjs/throttler symbols not exported by orbit-throttler - ${gap.symbols
          .map(s => `${s.name}: ${s.hint}`)
          .join('; ')}`;
    }
  });
}

export function transformAll(code: string): TransformResult {
  const transformers = [
    // Runs first so it can still see the original `@nestjs/throttler` import.
    transformThrottler,
    transformImports,
    transformFactoryMethods,
    transformPlatformAdapters,
    transformTypeOrmToDb,
    transformPassportToAuth,
    transformBcryptToBun,
    transformClassValidator,
  ];

  let result = code;
  const allChanges: string[] = [];
  const allWarnings: string[] = [];

  for (const transformer of transformers) {
    const { code: newCode, changes, warnings } = transformer(result);
    result = newCode;
    allChanges.push(...changes);
    allWarnings.push(...warnings);
  }

  return {
    code: result,
    changes: allChanges,
    warnings: allWarnings,
  };
}

function escapeRegex(string: string): string {
  return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
