import chalk from 'chalk';
import { AnalysisResult } from './analyzer';

const RISK_COLORS: Record<string, (s: string) => string> = {
  low: chalk.green,
  medium: chalk.yellow,
  high: chalk.red,
  critical: chalk.bgRed.white.bold,
};

const SEVERITY_ICONS: Record<string, string> = {
  info: 'i',
  warning: '!',
  error: 'X',
};

const RISK_BAR_CHARS = 10;

function riskBar(score: number): string {
  const filled = Math.round((score / 10) * RISK_BAR_CHARS);
  const empty = RISK_BAR_CHARS - filled;
  const color = score <= 2 ? chalk.green : score <= 5 ? chalk.yellow : score <= 8 ? chalk.red : chalk.bgRed.white;
  return color('\u2588'.repeat(filled)) + chalk.gray('\u2591'.repeat(empty));
}

export function formatTerminal(analysis: AnalysisResult, prTitle?: string): string {
  const lines: string[] = [];
  const riskColor = RISK_COLORS[analysis.risk_level] || chalk.white;

  lines.push('');
  lines.push(chalk.bold.cyan('=== PR Whisperer Analysis ==='));
  if (prTitle) {
    lines.push(chalk.bold(`  ${prTitle}`));
  }
  lines.push('');

  // Summary
  lines.push(chalk.bold('Summary'));
  lines.push(`  ${analysis.summary}`);
  lines.push('');

  // Risk Score
  lines.push(chalk.bold('Risk Assessment'));
  lines.push(`  Score: ${riskBar(analysis.risk_score)} ${analysis.risk_score}/10 ${riskColor(`[${analysis.risk_level.toUpperCase()}]`)}`);
  lines.push('');

  // Recommendation
  lines.push(chalk.bold('Recommendation'));
  const recColor = analysis.recommendation.includes('APPROVE')
    ? chalk.green
    : analysis.recommendation.includes('REQUEST_CHANGES')
    ? chalk.red
    : chalk.yellow;
  lines.push(`  ${recColor(analysis.recommendation)}`);
  lines.push('');

  // Breaking Changes
  if (analysis.breaking_changes.length > 0) {
    lines.push(chalk.bold.red('Breaking Changes'));
    analysis.breaking_changes.forEach((bc) => {
      lines.push(chalk.red(`  X ${bc}`));
    });
    lines.push('');
  }

  // Security Concerns
  if (analysis.security_concerns.length > 0) {
    lines.push(chalk.bold.red('Security Concerns'));
    analysis.security_concerns.forEach((sc) => {
      lines.push(chalk.red(`  ! ${sc}`));
    });
    lines.push('');
  }

  // Performance Notes
  if (analysis.performance_notes.length > 0) {
    lines.push(chalk.bold.yellow('Performance Notes'));
    analysis.performance_notes.forEach((pn) => {
      lines.push(chalk.yellow(`  ~ ${pn}`));
    });
    lines.push('');
  }

  // Test Coverage
  lines.push(chalk.bold('Test Coverage Impact'));
  lines.push(`  ${analysis.test_coverage_impact}`);
  lines.push('');

  // File Highlights
  if (analysis.file_highlights.length > 0) {
    lines.push(chalk.bold('File Highlights'));
    analysis.file_highlights.forEach((fh) => {
      const icon = SEVERITY_ICONS[fh.severity] || '?';
      const colorFn =
        fh.severity === 'error'
          ? chalk.red
          : fh.severity === 'warning'
          ? chalk.yellow
          : chalk.cyan;
      lines.push(colorFn(`  [${icon}] ${fh.filename}`));
      lines.push(colorFn(`      ${fh.concern}`));
    });
    lines.push('');
  }

  // Questions for Author
  if (analysis.questions_for_author.length > 0) {
    lines.push(chalk.bold('Questions for Author'));
    analysis.questions_for_author.forEach((q, i) => {
      lines.push(chalk.white(`  ${i + 1}. ${q}`));
    });
    lines.push('');
  }

  return lines.join('\n');
}

export function formatMarkdown(analysis: AnalysisResult, prTitle?: string): string {
  const lines: string[] = [];

  lines.push('## PR Whisperer Analysis');
  if (prTitle) {
    lines.push(`> **${prTitle}**`);
  }
  lines.push('');

  // Summary
  lines.push('### Summary');
  lines.push(analysis.summary);
  lines.push('');

  // Risk
  const riskEmoji =
    analysis.risk_level === 'low'
      ? ':white_check_mark:'
      : analysis.risk_level === 'medium'
      ? ':warning:'
      : analysis.risk_level === 'high'
      ? ':x:'
      : ':rotating_light:';
  lines.push(`### Risk: ${analysis.risk_score}/10 ${riskEmoji} ${analysis.risk_level.toUpperCase()}`);
  lines.push('');

  // Recommendation
  lines.push(`**Recommendation:** ${analysis.recommendation}`);
  lines.push('');

  // Breaking Changes
  if (analysis.breaking_changes.length > 0) {
    lines.push('### Breaking Changes');
    analysis.breaking_changes.forEach((bc) => lines.push(`- ${bc}`));
    lines.push('');
  }

  // Security Concerns
  if (analysis.security_concerns.length > 0) {
    lines.push('### Security Concerns');
    analysis.security_concerns.forEach((sc) => lines.push(`- ${sc}`));
    lines.push('');
  }

  // Performance
  if (analysis.performance_notes.length > 0) {
    lines.push('### Performance Notes');
    analysis.performance_notes.forEach((pn) => lines.push(`- ${pn}`));
    lines.push('');
  }

  // Test Coverage
  lines.push('### Test Coverage Impact');
  lines.push(analysis.test_coverage_impact);
  lines.push('');

  // File Highlights
  if (analysis.file_highlights.length > 0) {
    lines.push('### File Highlights');
    lines.push('| File | Concern | Severity |');
    lines.push('|------|---------|----------|');
    analysis.file_highlights.forEach((fh) => {
      lines.push(`| \`${fh.filename}\` | ${fh.concern} | ${fh.severity} |`);
    });
    lines.push('');
  }

  // Questions
  if (analysis.questions_for_author.length > 0) {
    lines.push('### Questions for Author');
    analysis.questions_for_author.forEach((q, i) => lines.push(`${i + 1}. ${q}`));
    lines.push('');
  }

  lines.push('---');
  lines.push('*Generated by [PR Whisperer](https://github.com/pr-whisperer)*');

  return lines.join('\n');
}

export function formatJSON(analysis: AnalysisResult): string {
  return JSON.stringify(analysis, null, 2);
}

export function formatOutput(
  analysis: AnalysisResult,
  format: 'terminal' | 'markdown' | 'json',
  prTitle?: string
): string {
  switch (format) {
    case 'terminal':
      return formatTerminal(analysis, prTitle);
    case 'markdown':
      return formatMarkdown(analysis, prTitle);
    case 'json':
      return formatJSON(analysis);
    default:
      return formatTerminal(analysis, prTitle);
  }
}
