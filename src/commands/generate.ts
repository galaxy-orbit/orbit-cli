import { mkdir, writeFile } from 'fs/promises';
import { join, dirname, relative } from 'path';
import chalk from 'chalk';
import ora from 'ora';
import { templates, schematicAliases, resourceTemplate, graphqlResourceTemplate, microserviceResourceTemplate } from '../templates';
import { addImportToModule, findNearestModule, type ModuleArrayName } from '../utils/ast-utils';

export function toPascalCase(str: string): string {
  return str
    .split(/[-_\s]+/)
    .filter(part => part.length > 0)
    .map(part => part.charAt(0).toUpperCase() + part.slice(1))
    .join('');
}

export function toKebabCase(str: string): string {
  return str
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1-$2')
    .replace(/[\s_]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase();
}

export interface GenerateOptions {
  path?: string;
  flat?: boolean;
  spec?: boolean;
  dryRun?: boolean;
  skipImport?: boolean;
  module?: string;
}

interface GeneratedFile {
  path: string;
  content: string;
}

interface ModuleUpdate {
  modulePath: string;
  importName: string;
  importPath: string;
  arrayName: ModuleArrayName;
}

const RESOURCE_SCHEMATICS = ['resource', 'graphql-resource', 'microservice-resource'] as const;
type ResourceSchematic = (typeof RESOURCE_SCHEMATICS)[number];

/** Resolve an alias and validate the schematic before any filesystem work. */
export function resolveSchematic(schematic: string): string {
  return schematicAliases[schematic] ?? schematic;
}

export function isKnownSchematic(schematic: string): boolean {
  const resolved = resolveSchematic(schematic);
  return typeof templates[resolved] === 'function' || (RESOURCE_SCHEMATICS as readonly string[]).includes(resolved);
}

export async function generateCommand(
  schematic: string,
  name: string,
  options: GenerateOptions
): Promise<void> {
  const ok = await runGenerate(schematic, name, options);
  if (!ok) process.exitCode = 1;
}

async function runGenerate(
  schematic: string,
  name: string,
  options: GenerateOptions
): Promise<boolean> {
  const spinner = ora(`Generating ${schematic}...`).start();

  try {
    const kebabName = toKebabCase(name);
    if (kebabName.length === 0) {
      spinner.fail(chalk.red('Name must contain at least one letter or digit'));
      return false;
    }

    const resolvedSchematic = resolveSchematic(schematic);
    const className = toPascalCase(kebabName);
    const basePath = options.path || 'src';
    const targetDir = options.flat ? basePath : join(basePath, kebabName);

    if (!isKnownSchematic(schematic)) {
      spinner.fail(chalk.red(`Unknown schematic: ${schematic}`));
      console.log(chalk.yellow(`Available schematics: ${Object.keys(templates).join(', ')}, ${RESOURCE_SCHEMATICS.join(', ')}`));
      console.log(chalk.yellow(`Aliases: ${Object.entries(schematicAliases).map(([k, v]) => `${k}=${v}`).join(', ')}`));
      return false;
    }

    if (resolvedSchematic === 'resource') {
      return await generateMultiFile(kebabName, className, targetDir, options, spinner, {
        files: () => {
          const resourceFiles = resourceTemplate(kebabName, className);
          return [
            { path: join(targetDir, `${kebabName}.controller.ts`), content: resourceFiles.controller },
            { path: join(targetDir, `${kebabName}.service.ts`), content: resourceFiles.service },
            { path: join(targetDir, `${kebabName}.module.ts`), content: resourceFiles.module },
            { path: join(targetDir, `${kebabName}.dto.ts`), content: resourceFiles.dto },
          ];
        },
        moduleFile: (n) => join(targetDir, `${n}.module.ts`),
        successLabel: `Generated resource: ${className}`,
      });
    }

    if (resolvedSchematic === 'graphql-resource') {
      return await generateMultiFile(kebabName, className, targetDir, options, spinner, {
        files: () => {
          const resourceFiles = graphqlResourceTemplate(kebabName, className);
          return [
            { path: join(targetDir, `${kebabName}.resolver.ts`), content: resourceFiles.resolver },
            { path: join(targetDir, `${kebabName}.service.ts`), content: resourceFiles.service },
            { path: join(targetDir, `${kebabName}.entity.ts`), content: resourceFiles.entity },
            { path: join(targetDir, `${kebabName}.input.ts`), content: resourceFiles.input },
            { path: join(targetDir, `${kebabName}.module.ts`), content: resourceFiles.module },
          ];
        },
        moduleFile: (n) => join(targetDir, `${n}.module.ts`),
        successLabel: `Generated GraphQL resource: ${className}`,
      });
    }

    if (resolvedSchematic === 'microservice-resource') {
      return await generateMultiFile(kebabName, className, targetDir, options, spinner, {
        files: () => {
          const resourceFiles = microserviceResourceTemplate(kebabName, className);
          return [
            { path: join(targetDir, `${kebabName}.handler.ts`), content: resourceFiles.handler },
            { path: join(targetDir, `${kebabName}.service.ts`), content: resourceFiles.service },
            { path: join(targetDir, `${kebabName}.module.ts`), content: resourceFiles.module },
            { path: join(targetDir, `${kebabName}.client.ts`), content: resourceFiles.client },
          ];
        },
        moduleFile: (n) => join(targetDir, `${n}.module.ts`),
        successLabel: `Generated microservice resource: ${className}`,
      });
    }

    const template = templates[resolvedSchematic];
    const fileName = `${kebabName}.${resolvedSchematic}.ts`;
    const filePath = join(targetDir, fileName);
    const content = template(kebabName, className);

    const filesToCreate: GeneratedFile[] = [{ path: filePath, content }];

    // The single resolver template imports its service, entity and input classes, so emit
    // all three alongside it; generating the resolver alone would not compile.
    if (resolvedSchematic === 'resolver') {
      const graphqlFiles = graphqlResourceTemplate(kebabName, className);
      filesToCreate.push({ path: join(targetDir, `${kebabName}.service.ts`), content: graphqlFiles.service });
      filesToCreate.push({ path: join(targetDir, `${kebabName}.entity.ts`), content: graphqlFiles.entity });
      filesToCreate.push({ path: join(targetDir, `${kebabName}.input.ts`), content: graphqlFiles.input });
    }

    if (options.spec !== false) {
      const specPath = join(targetDir, `${kebabName}.${resolvedSchematic}.spec.ts`);
      filesToCreate.push({ path: specPath, content: generateSpecFile(resolvedSchematic, kebabName, className) });
    }

    const moduleUpdates = await planModuleUpdates(resolvedSchematic, className, basePath, targetDir, filePath, options);

    if (options.dryRun) {
      printDryRun(spinner, filesToCreate, moduleUpdates);
      return true;
    }

    await mkdir(targetDir, { recursive: true });
    await writeFiles(filesToCreate, true);
    await applyModuleUpdates(moduleUpdates);

    spinner.succeed(chalk.green(`Generated ${resolvedSchematic}: ${className}`));
    return true;
  } catch (error) {
    spinner.fail(chalk.red(`Failed to generate ${schematic}`));
    console.error(error);
    process.exitCode = 1;
    return false;
  }
}

async function generateMultiFile(
  name: string,
  className: string,
  targetDir: string,
  options: GenerateOptions,
  spinner: ReturnType<typeof ora>,
  spec: {
    files: () => GeneratedFile[];
    moduleFile: (name: string) => string;
    successLabel: string;
  }
): Promise<boolean> {
  const files = spec.files();
  const basePath = options.path || 'src';
  const moduleUpdates: ModuleUpdate[] = [];

  if (!options.skipImport) {
    const appModulePath = options.module || (await findNearestModule(basePath));
    if (appModulePath) {
      const resourceModulePath = spec.moduleFile(name);
      moduleUpdates.push({
        modulePath: appModulePath,
        importName: `${className}Module`,
        importPath: getRelativeImportPath(appModulePath, resourceModulePath),
        arrayName: 'imports',
      });
    }
  }

  if (options.dryRun) {
    printDryRun(spinner, files, moduleUpdates);
    return true;
  }

  await mkdir(targetDir, { recursive: true });
  await writeFiles(files, true);
  await applyModuleUpdates(moduleUpdates);

  spinner.succeed(chalk.green(spec.successLabel));
  return true;
}

async function planModuleUpdates(
  schematic: string,
  className: string,
  basePath: string,
  targetDir: string,
  filePath: string,
  options: GenerateOptions
): Promise<ModuleUpdate[]> {
  if (options.skipImport || !shouldUpdateModule(schematic)) return [];
  const modulePath = options.module || (await findNearestModule(targetDir)) || (await findNearestModule(basePath));
  if (!modulePath) return [];
  return [{
    modulePath,
    importName: getImportName(schematic, className),
    importPath: getRelativeImportPath(modulePath, filePath),
    arrayName: getArrayName(schematic),
  }];
}

async function writeFiles(files: GeneratedFile[], skipExisting: boolean): Promise<void> {
  for (const file of files) {
    if (skipExisting && (await Bun.file(file.path).exists())) {
      console.log(chalk.yellow(`  SKIP ${file.path} (already exists)`));
      continue;
    }
    await writeFile(file.path, file.content);
    console.log(chalk.green(`  CREATE ${file.path}`));
  }
}

async function applyModuleUpdates(updates: ModuleUpdate[]): Promise<void> {
  for (const update of updates) {
    const result = await addImportToModule(
      update.modulePath,
      update.importName,
      update.importPath,
      update.arrayName
    );
    if (result.success) {
      console.log(chalk.blue(`  UPDATE ${update.modulePath}`));
      console.log(chalk.gray(`    ${result.message}`));
    } else {
      console.log(chalk.yellow(`  WARN ${update.modulePath}: ${result.message}`));
    }
  }
}

function printDryRun(
  spinner: ReturnType<typeof ora>,
  files: GeneratedFile[],
  moduleUpdates: ModuleUpdate[]
): void {
  spinner.info(chalk.cyan('Dry run - no files will be created'));
  console.log(chalk.yellow('\nFiles to create:'));
  for (const file of files) {
    console.log(chalk.gray(`  CREATE ${file.path}`));
  }
  if (moduleUpdates.length > 0) {
    console.log(chalk.yellow('\nModule updates:'));
    for (const update of moduleUpdates) {
      console.log(chalk.gray(`  UPDATE ${update.modulePath}`));
      console.log(chalk.gray(`    - Add ${update.importName} to ${update.arrayName}`));
    }
  }
}

export function shouldUpdateModule(schematic: string): boolean {
  return ['controller', 'service', 'guard', 'pipe', 'interceptor', 'middleware', 'filter', 'module'].includes(schematic);
}

export function getImportName(schematic: string, className: string): string {
  const suffixes: Record<string, string> = {
    controller: 'Controller',
    service: 'Service',
    guard: 'Guard',
    pipe: 'Pipe',
    interceptor: 'Interceptor',
    middleware: 'Middleware',
    filter: 'Filter',
    module: 'Module',
  };
  return `${className}${suffixes[schematic] || toPascalCase(schematic)}`;
}

export function getArrayName(schematic: string): ModuleArrayName {
  switch (schematic) {
    case 'controller':
      return 'controllers';
    case 'module':
      return 'imports';
    default:
      return 'providers';
  }
}

export function getRelativeImportPath(fromPath: string, toPath: string): string {
  const fromDir = dirname(fromPath);
  let relativePath = relative(fromDir, toPath);
  relativePath = relativePath.replace(/\.ts$/, '').replace(/\\/g, '/');
  if (!relativePath.startsWith('.')) {
    relativePath = './' + relativePath;
  }
  return relativePath;
}

export function generateSpecFile(schematic: string, name: string, className: string): string {
  const importPath = `./${name}.${schematic}`;
  const suffix = getImportName(schematic, ''); // e.g. 'Controller'
  const entityName = `${className}${suffix}`;
  // Generated controllers and resolvers take their service through the constructor, so
  // build them with a minimal stub; every other schematic is constructible without arguments.
  const construction = schematic === 'controller'
    ? `new ${entityName}({ findAll: () => [] } as any)`
    : schematic === 'resolver'
      ? `new ${entityName}({} as any)`
      : `new ${entityName}()`;
  const needsBeforeEach = ['controller', 'service', 'guard', 'pipe', 'interceptor', 'middleware', 'module', 'filter', 'resolver'].includes(schematic);
  const ctor = needsBeforeEach
    ? `  let ${schematic}: ${entityName};\n\n  beforeEach(() => {\n    ${schematic} = ${construction};\n  });`
    : `  const ${schematic} = ${construction};`;

  return `import { describe, it, expect${needsBeforeEach ? ', beforeEach' : ''} } from 'bun:test';
import { ${entityName} } from '${importPath}';

describe('${entityName}', () => {
${ctor}

  it('should be defined', () => {
    expect(${schematic}).toBeDefined();
  });
});
`;
}
