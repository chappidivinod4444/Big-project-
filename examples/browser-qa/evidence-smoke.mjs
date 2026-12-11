import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { startFixture } from './fixture.mjs';
import { startJourneyFixture } from './journey-fixture.mjs';

const exec = promisify(execFile);
const file = name => fileURLToPath(new URL(name, import.meta.url));
const temp = await mkdtemp(join(tmpdir(), 'browser-qa-cli-test-'));
const fixtures = [];
async function run(entry, expected, ...args) {
  let result;
  try {
    result = await exec(process.execPath, [file(entry), ...args], { cwd: temp, timeout: 35000 });
    assert.equal(expected, 0, result.stdout + result.stderr);
  } catch (error) {
    if (error.code !== expected) throw error;
    result = error;
  }
  return result;
}
async function report(out, name = 'report.json') {
  return JSON.parse(await readFile(join(temp, 'output', out, name), 'utf8'));
}

try {
  const healthy = await startFixture();
  fixtures.push(healthy);
  await run('./cli.mjs', 0, '--url', healthy.url);
  const first = (await readdir(join(temp, 'output')))[0];
  const firstReport = await readFile(join(temp, 'output', first, 'report.json'), 'utf8');

  const bounded = await run('./cli.mjs', 3, '--url', healthy.url, '--max-pages', '1');
  assert.match(bounded.stdout, /^INCOMPLETE:/);
  const crawls = await readdir(join(temp, 'output'));
  assert.equal(crawls.length, 2);
  const second = crawls.find(out => out !== first);
  const partial = await report(second);
  assert.deepEqual([partial.status, partial.passed, partial.truncated, partial.pages.length], ['incomplete', false, true, 1]);
  await run('./cli.mjs', 2, '--url', healthy.url, '--out', join('output', first));
  assert.equal(await readFile(join(temp, 'output', first, 'report.json'), 'utf8'), firstReport);
  assert.equal((await readdir(join(temp, 'output', first, 'screenshots'))).length, 3);
  assert.equal((await readdir(join(temp, 'output', second, 'screenshots'))).length, 1);

  const broken = await startFixture({ defect: true });
  fixtures.push(broken);
  await run('./cli.mjs', 1, '--url', broken.url, '--max-pages', '2', '--out', 'output/failed');
  const failed = await report('failed');
  assert.deepEqual([failed.status, failed.passed, failed.truncated], ['fail', false, true]);
  assert.ok(failed.pages.some(p => p.issues.length));

  // Use the read-only first two steps of the real fixture journey.
  const app = await startJourneyFixture();
  fixtures.push(app);
  const { steps } = JSON.parse(await readFile(file('./journeys/save-note.json'), 'utf8'));
  const plan = { version: 1, name: 'Read-only fixture check', steps: steps.slice(0, 2) };
  const planPath = join(temp, 'journey-plan.json');
  await writeFile(planPath, JSON.stringify(plan));
  await run('./journey-cli.mjs', 0, '--url', app.url, '--plan', planPath);
  await run('./journey-cli.mjs', 0, '--url', app.url, '--plan', planPath);
  const journeys = (await readdir(join(temp, 'output'))).filter(out => out.startsWith('journey-'));
  assert.equal(journeys.length, 2);
  assert.equal((await report(journeys[0], 'journey.json')).passed, true);
  assert.equal((await report(journeys[1], 'journey.json')).passed, true);
  await run('./journey-cli.mjs', 2, '--url', app.url, '--plan', planPath, '--out', join('output', journeys[0]));
  assert.equal(app.savedCount(), 0);

  console.log('Browser smoke passed: isolated crawl and journey evidence, preserved previous reports, and truthful incomplete/failure exits.');
} finally {
  await Promise.all(fixtures.map(app => app.close()));
  await rm(temp, { recursive: true, force: true });
}
