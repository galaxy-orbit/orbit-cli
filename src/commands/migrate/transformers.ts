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
  'Optional',
  'Scope',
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

  if (/\bsetGlobalPrefix\s*\(/.test(result)) {
    warnings.push(
      "setGlobalPrefix has no Orbit equivalent — mount routes under a controller path instead, e.g. @Controller('api/users'); app.enableVersioning({ prefix }) only affects version segments",
    );
  }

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

export function transformAll(code: string): TransformResult {
  const transformers = [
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
