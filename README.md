# 🤖 ai-code-sanitizer

**Validate AI-generated code before it reaches production.**

A CLI tool and GitHub Actions workflow that catches what code review fatigue misses: hallucinated imports, hardcoded secrets, security anti-patterns, and logic errors that pass syntax checks but fail at runtime.

Think **ESLint + OWASP + custom rules, purpose-built for reviewing AI output at scale.**

[![TypeScript](https://img.shields.io/badge/TypeScript-5.6-blue)](https://www.typescriptlang.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Node.js](https://img.shields.io/badge/Node.js-18%2B-green)](https://nodejs.org/)

---

## Why this exists

AI code generators (Copilot, Claude Code, Cursor) produce plausible-looking but subtly broken code. They hallucinate imports, copy security anti-patterns from training data, and make logic errors that syntax checkers miss.

**Speed without verification isn't velocity — it's technical debt on credit.**

This tool builds a systematic validation pipeline for AI output, giving teams confidence that AI-written code meets the same standards as human-written code.

---

## Quick start

```bash
# Install
npm install -g ai-code-sanitizer

# Run against your project
ai-code-sanitizer --files "src/**/*.ts"

# Diff-aware mode — only check changed lines vs main
ai-code-sanitizer --files "src/**/*.ts" --diff-aware

# JSON output for CI pipeline ingestion
ai-code-sanitizer --files "src/**/*.ts" --format json

# Generate a baseline of existing issues
ai-code-sanitizer --files "src/**/*.ts" --baseline
```

---

## What it checks

| Validator | Description | Examples |
|---|---|---|
| **TypeScript** | Compiler diagnostics (`tsc --noEmit`) | Type errors, missing imports, wrong signatures |
| **ESLint** | Project's ESLint rules | Code style, best practices, potential bugs |
| **Security** | Regex-based security patterns | Hardcoded secrets, SQL injection, XSS, eval, weak crypto |
| **Hallucination** | AI-specific code smells | Non-existent imports, hooks outside components, missing `await` |
| **Conventions** | Project-specific rules (`.sanitizerrc`) | File naming, forbidden imports, required companion files |

### Rule packs — mix and match

```bash
# Strict TypeScript only
ai-code-sanitizer --files "src/**/*.ts" --rule-packs strict-typescript

# Security rules + React best practices
ai-code-sanitizer --files "src/**/*.ts" --rule-packs security-baseline react-best-practices
```

| Pack | Focus | Default rules |
|---|---|---|
| `strict-typescript` | Type safety | No `any`, no non-null assertions, no `@ts-ignore` |
| `react-best-practices` | React patterns | No missing keys, no hooks outside components, no setState in render |
| `security-baseline` | Security essentials | Secrets detection, injection prevention, unsafe eval, weak crypto |

---

## Output formats

### Markdown (default)
Human-readable report with tables, emoji severity indicators, and fix suggestions. Designed for PR comments.

### JSON
Machine-readable for dashboard ingestion or API consumption. Includes `$schema` reference.

### GitHub Annotation
Inline PR annotations using GitHub Actions workflow commands. Errors and warnings appear directly on the diff.

---

## GitHub Actions integration

```yaml
# .github/workflows/sanitize.yml
name: AI Code Sanitizer
on: [pull_request]

jobs:
  sanitize:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0
      - uses: actions/setup-node@v4
        with:
          node-version: '20'
      - run: npm ci
      - run: npm run build
      - run: |
          npx ai-code-sanitizer \
            --files "src/**/*.ts" \
            --diff-aware \
            --diff-base "origin/${{ github.base_ref }}" \
            --format github-annotation \
            --min-severity warning
```

See [.github/workflows/sanitize.yml](.github/workflows/sanitize.yml) for the full drop-in workflow with PR commenting.

---

## Diff-aware mode

Only validates lines that changed in a PR — fast enough for CI.

```bash
# Check only what changed vs the default branch
ai-code-sanitizer --files "src/**/*.ts" --diff-aware

# Diff against a specific ref
ai-code-sanitizer --files "src/**/*.ts" --diff-aware --diff-base "origin/develop"
```

---

## Baseline & regression

Don't flood your CI with thousands of pre-existing issues. Generate a baseline, then only flag new violations.

```bash
# Generate a baseline of current issues
ai-code-sanitizer --files "src/**/*.ts" --baseline

# Subsequent runs only report NEW issues
ai-code-sanitizer --files "src/**/*.ts"
# → "15 existing issues suppressed (3 new)"
```

---

## CLI reference

```
Usage: ai-code-sanitizer [options]

Options:
  -f, --files <glob...>       Files or glob patterns to check
  -v, --validators <names...>  Validators: typescript, eslint, security,
                               hallucination, conventions (default: all)
  -r, --rule-packs <packs...>  Rule packs: strict-typescript,
                               react-best-practices, security-baseline
  --diff-aware                 Only check changed lines vs --diff-base
  --diff-base <ref>            Git ref for diff (default: origin/main)
  --min-severity <level>       error | warning | info (default: warning)
  --max-findings <n>           Bail out after N findings (default: 500)
  --format <type>              json | markdown | github-annotation
  -o, --output <path>          Write output to file (default: stdout)
  --baseline                   Generate baseline file
  --baseline-path <path>       Baseline path (default: .sanitizer-baseline.json)
  --project-root <path>        Project root (default: cwd)
  -V, --version                Show version
  -h, --help                   Show help
```

---

## Project configuration (`.sanitizerrc`)

Define project-specific conventions that the `conventions` validator enforces:

```json
{
  "fileNaming": [
    {
      "pattern": "^[a-z][a-z0-9-]*\\.[a-z]+$",
      "message": "File \"{file}\" does not follow kebab-case naming.",
      "severity": "warning"
    }
  ],
  "forbiddenImports": [
    {
      "pattern": "from ['\"]lodash['\"]",
      "from": ["src/(components|hooks)/.*"],
      "message": "Prefer lodash-es for tree-shaking support.",
      "severity": "error"
    }
  ],
  "requireCompanion": [
    {
      "target": "\\.tsx$",
      "companion": "\\.test\\.tsx?$",
      "message": "Component \"{file}\" has no corresponding test file.",
      "severity": "warning"
    }
  ]
}
```

---

## How it fits into your workflow

```
Developer writes prompt  →  AI generates code  →  🤖 Sanitizer validates
                                                        │
                                          ┌─────────────┴──────────────┐
                                          ▼                             ▼
                                    ✅ Clean                        ❌ Issues
                                    Merge PR                    Fix or reject
```

---

## Philosophy

Read [DECISIONS.md](DECISIONS.md) for the full rationale behind every architectural choice.

Key principles:
1. **Deterministic, not LLM-based** — No circular "LLM judging LLM" problem. Every finding is traceable to a specific rule and line of code.
2. **Fast enough for CI** — Regex and AST checks complete in milliseconds. Diff-aware mode keeps it fast on PRs.
3. **Explainable output** — Every finding explains what's wrong AND how to fix it. Actionable, not just diagnostic.
4. **Progressive adoption** — Works out of the box with zero config. Add rules as the team identifies needs.

---

## Related projects

- [`llm-eval-framework`](https://github.com/verdiz8/llm-eval-framework) — Deterministic LLM output scoring
- [`playwright-realworld-e2e`](https://github.com/verdiz8/playwright-realworld-e2e) — Real-world E2E testing patterns
- [`api-test-framework`](https://github.com/verdiz8/api-test-framework) — API testing framework

---

## License

MIT © [verdiz8](https://github.com/verdiz8)

---

*Built because someone needs to be the adult in the room when AI writes code.*
