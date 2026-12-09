// A real SQLite database with every migration applied, behind the AppD1Database interface. Unlike the
// hand-written database fakes it enforces the schema (CHECK, NOT NULL, foreign keys), so a writer that
// stores a value the table rejects fails here the way it fails in production D1.
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { AppD1Database, AppD1Statement } from '../../functions/lib/env';

const MIGRATIONS_DIR = path.resolve(__dirname, '../../migrations');

type SqlValue = null | number | bigint | string | Uint8Array;

function toSql(value: unknown): SqlValue {
  if (value === undefined || value === null) return null;
  if (typeof value === 'boolean') return value ? 1 : 0;
  if (typeof value === 'number' || typeof value === 'bigint' || typeof value === 'string' || value instanceof Uint8Array) return value;
  return String(value);
}

export function createMigratedD1(): { db: AppD1Database; sqlite: DatabaseSync } {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec('PRAGMA foreign_keys = ON;');
  for (const file of readdirSync(MIGRATIONS_DIR).filter(name => name.endsWith('.sql')).toSorted()) {
    sqlite.exec(readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8'));
  }
  const statement = (query: string, values: unknown[] = []): AppD1Statement & { execute(): void } => ({
    bind: (...next: unknown[]) => statement(query, next),
    all: async <T>() => ({ results: sqlite.prepare(query).all(...values.map(toSql)) as T[] }),
    first: async <T>(column?: string) => {
      const row = sqlite.prepare(query).get(...values.map(toSql)) as Record<string, unknown> | undefined;
      if (!row) return null;
      return (column ? row[column] : row) as T;
    },
    raw: async <T>() => sqlite.prepare(query).all(...values.map(toSql)).map(row => Object.values(row as object)) as T[],
    run: async () => sqlite.prepare(query).run(...values.map(toSql)),
    execute: () => { sqlite.prepare(query).run(...values.map(toSql)); },
  });
  const db: AppD1Database = {
    prepare: query => statement(query),
    exec: async query => sqlite.exec(query),
    // D1 runs a batch as one transaction: one failing statement rolls back the whole batch.
    batch: async <T>(statements: AppD1Statement[]) => {
      sqlite.exec('BEGIN');
      try {
        for (const entry of statements) (entry as AppD1Statement & { execute(): void }).execute();
        sqlite.exec('COMMIT');
      } catch (error) {
        sqlite.exec('ROLLBACK');
        throw error;
      }
      return [] as T[];
    },
  };
  return { db, sqlite };
}
