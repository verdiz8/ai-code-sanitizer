/**
 * Git diff parser — extracts changed file paths and line numbers
 * from `git diff` output for diff-aware validation mode.
 */

import { execSync } from 'node:child_process';
import * as path from 'node:path';

/**
 * Parse `git diff` to build a map of changed files → changed line numbers.
 * Only returns lines that were added or modified (not deleted).
 *
 * @param projectRoot — Absolute path to the git repo root.
 * @param baseRef — Git ref to diff against (e.g. `origin/main`, `HEAD~1`).
 * @returns Map of absolute file path → set of changed line numbers.
 */
export async function parseDiff(
  projectRoot: string,
  baseRef: string,
): Promise<Map<string, Set<number>>> {
  const changedLines = new Map<string, Set<number>>();

  try {
    // Unified diff format: -U0 shows only changed lines (no context)
    const diffOutput = execSync(
      `git diff ${baseRef}...HEAD --unified=0 -- '*.ts' '*.tsx' '*.js' '*.jsx'`,
      { cwd: projectRoot, encoding: 'utf-8', maxBuffer: 50 * 1024 * 1024 },
    );

    if (!diffOutput.trim()) {
      return changedLines;
    }

    let currentFile: string | null = null;

    for (const line of diffOutput.split('\n')) {
      // Match file headers: `+++ b/path/to/file.ts`
      const fileMatch = line.match(/^\+\+\+ b\/(.+)$/);
      if (fileMatch) {
        currentFile = path.resolve(projectRoot, fileMatch[1]);
        if (!changedLines.has(currentFile)) {
          changedLines.set(currentFile, new Set());
        }
        continue;
      }

      // Match hunk headers: `@@ -oldStart,oldCount +newStart,newCount @@`
      // We only care about the NEW (right-side) line numbers.
      const hunkMatch = line.match(/^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/);
      if (hunkMatch && currentFile) {
        const newStart = parseInt(hunkMatch[1], 10);
        const newCount = hunkMatch[2] ? parseInt(hunkMatch[2], 10) : 1;
        const lineSet = changedLines.get(currentFile)!;

        // All lines in the new hunk are considered "changed"
        for (let i = 0; i < newCount; i++) {
          lineSet.add(newStart + i);
        }
        continue;
      }

      // Also catch lines that were individually added (lines starting with `+`
      // but not `+++`). These are additions within a hunk that we already
      // captured above via the hunk header — but for precision we could
      // walk individual lines. For simplicity, we use hunk-level granularity:
      // every line in a new hunk is flagged.
    }
  } catch (err) {
    throw new Error(
      `Failed to run git diff against ${baseRef}: ${err instanceof Error ? err.message : err}`,
    );
  }

  return changedLines;
}

/**
 * Get the list of files that changed between HEAD and the base ref.
 * Useful as a fast pre-filter before running validators.
 */
export function getChangedFiles(
  projectRoot: string,
  baseRef: string,
): string[] {
  try {
    const output = execSync(
      `git diff --name-only ${baseRef}...HEAD -- '*.ts' '*.tsx' '*.js' '*.jsx'`,
      { cwd: projectRoot, encoding: 'utf-8' },
    );
    return output
      .trim()
      .split('\n')
      .filter(Boolean)
      .map((f) => path.resolve(projectRoot, f.trim()));
  } catch {
    return [];
  }
}
