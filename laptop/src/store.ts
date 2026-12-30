import { DatabaseSync } from 'node:sqlite';
import type { Task } from '@butler/shared';

export interface Device {
  id: string;
  name: string;
  /** Secret shared with this phone. */
  key: string;
  createdAt: number;
  lastSeenAt: number | null;
}

export class Store {
  private readonly db: DatabaseSync;

  constructor(path: string) {
    this.db = new DatabaseSync(path);
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS tasks (
        id TEXT PRIMARY KEY,
        agent TEXT NOT NULL,
        prompt TEXT NOT NULL,
        cwd TEXT NOT NULL,
        state TEXT NOT NULL,
        detail TEXT NOT NULL,
        exitCode INTEGER,
        createdAt INTEGER NOT NULL,
        updatedAt INTEGER NOT NULL
      ) STRICT;
      CREATE TABLE IF NOT EXISTS devices (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        key TEXT NOT NULL,
        createdAt INTEGER NOT NULL,
        lastSeenAt INTEGER
      ) STRICT;
      CREATE TABLE IF NOT EXISTS settings (name TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;
    `);
  }

  list(): Task[] {
    return this.db.prepare('SELECT * FROM tasks ORDER BY createdAt DESC, rowid DESC').all() as unknown as Task[];
  }

  get(id: string): Task | undefined {
    return this.db.prepare('SELECT * FROM tasks WHERE id = ?').get(id) as unknown as Task | undefined;
  }

  save(task: Task): void {
    this.db
      .prepare(
        `INSERT INTO tasks VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET state = excluded.state, detail = excluded.detail,
           exitCode = excluded.exitCode, updatedAt = excluded.updatedAt`,
      )
      .run(task.id, task.agent, task.prompt, task.cwd, task.state, task.detail, task.exitCode, task.createdAt, task.updatedAt);
  }

  remove(id: string): void {
    this.db.prepare('DELETE FROM tasks WHERE id = ?').run(id);
  }

  devices(): Device[] {
    return this.db.prepare('SELECT * FROM devices ORDER BY createdAt').all() as unknown as Device[];
  }

  addDevice({ id, name, key }: Pick<Device, 'id' | 'name' | 'key'>): void {
    this.db.prepare('INSERT INTO devices VALUES (?, ?, ?, ?, NULL)').run(id, name, key, Date.now());
  }

  touchDevice(id: string): void {
    this.db.prepare('UPDATE devices SET lastSeenAt = ? WHERE id = ?').run(Date.now(), id);
  }

  removeDevice(id: string): boolean {
    return this.db.prepare('DELETE FROM devices WHERE id = ?').run(id).changes > 0;
  }

  setting(name: string): string | undefined {
    return this.db.prepare('SELECT value FROM settings WHERE name = ?').get(name)?.value as string | undefined;
  }

  setSetting(name: string, value: string): void {
    this.db.prepare('INSERT INTO settings VALUES (?, ?) ON CONFLICT(name) DO UPDATE SET value = excluded.value').run(name, value);
  }

  close(): void {
    this.db.close();
  }
}
