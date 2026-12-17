import { readFile, writeFile } from 'fs/promises';

export type ModuleArrayName = 'imports' | 'controllers' | 'providers' | 'exports';

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** True when the module's import statements already bring `importName` into scope. */
function hasImportBinding(content: string, importName: string): boolean {
  const name = escapeRegex(importName);
  const importLine = new RegExp(`^\\s*import\\s+(?:type\\s+)?[^;]*\\b${name}\\b[^;]*;?\\s*$`, 'm');
  return importLine.test(content);
}

/** Insert an import statement after the last top-level import, or at the top. */
function insertImport(content: string, importStatement: string): string {
  // Match up to the semicolon + line end without swallowing the newline, so the blank line
  // that separates imports from the class stays where it was.
  const imports = [...content.matchAll(/^[ \t]*import\s[\s\S]*?;[ \t]*$/gm)];
  if (imports.length > 0) {
    const last = imports[imports.length - 1];
    const end = (last.index ?? 0) + last[0].length;
    return content.slice(0, end) + '\n' + importStatement + content.slice(end);
  }
  return importStatement + '\n' + content;
}

/**
 * Add a missing metadata property to the @Module({...}) object literal, e.g. `imports: [X],`.
 * Returns the index right after the closing `}` when the decorator object could not be parsed.
 */
function insertModuleProperty(content: string, property: string): string | null {
  const decorator = content.indexOf('@Module(');
  if (decorator === -1) return null;
  const openBrace = content.indexOf('{', decorator);
  if (openBrace === -1) return null;

  let depth = 0;
  let closeBrace = -1;
  let quote: string | null = null;
  for (let i = openBrace; i < content.length; i++) {
    const char = content[i];
    if (quote !== null) {
      if (char === '\\') { i++; continue; }
      if (char === quote) quote = null;
      continue;
    }
    if (char === "'" || char === '"' || char === '`') { quote = char; continue; }
    if (char === '{') depth++;
    else if (char === '}') {
      depth--;
      if (depth === 0) { closeBrace = i; break; }
    }
  }
  if (closeBrace === -1) return null;

  const body = content.slice(openBrace + 1, closeBrace);
  const trailingWhitespace = /\s*$/.exec(body)?.[0] ?? '';
  const trimmed = body.slice(0, body.length - trailingWhitespace.length);
  const closingIndent = /\n([ \t]*)$/.exec(trailingWhitespace)?.[1] ?? '';
  const existingIndent = /\n([ \t]+)\S/.exec(body)?.[1];
  const indent = existingIndent ?? closingIndent + '  ';

  if (trimmed.trim().length === 0) {
    const closing = closingIndent.length > 0 ? `\n${closingIndent}` : '\n';
    return content.slice(0, openBrace + 1) + `\n${indent}${property},` + closing + content.slice(closeBrace);
  }
  const needsComma = !trimmed.endsWith(',');
  const insertion = `${needsComma ? ',' : ''}\n${indent}${property},`;
  // content[0..closeBrace - trailingWhitespace.length] already ends at the trimmed body.
  return content.slice(0, closeBrace - trailingWhitespace.length) + insertion + trailingWhitespace + content.slice(closeBrace);
}

export async function addImportToModule(
  modulePath: string,
  importName: string,
  importPath: string,
  arrayName: ModuleArrayName
): Promise<{ success: boolean; message: string }> {
  try {
    const content = await readFile(modulePath, 'utf-8');

    const importStatement = `import { ${importName} } from '${importPath}';`;
    let newContent = content;

    if (!hasImportBinding(content, importName)) {
      newContent = insertImport(newContent, importStatement);
    }

    const arrayRegex = new RegExp(`(\\b${escapeRegex(arrayName)}\\s*:\\s*\\[)([^\\]]*)`, 's');
    const match = newContent.match(arrayRegex);

    if (!match) {
      // A minimal module (for example the `orbit new` AppModule) only declares the arrays it
      // uses. Create the missing array rather than leaving the generated class unregistered.
      const withArray = insertModuleProperty(newContent, `${arrayName}: [${importName}]`);
      if (withArray === null) {
        return { success: false, message: `Could not find ${arrayName} array in module` };
      }
      await writeFile(modulePath, withArray);
      return { success: true, message: `Added ${arrayName}: [${importName}] to module` };
    }

    const arrayContent = match[2].trim();
    const entryExists = new RegExp(`\\b${escapeRegex(importName)}\\b`).test(arrayContent);
    if (entryExists) {
      return { success: true, message: `${importName} already exists in ${arrayName}` };
    }

    let newArrayContent: string;
    if (arrayContent === '') {
      newArrayContent = importName;
    } else if (arrayContent.endsWith(',')) {
      newArrayContent = `${arrayContent} ${importName}`;
    } else {
      newArrayContent = `${arrayContent}, ${importName}`;
    }

    newContent = newContent.replace(arrayRegex, (_whole, prefix: string) => `${prefix}${newArrayContent}`);

    await writeFile(modulePath, newContent);
    return { success: true, message: `Added ${importName} to ${arrayName}` };
  } catch (error: any) {
    return { success: false, message: error?.message ?? String(error) };
  }
}

export async function findNearestModule(startPath: string): Promise<string | null> {
  const { dirname, join, resolve } = await import('path');
  const { statSync } = await import('fs');

  let currentDir = resolve(startPath);
  try {
    if (statSync(currentDir).isFile()) {
      currentDir = dirname(currentDir);
    }
  } catch {
    // Non-existent path: walk up from it as a directory.
  }

  const maxDepth = 10;
  let depth = 0;

  while (depth < maxDepth) {
    const appModulePath = join(currentDir, 'app.module.ts');
    try {
      if (await Bun.file(appModulePath).exists()) {
        return appModulePath;
      }
    } catch {}

    try {
      const glob = new Bun.Glob('*.module.ts');
      const candidates: string[] = [];
      for await (const file of glob.scan({ cwd: currentDir, onlyFiles: true })) {
        candidates.push(join(currentDir, file));
      }
      if (candidates.length > 0) {
        candidates.sort();
        return candidates[0];
      }
    } catch {}

    const parentDir = dirname(currentDir);
    if (parentDir === currentDir) break;
    currentDir = parentDir;
    depth++;
  }

  return null;
}

export function formatModuleUpdate(
  moduleName: string,
  importName: string,
  arrayName: string
): string {
  return `  Updated ${moduleName}: added ${importName} to ${arrayName}`;
}
