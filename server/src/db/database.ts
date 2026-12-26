import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import initSqlJs, { type Database, type SqlValue } from 'sql.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export interface AppDatabase {
  run(sql: string, params?: SqlValue[]): void;
  get<T extends Record<string, unknown>>(sql: string, params?: SqlValue[]): T | null;
  all<T extends Record<string, unknown>>(sql: string, params?: SqlValue[]): T[];
  transaction<T>(fn: () => T): T;
  persist(): void;
  close(): void;
  readonly filePath: string;
}

function loadSchemaSql(): string {
  const candidates = [
    path.join(__dirname, 'schema.sql'),
    path.resolve(__dirname, '../../../../src/db/schema.sql'),
    path.resolve(process.cwd(), 'src/db/schema.sql'),
    path.resolve(process.cwd(), 'server/src/db/schema.sql')
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return fs.readFileSync(candidate, 'utf-8');
    }
  }
  throw new Error(`Could not locate schema.sql. Tried: ${candidates.join(', ')}`);
}

/**
 * Pure-WASM SQLite client backed by sql.js.
 * Zero native addon compilation required (works on Windows/macOS/Linux and Node 20–24+).
 * Enforces foreign keys, supports transactions, and atomically persists changes to disk.
 */
export async function createDatabase(filePath: string): Promise<AppDatabase> {
  const SQL = await initSqlJs();
  const isMemory = filePath === ':memory:';

  let db: Database;
  if (!isMemory && fs.existsSync(filePath)) {
    const fileBuffer = fs.readFileSync(filePath);
    db = new SQL.Database(new Uint8Array(fileBuffer));
  } else {
    db = new SQL.Database();
  }

  db.run('PRAGMA foreign_keys = ON;');
  db.exec(loadSchemaSql());

  let inTransaction = false;

  const persist = (): void => {
    if (isMemory) return;
    const dir = path.dirname(filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const data = db.export();
    const tmpPath = `${filePath}.tmp`;
    fs.writeFileSync(tmpPath, Buffer.from(data));
    fs.renameSync(tmpPath, filePath);
  };

  persist();

  const wrapper: AppDatabase = {
    filePath,
    run(sql: string, params: SqlValue[] = []): void {
      db.run(sql, params);
      if (!inTransaction) {
        persist();
      }
    },
    get<T extends Record<string, unknown>>(sql: string, params: SqlValue[] = []): T | null {
      const stmt = db.prepare(sql);
      try {
        stmt.bind(params);
        if (!stmt.step()) return null;
        return stmt.getAsObject() as T;
      } finally {
        stmt.free();
      }
    },
    all<T extends Record<string, unknown>>(sql: string, params: SqlValue[] = []): T[] {
      const stmt = db.prepare(sql);
      const rows: T[] = [];
      try {
        stmt.bind(params);
        while (stmt.step()) {
          rows.push(stmt.getAsObject() as T);
        }
        return rows;
      } finally {
        stmt.free();
      }
    },
    transaction<T>(fn: () => T): T {
      if (inTransaction) {
        return fn();
      }
      inTransaction = true;
      db.run('BEGIN TRANSACTION;');
      try {
        const result = fn();
        db.run('COMMIT;');
        inTransaction = false;
        persist();
        return result;
      } catch (err) {
        try {
          db.run('ROLLBACK;');
        } catch {
          // ignore rollback error if transaction already closed
        }
        inTransaction = false;
        throw err;
      }
    },
    persist,
    close(): void {
      persist();
      db.close();
    }
  };

  return wrapper;
}
