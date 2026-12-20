import { neon } from '@neondatabase/serverless';

export const sql = neon(process.env.DATABASE_URL);

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS habits (
    id SERIAL PRIMARY KEY, area TEXT NOT NULL, title TEXT NOT NULL,
    xp INT NOT NULL DEFAULT 10, active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`,
  `CREATE TABLE IF NOT EXISTS quests (
    id SERIAL PRIMARY KEY, area TEXT NOT NULL, title TEXT NOT NULL,
    xp INT NOT NULL, done_day DATE, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`,
  `CREATE TABLE IF NOT EXISTS rewards (
    id SERIAL PRIMARY KEY, title TEXT NOT NULL, cost INT NOT NULL,
    active BOOLEAN NOT NULL DEFAULT TRUE, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`,
  `CREATE TABLE IF NOT EXISTS logs (
    id SERIAL PRIMARY KEY, kind TEXT NOT NULL, ref_id INT, area TEXT,
    xp INT NOT NULL DEFAULT 0, coins INT NOT NULL DEFAULT 0, day DATE NOT NULL,
    note TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`,
  `CREATE UNIQUE INDEX IF NOT EXISTS logs_habit_day ON logs(kind, ref_id, day) WHERE kind = 'habit'`,
  `CREATE TABLE IF NOT EXISTS checkins (
    day DATE PRIMARY KEY, mood INT, note TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`,
  `CREATE TABLE IF NOT EXISTS metrics (
    id SERIAL PRIMARY KEY, area TEXT NOT NULL, name TEXT NOT NULL, value NUMERIC NOT NULL,
    day DATE NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`,
];

let ready;
export function ensureSchema() {
  if (!ready) {
    ready = (async () => {
      for (const s of SCHEMA) await sql.query(s);
    })().catch((e) => { ready = undefined; throw e; });
  }
  return ready;
}
