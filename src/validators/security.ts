/**
 * Security validator — regex-based pattern matching for common security issues
 * that AI-generated code frequently introduces.
 *
 * Catches: hardcoded secrets, SQL injection patterns, XSS vectors,
 * unsafe eval usage, weak crypto, and path traversal risks.
 */

import * as fs from 'node:fs';
import type { Finding, Validator, ValidatorOptions } from '../types.js';

/** A security pattern to detect in source code. */
interface SecurityPattern {
  id: string;
  label: string;
  regex: RegExp;
  message: string;
  suggestion: string;
  severity: 'error' | 'warning';
}

/** Security patterns — deterministic, regex-based, no LLM involvement. */
const SECURITY_PATTERNS: SecurityPattern[] = [
  // --- Hardcoded secrets ---
  {
    id: 'no-hardcoded-aws-key',
    label: 'Hardcoded AWS access key',
    regex: /AKIA[0-9A-Z]{16}/,
    message: 'AWS access key ID found in source code.',
    suggestion:
      'Move this key to an environment variable or secrets manager (e.g. `process.env.AWS_ACCESS_KEY_ID`). Rotate the exposed key immediately.',
    severity: 'error',
  },
  {
    id: 'no-hardcoded-aws-secret',
    label: 'Potential hardcoded AWS secret key',
    regex: /(?<![A-Za-z0-9/+=])[A-Za-z0-9/+=]{40}(?![A-Za-z0-9/+=])/,
    message: 'A 40-character base64 string was found — this matches the format of an AWS secret access key. May be a false positive (hash, encoded data, etc).',
    suggestion:
      'Verify whether this is a secret. If it is: move to environment variables or a secrets manager and rotate immediately. If it is not, add an inline comment to suppress this warning.',
    severity: 'warning',
  },
  {
    id: 'no-hardcoded-github-token',
    label: 'Hardcoded GitHub token',
    regex: /gh[pousr]_[A-Za-z0-9_]{36,}/,
    message: 'GitHub personal access token found in source code.',
    suggestion:
      'Use `${{ secrets.GITHUB_TOKEN }}` in CI or environment variables locally. Rotate this token.',
    severity: 'error',
  },
  {
    id: 'no-hardcoded-jwt-secret',
    label: 'Hardcoded JWT secret',
    regex: /(?:JWT_SECRET|jwtSecret|jwt_secret)\s*[=:]\s*['"](?!\$|process\.env)[^'"]{8,}['"]/,
    message: 'JWT secret appears to be hardcoded.',
    suggestion:
      'Generate secrets at runtime or use `process.env.JWT_SECRET`. Never hardcode signing keys.',
    severity: 'error',
  },
  {
    id: 'no-hardcoded-password',
    label: 'Hardcoded password',
    regex: /(?:password|passwd|pwd)\s*[=:]\s*['"](?!\$|process\.env)[^'"]+/i,
    message: 'A password literal was found in source code.',
    suggestion:
      'Use environment variables or a secrets manager. Hardcoded passwords are visible to anyone with repo access.',
    severity: 'error',
  },
  {
    id: 'no-hardcoded-api-key',
    label: 'Hardcoded API key',
    regex: /(?:API_KEY|apiKey|api_key|apikey)\s*[=:]\s*['"](?!\$|process\.env)[^'"]{16,}['"]/,
    message: 'API key appears to be hardcoded.',
    suggestion:
      'Move to environment variables: `process.env.API_KEY`. Revoke and rotate this key.',
    severity: 'error',
  },

  // --- SQL injection patterns ---
  {
    id: 'no-sql-string-concat',
    label: 'SQL string concatenation',
    regex: /(?:SELECT|INSERT|UPDATE|DELETE|DROP|CREATE|ALTER)\s.+(?:\+\s*['"]|\$\{)/i,
    message:
      'SQL query built via string concatenation or template injection. This is a SQL injection risk.',
    suggestion:
      'Use parameterized queries (e.g. `$1`, `?` placeholders) or a query builder / ORM. Never concatenate user input into SQL strings.',
    severity: 'error',
  },
  {
    id: 'no-raw-sql-inline',
    label: 'Raw SQL with variable interpolation',
    regex: /(?:\.query|\.execute|\.raw)\s*\(\s*`[^`]*\$\{[^}]*\}[^`]*`/,
    message: 'Raw SQL query with template literal interpolation — possible SQL injection.',
    suggestion:
      'Use parameterized queries. Most DB drivers support `query("SELECT ... WHERE id = ?", [id])`.',
    severity: 'error',
  },

  // --- XSS vectors ---
  {
    id: 'no-innerhtml',
    label: 'innerHTML usage',
    regex: /\.innerHTML\s*=/,
    message: 'innerHTML assignment can lead to XSS if the content is user-controlled.',
    suggestion:
      'Use `.textContent =` for text or DOM APIs (`createElement`, `appendChild`) for safe HTML construction. Consider a sanitization library for rich content.',
    severity: 'warning',
  },
  {
    id: 'no-dangerouslySetInnerHTML',
    label: 'React dangerouslySetInnerHTML',
    regex: /dangerouslySetInnerHTML/,
    message:
      '`dangerouslySetInnerHTML` used in React component. This can introduce XSS if the content is not sanitized.',
    suggestion:
      'Sanitize the HTML with DOMPurify before rendering, or restructure to avoid raw HTML injection.',
    severity: 'warning',
  },
  {
    id: 'no-document-write',
    label: 'document.write usage',
    regex: /document\.write\s*\(/,
    message: '`document.write()` can be exploited for XSS and is blocked by CSP in modern apps.',
    suggestion:
      'Use DOM manipulation APIs (`createElement`, `appendChild`) or framework-specific rendering instead.',
    severity: 'warning',
  },

  // --- Unsafe eval ---
  {
    id: 'no-eval',
    label: 'eval() usage',
    regex: /\beval\s*\(/,
    message:
      '`eval()` executes arbitrary code and is a critical security risk — especially with AI-generated code that may introduce injection vectors.',
    suggestion:
      'Never use `eval()`. Use `JSON.parse()` for data, or restructure code to avoid dynamic execution.',
    severity: 'error',
  },
  {
    id: 'no-function-constructor',
    label: 'Function constructor',
    regex: /new\s+Function\s*\(/,
    message:
      '`new Function()` is equivalent to `eval()` — it executes arbitrary code from strings.',
    suggestion: 'Avoid dynamic code execution. Use a safe alternative or restructure the logic.',
    severity: 'error',
  },

  // --- Path traversal ---
  {
    id: 'no-path-traversal',
    label: 'Path traversal risk',
    regex: /(?:require|import|readFile|readFileSync)\s*\([^)]*\$\{[^}]*\}[^)]*\)/,
    message:
      'Dynamic file path with template interpolation — possible path traversal if the variable is user-controlled.',
    suggestion:
      'Validate and sanitize file paths. Use `path.resolve()` and verify the resolved path stays within the expected directory.',
    severity: 'warning',
  },

  // --- Weak crypto ---
  {
    id: 'no-md5',
    label: 'MD5 hash usage',
    regex: /['"]md5['"]|\.createHash\s*\(\s*['"]md5['"]/,
    message: 'MD5 is cryptographically broken — not suitable for security purposes.',
    suggestion: 'Use SHA-256 or SHA-3 for hashing. If this is for checksums (non-security), add a comment explaining why MD5 is acceptable.',
    severity: 'warning',
  },
  {
    id: 'no-sha1',
    label: 'SHA-1 hash usage',
    regex: /['"]sha1['"]|\.createHash\s*\(\s*['"]sha1['"]/,
    message: 'SHA-1 is considered weak. Avoid for security-sensitive hashing.',
    suggestion: 'Use SHA-256 or SHA-3 instead.',
    severity: 'warning',
  },
];

export class SecurityValidator implements Validator {
  name = 'security';
  label = 'Security patterns';

  async run(
    files: string[],
    options: ValidatorOptions,
  ): Promise<Finding[]> {
    const findings: Finding[] = [];
    const { rules } = options;

    const activePatterns = SECURITY_PATTERNS.filter((p) => {
      if (!rules) return true;
      const override = rules.overrides.get(p.id);
      return override !== false; // exclude disabled rules
    });

    for (const file of files) {
      try {
        const content = fs.readFileSync(file, 'utf-8');
        const lines = content.split('\n');

        for (const pattern of activePatterns) {
          // Reset regex lastIndex (global regexes are stateful)
          pattern.regex.lastIndex = 0;

          for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
            const line = lines[lineIdx];
            pattern.regex.lastIndex = 0;

            if (pattern.regex.test(line)) {
              findings.push({
                id: `${pattern.id}:${file}:${lineIdx + 1}`,
                ruleId: pattern.id,
                severity: pattern.severity,
                file: file,
                line: lineIdx + 1,
                message: pattern.message,
                suggestion: pattern.suggestion,
                category: 'security',
              });

              // Only report once per pattern per file to avoid noise
              break;
            }
          }
        }
      } catch {
        // Skip files we can't read (binary, permissions, etc.)
      }
    }

    return findings;
  }
}
