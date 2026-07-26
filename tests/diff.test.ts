import { describe, it, expect } from 'vitest';

function parseHunkHeaders(diffOutput: string): Map<string, number[]> {
  const changedLines = new Map<string, number[]>();
  let currentFile: string | null = null;
  for (const line of diffOutput.split('\n')) {
    const fileMatch = line.match(/^\+\+\+ b\/(.+)$/);
    if (fileMatch) { currentFile = fileMatch[1]; if (!changedLines.has(currentFile)) changedLines.set(currentFile, []); continue; }
    const hunkMatch = line.match(/^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/);
    if (hunkMatch && currentFile) {
      const newStart = parseInt(hunkMatch[1], 10);
      const newCount = hunkMatch[2] ? parseInt(hunkMatch[2], 10) : 1;
      const lines = changedLines.get(currentFile)!;
      for (let i = 0; i < newCount; i++) lines.push(newStart + i);
    }
  }
  return changedLines;
}

describe('DiffParser: hunk header parsing', () => {
  it('parses a single hunk with count', () => {
    const diff = 'diff --git a/src/foo.ts b/src/foo.ts\n--- a/src/foo.ts\n+++ b/src/foo.ts\n@@ -10,5 +10,7 @@';
    const result = parseHunkHeaders(diff);
    expect(result.get('src/foo.ts')).toEqual([10,11,12,13,14,15,16]);
  });
  it('parses hunk without count (defaults to 1)', () => {
    const diff = '--- a/src/bar.ts\n+++ b/src/bar.ts\n@@ -5 +5 @@';
    const result = parseHunkHeaders(diff);
    expect(result.get('src/bar.ts')).toEqual([5]);
  });
  it('parses multiple files', () => {
    const diff = '--- a/src/a.ts\n+++ b/src/a.ts\n@@ -1,3 +1,3 @@\n--- a/src/b.ts\n+++ b/src/b.ts\n@@ -10 +10,2 @@';
    const result = parseHunkHeaders(diff);
    expect(result.get('src/a.ts')).toEqual([1,2,3]);
    expect(result.get('src/b.ts')).toEqual([10,11]);
  });
  it('returns empty map for empty diff', () => {
    expect(parseHunkHeaders('').size).toBe(0);
  });
});
