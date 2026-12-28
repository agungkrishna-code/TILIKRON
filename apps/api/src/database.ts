import { DatabaseSync, type SQLInputValue } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { homedir } from 'node:os'
import { drizzle } from 'drizzle-orm/sqlite-proxy'
import { sqliteTable, text, integer } from 'drizzle-orm/sqlite-core'
import type { Selection } from '@shared'
export const reports = sqliteTable('research_reports', {
  id: text().primaryKey(),
  kind: text().notNull(),
  title: text().notNull(),
  selection: text({ mode: 'json' }).$type<Selection>().notNull(),
  markdown: text().notNull(),
  snapshot: text({ mode: 'json' }).$type<unknown>(),
  created: integer().notNull(),
  favorite: integer({ mode: 'boolean' }).notNull().default(false),
})
export const preferences = sqliteTable('user_preferences', {
  id: integer().primaryKey(),
  body: text({ mode: 'json' }).$type<Record<string, unknown>>().notNull(),
})
export function orm(db: DatabaseSync) {
  return drizzle(async (sql, params: SQLInputValue[], method) => {
    const stmt = db.prepare(sql)
    if (method === 'run') {
      stmt.run(...params)
      return { rows: [] }
    }
    stmt.setReturnArrays(true)
    return { rows: stmt.all(...params) }
  })
}
export function dbPath() {
  return (
    process.env.TILIKRON_DB ||
    join(process.env.LOCALAPPDATA || join(homedir(), '.local', 'share'), 'Tilikron', 'tilikron.sqlite')
  )
}
export function openDatabase(path = dbPath()) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true })
  const db = new DatabaseSync(path)
  db.exec(
    'PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL',
  )
  db.exec(
    'CREATE TABLE IF NOT EXISTS tilikron_migrations(version INTEGER PRIMARY KEY, applied INTEGER NOT NULL)',
  )
  const migrations = [
    `CREATE TABLE IF NOT EXISTS user_preferences(id INTEGER PRIMARY KEY CHECK(id=1), body TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS research_reports(id TEXT PRIMARY KEY,kind TEXT NOT NULL,title TEXT NOT NULL,selection TEXT NOT NULL,markdown TEXT NOT NULL,snapshot TEXT,created INTEGER NOT NULL,favorite INTEGER NOT NULL DEFAULT 0);
 CREATE INDEX IF NOT EXISTS reports_created ON research_reports(created DESC);
 CREATE TABLE IF NOT EXISTS alerts(id TEXT PRIMARY KEY,rule TEXT NOT NULL,triggered INTEGER,active INTEGER NOT NULL DEFAULT 0,note TEXT NOT NULL DEFAULT '');
 CREATE TABLE IF NOT EXISTS alert_events(id TEXT PRIMARY KEY,alert_id TEXT REFERENCES alerts(id) ON DELETE SET NULL,rule TEXT NOT NULL,time INTEGER NOT NULL,value REAL NOT NULL,source TEXT NOT NULL);
 CREATE INDEX IF NOT EXISTS alerts_time ON alert_events(time DESC);`,
  ]
  db.exec('BEGIN IMMEDIATE')
  try {
    migrations.forEach((sql, i) => {
      if (!db.prepare('SELECT 1 FROM tilikron_migrations WHERE version=?').get(i + 1)) {
        db.exec(sql)
        db.prepare('INSERT INTO tilikron_migrations VALUES(?,unixepoch())').run(i + 1)
      }
    })
    db.exec('COMMIT')
  } catch (e) {
    db.exec('ROLLBACK')
    db.close()
    throw e
  }
  return db
}
