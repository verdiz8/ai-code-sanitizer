/**
 * TypeScript compiler validator — runs `tsc --noEmit` and parses diagnostic output.
 *
 * Catches: type errors, missing imports, wrong function signatures,
 * incorrect generic usage, and all other compiler-detected issues.
 */

import { execSync } from 'node:child_process';
import type { Finding, Validator, ValidatorOptions } from '../types.js';

export class TypeScriptValidator implements Validator {
  name = 'typescript';
  label = 'TypeScript compiler';

  async run(
    files: string[],
    options: ValidatorOptions,
  ): Promise<Finding[]> {
    const findings: Finding[] = [];
    const { projectRoot } = options;

    // Find tsconfig — try project root first, then walk up
    const tsconfigPath = this.findTsconfig(projectRoot);
    if (!tsconfigPath) {
      // No tsconfig — skip type checking entirely
      return findings;
    }

    try {
      // Run tsc with --noEmit to get diagnostics without emitting files
      execSync(`npx tsc --noEmit --pretty false`, {
        cwd: projectRoot,
        encoding: 'utf-8',
        stdio: 'pipe',
      });
      // No output = no errors
    } catch (err) {
      const stderr =
        err instanceof Error && 'stderr' in err
          ? (err as { stderr: string }).stderr
          : '';
      const stdout =
        err instanceof Error && 'stdout' in err
          ? (err as { stdout: string }).stdout
          : '';

      const output = stderr || stdout || String(err);
      findings.push(...this.parseTscOutput(output, files, projectRoot));
    }

    return findings;
  }

  /**
   * Find tsconfig.json in or above the project root.
   */
  private findTsconfig(root: string): string | null {
    const fs = require('node:fs');
    const path = require('node:path');
    let current = root;
    for (let i = 0; i < 10; i++) {
      const candidate = path.join(current, 'tsconfig.json');
      if (fs.existsSync(candidate)) return candidate;
      const parent = path.dirname(current);
      if (parent === current) break;
      current = parent;
    }
    return null;
  }

  /**
   * Parse `tsc` output into structured findings.
   *
   * TSC output format (without --pretty):
   *   src/file.ts(12,5): error TS2345: Argument of type 'string' is not assignable...
   *   src/file.ts(3,8): warning TS6133: 'x' is declared but never used...
   */
  private parseTscOutput(
    output: string,
    _files: string[],
    _projectRoot: string,
  ): Finding[] {
    const findings: Finding[] = [];
    const lines = output.split('\n');

    // Regex matches: `relative/path.ts(line,col): error TS1234: message`
    const tscPattern =
      /^(.+?)\((\d+),(\d+)\):\s+(error|warning)\s+TS(\d+):\s+(.+)$/;

    for (const line of lines) {
      const match = line.match(tscPattern);
      if (!match) continue;

      const [, file, lineNum, colNum, level, code, message] = match;

      findings.push({
        id: `TS${code}:${file}:${lineNum}:${colNum}`,
        ruleId: `tsc:TS${code}`,
        severity: level === 'error' ? 'error' : 'warning',
        file: file,
        line: parseInt(lineNum, 10),
        column: parseInt(colNum, 10),
        message: message.trim(),
        category: 'typescript',
        suggestion: this.getSuggestion(`TS${code}`, message.trim()),
      });
    }

    return findings;
  }

  /**
   * Provide fix suggestions for common TS errors.
   */
  private getSuggestion(code: string, message: string): string | undefined {
    const suggestions: Record<string, string> = {
      TS2345: 'Check if the argument type matches the expected parameter type. Consider adding a type assertion or fixing the upstream type.',
      TS2322: 'The assigned value type does not match the expected type. Check the type definition or update the value.',
      TS2339: 'This property does not exist on the type. It may be a hallucinated API — verify against the type definitions.',
      TS2554: 'Wrong number of arguments. The function signature may have been misremembered — check the actual definition.',
      TS2304: 'Cannot find name. This may be a hallucinated import or reference — verify the module/type actually exists.',
      TS6133: 'Variable is declared but never used. Remove the unused declaration.',
      TS18046: 'This value may be null/undefined. Add a null check or use optional chaining.',
      TS2532: 'Possible undefined value. Guard the access with a null check.',
    };

    // Partial match on common patterns
    for (const [key, suggestion] of Object.entries(suggestions)) {
      if (code === key) return suggestion;
    }

    // Generic fallback for hallucination-related errors
    if (
      message.includes('does not exist') ||
      message.includes('Cannot find') ||
      message.includes('not assignable')
    ) {
      return 'This may be an AI hallucination — verify the type, import, or API against official documentation.';
    }

    return undefined;
  }
}
