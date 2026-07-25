/**
 * GitHub Annotation reporter — outputs GitHub Actions workflow commands
 * for inline PR annotations.
 *
 * Format: `::warning file={name},line={line},col={col},title={title}::{message}`
 * Docs: https://docs.github.com/en/actions/using-workflows/workflow-commands-for-github-actions
 */

import type { Finding, PipelineResult } from '../types.js';

export class GitHubAnnotationReporter {
  generate(
    findings: Finding[],
    summary: PipelineResult['summary'],
    durationMs: number,
  ): string {
    const lines: string[] = [];

    // Emit annotations for each finding
    for (const f of findings) {
      const level = this.toAnnotationLevel(f.severity);
      const annotation = this.formatAnnotation(f, level);
      lines.push(annotation);
    }

    // Emit a summary as a group
    lines.push('');
    lines.push('::group::🤖 AI Code Sanitizer Summary');
    lines.push(
      `${summary.total} finding(s): ${summary.errors} errors, ${summary.warnings} warnings, ${summary.infos} info · ${durationMs}ms`,
    );
    lines.push('::endgroup::');

    if (summary.errors > 0) {
      lines.push('');
      lines.push(
        `::error title=AI Code Sanitizer::${summary.errors} error(s) found — review required before merging.`,
      );
    }

    return lines.join('\n');
  }

  /**
   * Map our severity to GitHub's annotation levels.
   *
   * GitHub supports: notice, warning, error
   */
  private toAnnotationLevel(
    severity: Finding['severity'],
  ): 'notice' | 'warning' | 'error' {
    switch (severity) {
      case 'error':
        return 'error';
      case 'warning':
        return 'warning';
      case 'info':
      default:
        return 'notice';
    }
  }

  /**
   * Format a single finding as a GitHub workflow command.
   *
   * Syntax:
   *   ::{level} file={name},line={line},col={col},title={title}::{message}
   */
  private formatAnnotation(finding: Finding, level: string): string {
    const parts: string[] = [];

    parts.push(`file=${this.escapeProperty(finding.file)}`);
    parts.push(`line=${finding.line}`);
    if (finding.column) {
      parts.push(`col=${finding.column}`);
    }
    parts.push(`title=${this.escapeProperty(`[${finding.ruleId}] ${finding.message}`)}`);

    const command = `::${level} ${parts.join(',')}::${this.escapeMessage(finding.message)}`;
    return command;
  }

  /**
   * Escape a property value for GitHub workflow commands.
   * Properties: escape `%`, `\r`, `\n`, `:` and `,` with `%` encoding.
   */
  private escapeProperty(value: string): string {
    return value
      .replace(/%/g, '%25')
      .replace(/\r/g, '%0D')
      .replace(/\n/g, '%0A')
      .replace(/:/g, '%3A')
      .replace(/,/g, '%2C');
  }

  /**
   * Escape the annotation message body.
   * Message: `%` and `\r` only (no `:` or `,` escaping needed).
   */
  private escapeMessage(value: string): string {
    return value.replace(/%/g, '%25').replace(/\r/g, '%0D');
  }
}
