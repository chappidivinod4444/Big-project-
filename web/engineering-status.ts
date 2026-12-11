import type { EngineeringRun } from '../src/engineering-runner.ts';

export type EngineeringState = { enabled: boolean; canUseCodex: boolean; runs: EngineeringRun[] };
export type EngineeringHistory = { phase: 'loading' | 'unavailable' } | { phase: 'ready'; state: EngineeringState };
type Status = { label: string; hint: string; tone: 'neutral' | 'pending' | 'positive' | 'attention'; run?: EngineeringRun };

export function engineeringWorkStatus(history: EngineeringHistory, itemId: string, requested: boolean, hosted: boolean): Status {
  if (requested) return { label: 'Run requested', hint: 'This tab is waiting for a result from the local runner.', tone: 'pending' };
  if (history.phase !== 'ready') {
    return history.phase === 'loading'
      ? { label: 'Checking run history', hint: 'Looking for a recorded result for this work item.', tone: 'neutral' }
      : { label: 'Run status unavailable', hint: 'Could not load run history. Reopen Engineering to check again.', tone: 'attention' };
  }
  // The API returns saved results newest first. A report for another item is never evidence for this one.
  const run = history.state.runs.find(row => row.itemId === itemId);
  if (!run) return hosted
    ? { label: 'Not started here', hint: 'Saved in this queue. This hosted workspace cannot start or track local runs.', tone: 'neutral' }
    : { label: 'No run recorded', hint: 'No result for this item appears in the local run history.', tone: 'neutral' };

  if (run.mode === 'verify') return {
    label: { passed: 'Repository checks passed', failed: 'Repository checks failed', blocked: 'Repository checks blocked', needs_review: 'Repository checks need review' }[run.status],
    hint: 'Last recorded repository check. This does not mark the work item complete.',
    tone: run.status === 'passed' ? 'positive' : 'attention',
    run,
  };

  return {
    label: { passed: 'Codex run finished', failed: 'Codex run failed', blocked: 'Codex run blocked', needs_review: 'Proposal needs review' }[run.status],
    hint: 'Last recorded Codex result. This is not evidence that the proposed code passed tests.',
    tone: 'attention',
    run,
  };
}
