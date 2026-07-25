/**
 * JSON reporter — machine-readable output for CI pipeline ingestion.
 *
 * Produces a structured JSON document with findings, summary,
 * and metadata suitable for dashboard ingestion or API consumption.
 */

import type { Finding, PipelineResult } from '../types.js';

export class JsonReporter {
  generate(
    findings: Finding[],
    summary: PipelineResult['summary'],
    durationMs: number,
  ): string {
    const report = {
      $schema: 'https://github.com/verdiz8/ai-code-sanitizer/schemas/report-v1.json',
      generated: new Date().toISOString(),
      durationMs,
      summary: {
        errors: summary.errors,
        warnings: summary.warnings,
        info: summary.infos,
        total: summary.total,
      },
      findings: findings.map((f) => ({
        id: f.id,
        ruleId: f.ruleId,
        severity: f.severity,
        file: f.file,
        line: f.line,
        column: f.column,
        message: f.message,
        suggestion: f.suggestion,
        category: f.category,
      })),
      // Group by category for quick scanning
      byCategory: this.groupByCategory(findings),
    };

    return JSON.stringify(report, null, 2);
  }

  private groupByCategory(
    findings: Finding[],
  ): Record<string, { count: number; ruleIds: string[] }> {
    const groups: Record<string, { count: number; ruleIds: Set<string> }> = {};

    for (const f of findings) {
      if (!groups[f.category]) {
        groups[f.category] = { count: 0, ruleIds: new Set() };
      }
      groups[f.category].count++;
      groups[f.category].ruleIds.add(f.ruleId);
    }

    return Object.fromEntries(
      Object.entries(groups).map(([cat, data]) => [
        cat,
        { count: data.count, ruleIds: [...data.ruleIds].sort() },
      ]),
    );
  }
}
