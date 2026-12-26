import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { AutonomyMode, LLMProviderMode } from '../../shared/types.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
// Works cleanly from both server/src/ and server/dist/server/src/
const repoRoot = path.resolve(__dirname, __dirname.includes(`${path.sep}dist${path.sep}`) ? '../../../..' : '../..');

dotenv.config({ path: path.join(repoRoot, '.env') });
dotenv.config(); // Also allow server/.env or process env overrides

export interface AppConfig {
  port: number;
  nodeEnv: string;
  corsOrigin: string;
  databasePath: string;
  defaultAutonomyMode: AutonomyMode;
  llmMode: 'auto' | 'live' | 'mock';
  llmTimeoutMs: number;
  agentMaxRetries: number;
  agentRetryBaseDelayMs: number;
  openaiApiKey: string;
  openaiBaseUrl: string;
  openaiModel: string;
  geminiApiKey: string;
  geminiModel: string;
  repoRoot: string;
}

function parseAutonomyMode(raw?: string): AutonomyMode {
  return raw === 'EXCEPTION_ONLY' ? 'EXCEPTION_ONLY' : 'HUMAN_APPROVAL_REQUIRED';
}

function parseLlmMode(raw?: string): 'auto' | 'live' | 'mock' {
  if (raw === 'live' || raw === 'mock' || raw === 'auto') return raw;
  return 'auto';
}

function parsePositiveInt(raw: string | undefined, fallback: number): number {
  const parsed = Number.parseInt(raw ?? '', 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function resolveDatabasePath(raw?: string): string {
  if (raw === ':memory:') return ':memory:';
  const configured = raw?.trim() || './data/onboarding.sqlite';
  return path.isAbsolute(configured) ? configured : path.resolve(repoRoot, configured);
}

export function loadConfig(): AppConfig {
  return {
    port: parsePositiveInt(process.env.PORT, 4000),
    nodeEnv: process.env.NODE_ENV || 'development',
    corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:5173',
    databasePath: resolveDatabasePath(process.env.DATABASE_PATH),
    defaultAutonomyMode: parseAutonomyMode(process.env.DEFAULT_AUTONOMY_MODE),
    llmMode: parseLlmMode(process.env.LLM_MODE),
    llmTimeoutMs: parsePositiveInt(process.env.LLM_TIMEOUT_MS, 12000),
    agentMaxRetries: Math.min(Math.max(Number.parseInt(process.env.AGENT_MAX_RETRIES ?? '2', 10) || 2, 0), 5),
    agentRetryBaseDelayMs: parsePositiveInt(process.env.AGENT_RETRY_BASE_DELAY_MS, 250),
    openaiApiKey: (process.env.OPENAI_API_KEY || '').trim(),
    openaiBaseUrl: (process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1').trim().replace(/\/$/, ''),
    openaiModel: (process.env.OPENAI_MODEL || 'gpt-4o-mini').trim(),
    geminiApiKey: (process.env.GEMINI_API_KEY || '').trim(),
    geminiModel: (process.env.GEMINI_MODEL || 'gemini-2.0-flash').trim(),
    repoRoot
  };
}

export function resolveActiveProviderMode(
  config: AppConfig,
  override?: 'auto' | 'mock' | 'live'
): LLMProviderMode {
  const requested = override ?? config.llmMode;
  if (requested === 'mock') return 'mock';
  if (config.openaiApiKey.length > 0) return 'openai';
  if (config.geminiApiKey.length > 0) return 'gemini';
  return 'mock';
}
