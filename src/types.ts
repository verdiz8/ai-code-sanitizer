/**
 * Core type definitions for ai-code-sanitizer.
 *
 * Every validator emits `Finding` objects. Reporters consume them.
 * The pipeline collects, filters, and routes them.
 */

/** Severity of a finding — mirrors ESLint levels for familiarity. */
export type Severity = 'error' | 'warning' | 'info';

/** Category of validator that produced the finding. */
export type Category =
  | 'typescript'
  | 'eslint'
  | 'security'
  | 'hallucination'
  | 'convention';

/** A single issue discovered in code. The atomic unit of the pipeline. */
export interface Finding {
  /** Unique finding ID (e.g. `TS2345:src/foo.ts:12:5`). */
  id: string;
  /** Rule identifier that triggered this finding. */
  ruleId: string;
  severity: Severity;
  /** Path relative to the project root. */
  file: string;
  /** 1-indexed line number. */
  line: number;
  /** 1-indexed column (optional — not all validators provide it). */
  column?: number;
  /** Human-readable description of the issue. */
  message: string;
  /** Optional fix suggestion. */
  suggestion?: string;
  /** Which validator category produced this. */
  category: Category;
}

/** A validator module's public contract. */
export interface Validator {
  /** Machine-readable name (e.g. `typescript`, `security`). */
  name: string;
  /** Human-readable label for reports. */
  label: string;
  /**
   * Run the validator against the given files.
   * @param files Absolute paths to files to check.
   * @param options Validator-specific options (rule configs, thresholds).
   * @returns Array of findings — empty array if clean.
   */
  run(files: string[], options?: ValidatorOptions): Promise<Finding[]>;
}

/** Options passed to each validator at runtime. */
export interface ValidatorOptions {
  /** Project root directory. */
  projectRoot: string;
  /** Only report findings on these (file, line) pairs from the diff. */
  diffFilter?: DiffFilter;
  /** Rule pack configuration (e.g. which rules are enabled). */
  rules?: RuleConfig;
  /** Fail-fast: stop after this many findings. */
  maxFindings?: number;
}

/**
 * A diff filter: only findings that intersect these (file, line-range) pairs
 * are reported. Used in diff-aware mode.
 */
export interface DiffFilter {
  /** Map of file path → set of line numbers that are changed. */
  changedLines: Map<string, Set<number>>;
}

/** A single rule definition within a rule pack. */
export interface RuleDefinition {
  /** Unique rule ID (e.g. `no-any-type`, `detect-aws-key`). */
  id: string;
  /** Human-readable description. */
  description: string;
  /** Default severity. */
  severity: Severity;
  /** Which category this rule belongs to. */
  category: Category;
  /** Whether the rule is enabled by default. */
  enabled: boolean;
  /** Optional configuration schema for the rule. */
  config?: Record<string, unknown>;
}

/** A named collection of rules. */
export interface RulePack {
  /** Machine-readable name. */
  name: string;
  /** Human-readable label. */
  label: string;
  /** Short description of what this pack covers. */
  description: string;
  /** The rules in this pack. */
  rules: RuleDefinition[];
}

/** Runtime rule configuration: which rules are active and with what severity. */
export interface RuleConfig {
  /** Map of ruleId → severity override (or `false` to disable). */
  overrides: Map<string, Severity | false>;
  /** Only run rules from these categories. */
  categories?: Category[];
}

/** Top-level pipeline configuration. */
export interface SanitizerConfig {
  /** Project root directory. */
  projectRoot: string;
  /** Files or globs to check. */
  files: string[];
  /** Validators to run (default: all). */
  validators?: string[];
  /** Rule packs to activate. */
  rulePacks?: string[];
  /** Enable diff-aware mode. */
  diffAware?: boolean;
  /** Base ref for diff comparison (default: `origin/main`). */
  diffBase?: string;
  /** Minimum severity to report. */
  minSeverity?: Severity;
  /** Maximum findings before bailing out. */
  maxFindings?: number;
  /** Output format. */
  format?: 'json' | 'markdown' | 'github-annotation';
  /** Output file path (default: stdout). */
  output?: string;
  /** Generate a baseline file of existing issues. */
  baseline?: boolean;
  /** Path to baseline file for regression mode. */
  baselinePath?: string;
}

/** The result of a full pipeline run. */
export interface PipelineResult {
  /** All findings from all validators. */
  findings: Finding[];
  /** Summary counts by severity. */
  summary: {
    errors: number;
    warnings: number;
    infos: number;
    total: number;
  };
  /** Breakdown by validator. */
  byValidator: Record<string, { count: number; findings: Finding[] }>;
  /** Whether new findings were found (vs baseline). */
  hasNewFindings: boolean;
  /** Total time taken in ms. */
  durationMs: number;
}
