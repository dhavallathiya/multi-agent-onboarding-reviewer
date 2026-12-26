import { loadConfig } from '../config.js';
import { createDatabase } from './database.js';
import { OnboardingRepository } from './repository.js';
import { SAMPLE_CASES } from './sampleCases.js';

export function seedDatabaseIfEmpty(repository: OnboardingRepository): number {
  let inserted = 0;
  for (const sample of SAMPLE_CASES) {
    const existing = repository.getCaseById(sample.id) || repository.getCaseByReference(sample.caseReference);
    if (!existing) {
      repository.createCase(sample, 'SEED', 'seed-script');
      inserted += 1;
    }
  }
  return inserted;
}

// Run as standalone script via `npm run seed`
const isDirectExecution =
  process.argv[1]?.replace(/\\/g, '/').endsWith('/seed.ts') ||
  process.argv[1]?.replace(/\\/g, '/').endsWith('/seed.js');

if (isDirectExecution) {
  (async () => {
    const config = loadConfig();
    const db = await createDatabase(config.databasePath);
    const repo = new OnboardingRepository(db);
    const inserted = seedDatabaseIfEmpty(repo);
    const total = repo.listCases().length;
    console.log(
      `[seed] Database ready at ${config.databasePath}. Inserted ${inserted} sample cases (total cases: ${total}).`
    );
    db.close();
  })().catch((err) => {
    console.error('[seed] Failed to seed database:', err);
    process.exit(1);
  });
}
