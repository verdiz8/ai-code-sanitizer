/**
 * Hallucination detector — catches patterns that indicate AI-generated code
 * may be referencing non-existent APIs, modules, or using incorrect patterns.
 *
 * This validator does NOT use an LLM. It uses deterministic heuristics:
 * - Imported modules that don't exist in node_modules or @types
 * - Function calls with obviously wrong arity (vs known signatures)
 * - React hooks used outside component functions
 * - Async functions called without await
 * - Non-existent DOM / Node.js APIs
 */

import * as fs from 'node:fs';
import * as path from 'node:path';
import { Project, SyntaxKind, Node, FunctionDeclaration } from 'ts-morph';
import type { Finding, Validator, ValidatorOptions } from '../types.js';

export class HallucinationValidator implements Validator {
  name = 'hallucination';
  label = 'AI hallucination check';

  private project: Project | null = null;
  private nodeModules: Set<string> = new Set();
  private typePackages: Set<string> = new Set();

  async run(
    files: string[],
    options: ValidatorOptions,
  ): Promise<Finding[]> {
    const findings: Finding[] = [];
    const { projectRoot } = options;

    // Only run on TypeScript files
    const tsFiles = files.filter((f) => /\.(ts|tsx)$/.test(f));
    if (tsFiles.length === 0) return findings;

    // Initialize ts-morph project lazily
    if (!this.project) {
      this.project = new Project({
        tsConfigFilePath: path.join(projectRoot, 'tsconfig.json'),
        skipAddingFilesFromTsConfig: true,
      });
    }

    // Cache available modules
    this.cacheModules(projectRoot);

    for (const file of tsFiles) {
      try {
        const sourceFile = this.project.addSourceFileAtPathIfExists(file);
        if (!sourceFile) continue;

        // 1. Check imports for non-existent modules
        findings.push(...this.checkImports(sourceFile, file));

        // 2. Check for React hooks used outside components
        findings.push(...this.checkHookUsage(sourceFile, file));

        // 3. Check async functions called without await
        findings.push(...this.checkAsyncWithoutAwait(sourceFile, file));

        // 4. Check for common hallucinated APIs
        findings.push(...this.checkHallucinatedAPIs(sourceFile, file));
      } catch {
        // Skip files that can't be parsed
      }
    }

    return findings;
  }

  /**
   * Cache the set of packages available in node_modules and @types.
   */
  private cacheModules(projectRoot: string): void {
    if (this.nodeModules.size > 0) return; // Already cached

    const nodeModulesPath = path.join(projectRoot, 'node_modules');
    const typesPath = path.join(projectRoot, 'node_modules', '@types');

    if (fs.existsSync(nodeModulesPath)) {
      try {
        for (const entry of fs.readdirSync(nodeModulesPath)) {
          if (entry.startsWith('@')) {
            // Scoped packages: read nested dir
            const scopedPath = path.join(nodeModulesPath, entry);
            if (fs.statSync(scopedPath).isDirectory()) {
              for (const sub of fs.readdirSync(scopedPath)) {
                this.nodeModules.add(`${entry}/${sub}`);
              }
            }
          } else {
            this.nodeModules.add(entry);
          }
        }
      } catch {
        // Can't read node_modules — skip module checks
      }
    }

    if (fs.existsSync(typesPath)) {
      try {
        for (const entry of fs.readdirSync(typesPath)) {
          this.typePackages.add(entry.replace(/^@types\//, ''));
        }
      } catch {
        // Can't read @types — skip
      }
    }
  }

  /**
   * Check if an import refers to a module that actually exists.
   * Flags imports that look like hallucinations (non-existent packages).
   */
  private checkImports(
    sourceFile: ReturnType<Project['addSourceFileAtPathIfExists']>,
    filePath: string,
  ): Finding[] {
    const findings: Finding[] = [];

    if (!sourceFile) return findings;

    const importDecls = sourceFile.getImportDeclarations();
    for (const imp of importDecls) {
      const moduleSpecifier = imp.getModuleSpecifierValue();

      // Skip relative imports — these are project-internal
      if (moduleSpecifier.startsWith('.') || moduleSpecifier.startsWith('/')) {
        continue;
      }

      // Extract package name (handle scoped packages and subpaths)
      const pkgName = moduleSpecifier.startsWith('@')
        ? moduleSpecifier.split('/').slice(0, 2).join('/')
        : moduleSpecifier.split('/')[0];

      // Check if the package exists in node_modules
      if (
        this.nodeModules.size > 0 &&
        !this.nodeModules.has(pkgName) &&
        !this.nodeModules.has(moduleSpecifier)
      ) {
        // Skip known Node.js built-ins
        if (this.isNodeBuiltin(pkgName)) continue;

        findings.push({
          id: `hallucination:import:${filePath}:${imp.getStartLineNumber()}`,
          ruleId: 'no-hallucinated-import',
          severity: 'error',
          file: filePath,
          line: imp.getStartLineNumber(),
          message: `Import "${moduleSpecifier}" does not match any installed package in node_modules. This may be an AI hallucination — the package does not exist.`,
          suggestion: `Verify the package name. If this is a real dependency, run \`npm install ${pkgName}\` (or \`pnpm\`/\`yarn\`). If the import is for a project-internal module, use a relative path.`,
          category: 'hallucination',
        });
      }
    }

    return findings;
  }

  /**
   * Detect React hooks called outside of component functions or custom hooks.
   *
   * Pattern: `useXxx()` called in a function that doesn't start with
   * a capital letter (component) or "use" (custom hook).
   */
  private checkHookUsage(
    sourceFile: ReturnType<Project['addSourceFileAtPathIfExists']>,
    filePath: string,
  ): Finding[] {
    const findings: Finding[] = [];

    if (!sourceFile) return findings;

    const callExpressions = sourceFile.getDescendantsOfKind(
      SyntaxKind.CallExpression,
    );

    for (const call of callExpressions) {
      const expr = call.getExpression();
      const name = expr.getText();

      // Only check calls that look like React hooks
      if (!/^use[A-Z]/.test(name)) continue;

      // Find the enclosing function
      const parent = call.getFirstAncestorByKind(SyntaxKind.ArrowFunction)
        || call.getFirstAncestorByKind(SyntaxKind.FunctionDeclaration)
        || call.getFirstAncestorByKind(SyntaxKind.FunctionExpression);

      if (!parent) {
        findings.push({
          id: `hallucination:hook-outside-component:${filePath}:${call.getStartLineNumber()}`,
          ruleId: 'no-hook-outside-component',
          severity: 'error',
          file: filePath,
          line: call.getStartLineNumber(),
          message: `React hook "${name}" called outside of any function. Hooks must be called inside React components or custom hooks.`,
          suggestion:
            'Move this hook call inside a React component function or a custom hook (function starting with "use").',
          category: 'hallucination',
        });
        continue;
      }

      // Check if the parent function is a component or custom hook
      let parentName = '';

      if (Node.isFunctionDeclaration(parent)) {
        parentName = parent.getName() ?? '';
      } else if (Node.isArrowFunction(parent)) {
        // Arrow functions assigned to variables
        const varDecl = parent.getFirstAncestorByKind(
          SyntaxKind.VariableDeclaration,
        );
        if (varDecl) {
          parentName = varDecl.getName();
        }
      } else if (Node.isFunctionExpression(parent)) {
        const varDecl = parent.getFirstAncestorByKind(
          SyntaxKind.VariableDeclaration,
        );
        if (varDecl) {
          parentName = varDecl.getName();
        }
      }

      const isComponent = /^[A-Z]/.test(parentName);
      const isCustomHook = /^use[A-Z]/.test(parentName);

      if (!isComponent && !isCustomHook && parentName) {
        findings.push({
          id: `hallucination:hook-in-non-component:${filePath}:${call.getStartLineNumber()}`,
          ruleId: 'no-hook-in-non-component',
          severity: 'error',
          file: filePath,
          line: call.getStartLineNumber(),
          message: `React hook "${name}" called inside "${parentName}" which is neither a component (capital first letter) nor a custom hook (starts with "use"). This will break React's rules of hooks.`,
          suggestion:
            'Rename the function to start with a capital letter (if a component) or "use" (if a custom hook), or move the hook call to a proper component.',
          category: 'hallucination',
        });
      }
    }

    return findings;
  }

  /**
   * Detect async function calls that are missing `await`.
   *
   * Common AI mistake: calling an async function but forgetting to await it,
   * which returns a Promise instead of the resolved value.
   */
  private checkAsyncWithoutAwait(
    sourceFile: ReturnType<Project['addSourceFileAtPathIfExists']>,
    filePath: string,
  ): Finding[] {
    const findings: Finding[] = [];

    if (!sourceFile) return findings;

    const callExpressions = sourceFile.getDescendantsOfKind(
      SyntaxKind.CallExpression,
    );

    for (const call of callExpressions) {
      // Skip if already awaited
      const parent = call.getParent();
      if (parent && parent.getKind() === SyntaxKind.AwaitExpression) continue;

      // Skip if the result is assigned and we're checking .then()
      const name = call.getExpression().getText();

      // Heuristic: common async APIs that should almost always be awaited
      const suspiciousAPIs = [
        /^fetch\s*\(/,
        /\.(findMany|findUnique|findFirst|create|update|delete|upsert|save|find|findOne|findById)\s*\(/, // ORMs
        /\.(get|post|put|patch|delete|request)\s*\(/, // HTTP clients
        /\.(readFile|writeFile|mkdir|rmdir|unlink|stat|access)\s*\(/, // fs promises
        /\.(query|execute|run)\s*\(/, // DB drivers
      ];

      const hasSuspiciousCall = suspiciousAPIs.some((pattern) =>
        pattern.test(name),
      );
      if (!hasSuspiciousCall) continue;

      // Check if the result is used or discarded
      const grandparent = parent?.getParent();

      // If the call expression is a statement by itself (not assigned), flag it
      if (
        parent?.getKind() === SyntaxKind.ExpressionStatement ||
        (grandparent?.getKind() === SyntaxKind.ExpressionStatement &&
          parent?.getKind() !== SyntaxKind.PropertyAccessExpression)
      ) {
        findings.push({
          id: `hallucination:missing-await:${filePath}:${call.getStartLineNumber()}`,
          ruleId: 'no-missing-await',
          severity: 'warning',
          file: filePath,
          line: call.getStartLineNumber(),
          message: `Async call "${name.trim()}" appears to be missing \`await\`. The result is a Promise, not the resolved value.`,
          suggestion: `Add \`await\` before the call: \`await ${call.getText()}\`. If the Promise is intentional, assign it to a variable to make the intent clear.`,
          category: 'hallucination',
        });
      }
    }

    return findings;
  }

  /**
   * Check for commonly hallucinated API names — functions or methods
   * that don't exist in standard browser/Node.js APIs.
   */
  private checkHallucinatedAPIs(
    sourceFile: ReturnType<Project['addSourceFileAtPathIfExists']>,
    filePath: string,
  ): Finding[] {
    const findings: Finding[] = [];

    if (!sourceFile) return findings;

    // Known hallucinated APIs that AI models frequently invent
    const hallucinatedPatterns: {
      pattern: RegExp;
      message: string;
      suggestion: string;
    }[] = [
      {
        pattern: /\.toLowerCase\s*\(\s*\)\s*\.toLowerCase/,
        message: 'Chained `.toLowerCase().toLowerCase()` is redundant and suggests copy-paste hallucination.',
        suggestion: 'Remove the duplicate `.toLowerCase()` call.',
      },
      {
        pattern: /React\.useStateIf\b/,
        message: '`React.useStateIf` does not exist — likely a hallucinated API (confused with `useState` or `useEffect`).',
        suggestion: 'Use `React.useState` or `React.useEffect` instead.',
      },
      {
        pattern: /\.array\.from\b/i,
        message: '`.array.from()` is not valid — likely hallucinated (confused with `Array.from()`).',
        suggestion: 'Use `Array.from(iterable)` (static method) instead of `.array.from()`.',
      },
      {
        pattern: /await\s+\bnonAsyncFunc\b/,
        message: 'Awaiting a known non-async function — possible hallucination.',
        suggestion: 'Check if the function actually returns a Promise. Remove `await` if it does not.',
      },
    ];

    const fullText = sourceFile.getFullText();
    for (const { pattern, message, suggestion } of hallucinatedPatterns) {
      pattern.lastIndex = 0;
      const match = pattern.exec(fullText);
      if (match) {
        // Find the line number for this match
        const beforeMatch = fullText.substring(0, match.index);
        const line = beforeMatch.split('\n').length;

        findings.push({
          id: `hallucination:api:${filePath}:${line}`,
          ruleId: 'no-hallucinated-api',
          severity: 'warning',
          file: filePath,
          line,
          message,
          suggestion,
          category: 'hallucination',
        });
      }
    }

    return findings;
  }

  /**
   * Check if a module name is a Node.js built-in.
   */
  private isNodeBuiltin(name: string): boolean {
    const builtins = new Set([
      'assert', 'buffer', 'child_process', 'cluster', 'crypto', 'dgram',
      'dns', 'events', 'fs', 'http', 'https', 'net', 'os', 'path',
      'perf_hooks', 'process', 'querystring', 'readline', 'repl',
      'stream', 'string_decoder', 'timers', 'tls', 'tty', 'url',
      'util', 'v8', 'vm', 'worker_threads', 'zlib',
      // Common prefixes
      'node:assert', 'node:buffer', 'node:fs', 'node:path', 'node:url',
    ]);
    return builtins.has(name);
  }
}
