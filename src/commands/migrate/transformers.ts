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
  '@nestjs/testing': '@galaxy-stack/orbit-testing',
  '@nestjs/platform-express': '@galaxy-stack/orbit-platform-bun',
  '@nestjs/platform-fastify': '@galaxy-stack/orbit-platform-bun',
});

/**
 * Symbols imported from `@nestjs/common` that actually live in
 * `@galaxy-stack/orbit-core` (route/DI/core decorators). Everything else from
 * `@nestjs/common` (parameter decorators, enhancers, exceptions, Catch, ...)
 * lives in `@galaxy-stack/orbit-common`.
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
]);

const PLATFORM_IMPORTS = new Set(['@nestjs/platform-express', '@nestjs/platform-fastify']);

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

  for (const [from, to] of Object.entries(NEST_IMPORT_MAP)) {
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
    warnings.push('@InjectRepository usage - Orbit has no InjectDatabase decorator: inject @Inject(DATA_SOURCE) from @galaxy-stack/orbit-database and use DrizzleRepository (or a repository provider over DATA_SOURCE); @InjectRepository metadata is ignored by the container');
  }

  if (result.includes('getRepository')) {
    warnings.push('getRepository usage - use BunDataSource.getRepository(entity) with a registered Drizzle table, or extend DrizzleRepository from @galaxy-stack/orbit-database');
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
