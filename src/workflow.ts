export type Event = { role: string; message: string };
export type Scenario = 'handoff' | 'warning' | 'uncertain' | 'failed-test';
export type Qa = 'pending' | 'passed' | 'failed';

export function canRelease(qa: Qa, approved: boolean) {
  return qa === 'passed' && approved;
}

export function chooseBackup(result: 'warning' | 'completed' | 'quota-rejected' | 'unknown', writerStopped: boolean) {
  if (result === 'quota-rejected' && writerStopped) return 'switch';
  if (result === 'quota-rejected' || result === 'unknown') return 'pause';
  return 'stay';
}

export function simulate(scenario: Scenario) {
  const events: Event[] = [
    { role: 'Sales', message: 'Recorded a sample customer request: export the project summary as CSV.' },
    { role: 'CEO', message: 'Selected CSV export as the next feature.' },
    { role: 'Manager', message: 'Assigned plan, implementation, and independent QA.' },
    { role: 'Tech lead', message: 'Acceptance criteria: correct headers, escaped values, and an empty-state export.' },
    { role: 'Developer', message: 'Primary agent starts implementing on the task branch.' },
  ];
  let qa: Qa = 'pending';
  let backupStarted = false;

  if (scenario === 'handoff') {
    if (chooseBackup('quota-rejected', true) === 'switch') {
      backupStarted = true;
      events.push(
        { role: 'Coordinator', message: 'Quota rejected the turn. The first writer stopped; its diff and next action were retained.' },
        { role: 'Developer', message: 'Backup resumes from the same branch checkpoint instead of redoing the task.' },
      );
    }
  } else if (scenario === 'warning') {
    if (chooseBackup('warning', false) === 'stay') {
      events.push({ role: 'Coordinator', message: 'Usage warning only. The primary agent finished; no backup started.' });
    }
  } else if (scenario === 'uncertain') {
    if (chooseBackup('unknown', false) === 'pause') {
      events.push({ role: 'Coordinator', message: 'Writer state is unknown. Paused without starting another agent.' });
    }
  }

  if (scenario !== 'uncertain') {
    qa = scenario === 'failed-test' ? 'failed' : 'passed';
    events.push({ role: 'QA', message: qa === 'passed' ? 'Simulated tests passed for this change.' : 'Simulated test failed: CSV values were not escaped.' });
  }
  events.push({
    role: 'Release',
    message: qa === 'passed' ? 'Awaiting human approval. Nothing was deployed.' : 'Release blocked. Nothing was deployed.',
  });
  return { scenario, events, qa, backupStarted, releaseAllowed: canRelease(qa, false) };
}
