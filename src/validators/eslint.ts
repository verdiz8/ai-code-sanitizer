/**
 * ESLint validator — runs ESLint programmatically and converts results
 * into the sanitizer's Finding format.
 *
 * Catches: code style, best practices, potential bugs, and any rules
 * configured in the project's ESLint config.
 */

import { execSync } from 'node:child_process';
import * as path from 'node:path';
import type { Finding, Validator, ValidatorOptions } from '../types.js';

export class ESLintValidator implements Validator {
  name = 'eslint';
  label = 'ESLint';

  async run(
    files: string[],
    options: ValidatorOptions,
  ): Promise<Finding[]> {
    const findings: Finding[] = [];
    const { projectRoot } = options;

    // Check if ESLint is configured in the project
    const hasConfig = this.hasESLintConfig(projectRoot);
    if (!hasConfig) {
      return findings; // Silently skip — not every project uses ESLint
    }

    // Only run on files that ESLint can actually process
    const lintableFiles = files.filter((f) =>
      /\.(ts|tsx|js|jsx|mjs|cjs)$/.test(f),
    );
    if (lintableFiles.length === 0) return findings;

    try {
      // Run ESLint with JSON formatter for machine-parseable output
      const args = [
        'eslint',
        '--format',
        'json',
        '--no-error-on-unmatched-pattern',
        ...lintableFiles.map((f) => path.relative(projectRoot, f)),
      ];

      const output = execSync(args.join(' '), {
        cwd: projectRoot,
        encoding: 'utf-8',
        stdio: 'pipe',
        env: { ...process.env },
      });

      const results: ESLintResult[] = JSON.parse(output || '[]');
      findings.push(...this.convertResults(results, projectRoot, lintableFiles));
    } catch (err) {
      // ESLint exits with code 1 when lint errors are found — that's expected.
      // The JSON output is still on stdout.
      const stdout =
        err instanceof Error && 'stdout' in err
          ? (err as { stdout: string }).stdout
          : '';

      if (stdout) {
        try {
          const results: ESLintResult[] = JSON.parse(stdout);
          findings.push(...this.convertResults(results, projectRoot, lintableFiles));
        } catch {
          // Output wasn't JSON — probably a config error
          console.error(`⚠ ESLint produced non-JSON output. Skipping.`);
        }
      }
    }

    return findings;
  }

  /**
   * Check if the project has an ESLint config file.
   */
  private hasESLintConfig(projectRoot: string): boolean {
    const fs = require('node:fs');
    const configFiles = [
      '.eslintrc.js', '.eslintrc.cjs', '.eslintrc.yaml', '.eslintrc.yml',
      '.eslintrc.json', '.eslintrc', 'eslint.config.js', 'eslint.config.mjs',
      'eslint.config.cjs', 'eslint.config.ts',
    ];
    for (const cf of configFiles) {
      if (fs.existsSync(path.join(projectRoot, cf))) return true;
    }
    // Also check package.json for eslintConfig
    try {
      const pkg = JSON.parse(
        fs.readFileSync(path.join(projectRoot, 'package.json'), 'utf-8'),
      );
      if (pkg.eslintConfig) return true;
    } catch {
      // no package.json — fine
    }
    return false;
  }

  /**
   * Convert ESLint's native JSON output to our Finding format.
   */
  private convertResults(
    results: ESLintResult[],
    projectRoot: string,
    _files: string[],
  ): Finding[] {
    const findings: Finding[] = [];

    for (const result of results) {
      for (const message of result.messages) {
        findings.push({
          id: `eslint:${message.ruleId ?? 'unknown'}:${result.filePath}:${message.line}:${message.column}`,
          ruleId: `eslint:${message.ruleId ?? 'unknown'}`,
          severity:
            message.severity === 2
              ? 'error'
              : message.severity === 1
                ? 'warning'
                : 'info',
          file: path.isAbsolute(result.filePath)
            ? result.filePath
            : path.resolve(projectRoot, result.filePath),
          line: message.line,
          column: message.column,
          message: message.message,
          suggestion: message.fix
            ? `Auto-fix available. Suggestion: ${message.suggestion ?? 'apply --fix'}`
            : undefined,
          category: 'eslint',
        });
      }
    }

    return findings;
  }
}

/** Minimal ESLint JSON output type — what we actually consume. */
interface ESLintResult {
  filePath: string;
  messages: {
    ruleId: string | null;
    severity: number; // 1 = warn, 2 = error
    message: string;
    line: number;
    column: number;
    fix?: unknown;
    suggestion?: string;
  }[];
}
