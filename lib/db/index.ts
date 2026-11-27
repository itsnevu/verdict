import Database from 'better-sqlite3'
import fs from 'node:fs'

const g = globalThis as unknown as { __db?: Database.Database }

if (!g.__db) {
  fs.mkdirSync('data', { recursive: true })
  const db = new Database('data/index.db')
  db.pragma('journal_mode = WAL')
  g.__db = db
}

export const db = g.__db
