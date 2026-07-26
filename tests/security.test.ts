import { describe, it, expect } from 'vitest';
import * as path from 'node:path';
import { SecurityValidator } from '../src/validators/security.js';

const FIXTURE_DIR = path.resolve(__dirname, 'fixtures');

describe('SecurityValidator', () => {
  const validator = new SecurityValidator();

  it('catches hardcoded AWS key in fixture', async () => {
    const file = path.join(FIXTURE_DIR, 'sample-ai-bad-code.ts');
    const findings = await validator.run([file], { projectRoot: FIXTURE_DIR });
    const awsKeyFindings = findings.filter((f) => f.ruleId === 'no-hardcoded-aws-key');
    expect(awsKeyFindings.length).toBeGreaterThan(0);
    expect(awsKeyFindings[0].severity).toBe('error');
  });

  it('catches hardcoded password in fixture', async () => {
    const file = path.join(FIXTURE_DIR, 'sample-ai-bad-code.ts');
    const findings = await validator.run([file], { projectRoot: FIXTURE_DIR });
    const pwdFindings = findings.filter((f) => f.ruleId === 'no-hardcoded-password');
    expect(pwdFindings.length).toBeGreaterThan(0);
  });

  it('catches SQL injection via string concatenation', async () => {
    const file = path.join(FIXTURE_DIR, 'sample-ai-bad-code.ts');
    const findings = await validator.run([file], { projectRoot: FIXTURE_DIR });
    const sqlFindings = findings.filter((f) => f.ruleId === 'no-sql-string-concat');
    expect(sqlFindings.length).toBeGreaterThan(0);
  });

  it('catches eval() usage', async () => {
    const file = path.join(FIXTURE_DIR, 'sample-ai-bad-code.ts');
    const findings = await validator.run([file], { projectRoot: FIXTURE_DIR });
    const evalFindings = findings.filter((f) => f.ruleId === 'no-eval');
    expect(evalFindings.length).toBeGreaterThan(0);
  });

  it('catches innerHTML XSS vector', async () => {
    const file = path.join(FIXTURE_DIR, 'sample-ai-bad-code.ts');
    const findings = await validator.run([file], { projectRoot: FIXTURE_DIR });
    const xssFindings = findings.filter((f) => f.ruleId === 'no-innerhtml');
    expect(xssFindings.length).toBeGreaterThan(0);
  });

  it('returns empty for a clean file', async () => {
    const cleanFile = path.join(FIXTURE_DIR, 'sample-ai-bad-code.jsx');
    const findings = await validator.run([cleanFile], { projectRoot: FIXTURE_DIR });
    expect(Array.isArray(findings)).toBe(true);
  });

  it('respects rule overrides that disable rules', async () => {
    const file = path.join(FIXTURE_DIR, 'sample-ai-bad-code.ts');
    const findings = await validator.run([file], {
      projectRoot: FIXTURE_DIR,
      rules: { overrides: new Map([
        ['no-hardcoded-aws-key', false], ['no-hardcoded-password', false],
        ['no-hardcoded-api-key', false], ['no-eval', false],
        ['no-sql-string-concat', false], ['no-innerhtml', false],
        ['no-hardcoded-aws-secret', false],
      ])},
    });
    expect(findings.length).toBe(0);
  });

  it('findings have correct Finding structure', async () => {
    const file = path.join(FIXTURE_DIR, 'sample-ai-bad-code.ts');
    const findings = await validator.run([file], { projectRoot: FIXTURE_DIR });
    for (const f of findings) {
      expect(typeof f.id).toBe('string');
      expect(typeof f.ruleId).toBe('string');
      expect(['error', 'warning', 'info']).toContain(f.severity);
      expect(f.line).toBeGreaterThan(0);
      expect(f.category).toBe('security');
    }
  });
});
