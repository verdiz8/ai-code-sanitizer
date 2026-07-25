/**
 * Conventions validator — checks project-specific rules defined in
 * `.sanitizerrc` config files.
 *
 * Supports:
 * - File naming conventions (kebab-case, PascalCase, etc.)
 * - Directory structure rules
 * - Forbidden dependency patterns
 * - Required file companions (e.g. every .tsx needs a .test.tsx)
 */

import * as fs from 'node:fs';
import * as path from 'node:path';
import type { Finding, Validator, ValidatorOptions, RuleDefinition } from '../types.js';

/** Configuration loaded from .sanitizerrc. */
interface ConventionsConfig {
  fileNaming?: {
    pattern: string;
    message: string;
    severity: 'error' | 'warning' | 'info';
    exclude?: string[];
  }[];
  forbiddenImports?: {
    pattern: string;
    from?: string[];
    message: string;
    severity: 'error' | 'warning' | 'info';
  }[];
  requireCompanion?: {
    /** e.g. "\.tsx$" */
    target: string;
    /** e.g. "\.test\.tsx?$" */
    companion: string;
    message: string;
    severity: 'error' | 'warning' | 'info';
  }[];
}

export class ConventionsValidator implements Validator {
  name = 'conventions';
  label = 'Project conventions';

  async run(
    files: string[],
    options: ValidatorOptions,
  ): Promise<Finding[]> {
    const findings: Finding[] = [];
    const { projectRoot } = options;

    // Load config from .sanitizerrc
    const config = this.loadConfig(projectRoot);
    if (!config) return findings;

    for (const file of files) {
      const relPath = path.relative(projectRoot, file);

      // 1. File naming conventions
      findings.push(
        ...this.checkFileNaming(file, relPath, config.fileNaming),
      );

      // 2. Forbidden imports
      findings.push(
        ...this.checkForbiddenImports(file, relPath, config.forbiddenImports),
      );
    }

    // 3. Required companion files (needs the full file list)
    findings.push(
      ...this.checkCompanionFiles(files, projectRoot, config.requireCompanion),
    );

    return findings;
  }

  /**
   * Load conventions config from .sanitizerrc (JSON or JS).
   */
  private loadConfig(projectRoot: string): ConventionsConfig | null {
    const candidates = [
      '.sanitizerrc',
      '.sanitizerrc.json',
      '.sanitizerrc.js',
      '.sanitizerrc.cjs',
    ];

    for (const candidate of candidates) {
      const configPath = path.join(projectRoot, candidate);
      if (!fs.existsSync(configPath)) continue;

      try {
        if (candidate.endsWith('.js') || candidate.endsWith('.cjs')) {
          // eslint-disable-next-line @typescript-eslint/no-require-imports
          return require(configPath) as ConventionsConfig;
        }
        return JSON.parse(
          fs.readFileSync(configPath, 'utf-8'),
        ) as ConventionsConfig;
      } catch {
        console.error(
          `⚠ Could not parse ${candidate}. Check the file syntax.`,
        );
        return null;
      }
    }

    return null;
  }

  /**
   * Check that file names match configured patterns.
   */
  private checkFileNaming(
    absPath: string,
    relPath: string,
    rules: ConventionsConfig['fileNaming'] = [],
  ): Finding[] {
    const findings: Finding[] = [];
    const fileName = path.basename(absPath);

    for (const rule of rules) {
      // Check if excluded
      if (rule.exclude?.some((ex) => new RegExp(ex).test(relPath))) continue;

      const pattern = new RegExp(rule.pattern);
      if (!pattern.test(fileName)) {
        findings.push({
          id: `convention:file-naming:${relPath}`,
          ruleId: 'convention:file-naming',
          severity: rule.severity,
          file: absPath,
          line: 1,
          message: rule.message.replace('{file}', relPath),
          suggestion: `Rename the file to match the pattern: ${rule.pattern}`,
          category: 'convention',
        });
      }
    }

    return findings;
  }

  /**
   * Check for forbidden import patterns in source files.
   */
  private checkForbiddenImports(
    absPath: string,
    relPath: string,
    rules: ConventionsConfig['forbiddenImports'] = [],
  ): Finding[] {
    const findings: Finding[] = [];

    if (rules.length === 0) return findings;

    try {
      const content = fs.readFileSync(absPath, 'utf-8');
      const lines = content.split('\n');

      for (const rule of rules) {
        // Check if file is in the "from" scope
        if (rule.from?.length) {
          const inScope = rule.from.some((scope) =>
            new RegExp(scope).test(relPath),
          );
          if (!inScope) continue;
        }

        const pattern = new RegExp(rule.pattern, 'g');
        for (let i = 0; i < lines.length; i++) {
          pattern.lastIndex = 0;
          if (pattern.test(lines[i])) {
            findings.push({
              id: `convention:forbidden-import:${relPath}:${i + 1}`,
              ruleId: 'convention:forbidden-import',
              severity: rule.severity,
              file: absPath,
              line: i + 1,
              message: rule.message,
              suggestion: `Remove or replace the forbidden import pattern: ${rule.pattern}`,
              category: 'convention',
            });
          }
        }
      }
    } catch {
      // Can't read file — skip
    }

    return findings;
  }

  /**
   * Check that files have required companion files.
   * E.g. every `.tsx` component should have a `.test.tsx` test.
   */
  private checkCompanionFiles(
    files: string[],
    projectRoot: string,
    rules: ConventionsConfig['requireCompanion'] = [],
  ): Finding[] {
    const findings: Finding[] = [];

    for (const rule of rules) {
      const targetPattern = new RegExp(rule.target);
      const companionPattern = new RegExp(rule.companion);

      const targetFiles = files.filter((f) => {
        const rel = path.relative(projectRoot, f);
        return targetPattern.test(rel);
      });

      for (const target of targetFiles) {
        const companionPath = target.replace(targetPattern, (match: string) => {
          // Simple replacement: strip the target extension and add companion pattern
          // This is a heuristic — exact behavior is config-driven
          return match.replace(/\.[^.]+$/, '') + '.test' + path.extname(match);
        });

        // Check if the companion exists in our file list
        const hasCompanion = files.some((f) => {
          const absCompanion = path.resolve(projectRoot, companionPath);
          return f === absCompanion;
        });

        if (!hasCompanion) {
          const relTarget = path.relative(projectRoot, target);
          findings.push({
            id: `convention:missing-companion:${relTarget}`,
            ruleId: 'convention:missing-companion',
            severity: rule.severity,
            file: target,
            line: 1,
            message: rule.message.replace('{file}', relTarget),
            suggestion: `Create a companion file matching: ${rule.companion}`,
            category: 'convention',
          });
        }
      }
    }

    return findings;
  }
}
