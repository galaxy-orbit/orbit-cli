import { describe, test, expect } from 'bun:test';
import {
  transformImports,
  transformFactoryMethods,
  transformPlatformAdapters,
  transformTypeOrmToDb,
  transformPassportToAuth,
  transformBcryptToBun,
  transformClassValidator,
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
