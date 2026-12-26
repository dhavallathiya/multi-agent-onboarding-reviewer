import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { loadConfig, resolveActiveProviderMode } from './config.js';
import { createApp } from './app.js';

async function start(): Promise<void> {
  const config = loadConfig();
  const { app, db } = await createApp(config, { seed: true });

  // Serve built React client in production if present
  const clientDist = path.join(config.repoRoot, 'client', 'dist');
  if (config.nodeEnv === 'production' && fs.existsSync(clientDist)) {
    app.use(express.static(clientDist));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(clientDist, 'index.html'));
    });
  }

  const server = app.listen(config.port, () => {
    console.log(
      `[server] Multi-Agent Onboarding Case Reviewer running on http://localhost:${config.port}`
    );
    console.log(
      `[server] DB: ${config.databasePath} | AI Provider: ${resolveActiveProviderMode(config)} (mode=${config.llmMode}) | Default Autonomy: ${config.defaultAutonomyMode}`
    );
  });

  const shutdown = () => {
    console.log('\n[server] Shutting down gracefully...');
    server.close(() => {
      db.close();
      process.exit(0);
    });
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

start().catch((err) => {
  console.error('[server] Fatal startup error:', err);
  process.exit(1);
});
