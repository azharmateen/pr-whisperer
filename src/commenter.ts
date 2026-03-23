import { Octokit } from '@octokit/rest';
import { AnalysisResult } from './analyzer';
import { formatMarkdown } from './formatter';

export async function postPRComment(
  token: string,
  owner: string,
  repo: string,
  prNumber: number,
  analysis: AnalysisResult,
  prTitle?: string
): Promise<string> {
  const octokit = new Octokit({ auth: token });

  const body = formatMarkdown(analysis, prTitle);

  // Check for existing prw comment to update instead of creating duplicate
  const existingComments = await octokit.issues.listComments({
    owner,
    repo,
    issue_number: prNumber,
    per_page: 100,
  });

  const existingPrwComment = existingComments.data.find(
    (c) => c.body?.includes('PR Whisperer Analysis')
  );

  if (existingPrwComment) {
    // Update existing comment
    const updated = await octokit.issues.updateComment({
      owner,
      repo,
      comment_id: existingPrwComment.id,
      body: body + `\n\n*Updated: ${new Date().toISOString()}*`,
    });
    return updated.data.html_url;
  } else {
    // Create new comment
    const created = await octokit.issues.createComment({
      owner,
      repo,
      issue_number: prNumber,
      body,
    });
    return created.data.html_url;
  }
}

export async function postPRReview(
  token: string,
  owner: string,
  repo: string,
  prNumber: number,
  analysis: AnalysisResult
): Promise<string> {
  const octokit = new Octokit({ auth: token });

  // Map recommendation to GitHub review event
  let event: 'APPROVE' | 'REQUEST_CHANGES' | 'COMMENT';
  if (analysis.recommendation.startsWith('APPROVE')) {
    event = 'APPROVE';
  } else if (analysis.recommendation.startsWith('REQUEST_CHANGES')) {
    event = 'REQUEST_CHANGES';
  } else {
    event = 'COMMENT';
  }

  const reviewBody = [
    `## PR Whisperer Review`,
    '',
    `**Risk:** ${analysis.risk_score}/10 (${analysis.risk_level})`,
    '',
    analysis.summary,
    '',
    ...(analysis.breaking_changes.length > 0
      ? ['**Breaking Changes:**', ...analysis.breaking_changes.map((bc) => `- ${bc}`), '']
      : []),
    ...(analysis.questions_for_author.length > 0
      ? ['**Questions:**', ...analysis.questions_for_author.map((q, i) => `${i + 1}. ${q}`)]
      : []),
  ].join('\n');

  const review = await octokit.pulls.createReview({
    owner,
    repo,
    pull_number: prNumber,
    body: reviewBody,
    event,
  });

  return review.data.html_url || `Review submitted (${event})`;
}
