import { Octokit } from '@octokit/rest';
import { execSync } from 'child_process';

export interface PullRequestData {
  owner: string;
  repo: string;
  number: number;
  title: string;
  body: string;
  author: string;
  base_branch: string;
  head_branch: string;
  files: FileChange[];
  diff: string;
  commits: CommitInfo[];
  comments: CommentInfo[];
  additions: number;
  deletions: number;
  changed_files: number;
}

export interface FileChange {
  filename: string;
  status: string;
  additions: number;
  deletions: number;
  patch?: string;
}

export interface CommitInfo {
  sha: string;
  message: string;
  author: string;
  date: string;
}

export interface CommentInfo {
  author: string;
  body: string;
  path?: string;
  line?: number;
  created_at: string;
}

export function parsePrUrl(url: string): { owner: string; repo: string; number: number } {
  // Supports: https://github.com/owner/repo/pull/123
  const match = url.match(
    /github\.com\/([^/]+)\/([^/]+)\/pull\/(\d+)/
  );
  if (!match) {
    throw new Error(
      `Invalid PR URL: ${url}. Expected format: https://github.com/owner/repo/pull/123`
    );
  }
  return {
    owner: match[1],
    repo: match[2],
    number: parseInt(match[3], 10),
  };
}

export async function fetchPullRequest(
  token: string,
  owner: string,
  repo: string,
  prNumber: number
): Promise<PullRequestData> {
  const octokit = new Octokit({ auth: token });

  // Fetch PR details, files, commits, and comments in parallel
  const [prResponse, filesResponse, commitsResponse, commentsResponse, reviewCommentsResponse] =
    await Promise.all([
      octokit.pulls.get({ owner, repo, pull_number: prNumber }),
      octokit.pulls.listFiles({ owner, repo, pull_number: prNumber, per_page: 300 }),
      octokit.pulls.listCommits({ owner, repo, pull_number: prNumber, per_page: 100 }),
      octokit.issues.listComments({ owner, repo, issue_number: prNumber, per_page: 100 }),
      octokit.pulls.listReviewComments({ owner, repo, pull_number: prNumber, per_page: 100 }),
    ]);

  const pr = prResponse.data;

  const files: FileChange[] = filesResponse.data.map((f) => ({
    filename: f.filename,
    status: f.status,
    additions: f.additions,
    deletions: f.deletions,
    patch: f.patch,
  }));

  // Reconstruct the full diff from file patches
  const diff = files
    .filter((f) => f.patch)
    .map((f) => `--- a/${f.filename}\n+++ b/${f.filename}\n${f.patch}`)
    .join('\n\n');

  const commits: CommitInfo[] = commitsResponse.data.map((c) => ({
    sha: c.sha.substring(0, 7),
    message: c.commit.message,
    author: c.commit.author?.name || c.author?.login || 'unknown',
    date: c.commit.author?.date || '',
  }));

  const comments: CommentInfo[] = [
    ...commentsResponse.data.map((c) => ({
      author: c.user?.login || 'unknown',
      body: c.body || '',
      created_at: c.created_at,
    })),
    ...reviewCommentsResponse.data.map((c) => ({
      author: c.user?.login || 'unknown',
      body: c.body,
      path: c.path,
      line: c.line || undefined,
      created_at: c.created_at,
    })),
  ];

  return {
    owner,
    repo,
    number: prNumber,
    title: pr.title,
    body: pr.body || '',
    author: pr.user?.login || 'unknown',
    base_branch: pr.base.ref,
    head_branch: pr.head.ref,
    files,
    diff,
    commits,
    comments,
    additions: pr.additions,
    deletions: pr.deletions,
    changed_files: pr.changed_files,
  };
}

export function getLocalDiff(): string {
  try {
    // Try staged changes first, then unstaged, then against main/master
    let diff = execSync('git diff --cached', { encoding: 'utf-8' });
    if (!diff.trim()) {
      diff = execSync('git diff', { encoding: 'utf-8' });
    }
    if (!diff.trim()) {
      // Try diff against main or master
      try {
        diff = execSync('git diff main...HEAD', { encoding: 'utf-8' });
      } catch {
        diff = execSync('git diff master...HEAD', { encoding: 'utf-8' });
      }
    }
    if (!diff.trim()) {
      throw new Error('No diff found. Stage changes or specify a PR URL.');
    }
    return diff;
  } catch (err: any) {
    if (err.message?.includes('No diff found')) throw err;
    throw new Error(`Failed to get local git diff: ${err.message}`);
  }
}

export function getLocalDiffFiles(): FileChange[] {
  try {
    const output = execSync('git diff --cached --numstat || git diff --numstat', {
      encoding: 'utf-8',
    });
    return output
      .trim()
      .split('\n')
      .filter(Boolean)
      .map((line) => {
        const [add, del, file] = line.split('\t');
        return {
          filename: file,
          status: 'modified',
          additions: parseInt(add, 10) || 0,
          deletions: parseInt(del, 10) || 0,
        };
      });
  } catch {
    return [];
  }
}
