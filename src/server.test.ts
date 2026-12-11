import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

test('local API saves separate queues and guards the approved handoff', { timeout: 15000 }, async () => {
  const dir = await mkdtemp(join(tmpdir(), 'agent-office-test-'));
  const child = spawn(process.execPath, [fileURLToPath(new URL('./server.ts', import.meta.url))], {
    env: { ...process.env, PORT: '0', AGENT_OFFICE_DATA_DIR: dir },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const exit = once(child, 'exit');
  const lines = createInterface({ input: child.stdout });
  let log = '';
  child.stderr.on('data', chunk => { log += chunk; });

  try {
    const line = await Promise.race([
      once(lines, 'line').then(([value]) => String(value)),
      exit.then(() => { throw new Error('Server stopped before startup: ' + log); }),
    ]);
    const origin = /^Agent Office: (http:\/\/127\.0\.0\.1:\d+)$/.exec(line)?.[1];
    assert.ok(origin);
    const post = (path: string, body?: object, requestOrigin = origin) => fetch(origin + path, {
      method: 'POST',
      headers: { Origin: requestOrigin, 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const salesDraft = { department: 'sales', title: 'Customer problem', detail: 'Fictional data', requestId: crypto.randomUUID() };
    assert.equal((await post('/api/items/intake', { ...salesDraft, requestId: null })).status, 400);
    assert.equal((await post('/api/items/intake', { ...salesDraft, requestId: undefined })).status, 400);
    const sales = await post('/api/items/intake', salesDraft);
    const engineering = await post('/api/items', { department: 'engineering', title: 'Maintenance task', detail: '' });
    assert.equal(sales.status, 201);
    assert.equal(engineering.status, 201);
    const item = await sales.json();
    const replay = await post('/api/items/intake', salesDraft);
    assert.equal(replay.status, 201);
    assert.deepEqual(await replay.json(), item);
    assert.equal((await post('/api/items/intake', { ...salesDraft, title: 'Changed draft' })).status, 409);
    const path = '/api/items/' + item.id + '/handoff';
    assert.equal((await post(path, undefined, 'https://example.com')).status, 403);
    const issued = await post(path);
    assert.equal(issued.status, 200);
    const linked = await issued.json();
    assert.equal(linked.sourceId, item.id);
    assert.equal((await (await post(path)).json()).id, linked.id);
    const all = await (await fetch(origin + '/api/items')).json();
    assert.equal(all.length, 3);
  } finally {
    lines.close();
    if (child.exitCode === null && child.signalCode === null) child.kill();
    await exit;
    await rm(dir, { recursive: true, force: true });
  }
});
