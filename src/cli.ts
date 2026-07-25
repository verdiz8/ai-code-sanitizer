#!/usr/bin/env node
/**
 * ai-code-sanitizer CLI
 *
 * Validates AI-generated code changes against project conventions,
 * security rules, and correctness heuristics.
 *
 * @example
 *   # Check all files in src/
 *   ai-code-sanitizer --files "src/**\/*.ts"
 *
 *   # Diff-aware mode — only check changed lines vs main
 *   ai-code-sanitizer --files "src/**\/*.ts" --diff-aware
 *
 *   # JSON output for CI pipeline ingestion
 *   ai-code-sanitizer --files "src/**\/*.ts" --format json
 *
 *   # Baseline mode — generate a snapshot of existing issues
 *   ai-code-sanitizer --files "src/**\/*.ts" --baseline
 */

import { Command } from 'commander';
import chalk from 'chalk';
import { runPipeline } from './pipeline.js';
import type { SanitizerConfig, Severity } from './types.js';

const program = new Command();

program
  .name('ai-code-sanitizer')
  .description(
    'Validate AI-generated code against security, correctness, and convention rules.',
  )
  .version('0.1.0')
  .requiredOption(
    '-f, --files <glob...>',
    'Files or glob patterns to check (e.g. "src/**/*.ts")',
  )
  .option(
    '-v, --validators <names...>',
    'Validators to run (default: all). Options: typescript, eslint, security, hallucination, conventions',
  )
  .option(
    '-r, --rule-packs <packs...>',
    'Rule packs to activate. Options: strict-typescript, react-best-practices, security-baseline',
  )
  .option(
    '--diff-aware',
    'Only check changed lines (vs --diff-base, default: origin/main)',
    false,
  )
  .option(
    '--diff-base <ref>',
    'Git ref to diff against in diff-aware mode',
    'origin/main',
  )
  .option(
    '--min-severity <level>',
    'Minimum severity to report: error, warning, info',
    'warning',
  )
  .option(
    '--max-findings <n>',
    'Maximum findings before bailing out (default: 500)',
    '500',
  )
  .option(
    '--format <type>',
    'Output format: json, markdown, github-annotation',
    'markdown',
  )
  .option(
    '-o, --output <path>',
    'Write output to file instead of stdout',
  )
  .option(
    '--baseline',
    'Generate a baseline file of existing issues (for regression mode)',
    false,
  )
  .option(
    '--baseline-path <path>',
    'Path to baseline file for regression comparison',
    '.sanitizer-baseline.json',
  )
  .option(
    '--project-root <path>',
    'Project root directory (default: cwd)',
    process.cwd(),
  )
  .action(async (options) => {
    const startTime = Date.now();

    const config: SanitizerConfig = {
      projectRoot: options.projectRoot,
      files: options.files,
      validators: options.validators,
      rulePacks: options.rulePacks,
      diffAware: options.diffAware,
      diffBase: options.diffBase,
      minSeverity: options.minSeverity as Severity,
      maxFindings: parseInt(options.maxFindings, 10),
      format: options.format,
      output: options.output,
      baseline: options.baseline,
      baselinePath: options.baselinePath,
    };

    console.error(chalk.dim('\n🔍 ai-code-sanitizer v0.1.0\n'));

    try {
      const result = await runPipeline(config);

      // Print summary to stderr so stdout stays clean for report piping
      const { summary, byValidator } = result;
      const icon =
        summary.errors > 0 ? '❌' : summary.warnings > 0 ? '⚠️' : '✅';

      console.error(
        chalk.dim('─'.repeat(50)),
      );
      console.error(
        `${icon}  ${chalk.bold(summary.total)} findings: ` +
          `${chalk.red(summary.errors)} errors, ` +
          `${chalk.yellow(summary.warnings)} warnings, ` +
          `${chalk.blue(summary.infos)} info`,
      );
      for (const [name, v] of Object.entries(byValidator)) {
        if (v.count > 0) {
          console.error(
            chalk.dim(`   ${name}: ${v.count} finding${v.count !== 1 ? 's' : ''}`),
          );
        }
      }
      console.error(
        chalk.dim(`   ${result.durationMs}ms`),
      );

      if (result.hasNewFindings && config.baseline) {
        console.error(
          chalk.dim('\n   Baseline written — re-run without --baseline to detect regressions.'),
        );
      }

      console.error(chalk.dim('─'.repeat(50)) + '\n');

      // Exit with error code if errors found (for CI gating)
      if (summary.errors > 0) {
        process.exitCode = 1;
      }
    } catch (err) {
      console.error(chalk.red('Pipeline failed:'), err);
      process.exit(2);
    }
  });

program.parse();
