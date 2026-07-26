import { describe, it, expect } from 'vitest';
import type { Finding, PipelineResult } from '../src/types.js';
import { MarkdownReporter } from '../src/reporters/markdown.js';

function mf(overrides: Partial<Finding> = {}): Finding {
  return { id:'t:1', ruleId:'no-hardcoded-secret', severity:'error', file:'src/foo.ts', line:42, message:'A secret was found.', suggestion:'Use env var.', category:'security', ...overrides };
}

describe('MarkdownReporter', () => {
  const reporter = new MarkdownReporter();
  it('produces clean report for zero findings', () => {
    const s = { errors:0, warnings:0, infos:0, total:0 };
    const o = reporter.generate([], s, 150);
    expect(o).toContain('CLEAN');
    expect(o).toContain('ai-code-sanitizer');
  });
  it('shows BLOCKING header when errors exist', () => {
    const o = reporter.generate([mf({severity:'error',ruleId:'no-eval'})], {errors:1,warnings:0,infos:0,total:1}, 100);
    expect(o).toContain('BLOCKING');
  });
  it('shows WARNING header when only warnings', () => {
    const o = reporter.generate([mf({severity:'warning'})], {errors:0,warnings:1,infos:0,total:1}, 100);
    expect(o).toContain('WARNING');
  });
  it('includes severity emoji', () => {
    const o = reporter.generate([mf({severity:'error'}), mf({id:'2',severity:'warning'}), mf({id:'3',severity:'info'})], {errors:1,warnings:1,infos:1,total:3}, 100);
    expect(o).toContain('🔴'); expect(o).toContain('🟡'); expect(o).toContain('🔵');
  });
  it('groups findings by file', () => {
    const o = reporter.generate([mf({file:'src/a.ts'}), mf({id:'2',file:'src/b.ts'})], {errors:0,warnings:0,infos:2,total:2}, 100);
    expect(o).toContain('src/a.ts'); expect(o).toContain('src/b.ts');
  });
});
