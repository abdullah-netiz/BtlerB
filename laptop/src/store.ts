import { DatabaseSync } from 'node:sqlite';
import type { Task } from './types.ts';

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

  close(): void {
    this.db.close();
  }
}
