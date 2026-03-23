import OpenAI from 'openai';
import { PullRequestData, FileChange } from './github';

export interface AnalysisResult {
  summary: string;
  risk_score: number;
  risk_level: 'low' | 'medium' | 'high' | 'critical';
  breaking_changes: string[];
  test_coverage_impact: string;
  security_concerns: string[];
  performance_notes: string[];
  questions_for_author: string[];
  file_highlights: FileHighlight[];
  recommendation: string;
}

export interface FileHighlight {
  filename: string;
  concern: string;
  severity: 'info' | 'warning' | 'error';
}

const ANALYSIS_PROMPT = `You are a senior code reviewer. Analyze this pull request and provide a structured review.

## PR Information
Title: {title}
Author: {author}
Branch: {head_branch} -> {base_branch}
Files changed: {changed_files} (+{additions} -{deletions})

## Commits
{commits}

## Existing Review Comments
{comments}

## File Changes
{file_list}

## Diff
{diff}

---

Provide your analysis as a JSON object with this exact structure:
{
  "summary": "2-3 sentence summary of what this PR does",
  "risk_score": <1-10 integer, 1=trivial, 10=extremely risky>,
  "breaking_changes": ["list of potential breaking changes, empty if none"],
  "test_coverage_impact": "description of how this affects test coverage",
  "security_concerns": ["any security issues spotted, empty if none"],
  "performance_notes": ["any performance implications, empty if none"],
  "questions_for_author": ["thoughtful questions for the PR author"],
  "file_highlights": [
    {"filename": "path/to/file", "concern": "description", "severity": "info|warning|error"}
  ],
  "recommendation": "APPROVE, REQUEST_CHANGES, or NEEDS_DISCUSSION with brief rationale"
}

Be specific, actionable, and reference actual code from the diff. Do not be vague.
Respond ONLY with the JSON object, no markdown fences or explanation.`;

function truncateDiff(diff: string, maxChars: number = 60000): string {
  if (diff.length <= maxChars) return diff;

  const truncated = diff.substring(0, maxChars);
  const lastNewline = truncated.lastIndexOf('\n');
  return truncated.substring(0, lastNewline) + '\n\n... [diff truncated for size]';
}

function formatCommits(commits: { sha: string; message: string; author: string }[]): string {
  if (!commits.length) return '(no commits)';
  return commits.map((c) => `- ${c.sha}: ${c.message} (${c.author})`).join('\n');
}

function formatComments(comments: { author: string; body: string; path?: string }[]): string {
  if (!comments.length) return '(no comments)';
  return comments
    .slice(0, 20)
    .map((c) => {
      const loc = c.path ? ` [${c.path}]` : '';
      return `- @${c.author}${loc}: ${c.body.substring(0, 200)}`;
    })
    .join('\n');
}

function formatFileList(files: FileChange[]): string {
  return files
    .map((f) => `- ${f.status} ${f.filename} (+${f.additions} -${f.deletions})`)
    .join('\n');
}

export async function analyzePR(
  apiKey: string,
  model: string,
  prData: PullRequestData | { diff: string; files: FileChange[] },
  maxTokens: number = 4096
): Promise<AnalysisResult> {
  const openai = new OpenAI({ apiKey });

  const isFullPR = 'title' in prData;

  const prompt = ANALYSIS_PROMPT
    .replace('{title}', isFullPR ? prData.title : '(local diff)')
    .replace('{author}', isFullPR ? prData.author : '(local)')
    .replace('{head_branch}', isFullPR ? prData.head_branch : '(current)')
    .replace('{base_branch}', isFullPR ? prData.base_branch : '(base)')
    .replace('{changed_files}', String(prData.files.length))
    .replace(
      '{additions}',
      String(prData.files.reduce((s, f) => s + f.additions, 0))
    )
    .replace(
      '{deletions}',
      String(prData.files.reduce((s, f) => s + f.deletions, 0))
    )
    .replace('{commits}', isFullPR ? formatCommits(prData.commits) : '(local changes)')
    .replace('{comments}', isFullPR ? formatComments(prData.comments) : '(none)')
    .replace('{file_list}', formatFileList(prData.files))
    .replace('{diff}', truncateDiff(prData.diff));

  const response = await openai.chat.completions.create({
    model,
    messages: [{ role: 'user', content: prompt }],
    max_tokens: maxTokens,
    temperature: 0.3,
  });

  const content = response.choices[0]?.message?.content;
  if (!content) {
    throw new Error('Empty response from LLM');
  }

  // Parse JSON response, stripping markdown fences if present
  let jsonStr = content.trim();
  if (jsonStr.startsWith('```')) {
    jsonStr = jsonStr.replace(/^```(?:json)?\n?/, '').replace(/\n?```$/, '');
  }

  let parsed: any;
  try {
    parsed = JSON.parse(jsonStr);
  } catch {
    throw new Error(`Failed to parse LLM response as JSON: ${content.substring(0, 200)}`);
  }

  // Determine risk level from score
  const riskScore = Math.min(10, Math.max(1, parseInt(parsed.risk_score, 10) || 5));
  let riskLevel: AnalysisResult['risk_level'];
  if (riskScore <= 2) riskLevel = 'low';
  else if (riskScore <= 5) riskLevel = 'medium';
  else if (riskScore <= 8) riskLevel = 'high';
  else riskLevel = 'critical';

  return {
    summary: parsed.summary || 'No summary provided.',
    risk_score: riskScore,
    risk_level: riskLevel,
    breaking_changes: parsed.breaking_changes || [],
    test_coverage_impact: parsed.test_coverage_impact || 'Unknown',
    security_concerns: parsed.security_concerns || [],
    performance_notes: parsed.performance_notes || [],
    questions_for_author: parsed.questions_for_author || [],
    file_highlights: (parsed.file_highlights || []).map((fh: any) => ({
      filename: fh.filename || '',
      concern: fh.concern || '',
      severity: fh.severity || 'info',
    })),
    recommendation: parsed.recommendation || 'NEEDS_DISCUSSION',
  };
}

export async function analyzeLocalDiff(
  apiKey: string,
  model: string,
  diff: string,
  files: FileChange[],
  maxTokens: number = 4096
): Promise<AnalysisResult> {
  return analyzePR(apiKey, model, { diff, files }, maxTokens);
}
