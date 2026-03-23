import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';

export interface PrwConfig {
  github_token?: string;
  openai_api_key?: string;
  model: string;
  max_tokens: number;
  default_format: 'terminal' | 'markdown' | 'json';
}

const CONFIG_PATH = path.join(os.homedir(), '.prw.json');

const DEFAULT_CONFIG: PrwConfig = {
  model: 'gpt-4o-mini',
  max_tokens: 4096,
  default_format: 'terminal',
};

export function loadConfig(): PrwConfig {
  let fileConfig: Partial<PrwConfig> = {};

  if (fs.existsSync(CONFIG_PATH)) {
    try {
      const raw = fs.readFileSync(CONFIG_PATH, 'utf-8');
      fileConfig = JSON.parse(raw);
    } catch {
      // Ignore malformed config
    }
  }

  const config: PrwConfig = {
    ...DEFAULT_CONFIG,
    ...fileConfig,
  };

  // Environment variables override file config
  if (process.env.GITHUB_TOKEN) {
    config.github_token = process.env.GITHUB_TOKEN;
  }
  if (process.env.OPENAI_API_KEY) {
    config.openai_api_key = process.env.OPENAI_API_KEY;
  }
  if (process.env.PRW_MODEL) {
    config.model = process.env.PRW_MODEL;
  }

  return config;
}

export function saveConfig(config: Partial<PrwConfig>): void {
  let existing: Partial<PrwConfig> = {};

  if (fs.existsSync(CONFIG_PATH)) {
    try {
      existing = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf-8'));
    } catch {
      // Start fresh
    }
  }

  const merged = { ...existing, ...config };
  fs.writeFileSync(CONFIG_PATH, JSON.stringify(merged, null, 2), 'utf-8');
}

export function validateConfig(config: PrwConfig): string[] {
  const errors: string[] = [];

  if (!config.github_token) {
    errors.push(
      'GitHub token not found. Set GITHUB_TOKEN env var or add github_token to ~/.prw.json'
    );
  }
  if (!config.openai_api_key) {
    errors.push(
      'OpenAI API key not found. Set OPENAI_API_KEY env var or add openai_api_key to ~/.prw.json'
    );
  }

  return errors;
}
