/**
 * Pipeline orchestrator — runs validators, collects findings, handles
 * diff-aware filtering, baseline comparison, and report generation.
 */

import * as path from 'node:path';
import * as fs from 'node:fs';
import { globSync } from 'glob';
import type {
  Finding,
  PipelineResult,
  SanitizerConfig,
  Validator,
  ValidatorOptions,
  DiffFilter,
  RuleConfig,
} from './types.js';
import { TypeScriptValidator } from './validators/typescript.js';
import { ESLintValidator } from './validators/eslint.js';
import { SecurityValidator } from './validators/security.js';
import { HallucinationValidator } from './validators/hallucination.js';
import { ConventionsValidator } from './validators/conventions.js';
import { parseDiff } from './diff.js';
import { JsonReporter } from './reporters/json.js';
import { MarkdownReporter } from './reporters/markdown.js';
import { GitHubAnnotationReporter } from './reporters/github-annotation.js';
import { strictTypeScriptRules } from './rules/strict-typescript.js';
import { reactBestPracticesRules } from './rules/react-best-practices.js';
import { securityBaselineRules } from './rules/security-baseline.js';
import type { RulePack } from './types.js';

/** All registered validators — loaded lazily to avoid overhead. */
const ALL_VALIDATORS: Validator[] = [
  new TypeScriptValidator(),
  new ESLintValidator(),
  new SecurityValidator(),
  new HallucinationValidator(),
  new ConventionsValidator(),
];

/** All available rule packs. */
const ALL_RULE_PACKS: RulePack[] = [
  strictTypeScriptRules,
  reactBestPracticesRules,
  securityBaselineRules,
];

/**
 * Resolve file globs to absolute file paths.
 */
function resolveFiles(patterns: string[], projectRoot: string): string[] {
  const cwd = process.cwd();
  // Temporarily change cwd so globs resolve relative to project root
  const rawFiles = globSync(patterns, {
    cwd: projectRoot,
    absolute: true,
    nodir: true,
    ignore: ['**/node_modules/**', '**/dist/**', '**/.git/**'],
  });

  // Filter to only .ts/.tsx/.js/.jsx files
  return rawFiles.filter((f) => /\.(ts|tsx|js|jsx)$/.test(f));
}

/**
 * Build diff filter from git diff output.
 */
async function buildDiffFilter(
  projectRoot: string,
  diffBase: string,
): Promise<DiffFilter> {
  const changedLines = await parseDiff(projectRoot, diffBase);
  return { changedLines };
}

/**
 * Build rule config from selected rule packs.
 */
function buildRuleConfig(packNames?: string[]): RuleConfig {
  const overrides = new Map<string, import('./types.js').Severity | false>();

  const packs = packNames
    ? ALL_RULE_PACKS.filter((p) => packNames.includes(p.name))
    : ALL_RULE_PACKS;

  for (const pack of packs) {
    for (const rule of pack.rules) {
      if (rule.enabled) {
        overrides.set(rule.id, rule.severity);
      } else {
        overrides.set(rule.id, false);
      }
    }
  }

  return { overrides };
}

/**
 * Load baseline findings from a previous run.
 */
function loadBaseline(baselinePath: string): Finding[] | null {
  const resolved = path.resolve(baselinePath);
  if (!fs.existsSync(resolved)) return null;
  try {
    return JSON.parse(fs.readFileSync(resolved, 'utf-8')) as Finding[];
  } catch {
    return null;
  }
}

/**
 * Write findings as a baseline snapshot.
 */
function writeBaseline(findings: Finding[], baselinePath: string): void {
  const resolved = path.resolve(baselinePath);
  fs.writeFileSync(resolved, JSON.stringify(findings, null, 2), 'utf-8');
}

/**
 * Compare findings against baseline — only return new ones.
 */
function filterAgainstBaseline(
  findings: Finding[],
  baseline: Finding[],
): Finding[] {
  const baselineIds = new Set(baseline.map((f) => f.id));
  return findings.filter((f) => !baselineIds.has(f.id));
}

/**
 * Apply severity and diff filters to findings.
 */
function filterFindings(
  findings: Finding[],
  minSeverity: import('./types.js').Severity,
  diffFilter?: DiffFilter,
): Finding[] {
  const severityRank = { error: 0, warning: 1, info: 2 };

  let filtered = findings.filter(
    (f) => severityRank[f.severity] <= severityRank[minSeverity],
  );

  if (diffFilter) {
    filtered = filtered.filter((f) => {
      const lines = diffFilter.changedLines.get(f.file);
      if (!lines) return false;
      return lines.has(f.line);
    });
  }

  return filtered;
}

/**
 * Main pipeline entry point.
 */
export async function runPipeline(
  config: SanitizerConfig,
): Promise<PipelineResult> {
  const startTime = Date.now();
  const {
    projectRoot,
    files: filePatterns,
    validators: validatorNames,
    rulePacks: packNames,
    diffAware,
    diffBase = 'origin/main',
    minSeverity = 'warning',
    maxFindings = 500,
    format = 'markdown',
    output,
    baseline: doBaseline,
    baselinePath = '.sanitizer-baseline.json',
  } = config;

  // 1. Resolve files
  const files = resolveFiles(filePatterns, projectRoot);
  if (files.length === 0) {
    console.error('⚠ No matching files found.');
    return {
      findings: [],
      summary: { errors: 0, warnings: 0, infos: 0, total: 0 },
      byValidator: {},
      hasNewFindings: false,
      durationMs: Date.now() - startTime,
    };
  }

  // 2. Build diff filter (if diff-aware mode)
  let diffFilter: DiffFilter | undefined;
  if (diffAware) {
    try {
      diffFilter = await buildDiffFilter(projectRoot, diffBase);
      console.error(
        `📊 Diff-aware mode: ${diffFilter.changedLines.size} file(s) changed vs ${diffBase}`,
      );
    } catch (err) {
      console.error(
        `⚠ Could not parse diff (is ${diffBase} a valid ref?): ${err}. Falling back to full scan.`,
      );
    }
  }

  // 3. Build rule config
  const ruleConfig = buildRuleConfig(packNames);

  // 4. Select validators
  const validators = validatorNames
    ? ALL_VALIDATORS.filter((v) => validatorNames.includes(v.name))
    : ALL_VALIDATORS;

  // 5. Build validator options
  const validatorOptions: ValidatorOptions = {
    projectRoot,
    diffFilter,
    rules: ruleConfig,
    maxFindings,
  };

  // 6. Run all validators
  const allFindings: Finding[] = [];
  const byValidator: PipelineResult['byValidator'] = {};

  for (const validator of validators) {
    console.error(`🔧 Running ${validator.label}...`);
    try {
      const findings = await validator.run(files, validatorOptions);
      allFindings.push(...findings);
      byValidator[validator.name] = { count: findings.length, findings };

      // Bail out early if we exceed maxFindings
      if (allFindings.length >= maxFindings) {
        console.error(
          `⚠ Reached max findings limit (${maxFindings}). Stopping.`,
        );
        break;
      }
    } catch (err) {
      console.error(`⚠ Validator "${validator.name}" failed: ${err}`);
    }
  }

  // 7. Filter by severity and diff
  let filtered = filterFindings(allFindings, minSeverity, diffFilter);

  // 8. Handle baseline / regression
  let hasNewFindings = false;
  if (doBaseline) {
    writeBaseline(filtered, baselinePath);
    hasNewFindings = true;
  } else {
    const baseline = loadBaseline(baselinePath);
    if (baseline) {
      const beforeCount = filtered.length;
      filtered = filterAgainstBaseline(filtered, baseline);
      hasNewFindings = filtered.length > 0;
      if (beforeCount > filtered.length) {
        console.error(
          `📋 Baseline: ${beforeCount - filtered.length} existing issues suppressed (${filtered.length} new)`,
        );
      }
    }
  }

  // 9. Generate report
  const summary = {
    errors: filtered.filter((f) => f.severity === 'error').length,
    warnings: filtered.filter((f) => f.severity === 'warning').length,
    infos: filtered.filter((f) => f.severity === 'info').length,
    total: filtered.length,
  };

  const durationMs = Date.now() - startTime;
  const report = generateReport(filtered, summary, format, durationMs);

  if (output) {
    const outputPath = path.resolve(output);
    fs.mkdirSync(path.dirname(outputPath), { recursive: true });
    fs.writeFileSync(outputPath, report, 'utf-8');
    console.error(`📄 Report written to ${outputPath}`);
  } else {
    console.log(report);
  }

  return {
    findings: filtered,
    summary,
    byValidator,
    hasNewFindings,
    durationMs,
  };
}

/**
 * Dispatch to the appropriate reporter.
 */
function generateReport(
  findings: Finding[],
  summary: PipelineResult['summary'],
  format: string,
  durationMs: number,
): string {
  switch (format) {
    case 'json':
      return new JsonReporter().generate(findings, summary, durationMs);
    case 'github-annotation':
      return new GitHubAnnotationReporter().generate(
        findings,
        summary,
        durationMs,
      );
    case 'markdown':
    default:
      return new MarkdownReporter().generate(findings, summary, durationMs);
  }
}
