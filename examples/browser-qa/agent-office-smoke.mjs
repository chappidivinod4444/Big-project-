import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { crawl } from './crawler.mjs';
import { freshOutput } from './output.mjs';

const data = await mkdtemp(join(tmpdir(), 'agent-office-product-qa-'));
const appRoot = fileURLToPath(new URL('../../', import.meta.url));
const out = process.argv[2] === undefined ? await freshOutput('agent-office') : resolve(process.argv[2]);
const launch = process.env.QA_BROWSER_EXECUTABLE ? { executablePath: process.env.QA_BROWSER_EXECUTABLE } : {};
const proc = spawn(process.execPath, ['src/server.ts'], {
  cwd: appRoot, env: { ...process.env, PORT: '0', AGENT_OFFICE_DATA_DIR: data },
  stdio: ['ignore', 'pipe', 'pipe'],
});
const stopped = once(proc, 'exit');
const stdout = createInterface({ input: proc.stdout });
let startupError = '';
proc.stderr.on('data', chunk => { startupError += chunk; });
let browser;
try {
  const timeout = setTimeout(() => proc.kill(), 12000);
  let initial;
  try {
    initial = await Promise.race([
      once(stdout, 'line').then(([line]) => String(line)),
      stopped.then(() => { throw new Error(startupError || 'Agent Office could not start; build the repo first.'); }),
    ]);
  } finally { clearTimeout(timeout); }
  const origin = /http:\/\/127\.0\.0\.1:\d+/.exec(initial)?.[0];
  assert.ok(origin);
  browser = await chromium.launch(launch);
  const page = await browser.newPage();
  page.setDefaultTimeout(8000);
  await page.goto(origin);
  const nav = name => page.getByRole('navigation').getByRole('button', { name, exact: true }).click();
  await nav('Sales');
  const title = 'Example product: Browser QA';
  await page.getByRole('button', { name: '+ New work item' }).click();
  await page.getByLabel('Title', { exact: true }).fill(title);
  await page.getByLabel('Details', { exact: true }).fill('Crawl approved demo UI, find broken links and rendering errors, and save evidence.');
  await page.getByRole('button', { name: 'Save work item' }).click();
  const request = page.locator('.work-list>li').filter({ hasText: title });
  await request.getByRole('button', { name: 'Request Engineering' }).click();
  await request.getByRole('button', { name: 'Approve handoff' }).click();
  await request.getByText('Linked to Engineering', { exact: true }).waitFor();
  await nav('Engineering');
  const linked = page.locator('.work-list>li').filter({ hasText: title });
  await linked.getByText('From Sales', { exact: true }).waitFor();
  assert.equal(await linked.count(), 1);
  await browser.close();
  browser = undefined;

  const targets = ['Sales', 'Engineering', 'Workflow lab'];
  const report = await crawl({ url: origin, out, launch, navButtons: targets });
  assert.ok(report.passed, 'Agent Office crawl found defects: ' + JSON.stringify(report.pages.flatMap(p => p.issues)));
  assert.deepEqual(report.pages.map(p => p.view ?? null), [null, ...targets]);
  console.log('Product smoke passed: Sales request → approved Engineering item → QA crawl of four views.');
  console.log('Report: ' + join(out, 'report.md'));
} finally {
  if (browser) await browser.close();
  stdout.close();
  if (proc.exitCode === null && proc.signalCode === null) proc.kill();
  await stopped;
  await rm(data, { recursive: true, force: true });
}
