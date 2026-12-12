// Optional whole-repository release smoke: use only fresh, fictional loopback data.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { DatabaseSync } from 'node:sqlite';
import { setTimeout } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { chromium, devices } from 'playwright';

const fromRoot = relative => new URL('../../' + relative, import.meta.url);
const salesTitle = 'Fictional buyer requests filtered exports';
const engineeringTitle = 'Fictional independent engineering task';
const runTrustedChecks = process.argv.includes('--with-engineering-checks');
const commit = runTrustedChecks ? execFileSync('git', ['rev-parse', 'HEAD'], {
  cwd: fileURLToPath(fromRoot('')), encoding: 'utf8',
}).trim().slice(0, 7) : undefined;
const launch = process.env.QA_BROWSER_EXECUTABLE ? { executablePath: process.env.QA_BROWSER_EXECUTABLE } : {};

async function localServer(data) {
  const args = [fileURLToPath(fromRoot('src/server.ts')), ...(runTrustedChecks ? ['--engineering-runner'] : [])];
  const child = spawn(process.execPath, args, {
    env: { ...process.env, PORT: '0', AGENT_OFFICE_DATA_DIR: data, AGENT_OFFICE_CODEX_EXECUTABLE: '' }, stdio: ['ignore', 'pipe', 'pipe'],
  });
  const lines = createInterface({ input: child.stdout });
  const closed = once(child, 'close');
  async function close() {
    lines.close();
    if (child.exitCode === null && child.signalCode === null) child.kill();
    await closed;
  }
  try {
    const line = await Promise.race([
      once(lines, 'line').then(([line]) => String(line)),
      closed.then(() => { throw new Error('The local service stopped before startup.'); }),
      setTimeout(10000, undefined, { ref: false }).then(() => { throw new Error('The local service did not start.'); }),
    ]);
    const origin = /^Agent Office: (http:\/\/127\.0\.0\.1:\d+)$/.exec(line)?.[1];
    assert.ok(origin);
    return { origin, close };
  } catch (error) { await close(); throw error; }
}

async function checkBlankIntake(page, team) {
  const openForm = page.getByRole('button', { name: '+ New work item', exact: true });
  await openForm.click();
  const form = page.getByRole('form', { name: 'New ' + team + ' work item', exact: true });
  const title = page.getByLabel('Title', { exact: true });
  const details = page.getByLabel('Details', { exact: true });
  assert.equal(await title.inputValue(), '');
  assert.equal(await title.getAttribute('placeholder'), null, 'an example must not look like a title');
  assert.equal(await details.inputValue(), '');
  assert.equal(await details.getAttribute('placeholder'), null);
  await form.getByText('Details are optional.', { exact: true }).waitFor();
  await form.getByText('Saving adds this item to the ' + team + ' queue.', { exact: true }).waitFor();
  const save = page.getByRole('button', { name: 'Save work item', exact: true });
  await save.click();
  assert.equal(await title.evaluate(input => input.validity.valueMissing), true, 'blank titles cannot be submitted');
}

async function localJourney(browser, data) {
  let local = await localServer(data);
  const ctx = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 1280, height: 900 } });
  try {
    const page = await ctx.newPage();
    page.setDefaultTimeout(8000);
    let dropReceipt = true;
    let saveAttempts = 0;
    let queueReads = 0;
    await ctx.route('**/*', async route => {
      const request = route.request(), target = new URL(request.url());
      if (target.origin !== local.origin) return route.abort();
      if (target.pathname === '/api/items' && request.method() === 'GET') queueReads++;
      if (target.pathname === '/api/items/intake' && request.method() === 'POST') {
        saveAttempts++;
        if (dropReceipt) {
          dropReceipt = false;
          const response = await route.fetch({ maxRedirects: 0, maxRetries: 0 });
          assert.equal(response.status(), 201);
          // The real service recorded the write; simulate a lost acknowledgement.
          return route.abort();
        }
      }
      return route.continue();
    });
    await page.goto(local.origin + '/?view=sales');
    const nav = page.getByRole('navigation', { name: 'Workspace navigation' });
    const fill = async (team, title) => {
      const writes = saveAttempts;
      await checkBlankIntake(page, team);
      assert.equal(saveAttempts, writes, 'empty form must not send a save request');
      await page.getByLabel('Title').fill(title);
      if (team === 'Sales') await page.getByLabel('Details').fill('Fictional QA fixture data only.');
      await page.getByRole('button', { name: 'Save work item', exact: true }).click();
    };
    await fill('Sales', salesTitle);
    await page.getByText(/save could not be confirmed/i).waitFor();
    assert.equal(saveAttempts, 1);
    await page.getByRole('button', { name: 'Retry save', exact: true }).click();
    await page.getByText('Sales work item saved.', { exact: true }).waitFor();
    assert.equal(saveAttempts, 2);
    assert.equal(queueReads, 1, 'acknowledged writes must not require a list refresh');
    const saved = page.getByRole('listitem').filter({ hasText: salesTitle });
    assert.equal(await saved.count(), 1);
    const finder = page.getByRole('searchbox', { name: 'Find work in Sales' });
    await finder.fill('missing-item');
    await page.getByText('No items match your search', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'Clear search', exact: true }).click();
    await saved.waitFor();
    await saved.getByRole('button', { name: 'Request Engineering', exact: true }).click();
    await page.getByRole('button', { name: 'Approve handoff', exact: true }).click();
    await saved.getByText('Linked to Engineering', { exact: true }).waitFor();
    assert.equal(queueReads, 1);
    await nav.getByRole('button', { name: 'Engineering', exact: true }).click();
    const linked = page.getByRole('listitem').filter({ hasText: salesTitle });
    await linked.getByText('From Sales', { exact: true }).waitFor();
    await linked.getByText('No run recorded', { exact: true }).waitFor();
    await fill('Engineering', engineeringTitle);
    await page.getByText('Engineering work item saved.', { exact: true }).waitFor();
    if (runTrustedChecks) {
      const independent = page.getByRole('listitem').filter({ hasText: engineeringTitle });
      assert.equal(await independent.getByRole('button', { name: 'Ask Codex for a Browser QA patch' }).isDisabled(), true);
      await independent.getByRole('button', { name: 'Run repository checks', exact: true }).click();
      await independent.getByText('Repository checks passed', { exact: true }).waitFor({ timeout: 90000 });
      assert.ok((await independent.innerText()).includes('Commit: ' + commit + '.'));
    }
    await nav.getByRole('button', { name: 'Sales', exact: true }).click();
    assert.equal(await page.getByRole('listitem').filter({ hasText: engineeringTitle }).count(), 0);
    assert.equal(queueReads, 1);

    await local.close();
    local = await localServer(data);
    await page.goto(local.origin + '/?view=engineering');
    await page.getByText(engineeringTitle, { exact: true }).waitFor();
    await page.getByText(salesTitle, { exact: true }).waitFor();
    assert.equal(await page.getByRole('listitem').count(), 2);
    if (runTrustedChecks) await page.getByRole('listitem').filter({ hasText: engineeringTitle })
      .getByText('Repository checks passed', { exact: true }).waitFor();
    await nav.getByRole('button', { name: 'Sales', exact: true }).click();
    await saved.getByText('Linked to Engineering', { exact: true }).waitFor();
    assert.equal(await saved.count(), 1);
  } finally { await ctx.close(); await local.close(); }
}

async function saveAcrossDesks(browser, data) {
  const local = await localServer(data);
  try {
    for (const [screen, profile] of [
      ['desktop', { viewport: { width: 1280, height: 900 } }],
      ['phone', devices['Pixel 5']],
    ]) {
      for (const originallySaved of [true, false]) {
        const ctx = await browser.newContext({ ...profile, serviceWorkers: 'block' });
        const { promise: releaseReceipt, resolve: finishFirstWrite } = Promise.withResolvers();
        try {
          const page = await ctx.newPage();
          page.setDefaultTimeout(5000);
          const attempts = [];
          await ctx.route('**/*', async route => {
            const request = route.request(), target = new URL(request.url());
            if (target.origin !== local.origin) return route.abort();
            if (target.pathname !== '/api/items/intake' || request.method() !== 'POST') return route.continue();
            attempts.push(request.postDataJSON());
            if (attempts.length > 1) return route.continue();
            if (originallySaved) {
              const response = await route.fetch({ maxRedirects: 0, maxRetries: 0 });
              assert.equal(response.status(), 201);
              await releaseReceipt;
            }
            // Either the commit receipt was lost, or the write never reached the service.
            return route.abort();
          });
          await page.goto(local.origin + '/?view=sales');
          const nav = page.getByRole('navigation', { name: 'Workspace navigation' });
          const title = 'Fictional interrupted Sales save: ' + screen + ', ' + (originallySaved ? 'committed' : 'not committed');
          const detail = 'Fictional recovery test details.';
          const go = name => nav.getByRole('button', { name, exact: true }).click();
          const heading = name => page.getByRole('heading', { name, level: 1 }).waitFor();
          const titleField = page.getByLabel('Title', { exact: true });
          const detailsField = page.getByLabel('Details', { exact: true });

          await page.getByRole('button', { name: '+ New work item', exact: true }).click();
          await titleField.fill(title);
          await detailsField.fill(detail);
          await go('Engineering');
          await heading('Engineering workspace');
          await page.goBack();
          await heading('Sales workspace');
          assert.equal(await titleField.inputValue(), title, 'navigation must keep an unsubmitted draft');
          assert.equal(await detailsField.inputValue(), detail);
          assert.equal(attempts.length, 0, 'navigation must not submit a draft');

          await page.getByRole('button', { name: 'Save work item', exact: true }).click();
          if (originallySaved) {
            assert.equal(await titleField.getAttribute('readonly'), '');
            await go('Engineering');
            await page.getByText('Sales save in progress', { exact: true }).waitFor();
            finishFirstWrite();
            await page.getByText('Sales save needs confirmation', { exact: true }).waitFor();
          } else {
            await page.getByRole('alert').filter({ hasText: /save could not be confirmed/i }).waitFor();
            await go('Engineering');
          }
          await page.getByRole('button', { name: 'View archived QA reports', exact: true }).click();
          await heading('Run activity');
          const resume = page.getByRole('button', { name: 'Return to Sales save', exact: true });
          await resume.waitFor();
          assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
          await resume.click();
          await heading('Sales workspace');
          assert.equal(await titleField.inputValue(), title);
          assert.equal(await detailsField.inputValue(), detail);
          assert.equal(await titleField.getAttribute('readonly'), '');
          assert.equal(attempts.length, 1, 'returning must not implicitly retry a write');

          const response = page.waitForResponse(res => new URL(res.url()).pathname === '/api/items/intake');
          await page.getByRole('button', { name: 'Retry save', exact: true }).click();
          assert.ok((await response).ok());
          await page.getByText('Sales work item saved.', { exact: true }).waitFor();
          assert.equal(attempts.length, 2);
          assert.deepEqual(attempts[1], attempts[0], 'retry must reuse the exact first request');
          await page.reload();
          const saved = page.getByRole('listitem').filter({ hasText: title });
          await saved.waitFor();
          assert.equal(await saved.count(), 1);
          const data = await ctx.request.get(local.origin + '/api/items');
          const matching = (await data.json()).filter(item => item.title === title);
          assert.equal(matching.length, 1, 'exactly one persisted row after recovery');
          assert.equal(matching[0].id, attempts[0].requestId);
        } finally {
          finishFirstWrite();
          await ctx.close();
        }
      }
    }
  } finally { await local.close(); }
}

async function hostedArchive(browser) {
  const worker = (await import(fromRoot('dist/cloudflare/worker/index.js').href)).default;
  const db = new DatabaseSync(':memory:');
  db.exec(await readFile(fromRoot('hosted/migrations/0001_workspace.sql'), 'utf8'));
  db.prepare('INSERT INTO work_items (owner,id,department,title,detail,created_at) VALUES (?,?,?,?,?,?)')
    .run('private-link-owner', crypto.randomUUID(), 'engineering', engineeringTitle, 'Fictional test data.', new Date().toISOString());
  const password = randomBytes(32).toString('base64url');
  const username = 'tester@example.test', fixtureOrigin = 'https://agent-office-release-fixture.invalid';
  const environment = {
    AUTH_MODE: 'basic', PUBLIC_ORIGIN: fixtureOrigin, APP_BASIC_USER: username,
    APP_BASIC_HASH: createHash('sha256').update(password).digest('hex'),
    DB: {
      prepare(sql) {
        return { bind: (...args) => ({ async all() { return { results: db.prepare(sql).all(...args) }; } }) };
      },
    },
    ASSETS: {
      async fetch(req) {
        const file = new URL(req.url).pathname;
        if (file !== '/' && !/^\/assets\/[A-Za-z0-9_.-]+$/.test(file)) return new Response(null, { status: 404 });
        const content = await readFile(fromRoot('dist/cloudflare/client' + (file === '/' ? '/index.html' : file)));
        return new Response(content, { headers: { 'Content-Type': file === '/' ? 'text/html' : file.endsWith('.css') ? 'text/css' : 'text/javascript' } });
      },
    },
  };
  let postCount = 0;
  const server = createServer(async (req, res) => {
    try {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        postCount++;
        res.writeHead(405).end(); return;
      }
      const result = await worker.fetch(new Request(fixtureOrigin + req.url, { method: req.method, headers: req.headers }), environment);
      res.writeHead(result.status, Object.fromEntries(result.headers));
      res.end(Buffer.from(await result.arrayBuffer()));
    } catch { res.writeHead(500).end(); }
  });
  await new Promise((yes, no) => server.once('error', no).listen(0, '127.0.0.1', yes));
  const origin = 'http://127.0.0.1:' + server.address().port;
  try {
    const html = await readFile(fromRoot('dist/cloudflare/client/index.html'), 'utf8');
    const asset = /src="(\/assets\/[A-Za-z0-9_.-]+\.js)"/.exec(html)?.[1];
    assert.ok(asset);
    for (const path of ['/', '/api/items', asset]) {
      const response = await fetch(origin + path);
      assert.equal(response.status, 401);
      assert.match(response.headers.get('WWW-Authenticate') ?? '', /^Basic /i);
    }
    const { defaultBrowserType, ...android } = devices['Pixel 5'];
    for (const profile of [{ viewport: { width: 1280, height: 900 } }, android]) {
      const ctx = await browser.newContext({ ...profile, httpCredentials: { username, password }, serviceWorkers: 'block', acceptDownloads: true });
      try {
        const page = await ctx.newPage();
        page.setDefaultTimeout(8000);
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        await ctx.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
        await page.goto(origin + '/?view=engineering');
        await page.getByText('Not started here', { exact: true }).waitFor();
        await checkBlankIntake(page, 'Engineering');
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 2), false);
        await page.getByRole('button', { name: 'Close form', exact: true }).click();
        assert.equal(await page.getByRole('form', { name: 'New Engineering work item', exact: true }).count(), 0);
        await page.getByRole('button', { name: 'View archived QA reports' }).click();
        await page.getByRole('button', { name: /False save confirmation/ }).click();
        const report = page.getByRole('article', { name: 'False save confirmation' });
        await report.getByText('Expected failure', { exact: true }).waitFor();
        await report.getByText('Stopped at Step 07', { exact: true }).waitFor();
        assert.equal(await report.locator('summary').count(), 7);
        await report.locator('summary').first().focus();
        await page.keyboard.press('Enter');
        await report.locator('details').first().getByText('The browser completed this step successfully.', { exact: true }).waitFor();
        const [download] = await Promise.all([page.waitForEvent('download'), report.getByRole('button', { name: 'Download JSON' }).click()]);
        assert.equal(download.suggestedFilename(), 'browser-qa-persistence-regression.json');
        assert.equal(JSON.parse(await readFile(await download.path(), 'utf8')).steps[6].status, 'failed');
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 2), false);
        await page.reload();
        await page.getByRole('heading', { name: 'Browser QA archive', exact: true }).waitFor();
        assert.deepEqual(errors, []);
      } finally { await ctx.close(); }
    }
    assert.equal(postCount, 0, 'Opening an empty form or reading reports must not launch or write anything');
  } finally { await new Promise(yes => server.close(yes)); db.close(); }
}

const dir = await mkdtemp(join(tmpdir(), 'agent-office-release-'));
const browser = await chromium.launch(launch).catch(async err => { await rm(dir, { recursive: true, force: true }); throw err; });
try {
  await localJourney(browser, dir);
  console.log('PASS: clean local browser flow, independent queues, safe save retry, approved handoff, and data after restart.');
  if (runTrustedChecks) console.log('PASS: fixed local Engineering checks ran in an isolated worktree of ' + commit + ' and persisted after restart. No model ran.');
  await saveAcrossDesks(browser, join(dir, 'recovery'));
  console.log('PASS: desktop and phone draft recovery after switching desks, for committed and uncommitted saves.');
  await hostedArchive(browser);
  console.log('PASS: built Worker privacy gates, blank intake on desktop and phone, honest work status, and QA evidence.');
} finally { await browser.close(); await rm(dir, { recursive: true, force: true }); }
