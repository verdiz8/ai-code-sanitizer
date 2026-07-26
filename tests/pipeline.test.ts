import { describe, it, expect } from 'vitest';
import * as path from 'node:path';
import { SecurityValidator } from '../src/validators/security.js';
import type { Finding } from '../src/types.js';

const FIXTURE_DIR = path.resolve(__dirname, 'fixtures');

describe('SecurityValidator against fixture', () => {
  it('finds multiple categories of issues', async () => {
    const validator = new SecurityValidator();
    const file = path.join(FIXTURE_DIR, 'sample-ai-bad-code.ts');
    const findings = await validator.run([file], { projectRoot: FIXTURE_DIR });
    const ruleIds = new Set(findings.map((f) => f.ruleId));
    expect(ruleIds.has('no-hardcoded-aws-key')).toBe(true);
    expect(ruleIds.has('no-hardcoded-password')).toBe(true);
    expect(ruleIds.has('no-sql-string-concat')).toBe(true);
    expect(ruleIds.has('no-eval')).toBe(true);
    expect(ruleIds.has('no-innerhtml')).toBe(true);
  });
});

describe('Severity filtering', () => {
  function mf(overrides: Partial<Finding> = {}): Finding {
    return { id: 't:1', ruleId: 'r', severity: 'warning', file: 'f.ts', line: 1, message: 'm', category: 'security', ...overrides };
  }
  function filterFindings(findings: Finding[], minSeverity: 'error' | 'warning' | 'info'): Finding[] {
    const rank = { error: 0, warning: 1, info: 2 };
    return findings.filter((f) => rank[f.severity] <= rank[minSeverity]);
  }
  it('filters out info when minSeverity is warning', () => {
    const f = [mf({id:'1',severity:'error'}), mf({id:'2',severity:'warning'}), mf({id:'3',severity:'info'})];
    expect(filterFindings(f, 'warning').length).toBe(2);
  });
  it('only shows errors when minSeverity is error', () => {
    const f = [mf({id:'1',severity:'error'}), mf({id:'2',severity:'warning'})];
    expect(filterFindings(f, 'error').length).toBe(1);
  });
});

describe('Baseline suppression', () => {
  function mf(id: string): Finding {
    return { id, ruleId: 'r', severity: 'warning', file: 'f.ts', line: 1, message: 'm', category: 'security' };
  }
  function filterAgainstBaseline(findings: Finding[], baseline: Finding[]): Finding[] {
    const ids = new Set(baseline.map((f) => f.id));
    return findings.filter((f) => !ids.has(f.id));
  }
  it('suppresses findings in the baseline', () => {
    const b = [mf('old:1'), mf('old:2')];
    const c = [mf('old:1'), mf('old:2'), mf('new:3')];
    expect(filterAgainstBaseline(c, b).length).toBe(1);
  });
  it('returns all when baseline is empty', () => {
    expect(filterAgainstBaseline([mf('a'),mf('b')], []).length).toBe(2);
  });
});
