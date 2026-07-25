/**
 * Rule pack: security-baseline
 *
 * Security rules that should be enabled on every project.
 * Catches secrets exposure, injection vectors, and unsafe patterns
 * that AI code generators frequently reproduce from training data.
 */

import type { RulePack } from '../types.js';

export const securityBaselineRules: RulePack = {
  name: 'security-baseline',
  label: 'Security Baseline',
  description:
    'Essential security rules for AI-generated code: secrets detection, injection prevention, unsafe eval, and path traversal protection.',

  rules: [
    {
      id: 'no-hardcoded-aws-key',
      description:
        'Detect hardcoded AWS access key IDs (AKIA... pattern). AI training data includes repos with leaked keys.',
      severity: 'error',
      category: 'security',
      enabled: true,
    },
    {
      id: 'no-hardcoded-aws-secret',
      description:
        'Detect potential AWS secret access keys (40-char base64 strings). Immediately revoke any found keys.',
      severity: 'error',
      category: 'security',
      enabled: true,
    },
    {
      id: 'no-hardcoded-github-token',
      description:
        'Detect hardcoded GitHub personal access tokens (ghp_/ghs_/ghr_/gho_ prefixes).',
      severity: 'error',
      category: 'security',
      enabled: true,
    },
    {
      id: 'no-hardcoded-jwt-secret',
      description:
        'Detect hardcoded JWT signing secrets. AI often generates example code with real-looking secret strings.',
      severity: 'error',
      category: 'security',
      enabled: true,
    },
    {
      id: 'no-hardcoded-password',
      description:
        'Detect password literals in source code. Even in test files, use environment variables.',
      severity: 'error',
      category: 'security',
      enabled: true,
    },
    {
      id: 'no-hardcoded-api-key',
      description:
        'Detect hardcoded API key assignments. AI training data frequently includes API keys from example code.',
      severity: 'error',
      category: 'security',
      enabled: true,
    },
    {
      id: 'no-sql-string-concat',
      description:
        'Detect SQL queries built via string concatenation — SQL injection risk.',
      severity: 'error',
      category: 'security',
      enabled: true,
    },
    {
      id: 'no-innerhtml',
      description:
        'Detect `innerHTML` assignments — XSS risk if content is user-controlled.',
      severity: 'warning',
      category: 'security',
      enabled: true,
    },
    {
      id: 'no-dangerouslySetInnerHTML',
      description:
        'Detect React `dangerouslySetInnerHTML` usage — XSS risk without sanitization.',
      severity: 'warning',
      category: 'security',
      enabled: true,
    },
    {
      id: 'no-eval',
      description:
        'Detect `eval()` usage — arbitrary code execution risk. AI sometimes uses eval for dynamic property access.',
      severity: 'error',
      category: 'security',
      enabled: true,
    },
    {
      id: 'no-function-constructor',
      description:
        'Detect `new Function()` — equivalent to eval. AI-generated parsers sometimes use this pattern.',
      severity: 'error',
      category: 'security',
      enabled: true,
    },
    {
      id: 'no-path-traversal',
      description:
        'Detect dynamic file paths with template interpolation — may allow path traversal if variables are user-controlled.',
      severity: 'warning',
      category: 'security',
      enabled: true,
    },
    {
      id: 'no-md5',
      description:
        'Detect MD5 hash usage — cryptographically broken. AI often defaults to MD5 in generated hash functions.',
      severity: 'warning',
      category: 'security',
      enabled: true,
    },
    {
      id: 'no-sha1',
      description:
        'Detect SHA-1 hash usage — considered weak. Use SHA-256 or SHA-3.',
      severity: 'warning',
      category: 'security',
      enabled: true,
    },
  ],
};
