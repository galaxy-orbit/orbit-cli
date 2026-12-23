# @galaxy-stack/orbit-cli

[![npm version](https://img.shields.io/npm/v/@galaxy-stack/orbit-cli.svg)](https://www.npmjs.com/package/@galaxy-stack/orbit-cli)
[![docs](https://img.shields.io/badge/docs-galaxy--orbit--framework.vercel.app-blue)](https://galaxy-orbit-framework.vercel.app)

Part of the [Orbit framework](https://github.com/galaxy-orbit/orbit) — a NestJS-style backend framework for [Bun](https://bun.sh).

`orbit-cli` is a **Bun-only** CLI: it uses `Bun.spawn`, `Bun.Transpiler` and `fs/promises.exists`. Node is not supported as the CLI runtime.

## Installation

```bash
# project-local
bun add -d @galaxy-stack/orbit-cli

# or global
bun add -g @galaxy-stack/orbit-cli
```

Run it with `bunx @galaxy-stack/orbit-cli <command>`, `./node_modules/.bin/orbit <command>` (after a local install), or the globally installed `orbit` binary. (Use the scoped package with `bunx`; a bare `bunx orbit` resolves an unrelated npm package.) The published binary is `./dist/index.js` with a `#!/usr/bin/env bun` shebang — Node is not a supported runtime for the CLI itself.

## Commands

### `orbit new <name>`

Create a project. Templates: `api` (default), `graphql`, `microservice`.

```bash
orbit new my-app
orbit new my-app --template api
orbit new my-app --template graphql
orbit new my-app --template microservice
orbit new my-app --directory ./apps/orders --skip-install
orbit n my-app -t graphql
```

Options:

| Option | Description |
|---|---|
| `-d, --directory <directory>` | Destination directory (defaults to `<name>`) |
| — | `<name>` must be a valid lowercase npm package name (`[a-z0-9][a-z0-9._-]*`); otherwise the command exits 1 before writing anything. An existing target directory is never overwritten. |
| `-t, --template <template>` | `api` \| `graphql` \| `microservice` (default `api`). Anything else exits non-zero before writing files. |
| `--skip-install` | Do not run `bun install` after scaffolding |

What each template writes:

- **api** — `src/main.ts`, `app.module.ts`, `app.controller.ts`, `app.service.ts`; `GET /` returns a JSON greeting.
- **graphql** — `src/main.ts`, `app.module.ts`, `app.resolver.ts`. `GraphQLModule.forRoot({ path: '/graphql', playground, introspection, security: { maxDepth: 10, maxComplexity: 1000, maxAliases: 30 }, resolvers: [AppResolver] })` builds the schema; `main.ts` resolves `GraphQLHandler` from the container and forwards `/graphql` requests to it (the module does not mount HTTP itself). Playground and introspection are disabled when `NODE_ENV=production`.
- **microservice** — `src/main.ts`, `app.module.ts`, `app.handler.ts`, `app.service.ts`. Imports `@galaxy-stack/orbit-microservices-tcp` for transport registration, creates the TCP server with `MicroserviceFactory.create({ transport: Transport.TCP, options })`, and attaches `AppHandler` handlers. `@MessagePattern` / `@EventPattern` are the decorators.

Dependency ranges in the generated `package.json` are resolved from the registry at scaffold time (with pinned offline fallbacks `@galaxy-stack/orbit-core ^0.4.1`, `@galaxy-stack/orbit-common ^0.3.0`, and for the templates `@galaxy-stack/orbit-graphql ^0.1.18`, `@galaxy-stack/orbit-microservices ^0.1.12` and `@galaxy-stack/orbit-microservices-tcp ^0.1.11`, plus `graphql ^16.9.0`) so a scaffold never points at a stale literal. The generated `src/main.ts` includes commented `app.setGlobalPrefix(...)` hints (with and without `{ exclude }`, orbit-core 0.4.1+) and a commented `app.enableVersioning()` hint (API versioning is opt-in, orbit-core 0.3.2+); the generated `README.md` has a `Global Prefix` section and an `API Versioning` section showing `@Controller({ version: '1' })`, `@Version('1')` and `VersioningType`.

### `orbit generate <schematic> <name>` (`g`)

```bash
orbit g co user            # controller
orbit g s user             # service
orbit g mo user            # module
orbit g gu auth            # guard
orbit g pi validation      # pipe
orbit g in logging         # interceptor
orbit g mi cors            # middleware
orbit g f http-exception   # filter
orbit g res user           # REST resource: controller + service + module + dto
orbit g resolver user      # GraphQL resolver
orbit g graphql-resource user   # resolver + service + entity + input + module
orbit g handler user       # microservice handler
orbit g microservice-resource user  # handler + service + module + client
```

Aliases: `co`, `s`, `mo`, `gu`, `pi`, `in`, `mi`, `f`, `res`, `r`, `gql`, `h`, `ms`.

Options:

| Option | Description |
|---|---|
| `-p, --path <path>` | Target directory (default `src`) |
| `--flat` | Put files directly in `--path` instead of `<path>/<name>/` |
| `--no-spec` | Skip the generated `.spec.ts` |
| `-d, --dry-run` | Print planned files and module edits without writing |
| — | `--flat` applies to every schematic including multi-file resources; existing files are always skipped, never overwritten. |
| `--skip-import` | Do not edit the nearest module file |
| `-m, --module <module>` | Module file to update |

The generator auto-imports the new class into the nearest `*.module.ts` for `controller`, `service`, `module`, `guard`, `pipe`, `interceptor`, `middleware` and `filter`; if the module does not declare the target array yet (for example the `orbit new` `AppModule`, which only has `controllers` and `providers`), the array is added to `@Module({...})`. Resolvers are not auto-imported into modules (`GraphQLModule.forRoot({ resolvers: [...] })` lists them and registers them as DI providers, so constructor injection works) and handlers are attached to a microservice server with `bindHandlers`. `resolver` also emits the `<name>.service.ts`, `<name>.entity.ts` and `<name>.input.ts` files it imports (using the exported `ID` scalar and bare `@InputType()`, which keeps the class name as the GraphQL type). Generated code uses the published package split: route decorators and pipes from `@galaxy-stack/orbit-core`, parameter/method decorators and `Catch` from `@galaxy-stack/orbit-common`, GraphQL decorators from `@galaxy-stack/orbit-graphql`, and microservice decorators from `@galaxy-stack/orbit-microservices`. The `filter` template is a `@Catch()` catch-all that checks `instanceof HttpException` and returns `undefined` for anything else: orbit-core 0.3.0 matches `@Catch(T)` via `instanceof` (empty `@Catch()` = catch-all, non-matching filters skipped), while 0.2.4 and earlier ignored `@Catch` metadata and ran every attached filter for every exception — the catch-all + `instanceof` + `undefined` fallthrough shape works on both. Generated `.spec.ts` files construct controllers with a stub service.

### `orbit dev` (`d`)

```bash
orbit dev
orbit dev --port 3000
orbit dev --entry src/main.ts
orbit dev --transpile     # transpile once with Bun.Transpiler and report timing
```

Runs `bun run --watch <entry>` with inherited stdio; `--port` sets `process.env.PORT`. There is no `dev --watch` flag — watch mode is the default.

### `orbit build` (`b`)

```bash
orbit build
orbit build --minify
orbit build --entry src/main.ts --outdir dist
```

Runs `bun build <entry> --outdir <outdir> --target bun` (`--minify` adds `--minify`). The target is fixed to Bun.

### `orbit test` (`t`)

```bash
orbit test
orbit test --watch
orbit test --coverage
orbit test --pattern user
```

Wraps `bun test` and exits with its status.

### `orbit migrate [path]`

Migrate a NestJS project. Subcommands: `orbit migrate analyze [path]` and `orbit migrate imports [path]`.

```bash
orbit migrate --dry-run
orbit migrate ./my-nest-app --skip-backup --verbose
orbit migrate analyze ./my-nest-app
orbit migrate imports ./my-nest-app --dry-run
```

What it automates:

- Rewrites `@nestjs/*` imports to `@galaxy-stack/orbit-*` (platform adapters map to `@galaxy-stack/orbit-platform-bun`). `@nestjs/cqrs` maps to `@galaxy-stack/orbit-cqrs`, `@nestjs/mapped-types` to `@galaxy-stack/orbit-mapped-types`, and Swagger's `PartialType`/`PickType`/`OmitType`/`IntersectionType` imports are split out of `@nestjs/swagger` into `@galaxy-stack/orbit-mapped-types`.
- Reports imports that have no Orbit counterpart instead of silently dropping them: `@nestjs/cqrs` `Command`/`Query` classes (use plain classes implementing `ICommand`/`IQuery`), `AsyncContext`, `Publishable`, `WithAggregateRoot`, `InvalidEventsHandlerException` (Orbit exports singular `InvalidEventHandlerException`), `DeepPartialType`/`DeepPartial`, `getSchemaPath`, `ApiExtraModels` (pass `extraModels` to `SwaggerModule.createDocument`), class-validator mapped-type helpers (`applyIsOptionalDecorator`, `inheritValidationMetadata`), and `@nestjs/swagger` decorators orbit-swagger does not export. Dropped symbols are listed in a comment where the import was; a namespace import is mapped with a warning that not every symbol exists.
- Leaves Orbit-supported NestJS features untouched instead of warning: `app.setGlobalPrefix(prefix, { exclude })`, host-based routing (`@Controller({ host })`, `@Get({ path, host })`, `@HostParam`), constructor `@Inject(forwardRef(() => X))` (`forwardRef` maps to `@galaxy-stack/orbit-core`), parameter pipe shorthand (`@Body(pipe)`, `@Body({ pipes, schema })`, `@Query(pipe)`) and throttler array-form / `blockDuration` / `ipv6SubnetPrefix` options.
- Reports genuine NestJS throttler semantic gaps without rewriting the code: `ttl`/`blockDuration` in milliseconds (converted suggestion, e.g. `60000` → `60 s`; arithmetic such as `15 * 60 * 1000` is resolved), NestJS time helpers (`seconds()`, `minutes()`, ... — millisecond return values not exported by Orbit), `generateKey` option or guard override (use `keyGenerator(context, suffix?)`; Orbit keys are readable, not sha256-hashed), `setHeaders` (not supported — headers are always written), `ThrottlerStorageService` / custom storage shapes, and other `@nestjs/throttler` exports Orbit does not provide (`InjectThrottlerOptions` → `@Inject(THROTTLER_OPTIONS)`, `InjectThrottlerStorage`, `throttlerMessage`, `getOptionsToken`/`getStorageToken`, `DEFAULT_SWEEP_INTERVAL`, type aliases). Throttler time values are only inspected inside `ThrottlerModule.forRoot/forRootAsync`, `@Throttle(...)` and `throttlers: [...]` regions, so another module's `ttl` in the same file is not misreported; already-migrated Orbit files with normal second values re-run cleanly.
- Rewrites `NestFactory.create` to `OrbitFactory.create` (renaming the `NestFactory` import to `OrbitFactory` and stripping the generic type argument, which `OrbitFactory.create` does not accept); `NestFactory.createMicroservice` and `createApplicationContext` are reported as warnings with the real replacement (`MicroserviceFactory.create`, or `OrbitFactory.create` + `app.close()`).
- Rewrites `bcrypt.hash` / `bcrypt.compare` to `Bun.password.hash` / `Bun.password.verify`.
- Rewrites `AuthGuard('jwt')` to the DI-provided `JwtAuthGuard` from `@galaxy-stack/orbit-auth` (renaming an `AuthGuard` import when it is no longer used) and warns to configure `AuthModule.forRoot({ jwt: { secret } })`; `JwtAuthGuard` reads `Authorization: Bearer <token>`, sets `request.user` and enforces `@Public()` / `@Roles()`, and its `UnauthorizedException` / `ForbiddenException` map to 401/403 through the core pipeline (no filter required). Non-JWT strategies warn that a custom guard is required (the published package has no `LocalAuthGuard`).
- Rewrites platform types `NestExpressApplication` / `NestFastifyApplication` to `OrbitApplication` and comments out every `bcrypt` import shape (namespace, default, named), warning when unrewritten `bcrypt.*` calls remain.
- Updates `package.json` dependencies (`@galaxy-stack/orbit-*`; keeps or adds `reflect-metadata ^0.2.2` when NestJS packages are removed), drops `@nestjs/cli` / `@nestjs/schematics`, swaps `@nestjs/testing` for `@galaxy-stack/orbit-testing`, and rewrites `src/main.ts` bootstrap imports. A project without NestJS dependencies is left untouched.
- Backs up modified files to `<file>.bak` unless `--skip-backup`.
- Accepts relative or absolute project paths; `--dry-run` reports what would change without writing files or backups.
- `orbit migrate analyze [path]` prints a compatibility report without writing anything (it flags CQRS/`CqrsModule`, CQRS `Command`/`Query` classes, Swagger mapped types, NestJS-only helpers and the throttler semantic gaps above; `setGlobalPrefix`, host routing, `forwardRef` and parameter pipe shorthand are no longer flagged); `orbit migrate imports [path] [--dry-run]` rewrites imports only (no `package.json`, no `main.ts`, no backups).

`orbit migrate` does **not** rewrite modules, controllers, DTOs or database code, and it does not write a migration guide file — the report prints per-file changes and warnings (Zod validation, `@InjectRepository`/Drizzle migration, `JwtAuthGuard`, remaining `bcrypt` calls, CQRS and Swagger gaps, throttler semantic gaps). Import rewriting splits `@nestjs/common` automatically: route/DI decorators (`Controller`, `Get`, `Post`, `Put`, `Patch`, `Delete`, `Head`, `Options`, `All`, `Module`, `Global`, `Injectable`, `Inject`, `forwardRef`, `Optional`, `Scope`), host routing and middleware symbols (`HostParam`, `RequestMethod`, `MiddlewareConsumer`, `NestModule`; `MiddlewareConsumer`/`NestModule` are type-only interfaces) and API-versioning symbols (`Version`, `VERSION_NEUTRAL`, `VersioningType`, `VersioningOptions`, orbit-core 0.3.2+) go to `@galaxy-stack/orbit-core`; parameter/method decorators, `Catch` and the exception classes go to `@galaxy-stack/orbit-common`. `forwardRef` is also exported by `@galaxy-stack/orbit-common`, but constructor circular DI imports it from `@galaxy-stack/orbit-core` together with `Inject` (matching the docs), and the container accepts the structural `{ forwardRef }` reference from either package. `RequestMethod` is re-exported by both `@galaxy-stack/orbit-core` (0.4.1+) and `@galaxy-stack/orbit-common`; migration groups it with the core imports, matching the docs. (The initial `orbit-core@0.4.0` publish omitted the runtime re-export while declaring it in `dist/*.d.ts` — importing it from core there throws `Export named 'RequestMethod' not found`; use `orbit-common` or upgrade to 0.4.1+.) `@nestjs/typeorm`, `@nestjs/mongoose` and `@nestjs/sequelize` are intentionally **not** rewritten (there is no drop-in `TypeOrmModule` / `MongooseModule` / `SequelizeModule` export) — they are reported as manual-review warnings and left in `package.json`. The `@InjectRepository` warning points at `@galaxy-stack/orbit-database` 0.1.13+ constructor-parameter DI (`@InjectRepository(Entity) private repo: Repository<Entity>` plus `DatabaseModule.forFeature([Entity], tableMap)` / `getRepositoryToken(Entity)`); property-decorated `@InjectRepository` is metadata-only. `--verbose` lists per-file changes.

### `orbit info` (`i`)

Prints the CLI version (read from `package.json`), Bun version, OS/architecture, template defaults, registered commands and migrate subcommands.

### `orbit --version` / `--help`

`--version` reads `package.json` at runtime (no hardcoded literal). Every command has a `--help` page.

## Generated project layout (`api` template)

```
my-app/
├── src/
│   ├── main.ts
│   ├── app.module.ts
│   ├── app.controller.ts
│   └── app.service.ts
├── package.json
├── tsconfig.json
├── .gitignore
└── README.md
```

`graphql` swaps the controller/service pair for `app.resolver.ts`; `microservice` writes `app.handler.ts` and `app.service.ts`.

## Requirements

- Bun (the CLI and every scaffolded project target Bun; generated `tsconfig.json` enables `experimentalDecorators` and `emitDecoratorMetadata`).

## Benchmarks

The benchmark suite lives in [benchmarks/README.md](./benchmarks/README.md) and is not part of the published CLI package.

## Links

- Documentation: https://galaxy-orbit-framework.vercel.app
- MCP & AI agent setup: [docs-github-mcp.md](./docs-github-mcp.md)
- Issues: https://github.com/galaxy-orbit/orbit-cli/issues
