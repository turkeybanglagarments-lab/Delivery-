import fs from 'fs';
import path from 'path';
import {
  createCleanEmptyDb,
  getDefaultBranches,
  StoredCourierRecord,
  StoredUserRecord,
  TbgDatabase,
} from '../sample-seed';

export type { StoredCourierRecord, StoredUserRecord, TbgDatabase };

const DATA_DIR = path.resolve(process.cwd(), '.tbg_data');
const DB_FILE = path.resolve(DATA_DIR, 'db.json');

const globalForDb = globalThis as unknown as {
  __tbgDb?: TbgDatabase;
};

export function getDb(): TbgDatabase {
  if (globalForDb.__tbgDb) {
    return globalForDb.__tbgDb;
  }
  try {
    if (fs.existsSync(DB_FILE)) {
      const raw = fs.readFileSync(DB_FILE, 'utf8');
      const parsed = JSON.parse(raw) as TbgDatabase;
      globalForDb.__tbgDb = parsed;
      return parsed;
    }
  } catch {
    // Fallback to clean empty db if disk file unreadable
  }
  const initial = createCleanEmptyDb();
  globalForDb.__tbgDb = initial;
  saveDb(initial);
  return initial;
}

export function saveDb(db: TbgDatabase): void {
  globalForDb.__tbgDb = db;
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const tmpFile = path.resolve(DATA_DIR, `db.${process.pid}.tmp`);
    fs.writeFileSync(tmpFile, JSON.stringify(db, null, 2), 'utf8');
    fs.renameSync(tmpFile, DB_FILE);
  } catch {
    // Keep in-memory state if filesystem is read-only
  }
}

export function clearAllAppData(): TbgDatabase {
  const existing = getDb();
  const clean = createCleanEmptyDb();
  clean.bootstrapped = existing.bootstrapped;
  clean.users = existing.users;
  clean.branches = existing.branches?.length ? existing.branches : getDefaultBranches();
  clean.loginActivity = existing.loginActivity;
  clean.settings = {
    ...clean.settings,
    ...existing.settings,
    sampleDataMode: false,
    lastSyncTime: new Date().toISOString(),
  };
  saveDb(clean);
  return clean;
}

export function resetSampleDb(): TbgDatabase {
  return clearAllAppData();
}
