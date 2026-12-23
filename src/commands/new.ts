import { mkdir, writeFile, exists } from 'fs/promises';
import { join } from 'path';
import chalk from 'chalk';
import ora from 'ora';
import {
  resolveOrbitVersions,
  resolveTemplateVersions,
  ORBIT_PACKAGE_FALLBACK,
  TEMPLATE_PACKAGE_FALLBACK,
  type OrbitVersions,
  type TemplateVersions,
} from '../utils/orbit-versions';

export const PROJECT_TEMPLATES = ['api', 'graphql', 'microservice'] as const;
export type ProjectTemplate = (typeof PROJECT_TEMPLATES)[number];

export interface NewProjectOptions {
  directory?: string;
  template?: ProjectTemplate;
  skipInstall?: boolean;
  /** Skip the registry lookup (tests/offline). Defaults to the pinned ranges. */
  orbitVersions?: OrbitVersions;
  /** Skip the registry lookup for template packages (tests/offline). */
  templateVersions?: TemplateVersions;
  /** Injectable installer for tests (defaults to Bun.spawn(['bun','install'])). */
  installFn?: (cwd: string) => Promise<number | null>;
}

export async function newProjectCommand(
  name: string,
  options: NewProjectOptions
): Promise<void> {
  const spinner = ora('Creating new Orbit project...').start();
  const template = (options.template ?? 'api') as ProjectTemplate;
  const previousExitCode = process.exitCode;

  try {
    if (!(PROJECT_TEMPLATES as readonly string[]).includes(template)) {
      spinner.fail(chalk.red(`Unknown template: ${String(options.template)}`));
      console.error(chalk.yellow(`Available templates: ${PROJECT_TEMPLATES.join(', ')}`));
      process.exitCode = 1;
      return;
    }

    const projectName = normalizeProjectName(name);
    if (projectName === null) {
      spinner.fail(chalk.red(`Invalid project name: ${JSON.stringify(name)}`));
      console.error(chalk.yellow('Use letters, digits, "-", "_" or "." (e.g. my-app).'));
      process.exitCode = 1;
      return;
    }

    const projectDir = options.directory || projectName;

    if (await exists(projectDir)) {
      spinner.fail(chalk.red(`Directory already exists: ${projectDir}`));
      process.exitCode = 1;
      return;
    }

    await mkdir(projectDir, { recursive: true });
    await mkdir(join(projectDir, 'src'), { recursive: true });

    const offline = options.orbitVersions !== undefined;
    const versions = options.orbitVersions ?? (await resolveOrbitVersions());
    const templateVersions = offline
      ? (options.templateVersions ?? TEMPLATE_PACKAGE_FALLBACK)
      : (options.templateVersions ?? (await resolveTemplateVersions(template)));

    await writeFile(
      join(projectDir, 'package.json'),
      packageJsonTemplate(projectName, template, versions, templateVersions),
    );
    await writeFile(join(projectDir, 'tsconfig.json'), tsconfigTemplate());
    await writeFile(join(projectDir, 'src/main.ts'), mainTemplate(template));
    await writeFile(join(projectDir, 'src/app.module.ts'), appModuleTemplate(template));
    if (template === 'api') {
      await writeFile(join(projectDir, 'src/app.controller.ts'), appControllerTemplate());
      await writeFile(join(projectDir, 'src/app.service.ts'), appServiceTemplate());
    }
    if (template === 'graphql') {
      await writeFile(join(projectDir, 'src/app.resolver.ts'), appResolverTemplate());
    }
    if (template === 'microservice') {
      await writeFile(join(projectDir, 'src/app.handler.ts'), appHandlerTemplate());
      await writeFile(join(projectDir, 'src/app.service.ts'), appServiceTemplate());
    }
    await writeFile(join(projectDir, '.gitignore'), gitignoreTemplate());
    await writeFile(join(projectDir, 'README.md'), readmeTemplate(projectName, template));

    spinner.succeed(chalk.green(`Created ${template} project: ${projectDir}`));

    if (!options.skipInstall) {
      const installSpinner = ora('Installing dependencies...').start();
      try {
        const exitCode = options.installFn
          ? await options.installFn(projectDir)
          : await defaultInstall(projectDir);
        if (exitCode === 0) {
          installSpinner.succeed(chalk.green('Dependencies installed'));
        } else {
          installSpinner.warn(chalk.yellow('Failed to install dependencies. Run `bun install` manually.'));
        }
      } catch {
        installSpinner.warn(chalk.yellow('Failed to install dependencies. Run `bun install` manually.'));
      }
    }

    console.log('\n' + chalk.cyan('Next steps:'));
    console.log(chalk.gray(`  cd ${projectDir}`));
    if (options.skipInstall) {
      console.log(chalk.gray('  bun install'));
    }
    console.log(chalk.gray('  bun run dev'));
    if (template === 'graphql') {
      console.log(chalk.gray('  curl -X POST http://localhost:3000/graphql -H \'content-type: application/json\' -d \'{"query":"{ greetings { id message } }"}\''));
    }
    if (template === 'microservice') {
      console.log(chalk.gray('  TCP server listens on port 3001 (patterns: hello, user.created)'));
    }
    console.log('');
  } catch (error) {
    spinner.fail(chalk.red('Failed to create project'));
    console.error(error);
    process.exitCode = 1;
  } finally {
    if (process.exitCode === undefined) process.exitCode = previousExitCode;
  }
}

/** npm package-name rules for the common case: lowercase, no leading . or _. */
export function normalizeProjectName(name: string): string | null {
  const trimmed = name.trim();
  if (trimmed.length === 0 || trimmed.length > 214) return null;
  if (!/^[a-z0-9][a-z0-9._-]*$/.test(trimmed)) return null;
  return trimmed;
}

async function defaultInstall(projectDir: string): Promise<number | null> {
  const proc = Bun.spawn(['bun', 'install'], {
    cwd: projectDir,
    stdout: 'pipe',
    stderr: 'pipe',
  });
  const [exitCode] = await Promise.all([
    proc.exited,
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
  ]);
  return exitCode;
}

export function packageJsonTemplate(
  name: string,
  template: ProjectTemplate,
  versions: OrbitVersions,
  templateVersions: TemplateVersions,
): string {
  const dependencies: Record<string, string> = {
    // Scaffolded projects live OUTSIDE this monorepo. Ranges come from the
    // registry (resolveOrbitVersions) with a pinned fallback, never a stale literal.
    '@galaxy-stack/orbit-core': versions.core,
    '@galaxy-stack/orbit-common': versions.common,
    'reflect-metadata': '^0.2.2',
  };
  if (template === 'graphql') {
    dependencies['@galaxy-stack/orbit-graphql'] =
      templateVersions.graphql ?? TEMPLATE_PACKAGE_FALLBACK.graphql;
    dependencies['graphql'] =
      templateVersions.graphqlPeer ?? TEMPLATE_PACKAGE_FALLBACK.graphqlPeer;
  }
  if (template === 'microservice') {
    dependencies['@galaxy-stack/orbit-microservices'] =
      templateVersions.microservices ?? TEMPLATE_PACKAGE_FALLBACK.microservices;
    dependencies['@galaxy-stack/orbit-microservices-tcp'] =
      templateVersions.microservicesTcp ?? TEMPLATE_PACKAGE_FALLBACK.microservicesTcp;
  }

  return JSON.stringify({
    name,
    version: '0.0.1',
    type: 'module',
    scripts: {
      dev: 'bun run --watch src/main.ts',
      start: 'bun run src/main.ts',
      build: 'bun build src/main.ts --outdir dist --target bun',
      test: 'bun test',
    },
    dependencies,
    devDependencies: {
      '@types/bun': 'latest',
      typescript: '^5.0.0',
    },
  }, null, 2) + '\n';
}

export function tsconfigTemplate(): string {
  return JSON.stringify({
    compilerOptions: {
      target: 'ESNext',
      module: 'ESNext',
      moduleResolution: 'bundler',
      strict: true,
      esModuleInterop: true,
      skipLibCheck: true,
      experimentalDecorators: true,
      emitDecoratorMetadata: true,
      declaration: true,
      outDir: './dist',
      rootDir: './src',
    },
    include: ['src/**/*'],
    exclude: ['node_modules', 'dist'],
  }, null, 2) + '\n';
}

export function mainTemplate(template: ProjectTemplate): string {
  if (template === 'microservice') {
    return `import 'reflect-metadata';
import '@galaxy-stack/orbit-microservices-tcp';
import { MicroserviceFactory, Transport } from '@galaxy-stack/orbit-microservices';
import type { TcpServer } from '@galaxy-stack/orbit-microservices-tcp';
import { AppHandler } from './app.handler';

async function bootstrap() {
  const server = MicroserviceFactory.create({
    transport: Transport.TCP,
    options: {
      host: process.env.HOST ?? '0.0.0.0',
      port: Number(process.env.PORT ?? 3001),
    },
  }) as TcpServer;

  // Server.bindHandlers() is protected; handlers are attached explicitly for now.
  // The AppModule registers AppHandler in DI once Orbit bootstraps microservices.
  (server as unknown as { bindHandlers(instance: unknown): void }).bindHandlers(new AppHandler());

  await new Promise<void>((resolve) => server.listen(resolve));
  console.log(\`TCP microservice listening on \${server.getHost()}:\${server.getPort()}\`);

  const shutdown = async () => {
    await server.close();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

bootstrap().catch((error) => {
  console.error(error);
  process.exit(1);
});
`;
  }
  if (template === 'graphql') {
    return `import 'reflect-metadata';
import { OrbitFactory } from '@galaxy-stack/orbit-core';
import type { GraphQLHandler } from '@galaxy-stack/orbit-graphql';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await OrbitFactory.create(AppModule, {
    port: Number(process.env.PORT ?? 3000),
    logger: true,
  });

  // GraphQLModule builds the schema and exposes the handler, but does not mount
  // it on the HTTP router: resolve the handler and forward /graphql requests.
  const handler = await app.getContainer().resolve<GraphQLHandler>('GraphQLHandler');
  app.use(async (request, next) => {
    if (new URL(request.url).pathname !== '/graphql') return next();
    return handler.handle(request);
  });

  await app.listen();
}

bootstrap().catch(console.error);
`;
  }
  return `import 'reflect-metadata';
import { OrbitFactory } from '@galaxy-stack/orbit-core';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await OrbitFactory.create(AppModule, {
    port: Number(process.env.PORT ?? 3000),
    logger: true,
  });

  // Global route prefix (orbit-core 0.4.1+) is opt-in. Uncomment to prepend a
  // path to every route; excluded routes keep their base path:
  // app.setGlobalPrefix('api');
  // app.setGlobalPrefix('api', { exclude: ['health'] });

  // API versioning (orbit-core 0.3.2+) is opt-in. Uncomment for URI versioning
  // (/v1/...), then set @Controller({ version: '1' }) or @Version('1') on routes.
  // For header/media/custom versioning import VersioningType from orbit-core:
  // app.enableVersioning({ type: VersioningType.HEADER, header: 'X-API-Version' });
  // app.enableVersioning();

  await app.listen();
}

bootstrap().catch(console.error);
`;
}

export function appModuleTemplate(template: ProjectTemplate): string {
  if (template === 'graphql') {
    return `import { Module } from '@galaxy-stack/orbit-core';
import { GraphQLModule } from '@galaxy-stack/orbit-graphql';
import { AppResolver } from './app.resolver';

@Module({
  imports: [
    GraphQLModule.forRoot({
      path: '/graphql',
      playground: process.env.NODE_ENV !== 'production',
      introspection: process.env.NODE_ENV !== 'production',
      security: { maxDepth: 10, maxComplexity: 1000, maxAliases: 30 },
      resolvers: [AppResolver],
    }),
  ],
})
export class AppModule {}
`;
  }
  if (template === 'microservice') {
    return `import { Module } from '@galaxy-stack/orbit-core';
import { AppHandler } from './app.handler';
import { AppService } from './app.service';

@Module({
  providers: [AppHandler, AppService],
  exports: [AppHandler, AppService],
})
export class AppModule {}
`;
  }
  return `import { Module } from '@galaxy-stack/orbit-core';
import { AppController } from './app.controller';
import { AppService } from './app.service';

@Module({
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
`;
}

export function appControllerTemplate(): string {
  return `import { Controller, Get } from '@galaxy-stack/orbit-core';
import { AppService } from './app.service';

@Controller()
export class AppController {
  constructor(private readonly appService: AppService) {}

  @Get()
  getHello() {
    return this.appService.getHello();
  }
}
`;
}

export function appServiceTemplate(): string {
  return `import { Injectable } from '@galaxy-stack/orbit-core';

@Injectable()
export class AppService {
  getHello() {
    return { message: 'Hello from Orbit!' };
  }
}
`;
}

export function appResolverTemplate(): string {
  return `import {
  Resolver,
  Query,
  Mutation,
  Args,
  ObjectType,
  Field,
  InputType,
  ID,
} from '@galaxy-stack/orbit-graphql';

@ObjectType()
export class Greeting {
  @Field(() => ID)
  id!: string;

  @Field()
  message!: string;
}

// @InputType() keeps the class name as the GraphQL type: CreateGreetingInput.
@InputType()
export class CreateGreetingInput {
  @Field()
  message!: string;
}

@Resolver()
export class AppResolver {
  // Keep the storage property distinct from the query method name: the schema
  // builder resolves fields via resolver[methodName], so a same-named array would
  // be shadowed or overwritten by the method.
  private readonly items: Greeting[] = [
    { id: '1', message: 'Hello from Orbit GraphQL!' },
  ];

  @Query(() => [Greeting])
  greetings(): Greeting[] {
    return this.items;
  }

  @Mutation(() => Greeting)
  createGreeting(
    @Args('input', { type: () => CreateGreetingInput }) input: CreateGreetingInput,
  ): Greeting {
    const greeting: Greeting = {
      id: String(this.items.length + 1),
      message: input.message,
    };
    this.items.push(greeting);
    return greeting;
  }
}
`;
}

export function appHandlerTemplate(): string {
  return `import { Injectable } from '@galaxy-stack/orbit-core';
import { MessagePattern, EventPattern } from '@galaxy-stack/orbit-microservices';

@Injectable()
export class AppHandler {
  @MessagePattern('hello')
  hello(data: { name?: string }) {
    return { message: \`Hello \${data?.name ?? 'from Orbit'}!\` };
  }

  @EventPattern('user.created')
  handleUserCreated(data: { id: string }) {
    console.log('user.created', data);
  }
}
`;
}

export function gitignoreTemplate(): string {
  return `node_modules/
dist/
.env
*.log
`;
}

export function readmeTemplate(name: string, template: ProjectTemplate): string {
  const runNotes =
    template === 'graphql'
      ? `## GraphQL

The endpoint is mounted at \`POST /graphql\`. GraphQLModule builds the schema but does
not attach it to the HTTP router; \`src/main.ts\` resolves the \`GraphQLHandler\` and forwards
\`/graphql\` requests to it. Playground and introspection are disabled when
\`NODE_ENV=production\`.

\`\`\`bash
curl -X POST http://localhost:3000/graphql \\
  -H 'content-type: application/json' \\
  -d '{"query":"{ greetings { id message } }"}'
\`\`\`
`
      : template === 'microservice'
        ? `## Microservice

The TCP server listens on \`PORT\` (default 3001) with \`host\` \`HOST\` (default \`0.0.0.0\`).
Handlers are declared with \`@MessagePattern\` / \`@EventPattern\` in \`src/app.handler.ts\`.
\`src/main.ts\` attaches the handler to the TCP server via \`bindHandlers\`; clients use
\`ClientsModule.register\` or \`TcpClient\` from \`@galaxy-stack/orbit-microservices-tcp\`.
`
        : `## HTTP API

\`GET /\` returns a JSON greeting from \`AppController\`.

## Global Prefix

Global prefixing is opt-in (orbit-core 0.4.1+). Uncomment \`app.setGlobalPrefix('api')\` in
\`src/main.ts\` before \`listen()\` to prepend a path to every route; pass
\`{ exclude: ['health'] }\` to skip specific routes. NestJS composition order is global
prefix -> URI version -> controller -> method, and \`app.getGlobalPrefix()\` /
\`app.getGlobalPrefixOptions()\` inspect the setting.

## API Versioning

Versioning is opt-in (orbit-core 0.3.2+). Uncomment \`app.enableVersioning()\` in
\`src/main.ts\` for URI versioning (\`/v1/...\`, prefix \`v\` by default), then annotate
routes with \`@Controller({ version: '1' })\` or \`@Version('1')\`. Header, media-type
and custom extractors are available through \`VersioningType\` from
\`@galaxy-stack/orbit-core\`.
`;

  return `# ${name}

An Orbit application (${template} template).

## Getting Started

\`\`\`bash
# Development
bun run dev

# Production
bun run build
bun run start

# Testing
bun test
\`\`\`

${runNotes}
## Project Structure

\`\`\`
src/
├── main.ts           # Application entry point
├── app.module.ts     # Root module${template === 'graphql' ? '\n└── app.resolver.ts   # GraphQL resolver' : template === 'microservice' ? '\n├── app.handler.ts    # Message/event handlers\n└── app.service.ts    # Root service' : '\n├── app.controller.ts # Root controller\n└── app.service.ts    # Root service'}
\`\`\`
`;
}
