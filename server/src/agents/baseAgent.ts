import type { ZodType } from 'zod';
import type {
  AgentMetadata,
  AnyAgentOutput,
  LLMProviderMode
} from '../../../shared/types.js';
import type { LLMProviderClient } from '../llm/provider.js';

export interface AgentExecutionContext {
  llmClient: LLMProviderClient;
  llmModeOverride?: 'auto' | 'mock' | 'live';
  attempt: number;
  timeoutMs: number;
}

/**
 * Strict contract implemented by every specialised onboarding agent.
 * Agents are read-only analytical units: they MUST NOT mutate database status
 * or execute real onboarding actions directly.
 */
export interface SpecializedAgent<TInput, TOutput extends AnyAgentOutput> {
  readonly metadata: AgentMetadata;
  readonly outputSchema: ZodType<TOutput>;
  buildSystemPrompt(): string;
  buildUserPrompt(input: TInput): string;
  /** Runs analytical evaluation using live LLM (if enabled) or local deterministic reasoning. */
  execute(input: TInput, context: AgentExecutionContext): Promise<TOutput>;
  /** Safe degraded output used only after retries are exhausted. */
  buildFallbackOutput(input: TInput, reason: string, providerMode: LLMProviderMode): TOutput;
}

export function clampScore(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)));
}

export function clampConfidence(value: number): number {
  return Math.max(0, Math.min(1, Math.round(value * 100) / 100));
}

export function daysBetween(isoDateA: string, isoDateB: string): number {
  const a = new Date(isoDateA).getTime();
  const b = new Date(isoDateB).getTime();
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return Math.round((b - a) / (1000 * 60 * 60 * 24));
}

export function computeNameSimilarity(nameA: string, nameB: string): number {
  const normalize = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^a-z\s]/g, '')
      .split(/\s+/)
      .filter(Boolean);
  const tokensA = normalize(nameA);
  const tokensB = normalize(nameB);
  if (tokensA.length === 0 || tokensB.length === 0) return 0;
  if (tokensA.join(' ') === tokensB.join(' ')) return 100;

  const setA = new Set(tokensA);
  const setB = new Set(tokensB);
  let overlap = 0;
  for (const token of setA) {
    if (setB.has(token)) overlap += 1;
  }
  const unionSize = new Set([...setA, ...setB]).size;
  const jaccard = overlap / unionSize;

  // Give partial boost when first & last tokens match (e.g. middle name omitted)
  const firstMatch = tokensA[0] === tokensB[0];
  const lastMatch = tokensA[tokensA.length - 1] === tokensB[tokensB.length - 1];
  const bonus = firstMatch && lastMatch ? 0.18 : 0;

  return clampScore((jaccard + bonus) * 100);
}
