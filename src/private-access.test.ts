import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { request, type OutgoingHttpHeaders } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { privateAccessFromEnv } from './private-access.ts';

const origin = 'https://office.example-testing.ts.net:8443';
const host = new URL(origin).host;
const login = 'owner@example.test';
const config = { AGENT_OFFICE_PRIVATE_ORIGIN: origin, AGENT_OFFICE_TAILSCALE_LOGIN: login };
const pathToServer = fileURLToPath(new URL('./server.ts', import.meta.url));

test('private access requires both an exact HTTPS tailnet origin and one login', () => {
  assert.equal(privateAccessFromEnv({}), undefined);
  assert.deepEqual(privateAccessFromEnv(config), { origin, host, login });
  assert.throws(() => privateAccessFromEnv({ AGENT_OFFICE_PRIVATE_ORIGIN: origin }));
  for (const invalid of ['http://office.example-testing.ts.net', origin + '/', origin + '/other',
    'https://office.example-testing.ts.net.evil.test', 'https://user@office.example-testing.ts.net']) {
    assert.throws(() => privateAccessFromEnv({ ...config, AGENT_OFFICE_PRIVATE_ORIGIN: invalid }));
  }
  assert.throws(() => privateAccessFromEnv({ ...config, AGENT_OFFICE_TAILSCALE_LOGIN: login + ',other@example.test' }));
});

test('private workspace rejects unapproved access and runs the real queues', { timeout: 15000 }, async () => {
  const dir = await mkdtemp(join(tmpdir(), 'agent-office-private-test-'));
  const child = spawn(process.execPath, [pathToServer], {
    env: { ...process.env, ...config, PORT: '0', AGENT_OFFICE_DATA_DIR: dir },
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
    const port = Number(/^Agent Office: http:\/\/127\.0\.0\.1:(\d+)$/.exec(line)?.[1]);
    assert.ok(port > 0);
    // These are local fixture requests representing headers set by the trusted Serve proxy.
    const verified = { Host: host, 'X-Forwarded-Host': host, 'X-Forwarded-Proto': 'https', 'Tailscale-User-Login': login };
    const call = (path: string, headers: OutgoingHttpHeaders, method = 'GET', input?: object) =>
      new Promise<{ status: number | undefined, headers: OutgoingHttpHeaders, body: string }>((resolve, reject) => {
        const req = request({ hostname: '127.0.0.1', port, path, method, headers }, res => {
          let body = '';
          res.setEncoding('utf8').on('data', value => { body += value; });
          res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body }));
          res.on('error', reject);
        });
        req.on('error', reject);
        req.end(input === undefined ? undefined : JSON.stringify(input));
      });
    for (const headers of [{}, { Host: host }, { ...verified, 'Tailscale-User-Login': 'other@example.test' },
      { ...verified, 'Tailscale-User-Login': [login, login] }, { ...verified, 'Tailscale-Funnel-Request': '?1' },
      { ...verified, 'X-Forwarded-Proto': 'http' }, { ...verified, 'X-Forwarded-Host': 'elsewhere.example.test' }]) {
      assert.equal((await call('/', headers)).status, 403);
      assert.equal((await call('/api/items', headers)).status, 403);
    }
    const authorized = await call('/api/items', verified);
    assert.equal(authorized.status, 200);
    assert.equal(authorized.headers['cache-control'], 'no-store');
    assert.deepEqual(JSON.parse(authorized.body), []);
    const item = { department: 'sales', title: 'Fictional customer request', detail: 'Fictional details' };
    const postHeaders = { ...verified, 'Content-Type': 'application/json' };
    assert.equal((await call('/api/items', postHeaders, 'POST', item)).status, 403);
    assert.equal((await call('/api/items', { ...postHeaders, Origin: 'https://example.test' }, 'POST', item)).status, 403);
    const write = { ...postHeaders, Origin: origin };
    const added = await call('/api/items', write, 'POST', item);
    assert.equal(added.status, 201);
    const source = JSON.parse(added.body);
    const itemPath = '/api/items/' + source.id;
    const handedOff = await call(itemPath + '/handoff', write, 'POST');
    assert.equal(handedOff.status, 200);
    const linked = JSON.parse(handedOff.body);
    assert.equal(linked.sourceId, source.id);
    assert.equal((await call(itemPath + '/handoff', write, 'POST')).body, handedOff.body);
    assert.equal(JSON.parse((await call('/api/items', verified)).body).length, 2);
    assert.equal((await call('/api/items/' + linked.id + '/engineering?mode=codex', write, 'POST')).status, 403);
    assert.deepEqual(JSON.parse((await call('/api/engineering/runs', verified)).body), {
      enabled: false, canUseCodex: false, runs: [],
    });
    assert.equal((await call('/api/demo?scenario=handoff', write, 'POST')).status, 201);
    assert.equal(JSON.parse((await call('/api/runs', verified)).body).length, 1);
  } finally {
    lines.close();
    if (child.exitCode === null && child.signalCode === null) child.kill();
    await exit;
    await rm(dir, { recursive: true, force: true });
  }
});

test('private startup fails closed without configuration or with the CLI runner enabled', { timeout: 15000 }, async () => {
  const cases = [
    { args: ['--private'], env: {}, message: /before starting the private workspace/ },
    { args: ['--private', '--engineering-runner'], env: config, message: /The Engineering runner is local-only/ },
  ];
  for (const { args, env, message } of cases) {
    const child = spawn(process.execPath, [pathToServer, ...args], {
      env: { ...process.env, AGENT_OFFICE_PRIVATE_ORIGIN: undefined, AGENT_OFFICE_TAILSCALE_LOGIN: undefined, ...env, PORT: '0' },
      stdio: ['ignore', 'ignore', 'pipe'],
    });
    let log = '';
    child.stderr.on('data', data => { log += data; });
    const [code] = await once(child, 'close');
    assert.equal(code, 1);
    assert.match(log, message);
  }
});
