import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { IntakeConflict, sameIntake } from './intake.ts';

export type Department = 'sales' | 'engineering';
export interface WorkItem {
  id: string;
  department: Department;
  title: string;
  detail: string;
  sourceId: string | null;
  createdAt: string;
}

export class Portfolio {
  private db: DatabaseSync;

  constructor(db: DatabaseSync) {
    this.db = db;
    db.exec(`
      PRAGMA foreign_keys = ON;
      CREATE TABLE IF NOT EXISTS work_items (
        id TEXT PRIMARY KEY,
        department TEXT NOT NULL CHECK (department IN ('sales', 'engineering')),
        title TEXT NOT NULL,
        detail TEXT NOT NULL,
        source_id TEXT UNIQUE REFERENCES work_items(id),
        created_at TEXT NOT NULL
      );
    `);
  }

  list(): WorkItem[] {
    return this.db.prepare(`
      SELECT id, department, title, detail, source_id AS sourceId, created_at AS createdAt
      FROM work_items ORDER BY created_at DESC, id
    `).all() as unknown as WorkItem[];
  }

  add(department: Department, title: string, detail: string, requestId?: string): WorkItem {
    const item = { id: requestId ?? randomUUID(), department, title: title.trim(), detail: detail.trim(), sourceId: null, createdAt: new Date().toISOString() };
    if (!item.title || item.title.length > 120 || item.detail.length > 2000) {
      throw new RangeError('Enter a title of 1–120 characters and details of up to 2,000 characters.');
    }
    const write = this.db.prepare('INSERT INTO work_items VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING')
      .run(item.id, item.department, item.title, item.detail, item.sourceId, item.createdAt);
    if (write.changes) return item;
    const existing = this.db.prepare(`
      SELECT id, department, title, detail, source_id AS sourceId, created_at AS createdAt
      FROM work_items WHERE id = ?
    `).get(item.id) as unknown as WorkItem | undefined;
    if (!existing || !sameIntake(existing, item)) throw new IntakeConflict();
    return existing;
  }

  handoff(salesId: string): WorkItem | undefined {
    this.db.prepare(`
      INSERT INTO work_items (id, department, title, detail, source_id, created_at)
      SELECT ?, 'engineering', title, detail, id, ? FROM work_items
      WHERE id = ? AND department = 'sales'
      ON CONFLICT(source_id) DO NOTHING
    `).run(randomUUID(), new Date().toISOString(), salesId);
    return this.db.prepare(`
      SELECT id, department, title, detail, source_id AS sourceId, created_at AS createdAt
      FROM work_items WHERE source_id = ?
    `).get(salesId) as unknown as WorkItem | undefined;
  }
}
