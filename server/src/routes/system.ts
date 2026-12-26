import { Router } from 'express';
import type { SystemInfoResponse } from '../../../shared/types.js';
import { type AppConfig, resolveActiveProviderMode } from '../config.js';
import type { OnboardingSupervisor } from '../orchestrator/supervisor.js';

export function createSystemRouter(
  config: AppConfig,
  supervisor: OnboardingSupervisor
): Router {
  const router = Router();

  router.get('/health', (_req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
  });

  router.get('/info', (_req, res) => {
    const payload: SystemInfoResponse = {
      service: 'Multi-Agent Onboarding Case Reviewer API',
      version: '1.0.0',
      defaultAutonomyMode: config.defaultAutonomyMode,
      configuredLlmMode: config.llmMode,
      activeProviderMode: resolveActiveProviderMode(config),
      openaiConfigured: config.openaiApiKey.length > 0,
      geminiConfigured: config.geminiApiKey.length > 0,
      timeoutMs: config.llmTimeoutMs,
      maxRetries: config.agentMaxRetries,
      databaseEngine: 'SQLite (sql.js relational schema, PostgreSQL-ready repository)',
      agents: supervisor.getAgentRegistry()
    };
    res.json(payload);
  });

  return router;
}
