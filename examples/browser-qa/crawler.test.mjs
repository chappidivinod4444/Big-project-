import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { crawlableLink, crawlStatus, localTarget } from './crawler.mjs';
import { freshOutput, reserveOutput } from './output.mjs';
import { plannerInventory, validatedPlan } from './plan.mjs';

test('only explicit loopback applications are accepted', () => {
  assert.equal(localTarget('http://127.0.0.1:1234/#top').href, 'http://127.0.0.1:1234/');
  assert.throws(() => localTarget('https://example.org/'));
  assert.throws(() => localTarget('http://user@localhost:1234/'));
  assert.throws(() => localTarget('http://localhost:1234/?token=demo'));
});
test('the crawl follows only same-origin rendered document links', () => {
  const origin = 'http://localhost:1111';
  assert.equal(crawlableLink('/help#intro', origin, origin), origin + '/help');
  for (const link of ['http://localhost:1112/', 'https://example.org/', 'mailto:me@example.org', '/download.zip', '/result?secret=example']) {
    assert.equal(crawlableLink(link, origin, origin), null);
  }
});
test('the planner inventory drops titles, URLs, screenshots, and raw errors', () => {
  const report = { pages: [{ path:'/help', status:200, title:'Private', issues:[{check:'heading', message:'Private'}] }] };
  const safe = plannerInventory(report);
  assert.deepEqual(safe, [{route:'/help',status:200,checksFailed:['heading']}]);
});
test('a proposed plan cannot introduce undiscovered routes or extra fields', () => {
  const report = { pages: [{ path:'/orders', status:200, issues:[] }] };
  const suggestion = { name:'Orders content', route:'/orders', expectedOutcome:'Show an Orders heading.' };
  assert.deepEqual(validatedPlan({ scenarios:[{...suggestion, arbitrary:'ignored'}] }, report), {scenarios:[suggestion]});
  assert.throws(() => validatedPlan({scenarios:[{...suggestion,route:'/elsewhere'}]}, report));
});

test('incomplete coverage cannot silently pass or hide an observed defect', () => {
  const passed = [{ issues: [] }];
  const failed = [{ issues: [{ check: 'http' }] }];
  assert.equal(crawlStatus(passed, false), 'pass');
  assert.equal(crawlStatus(passed, true), 'incomplete');
  assert.equal(crawlStatus(failed, true), 'fail');
  assert.equal(crawlStatus([], false), 'incomplete');
});

test('fresh defaults are unique and an output directory can only be reserved once', async () => {
  const temp = await mkdtemp(join(tmpdir(), 'browser-qa-output-test-'));
  try {
    const [first, second] = await Promise.all([freshOutput('crawl', temp), freshOutput('crawl', temp)]);
    assert.notEqual(first, second);
    const attempts = await Promise.allSettled([reserveOutput(first), reserveOutput(first)]);
    assert.equal(attempts.filter(result => result.status === 'fulfilled').length, 1);
    assert.match(attempts.find(result => result.status === 'rejected').reason.message, /not empty/);
    assert.equal(await reserveOutput(second), second);
    const oldReport = join(first, 'report.json');
    await writeFile(oldReport, 'untouched');
    await assert.rejects(reserveOutput(first), /not empty/);
    assert.deepEqual((await readdir(first)).sort(), ['.browser-qa-run', 'report.json']);
    assert.equal(await readFile(oldReport, 'utf8'), 'untouched');
  } finally { await rm(temp, { recursive: true, force: true }); }
});
