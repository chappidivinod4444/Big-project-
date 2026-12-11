import type { Department, WorkItem } from './portfolio.ts';

export type Intake = { department: Department; title: string; detail: string; requestId?: string };
export const intakeConflictMessage = 'This save reference already belongs to different work. Reload the queue before starting a new save.';
export class IntakeConflict extends Error {
  constructor() { super(intakeConflictMessage); }
}

const requestIdPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;

export function parseIntake(value: unknown): Intake | null {
  if (!value || typeof value !== 'object') return null;
  const input = value as Record<string, unknown>;
  if ((input.department !== 'sales' && input.department !== 'engineering') ||
      typeof input.title !== 'string' || typeof input.detail !== 'string' ||
      (input.requestId !== undefined && (typeof input.requestId !== 'string' || !requestIdPattern.test(input.requestId)))) return null;
  const title = input.title.trim(), detail = input.detail.trim();
  if (!title || title.length > 120 || detail.length > 2000) return null;
  return { department: input.department, title, detail, requestId: input.requestId as string | undefined };
}

export function sameIntake(saved: WorkItem, requested: WorkItem): boolean {
  return saved.sourceId === null && saved.department === requested.department &&
    saved.title === requested.title && saved.detail === requested.detail;
}
