# @galaxy-stack/orbit-cli

## 0.1.20

### Patch Changes

- 6e1f70a: - Refresh the pinned offline fallback ranges to the published completion release: `@galaxy-stack/orbit-core ^0.4.1` (the re-export fix release; `RequestMethod` and `isAppEnhancerToken` are exported from `@galaxy-stack/orbit-core` again from 0.4.1) and `@galaxy-stack/orbit-common ^0.3.0` for new projects, plus `@galaxy-stack/orbit-graphql ^0.1.18`, `@galaxy-stack/orbit-microservices ^0.1.12` and `@galaxy-stack/orbit-microservices-tcp ^0.1.11` for the templates. `orbit migrate` package.json rewrites pin `@galaxy-stack/orbit-core ^0.4.1` / `@galaxy-stack/orbit-common ^0.3.0`.
  - Generated scaffold hints and README now say `orbit-core 0.4.1+` for the opt-in global-prefix hint; migrate/analyze documentation notes that `RequestMethod` (re-exported by core from 0.4.1+) and `MiddlewareConsumer`/`NestModule` (type-only from core) map to `@galaxy-stack/orbit-core`. No runtime behaviour change.

## 0.1.19

### Patch Changes

- a02313c: - Refresh the pinned offline fallback ranges to the completion-release lines: `@galaxy-stack/orbit-core ^0.4.0` and `@galaxy-stack/orbit-common ^0.3.0` for new projects, and `@galaxy-stack/orbit-graphql ^0.1.18`, `@galaxy-stack/orbit-microservices ^0.1.12` and `@galaxy-stack/orbit-microservices-tcp ^0.1.11` for the templates (the registry lookup still wins when reachable; these only apply offline or when the registry is unreachable). `orbit migrate` package.json rewrites now pin `@galaxy-stack/orbit-core ^0.4.0` / `@galaxy-stack/orbit-common ^0.3.0`.
  - `orbit migrate` now treats the completion-release NestJS features as supported and leaves them untouched without warnings: `app.setGlobalPrefix(prefix, { exclude })`, host-based routing (`@Controller({ host })`, `@Get({ path, host })`, `@HostParam`), constructor `@Inject(forwardRef(() => X))` (`forwardRef` maps to `@galaxy-stack/orbit-core`, alongside `HostParam`, `RequestMethod` and type-only `MiddlewareConsumer`/`NestModule`; requires `orbit-core` 0.4.1+ for the runtime `RequestMethod` re-export, which the initial 0.4.0 publish omitted), and parameter decorator shorthand (`@Body(pipe)`, `@Body({ pipes, schema })`, `@Body('field', pipe)`, `@Query(pipe)`, ...).
  - `orbit migrate` and `orbit migrate analyze` now report genuine `@nestjs/throttler` semantic gaps without rewriting code: millisecond `ttl`/`blockDuration` values with a converted seconds suggestion (e.g. `60000` → `60 s`, arithmetic `15 * 60 * 1000` resolved), NestJS time helpers (`seconds()`, `minutes()`, ...), `generateKey` option or Nest-style guard overrides (use `keyGenerator(context, suffix?)`; Orbit keys are readable, not sha256-hashed), `setHeaders` (not supported — headers are always written), `ThrottlerStorageService` / custom storage shapes, and other `@nestjs/throttler` exports Orbit does not provide (`InjectThrottlerOptions` → `@Inject(THROTTLER_OPTIONS)`, `InjectThrottlerStorage`, `throttlerMessage`, `getOptionsToken`/`getStorageToken`, `DEFAULT_SWEEP_INTERVAL`, type aliases). Supported array-form `forRoot([...])`, `blockDuration`, `ipv6SubnetPrefix`, async/function values, `getTracker`, `skipIf` and `ignoreUserAgents` options stay warning-free, and time scanning is scoped to `ThrottlerModule`/`@Throttle`/`throttlers` regions so another module's `ttl` is not misreported.
  - `orbit new` (api template) now scaffolds commented `app.setGlobalPrefix('api')` / `app.setGlobalPrefix('api', { exclude: ['health'] })` hints in `src/main.ts`, a `## Global Prefix` section in the generated `README.md`, and keeps the commented `app.enableVersioning()` hint; the migrate `main.ts` template hints `setGlobalPrefix` the same way. Defaults stay opt-in — generated runtime behaviour is unchanged.

## 0.1.18

### Patch Changes

- fbbd936: - Refresh the pinned offline fallback ranges to the published lines: `@galaxy-stack/orbit-core ^0.3.2` and `@galaxy-stack/orbit-common ^0.2.1` (the registry lookup still wins when reachable; these only apply offline or when the registry is unreachable).
  - `orbit new` (api template) now scaffolds a commented `app.enableVersioning()` hint in `src/main.ts` and an `## API Versioning` section in the generated `README.md` (`@Controller({ version: '1' })`, `@Version('1')`, `VersioningType` from `@galaxy-stack/orbit-core` 0.3.2+). Versioning stays opt-in; generated runtime behaviour is unchanged.
  - `orbit migrate` now maps `@nestjs/cqrs` → `@galaxy-stack/orbit-cqrs` and `@nestjs/mapped-types` → `@galaxy-stack/orbit-mapped-types`, and splits Swagger's `PartialType`/`PickType`/`OmitType`/`IntersectionType` imports out of `@nestjs/swagger` into `@galaxy-stack/orbit-mapped-types`. Imported symbols with no Orbit counterpart (for example CQRS `Command`/`Query` classes, `AsyncContext`, `Publishable`, `WithAggregateRoot`, `DeepPartialType`/`DeepPartial`, `getSchemaPath`, `ApiExtraModels`, class-validator mapped-type helpers, and `@nestjs/swagger` decorators orbit-swagger does not export) are dropped with a per-symbol warning and a comment at the import site instead of becoming runtime "export not found" errors; namespace imports are mapped with a warning. Versioning symbols from `@nestjs/common` (`Version`, `VERSION_NEUTRAL`, `VersioningType`, `VersioningOptions`) now route to `@galaxy-stack/orbit-core`.
  - `orbit migrate` warns on `setGlobalPrefix(...)` (no Orbit equivalent — mount routes under a controller path instead) and the `@InjectRepository` / `getRepository` warnings now lead with the `@galaxy-stack/orbit-database` 0.1.13+ constructor-parameter DI pattern (`@InjectRepository(Entity)` + `DatabaseModule.forFeature([Entity], tableMap)` / `getRepositoryToken(Entity)`), noting that property-decorated `@InjectRepository` records metadata only. `orbit migrate analyze` also flags `CqrsModule`, CQRS `Command`/`Query` classes, NestJS-only CQRS/Swagger helpers, Swagger mapped-type helpers and `setGlobalPrefix`.

## 0.1.17

### Patch Changes

- 8a63bc2: - Refresh the pinned offline fallback ranges to the current published lines: `@galaxy-stack/orbit-core ^0.3.1` and `@galaxy-stack/orbit-graphql ^0.1.17` (the registry lookup still wins when reachable; these only apply offline or when the registry is unreachable).
  - GraphQL template and resource resolver comment now mentions that `@UseGuards()`/`@Throttle()` run for GraphQL resolver fields from `orbit-graphql` 0.1.17 (with `APP_GUARD` wiring), so scaffolded resolvers point at the built-in auth/throttler path.

## 0.1.16

### Patch Changes

- 3f36e2d: - Fix test suite exit code under Bun: `process.exitCode` is sticky when reset to `undefined` (Bun keeps the previous value), so tests exercising failure paths leaked exit code 1 into `bun test src`. Failure-path tests now assert the exit code and reset it to `prev ?? 0`; `generate.test.ts` asserts the unknown-schematic failure explicitly. CI `bun test src` now exits 0.

## 0.1.15

### Patch Changes

- d674e85: - Record the 2026-12-17 benchmark run against the published `@galaxy-stack/orbit-core@0.3.0` / `@galaxy-stack/orbit-common@0.2.0` tarballs (80/80 conformance, 0 errors): new results files under `benchmarks/results/` and refreshed `benchmarks/README.md` tables, key findings and reproducibility notes (published npm suite from `orbit-cli/benchmarks`, workspace history kept for comparison).

## 0.1.14

### Patch Changes

- 2a5732d: - `orbit migrate` now splits `@nestjs/common` imports: route/DI decorators are imported from `@galaxy-stack/orbit-core`, parameter/method decorators, `Catch` and exceptions from `@galaxy-stack/orbit-common` (importing `Controller`/`Get` from `orbit-common` fails at runtime). TypeORM/Mongoose/Sequelize imports are no longer rewritten to non-existent `orbit-database` exports; they stay as manual-review warnings. `package.json` is left untouched when a project has no NestJS dependencies, `@nestjs/typeorm` is kept for manual migration, `reflect-metadata` is preserved and the file is written with a trailing newline. `migrate imports` uses the same split and `findTypeScriptFiles` tolerates unreadable directories/symlink loops.
  - `orbit generate` consolidates the three resource generators, validates schematics/names before touching the filesystem, fixes import placement in `*.module.ts` (multi-line imports, existing bindings) and creates a missing `imports`/`controllers`/`providers`/`exports` array on minimal `@Module({...})` classes such as the one `orbit new` writes. It stops overwriting existing files in multi-file resources. `resolver` now also emits the service, entity and input files it imports, uses the exported `ID` scalar and bare `@InputType()` class names, and relies on resolver constructor injection from the DI container; resolver specs stub the injected service. Generated `.spec.ts` files build controllers with a stub service, and the `filter` template is a `@Catch()` catch-all that tests `instanceof HttpException` and returns `undefined` for other errors (orbit-core 0.3.0 matches `@Catch(T)` via `instanceof`; the shape also works on 0.2.4 and earlier, which ignored `@Catch` metadata). `--dry-run` now prints the full plan before any write.
  - `orbit migrate` rewrites `AuthGuard('jwt')` to the DI-provided `JwtAuthGuard` from `@galaxy-stack/orbit-auth` (renaming an unused `AuthGuard` import) and warns to configure `AuthModule.forRoot({ jwt: { secret } })`; JWT rejections now map to 401/403 through the core pipeline. `@InputType()`/`ID` templates target the published orbit-graphql 0.1.16 surface.
  - `orbit new` validates project names, passes `--skip-install` through consistently, reports install failures without failing the scaffold, and registers SIGINT/SIGTERM shutdown in the microservice template.
  - `orbit build`, `orbit dev` and `orbit test` no longer call `process.exit()` (exit codes propagate via `process.exitCode`), drain build pipes, and report child failures with a non-zero exit code.
  - Add `LICENSE` (MIT) to the published package and ship `tsconfig.build.json` so `build:types` emits only source declarations.

## 0.1.13

- `orbit new` resolves the newest published Orbit package versions from the npm
  registry (dist-tag latest) with an offline fallback, instead of hardcoding a
  stale range (`^0.1.0` resolved to `orbit-core@0.1.12`, which shipped no `.d.ts`).
- `build:types` emits declarations into `dist/` (`tsc --emitDeclarationOnly
--declaration --outDir dist`). The previous `bash ../../scripts/build-types.sh cli`
  path did not exist and exited 127, so npm shipped no types. The publish
  workflow now runs `build:types` before publishing.

## 0.1.11

Version parity release — 0.1.7 through 0.1.11 were published from the orbit
monorepo era without standalone changelog entries. This repository is now the
single source of truth for the package. Content matches the npm-published
0.1.11, plus the cwd-restore test fix (captured `prevCwd` instead of a
hardcoded macOS path) synced from monorepo commit d52d16e.

## 0.1.6

First release from the standalone `orbit-cli` repository.

- CLI is Bun-runtime only (uses Bun.spawn, Bun.Transpiler, fs/promises.exists)
- `orbit new` pins scaffolded dependencies to published npm ranges (^0.1.0)
- Repository metadata points to the standalone repository

## 0.1.2 — 2026-09-21

- Stability release for the published trio
- Live integration suite verified: `orbit new`, `orbit generate`, scaffolded app boot
