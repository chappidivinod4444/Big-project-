import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { localTarget } from './crawler.mjs';
import { reserveOutput } from './output.mjs';

const actions = {
  goto: ['action', 'path'],
  fill: ['action', 'label', 'value'],
  click: ['action', 'role', 'name'],
  expectVisible: ['action', 'role', 'name'],
  expectText: ['action', 'text'],
  reload: ['action'],
};
const clickRoles = new Set(['button', 'link', 'tab']);
const checkRoles = new Set(['heading', 'button', 'link', 'status', 'alert', 'textbox', 'listitem', 'tab']);
const deadline = 5000;
const plainPath = p => typeof p === 'string' && p.length <= 220 && /^\/(?!\/)[a-zA-Z0-9_./-]*$/.test(p)
  && !p.split('/').some(part => part === '..' || part === '.');
const boundedString = (value, cap) => typeof value === 'string' && value.trim().length > 0 && value.length <= cap;
const fields = (record, allowed) => record && typeof record === 'object' && !Array.isArray(record)
  && Object.keys(record).every(key => allowed.includes(key));

export function validateJourney(input, allowWrites = false) {
  if (!fields(input, ['version', 'name', 'allowedWrites', 'steps']) || input.version !== 1 ||
      !boundedString(input.name, 100) || !Array.isArray(input.steps) ||
      input.steps.length < 2 || input.steps.length > 30 || input.steps[0]?.action !== 'goto') {
    throw new Error('A version 1 journey needs a name and 2–30 steps, beginning with goto.');
  }
  const writes = input.allowedWrites ?? [];
  if (!Array.isArray(writes) || writes.length > 8 || writes.some(write => !fields(write, ['method', 'path']) ||
      write.method !== 'POST' || !plainPath(write.path))) {
    throw new Error('Declare up to eight exact, same-origin POST paths; wildcards and query strings are not supported.');
  }
  if (writes.length && !allowWrites) throw new Error('This journey declares POST requests. Pass --allow-writes only for a disposable test app.');
  let assertions = 0;
  for (const [index, step] of input.steps.entries()) {
    const action = step?.action;
    if (typeof action !== 'string' || !Object.hasOwn(actions, action) || !fields(step, actions[action])) {
      throw new Error('Unsupported step or fields at position ' + (index + 1) + '.');
    }
    if ((action === 'goto' && !plainPath(step.path)) ||
        (action === 'fill' && (!boundedString(step.label, 100) || !boundedString(step.value, 500))) ||
        (action === 'click' && (!clickRoles.has(step.role) || !boundedString(step.name, 100))) ||
        (action === 'expectVisible' && (!checkRoles.has(step.role) || !boundedString(step.name, 140))) ||
        (action === 'expectText' && !boundedString(step.text, 140))) {
      throw new Error('Invalid path, accessible name, or value at step ' + (index + 1) + '.');
    }
    if (action === 'expectVisible' || action === 'expectText') assertions++;
  }
  if (!assertions) throw new Error('A journey must contain at least one observable assertion.');
  return { name: input.name, writes: new Set(writes.map(write => write.path)), steps: input.steps };
}

export function requestAllowed(origin, location, method, writes) {
  try {
    const destination = new URL(location);
    if (destination.origin !== origin || destination.username || destination.password) return false;
    return method === 'GET' || method === 'HEAD' ||
      (method === 'POST' && !destination.search && writes.has(destination.pathname));
  } catch {
    return false;
  }
}

const labelFor = step => ({
  goto: 'Open ' + step.path,
  fill: 'Fill the ' + step.label + ' field',
  click: 'Click ' + step.name,
  expectVisible: 'Verify visible ' + step.role + ': ' + step.name,
  expectText: 'Verify visible text: ' + step.text,
  reload: 'Reload the page',
})[step.action];

async function perform(page, step, origin) {
  const options = { timeout: deadline };
  if (step.action === 'goto' || step.action === 'reload') {
    const navigation = { ...options, waitUntil: 'domcontentloaded' };
    const response = step.action === 'goto'
      ? await page.goto(new URL(step.path, origin).href, navigation)
      : await page.reload(navigation);
    if (!response?.ok()) return 'Expected a successful document response; got ' + (response?.status() ?? 'no response') + '.';
    return null;
  }
  if (step.action === 'fill') await page.getByLabel(step.label, { exact: true }).fill(step.value, options);
  if (step.action === 'click') await page.getByRole(step.role, { name: step.name, exact: true }).click(options);
  if (step.action === 'expectVisible') {
    await page.getByRole(step.role, { name: step.name, exact: true }).waitFor({ ...options, state: 'visible' });
  }
  if (step.action === 'expectText') {
    await page.getByText(step.text, { exact: true }).waitFor({ ...options, state: 'visible' });
  }
  return null;
}

export async function runJourney({ url, plan, allowWrites = false, out, launch = {} }) {
  const target = localTarget(url);
  const journey = validateJourney(plan, allowWrites);
  const output = await reserveOutput(out);
  const browser = await chromium.launch(launch);
  const steps = [];
  const policy = [];
  let browserErrors = 0;
  let evidence = false;
  const notePolicy = message => { if (policy.length < 10 && !policy.includes(message)) policy.push(message); };
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'block', acceptDownloads: false });
    await context.routeWebSocket('**/*', socket => { notePolicy('WebSocket connection blocked.'); socket.close(); });
    await context.route('**/*', async route => {
      const req = route.request();
      if (!requestAllowed(target.origin, req.url(), req.method(), journey.writes)) {
        notePolicy(req.method() === 'POST' ? 'Unapproved POST request blocked.' : 'Out-of-scope request blocked.');
        return route.abort();
      }
      try {
        const response = await route.fetch({ maxRedirects: 0, maxRetries: 0, timeout: deadline });
        if (response.status() >= 300 && response.status() < 400 && response.headers().location) {
          notePolicy('Redirect blocked.');
          return route.fulfill({ status: 409, contentType: 'text/plain', body: 'Redirect not followed by Browser QA.' });
        }
        if (req.method() === 'POST' && !response.ok()) notePolicy('Approved POST returned HTTP ' + response.status() + '.');
        return route.fulfill({ response });
      } catch {
        notePolicy('An app request could not be completed.');
        return route.abort().catch(() => {});
      }
    });
    const page = await context.newPage();
    context.on('page', other => { notePolicy('Additional browser page blocked.'); void other.close().catch(() => {}); });
    page.on('pageerror', () => { browserErrors++; });
    for (const [i, step] of journey.steps.entries()) {
      const started = Date.now();
      let reason;
      try { reason = await perform(page, step, target.origin); }
      catch { reason = step.action.startsWith('expect') ? 'Expected visible content was not found.' : 'The action did not complete.'; }
      reason ||= policy[0] ?? (browserErrors ? 'An uncaught browser error occurred.' : null);
      steps.push({ step: i + 1, action: step.action, label: labelFor(step), status: reason ? 'failed' : 'passed',
        durationMs: Date.now() - started, ...(reason ? { reason } : {}) });
      if (reason) break;
    }
    await page.screenshot({ path: join(output, 'final-view.png'), animations: 'disabled', timeout: deadline })
      .then(() => { evidence = true; }, () => {});
  } finally { await browser.close(); }

  const report = {
    name: journey.name,
    passed: steps.length === journey.steps.length && steps.every(step => step.status === 'passed')
      && policy.length === 0 && browserErrors === 0,
    origin: target.origin,
    steps,
    plannedSteps: journey.steps.length,
    policy,
    browserErrors,
    screenshot: evidence ? 'final-view.png' : null,
  };
  await writeFile(join(output, 'journey.json'), JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
  const markdown = [
    '# Browser QA journey', '',
    '**Journey:** ' + journey.name.replace(/[<>\r\n]/g, ' '),
    '**Result:** ' + (report.passed ? 'PASS' : 'FAIL'), '',
    ...steps.map(step => '- ' + step.step + '. ' + step.status.toUpperCase() + ': ' +
      step.label.replace(/[<>\r\n]/g, ' ') + (step.reason ? ' (' + step.reason + ')' : '')),
    ...policy.map(reason => '- Browser policy: ' + reason),
    '', 'Screenshot: ' + (report.screenshot ?? 'unavailable'), '',
  ];
  await writeFile(join(output, 'journey.md'), markdown.join('\n'), { flag: 'wx' });
  return report;
}
