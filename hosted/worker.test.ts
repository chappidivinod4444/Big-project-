import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT, type JWTPayload } from 'jose';
import { createWorker, type HostEnv } from './worker.ts';

const origin = 'https://agent-office.example.workers.dev';
const issuer = 'https://office-fixture.cloudflareaccess.com';
const aud = 'test-audience';
const owner = 'owner@example.test';
const subject = 'fixture-owner';
const { publicKey, privateKey } = await generateKeyPair('RS256');
const anotherKey = (await generateKeyPair('RS256')).privateKey;
const keys = createLocalJWKSet({ keys: [{ ...await exportJWK(publicKey), kid: 'fixture' }] });
const worker = createWorker(keys);

async function token(extra: JWTPayload = {}, key = privateKey) {
  const now = Math.floor(Date.now() / 1000);
  return await new SignJWT({ iss: issuer, aud, sub: subject, email: owner, iat: now, exp: now + 120, ...extra })
    .setProtectedHeader({ alg: 'RS256', kid: 'fixture' }).sign(key);
}

function fakeEnv(): HostEnv & { sqlite: DatabaseSync; assets: URL[] } {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(readFileSync(new URL('./migrations/0001_workspace.sql', import.meta.url), 'utf8'));
  const assets: URL[] = [];
  return {
    PUBLIC_ORIGIN: origin, ACCESS_ISSUER: issuer, ACCESS_AUDIENCE: aud, OWNER_EMAIL: owner,
    sqlite, assets,
    DB: {
      prepare(sql) {
        const query = sqlite.prepare(sql);
        let values: (string | number | null)[] = [];
        const statement = {
          bind(...args: (string | number | null)[]) { values = args; return statement; },
          async all<T>() { return { results: query.all(...values) as T[] }; },
          async first<T>() { return (query.get(...values) ?? null) as T | null; },
          async run() { return query.run(...values); },
        };
        return statement;
      },
    },
    ASSETS: {
      async fetch(req) {
        assert.equal(req.headers.has('Cf-Access-Jwt-Assertion'), false);
        assets.push(new URL(req.url));
        return new Response(req.method === 'HEAD' ? null : '<!doctype html><html data-workspace="private">', {
          headers: { 'Content-Type': 'text/html', 'Cache-Control': 'public, max-age=3600' },
        });
      },
    },
  };
}

const call = (env: HostEnv, path: string, jwt?: string, init?: RequestInit) => {
  const headers = new Headers(init?.headers);
  if (jwt) headers.set('Cf-Access-Jwt-Assertion', jwt);
  return worker.fetch(new Request(new URL(path, origin), { ...init, headers }), env);
};

test('Worker checks Access signature, audience, owner and exact host before reading UI or data', async () => {
  const env = fakeEnv();
  try {
    const invalid = [
      undefined, 'not-a-jwt', await token({ email: 'someone-else@example.test' }),
      await token({ exp: 10 }), await token({ aud: 'not-this-app' }), await token({ iss: 'https://wrong.cloudflareaccess.com' }),
      await token({}, anotherKey),
    ];
    for (const assertion of invalid) {
      assert.equal((await call(env, '/', assertion)).status, 403);
      assert.equal((await call(env, '/api/items', assertion)).status, 403);
    }
    const verified = await token();
    assert.equal((await call(env, 'https://other.example.workers.dev/', verified)).status, 403);
    assert.equal((await call({ ...env, ACCESS_AUDIENCE: undefined }, '/', verified)).status, 403);
    assert.equal((await call(env, '/api/items', undefined, { headers: { 'Cf-Access-Authenticated-User-Email': owner } })).status, 403);
    assert.equal(env.assets.length, 0);
    const home = await call(env, '/', verified);
    assert.equal(home.status, 200);
    assert.equal(home.headers.get('Cache-Control'), 'private, no-store');
    assert.equal(home.headers.get('Content-Type'), 'text/html');
    assert.match(await home.text(), /data-workspace="private"/);
    assert.ok(home.headers.get('Content-Security-Policy')?.includes("frame-ancestors 'none'"));
    assert.equal((await call(env, '/api/engineering/runs', verified)).status, 200);
  } finally {
    env.sqlite.close();
  }
});

test('hosted queues and the Workflow Lab write to SQLite; handoffs are idempotent and owner scoped', async () => {
  const env = fakeEnv();
  try {
    const jwt = await token();
    const other = await token({ sub: 'new-owner-identity' });
    const input = { department: 'sales', title: 'Fictional request', detail: 'Test details' };
    const post = (path: string, body?: unknown, requestOrigin: string = origin, assertion: string = jwt) =>
      call(env, path, assertion, { method: 'POST', headers: { Origin: requestOrigin, 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body) });
    assert.equal((await post('/api/items', input, 'https://other.example')).status, 403);
    assert.equal((await post('/api/items', { ...input, detail: 'x'.repeat(17000) })).status, 413);
    assert.equal((await post('/api/items', { ...input, title: '  ' })).status, 400);
    const added = await post('/api/items', input);
    assert.equal(added.status, 201);
    const { id } = await added.json() as { id: string };
    const handoff = '/api/items/' + id + '/handoff';
    assert.equal((await post(handoff, undefined, origin, other)).status, 404);
    const first = await post(handoff);
    const second = await post(handoff);
    assert.equal(first.status, 200);
    const linked = await first.json();
    assert.deepEqual(linked, await second.json());
    assert.equal((linked as { sourceId: string }).sourceId, id);
    assert.equal((await post('/api/items', { department: 'engineering', title: 'Independent task', detail: '' })).status, 201);
    assert.equal((await (await call(env, '/api/items', jwt)).json() as unknown[]).length, 3);
    assert.deepEqual(await (await call(env, '/api/items', other)).json(), []);
    assert.equal((await post('/api/items/' + id + '/engineering?mode=codex')).status, 404);
    assert.equal((await post('/api/demo?scenario=handoff')).status, 201);
    assert.equal((await (await call(env, '/api/runs', jwt)).json() as unknown[]).length, 1);
    assert.deepEqual(await (await call(env, '/api/runs', other)).json(), []);
  } finally {
    env.sqlite.close();
  }
});

test('hosted intake retries preserve one receipt per owner and reject a changed draft', async () => {
  const env = fakeEnv();
  try {
    const jwt = await token();
    const other = await token({ sub: 'other-fixture-owner' });
    const data = { department: 'sales', title: 'Fictional lead', detail: '', requestId: crypto.randomUUID() };
    const post = (input: object, assertion = jwt) =>
      call(env, '/api/items/intake', assertion, {
        method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      });
    assert.equal((await post({ ...data, requestId: undefined })).status, 400);
    assert.equal((await post({ ...data, requestId: 'not-a-reference' })).status, 400);
    const first = await post(data);
    const retry = await post(data);
    assert.equal(first.status, 201);
    assert.equal(retry.status, 201);
    const saved = await first.json();
    assert.deepEqual(await retry.json(), saved);
    assert.equal((await post({ ...data, detail: 'Changed' })).status, 409);
    const isolated = await post({ ...data, title: 'Different owner' }, other);
    assert.equal(isolated.status, 201);
    assert.deepEqual(await (await call(env, '/api/items', jwt)).json(), [saved]);
    assert.equal((await (await call(env, '/api/items', other)).json())[0].title, 'Different owner');
  } finally {
    env.sqlite.close();
  }
});

test('private-link mode serves only a sign-in page until the owner unlocks with a strong key', async () => {
  const key = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url');
  const digest = Buffer.from(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key))).toString('hex');
  const env = { ...fakeEnv(), AUTH_MODE: 'private-link', APP_ACCESS_HASH: digest };
  try {
    const login = await call(env, '/');
    assert.equal(login.status, 200);
    assert.match(await login.text(), /Unlock workspace/);
    assert.equal((await call(env, '/assets/dashboard.js')).status, 403);
    assert.equal((await call(env, '/api/items')).status, 403);
    const unlock = (body: string, requestOrigin = origin) => call(env, '/session/unlock', undefined, {
      method: 'POST', headers: { Origin: requestOrigin, 'Content-Type': 'text/plain' }, body,
    });
    assert.equal((await unlock(key, 'https://wrong.example')).status, 403);
    assert.equal((await unlock('a'.repeat(43))).status, 403);
    assert.equal((await unlock('x'.repeat(17_000))).status, 403);
    const authorized = await unlock(key);
    assert.equal(authorized.status, 204);
    const cookie = authorized.headers.get('Set-Cookie') ?? '';
    assert.match(cookie, /HttpOnly; Secure; SameSite=Strict/);
    const auth = { Cookie: cookie.split(';', 1)[0] };
    assert.equal((await call(env, '/', undefined, { headers: auth })).status, 200);
    assert.deepEqual(await (await call(env, '/api/items', undefined, { headers: auth })).json(), []);
    assert.equal((await call({ ...env, APP_ACCESS_HASH: '0'.repeat(64) }, '/api/items', undefined, { headers: auth })).status, 403);
    const signout = await call(env, '/session/end', undefined, { method: 'POST', headers: { ...auth, Origin: origin } });
    assert.equal(signout.status, 303);
    assert.match(signout.headers.get('Set-Cookie') ?? '', /Max-Age=0/);
  } finally {
    env.sqlite.close();
  }
});

test('Basic Auth protects UI, assets and API while keeping the same private queue', async () => {
  const key = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url');
  const digest = Buffer.from(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key))).toString('hex');
  const user = 'admin@example.test';
  const env = { ...fakeEnv(), AUTH_MODE: 'basic', APP_BASIC_HASH: digest, APP_BASIC_USER: user };
  try {
    const valid = 'Basic ' + Buffer.from(user + ':' + key).toString('base64');
    const auth = { Authorization: valid };
    for (const path of ['/', '/assets/app.js', '/api/items', '/api/runs']) {
      const denied = await call(env, path);
      assert.equal(denied.status, 401);
      assert.equal(denied.headers.get('WWW-Authenticate'), 'Basic realm="Agent Office"');
      assert.equal(denied.headers.get('Cache-Control'), 'private, no-store');
    }
    const invalid = [
      'Basic broken', 'Bearer ' + key, 'Basic ' + Buffer.from('other@example.test:' + key).toString('base64'),
      'Basic ' + Buffer.from(user + ':wrong').toString('base64'),
    ];
    for (const Authorization of invalid) {
      assert.equal((await call(env, '/', undefined, { headers: { Authorization } })).status, 401);
    }
    assert.equal((await call(env, '/api/items', undefined, { headers: { Cookie: '__Host-agent-office=' + key } })).status, 401);
    assert.equal((await call(env, 'https://unconfigured.example/', undefined, { headers: auth })).status, 403);
    assert.equal((await call({ ...env, APP_BASIC_HASH: undefined }, '/', undefined, { headers: auth })).status, 403);
    assert.equal((await call(env, '/', undefined, { headers: auth })).status, 200);
    env.sqlite.prepare('INSERT INTO work_items VALUES (?, ?, ?, ?, ?, ?, ?)').run(
      'private-link-owner', crypto.randomUUID(), 'engineering', 'Existing fictional item', '', null, '2026-12-09T09:00:00Z');
    const saved = await (await call(env, '/api/items', undefined, { headers: auth })).json() as { title: string }[];
    assert.equal(saved[0].title, 'Existing fictional item');
    const wrongOrigin = await call(env, '/api/demo?scenario=handoff', undefined, {
      method: 'POST', headers: { ...auth, Origin: 'https://untrusted.example' },
    });
    assert.equal(wrongOrigin.status, 403);
  } finally {
    env.sqlite.close();
  }
});
