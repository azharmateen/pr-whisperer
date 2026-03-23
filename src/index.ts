#!/usr/bin/env node

import { Command } from 'commander';
import chalk from 'chalk';
import ora from 'ora';
import { loadConfig, saveConfig, validateConfig } from './config';
import { parsePrUrl, fetchPullRequest, getLocalDiff, getLocalDiffFiles } from './github';
import { analyzePR, analyzeLocalDiff } from './analyzer';
import { formatOutput } from './formatter';
import { postPRComment } from './commenter';

const program = new Command();

program
  .name('prw')
  .description('PR Whisperer - AI-powered PR review summaries with risk assessment')
  .version('1.0.0');

program
  .command('review')
  .description('Analyze a pull request or local diff')
  .argument('[pr-url]', 'GitHub PR URL (e.g., https://github.com/owner/repo/pull/123)')
  .option('--diff', 'Analyze local git diff instead of a PR URL')
  .option('-f, --format <format>', 'Output format: terminal, markdown, json', 'terminal')
  .option('--comment', 'Post analysis as a PR comment (requires PR URL)')
  .option('-m, --model <model>', 'LLM model to use')
  .option('--max-tokens <tokens>', 'Max tokens for LLM response', '4096')
  .action(async (prUrl: string | undefined, options) => {
    const config = loadConfig();

    if (options.model) config.model = options.model;

    const errors = validateConfig(config);

    const useDiff = options.diff || !prUrl;

    if (!useDiff && !config.github_token) {
      console.error(chalk.red('Error: GitHub token required for PR analysis.'));
      console.error(chalk.gray('Set GITHUB_TOKEN env var or run: prw config --github-token <token>'));
      process.exit(1);
    }

    if (!config.openai_api_key) {
      console.error(chalk.red('Error: OpenAI API key required.'));
      console.error(chalk.gray('Set OPENAI_API_KEY env var or run: prw config --openai-key <key>'));
      process.exit(1);
    }

    try {
      let output: string;

      if (useDiff) {
        // Local diff mode
        const spinner = ora('Reading local diff...').start();
        const diff = getLocalDiff();
        const files = getLocalDiffFiles();
        spinner.text = `Analyzing ${files.length} changed files with ${config.model}...`;

        const analysis = await analyzeLocalDiff(
          config.openai_api_key!,
          config.model,
          diff,
          files,
          parseInt(options.maxTokens, 10)
        );
        spinner.stop();

        output = formatOutput(analysis, options.format);
        console.log(output);
      } else {
        // PR URL mode
        const { owner, repo, number } = parsePrUrl(prUrl!);

        const spinner = ora(`Fetching PR #${number} from ${owner}/${repo}...`).start();
        const prData = await fetchPullRequest(config.github_token!, owner, repo, number);

        spinner.text = `Analyzing ${prData.changed_files} files with ${config.model}...`;
        const analysis = await analyzePR(
          config.openai_api_key!,
          config.model,
          prData,
          parseInt(options.maxTokens, 10)
        );
        spinner.stop();

        output = formatOutput(analysis, options.format, prData.title);
        console.log(output);

        // Post as comment if requested
        if (options.comment) {
          const commentSpinner = ora('Posting analysis as PR comment...').start();
          try {
            const commentUrl = await postPRComment(
              config.github_token!,
              owner,
              repo,
              number,
              analysis,
              prData.title
            );
            commentSpinner.succeed(`Comment posted: ${commentUrl}`);
          } catch (err: any) {
            commentSpinner.fail(`Failed to post comment: ${err.message}`);
          }
        }
      }
    } catch (err: any) {
      console.error(chalk.red(`Error: ${err.message}`));
      process.exit(1);
    }
  });

// Default command: if first arg looks like a URL, treat as review
program
  .argument('[pr-url]', 'GitHub PR URL (shorthand for `prw review <url>`)')
  .option('--diff', 'Analyze local git diff')
  .option('-f, --format <format>', 'Output format: terminal, markdown, json', 'terminal')
  .option('--comment', 'Post analysis as a PR comment')
  .option('-m, --model <model>', 'LLM model to use')
  .action(async (prUrl: string | undefined, options) => {
    // Delegate to review command
    if (prUrl || options.diff) {
      await program.commands
        .find((c) => c.name() === 'review')!
        .parseAsync([prUrl || '', ...(options.diff ? ['--diff'] : []), '-f', options.format || 'terminal', ...(options.comment ? ['--comment'] : []), ...(options.model ? ['-m', options.model] : [])], { from: 'user' });
    } else {
      program.help();
    }
  });

program
  .command('config')
  .description('Configure PR Whisperer')
  .option('--github-token <token>', 'Set GitHub token')
  .option('--openai-key <key>', 'Set OpenAI API key')
  .option('--model <model>', 'Set default LLM model')
  .option('--format <format>', 'Set default output format')
  .option('--show', 'Show current configuration')
  .action((options) => {
    if (options.show) {
      const config = loadConfig();
      console.log(chalk.bold('Current Configuration:'));
      console.log(`  Model:       ${config.model}`);
      console.log(`  Format:      ${config.default_format}`);
      console.log(`  Max Tokens:  ${config.max_tokens}`);
      console.log(`  GitHub Token: ${config.github_token ? chalk.green('set') : chalk.red('not set')}`);
      console.log(`  OpenAI Key:   ${config.openai_api_key ? chalk.green('set') : chalk.red('not set')}`);
      return;
    }

    const updates: Record<string, string> = {};
    if (options.githubToken) updates.github_token = options.githubToken;
    if (options.openaiKey) updates.openai_api_key = options.openaiKey;
    if (options.model) updates.model = options.model;
    if (options.format) updates.default_format = options.format;

    if (Object.keys(updates).length === 0) {
      console.log(chalk.yellow('No config options specified. Use --show to view current config.'));
      return;
    }

    saveConfig(updates);
    console.log(chalk.green('Configuration saved to ~/.prw.json'));
  });

program.parse();
