# Architecture Decisions

> Why this project is built the way it is — every non-obvious choice documented.

---

## Decision 1: Validators are deterministic, not LLM-based

**Choice:** Every validator uses deterministic heuristics — regex patterns, AST analysis (ts-morph), compiler diagnostics, and git diff parsing. No LLM is called at runtime.

**Why:**
- **Speed:** Regex and AST checks complete in milliseconds per file. LLM-based validation would add seconds per check and require API costs.
- **Explainability:** Every finding has a specific rule ID and a deterministic trigger. You can trace from finding → rule → line of code without ambiguity.
- **No LLM-judging-LLM circularity:** Using an LLM to validate LLM output creates a recursive trust problem — who validates the validator? This extends the philosophy established in `llm-eval-framework`.
- **CI-friendliness:** Deterministic checks are fast, cacheable, and produce consistent output on the same input. No API keys needed in CI.

**Trade-off:** Cannot catch semantic errors that require deeper understanding. A hallucinated business-logic function that happens to be syntactically valid won't be caught. The answer: pair this tool with traditional testing (unit + integration) for semantic validation.

---

## Decision 2: Plugin architecture with shared Finding type

**Choice:** Validators, reporters, and rule packs are separate modules that communicate through a shared `Finding` interface. The pipeline is a thin orchestrator.

**Why:**
- Validators can be added without touching the pipeline or reporters.
- Reporters can be swapped without touching validators.
- Rule packs are data — no code changes needed to add rules.
- Each module is independently testable.

**Trade-off:** The `Finding` type must stay stable. Adding a new field means touching every reporter. Mitigation: the type is designed with extensibility in mind (optional fields, category enum is extensible).

---

## Decision 3: Diff-aware mode uses hunk-level granularity

**Choice:** In diff-aware mode, all lines within a changed hunk are flagged as "changed" and subject to validation. We don't parse individual `+` lines within hunks.

**Why:**
- Hunk headers are reliable and easy to parse from unified diff output.
- Individual line parsing is fragile — context lines (` `) vs added lines (`+`) vs deleted lines (`-`) vary by diff algorithm.
- Hunk-level is a good-enough heuristic: if a hunk changed, the surrounding code should be checked too. Changed code often introduces issues in adjacent (unchanged) lines.

**Trade-off:** May flag findings on unchanged context lines within a changed hunk. This is conservative — false positives are better than false negatives for a safety tool.

---

## Decision 4: Severity thresholds are configurable, not hardcoded

**Choice:** Every rule has a default severity, but users can override via `--min-severity` and `.sanitizerrc` rule config. CI can gate on `error` only while local runs show everything.

**Why:**
- Different teams have different risk tolerances. A startup moving fast might only want to block on `error`. A fintech might want `warning` gating too.
- AI-generated code varies in risk by context. A one-off script has different requirements than a payment-processing module.
- Provides a gradual-adoption path: start with `info` only, ratchet up as the team gets comfortable.

**Trade-off:** Config complexity. Mitigation: sensible defaults (security rules are `error` by default, style rules are `warning`).

---

## Decision 5: Baseline system for zero-noise CI integration

**Choice:** First run generates a baseline of existing issues. Subsequent runs only flag new violations. Regression mode is opt-in via `--baseline` (generate) and automatic when a baseline file exists.

**Why:**
- Dropping this on an existing codebase should not flood CI with thousands of pre-existing issues.
- The goal is to prevent NEW AI-generated issues from reaching production, not to force a full codebase audit on day one.
- Pattern borrowed from ESLint's `--rule` and `--ext` migration guides and Semgrep's baseline approach.

**Trade-off:** Baseline files can drift (old issues get fixed, baseline still suppresses them). Mitigation: baseline files are JSON, human-readable, and version-controlled. Teams should regenerate periodically.

---

## Decision 6: TypeScript-first, JS-second

**Choice:** The tool is written in TypeScript and primarily targets TypeScript projects. JavaScript files get best-effort validation (security patterns, ESLint).

**Why:**
- TypeScript provides the type information needed for hallucination detection (import existence, function signatures, hook context analysis via AST).
- The AI code generation tools this targets (Copilot, Claude Code, Cursor) primarily output TypeScript.
- ts-morph (TypeScript compiler API wrapper) gives us production-grade AST analysis without maintaining our own parser.

**Trade-off:** JavaScript-only projects get a subset of checks. The security validator and ESLint wrapper still work, but the hallucination detector relies on type information.

---

## Decision 7: No config file required — works out of the box

**Choice:** The tool runs with sensible defaults even without a `.sanitizerrc`. Rule packs are self-contained. Validators auto-detect project setup (tsconfig.json, ESLint config) and skip gracefully if not configured.

**Why:**
- Lower adoption friction. Running `npx ai-code-sanitizer --files "src/**/*.ts"` should produce useful output immediately.
- AI-generated code validation shouldn't require a complex setup process — the tool should be useful in 30 seconds.
- Progressive complexity: start with defaults, add `.sanitizerrc` rules as the team identifies project-specific needs.

**Trade-off:** Defaults may not match every team's preferences. Mitigation: the rule pack system makes it easy to swap defaults.

---

## Decision 8: ts-morph over babel-parser for AST analysis

**Choice:** Use ts-morph (wrapper around the TypeScript compiler API) instead of a lighter parser like babel or ts-blank.

**Why:**
- ts-morph gives us full type information — we can resolve imports, check function signatures, and trace types. This is essential for hallucination detection.
- The TypeScript compiler API is the ground truth for what's valid TypeScript. Using anything else risks false positives/negatives.
- ts-morph's Project API handles tsconfig resolution, path mapping, and module resolution out of the box.

**Trade-off:** ts-morph is heavier (larger install size, slower startup) than a pure parser. For a CI tool, the startup cost is amortized over many file checks. For local use, the difference is sub-second.

---

## Future considerations

- **Streaming mode:** Run validators on stdin for IDE integration (receive AI output, validate immediately).
- **Custom rule DSL:** Allow teams to write rules in a simple YAML/JSON format without touching TypeScript code.
- **Metric dashboard:** Collect validation metrics over time — hallucination rate trends, most common security issues, validator performance.
- **Multi-language support:** The architecture supports adding validators for Python, Go, etc. The `Finding` type is language-agnostic.
