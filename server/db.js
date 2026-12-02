// SQLite store (node:sqlite, synchronous). Users are keyed on Google's `sub`, never on email.
// Sessions store only the SHA-256 of the cookie token. Progress and the playlist are one JSON document per user each.
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

export function openDb(path) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true })
  const db = new DatabaseSync(path)
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS users (
      sub TEXT PRIMARY KEY,
      name TEXT NOT NULL DEFAULT '',
      picture TEXT NOT NULL DEFAULT '',
      email TEXT NOT NULL DEFAULT '',
      email_verified INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      sub TEXT NOT NULL REFERENCES users(sub) ON DELETE CASCADE,
      created_at INTEGER NOT NULL,
      expires_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS sessions_expires ON sessions(expires_at);
    CREATE TABLE IF NOT EXISTS progress (
      sub TEXT PRIMARY KEY REFERENCES users(sub) ON DELETE CASCADE,
      doc TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS playlist (
      sub TEXT PRIMARY KEY REFERENCES users(sub) ON DELETE CASCADE,
      doc TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    );
  `)
  const q = {
    upsertUser: db.prepare(`INSERT INTO users (sub, name, picture, email, email_verified, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(sub) DO UPDATE SET name = excluded.name, picture = excluded.picture, email = excluded.email,
        email_verified = excluded.email_verified, updated_at = excluded.updated_at`),
    getUser: db.prepare('SELECT sub, name, picture, email, email_verified FROM users WHERE sub = ?'),
    addSession: db.prepare('INSERT INTO sessions (token_hash, sub, created_at, expires_at) VALUES (?, ?, ?, ?)'),
    getSession: db.prepare('SELECT sub FROM sessions WHERE token_hash = ? AND expires_at > ?'),
    delSession: db.prepare('DELETE FROM sessions WHERE token_hash = ?'),
    trim: db.prepare('DELETE FROM sessions WHERE sub = ? AND rowid NOT IN (SELECT rowid FROM sessions WHERE sub = ? ORDER BY rowid DESC LIMIT ?)'),
    countSessions: db.prepare('SELECT COUNT(*) AS n FROM sessions WHERE sub = ?'),
    purge: db.prepare('DELETE FROM sessions WHERE expires_at <= ?'),
    getProgress: db.prepare('SELECT doc FROM progress WHERE sub = ?'),
    putProgress: db.prepare(`INSERT INTO progress (sub, doc, updated_at) VALUES (?, ?, ?)
      ON CONFLICT(sub) DO UPDATE SET doc = excluded.doc, updated_at = excluded.updated_at`),
    getPlaylist: db.prepare('SELECT doc FROM playlist WHERE sub = ?'),
    putPlaylist: db.prepare(`INSERT INTO playlist (sub, doc, updated_at) VALUES (?, ?, ?)
      ON CONFLICT(sub) DO UPDATE SET doc = excluded.doc, updated_at = excluded.updated_at`),
  }
  return {
    upsertUser: (u, now) => q.upsertUser.run(u.sub, u.name, u.picture, u.email, u.emailVerified ? 1 : 0, now, now),
    getUser: (sub) => q.getUser.get(sub) ?? null,
    addSession: (tokenHash, sub, now, expiresAt) => q.addSession.run(tokenHash, sub, now, expiresAt),
    sessionSub: (tokenHash, now) => q.getSession.get(tokenHash, now)?.sub ?? null,
    deleteSession: (tokenHash) => q.delSession.run(tokenHash),
    /** Keep only the `keep` newest sessions of a user. */
    trimSessions: (sub, keep) => q.trim.run(sub, sub, keep),
    countSessions: (sub) => q.countSessions.get(sub).n,
    purgeSessions: (now) => q.purge.run(now),
    getProgressJson: (sub) => q.getProgress.get(sub)?.doc ?? null,
    putProgressJson: (sub, json, now) => q.putProgress.run(sub, json, now),
    getPlaylistJson: (sub) => q.getPlaylist.get(sub)?.doc ?? null,
    putPlaylistJson: (sub, json, now) => q.putPlaylist.run(sub, json, now),
    close: () => db.close(),
  }
}
