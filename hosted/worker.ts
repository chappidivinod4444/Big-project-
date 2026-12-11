import { ownerFor, type AccessConfig } from './identity.ts';
import { simulate, type Scenario } from '../src/workflow.ts';
import type { WorkItem } from '../src/portfolio.ts';
import { intakeConflictMessage, parseIntake, sameIntake } from '../src/intake.ts';
import type { JWTVerifyGetKey } from 'jose';
import { basicAuthorized, basicEnabled, type BasicConfig } from './basic-auth.ts';
import { linkEnabled, matchesPrivateKey, sessionKey, sessionCookie, unlockPage, unlockCSS, unlockJS, type LinkConfig } from './private-link.ts';

declare const PRIVATE_LINK_SCHEMA: readonly string[];
let previewSchema: Promise<unknown> | undefined;

type Value = string | number | null;
interface D1Statement {
  bind(...values: Value[]): D1Statement;
  all<T>(): Promise<{ results: T[] }>;
  first<T>(): Promise<T | null>;
  run(): Promise<unknown>;
}
export interface HostEnv extends AccessConfig, LinkConfig, BasicConfig {
  AUTH_MODE?: string;
  DB: { prepare(sql: string): D1Statement; batch?(statements: D1Statement[]): Promise<unknown> };
  ASSETS: { fetch(request: Request): Promise<Response> };
}

const headers = {
  'Cache-Control': 'private, no-store',
  'X-Content-Type-Options': 'nosniff',
  'Content-Security-Policy': "default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
  'Referrer-Policy': 'same-origin',
};
const json = (status: number, data: unknown) =>
  Response.json(data, { status, headers });
const columns = 'id, department, title, detail, source_id AS sourceId, created_at AS createdAt';
const itemId = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const handoffPath = new RegExp('^/api/items/(' + itemId + ')/handoff$');
const scenarios: Scenario[] = ['handoff', 'warning', 'uncertain', 'failed-test'];
const MAX_BYTES = 16384;
class PayloadTooLarge extends Error {}

async function readJson(request: Request): Promise<unknown> {
  const reader = request.body?.getReader();
  if (!reader) throw new SyntaxError('Expected JSON');
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let text = '';
  let bytes = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.length;
      if (bytes > MAX_BYTES) {
        await reader.cancel();
        throw new PayloadTooLarge();
      }
      text += decoder.decode(value, { stream: true });
    }
    return JSON.parse(text + decoder.decode()) as unknown;
  } finally {
    reader.releaseLock();
  }
}

export function createWorker(testKeys?: JWTVerifyGetKey) {
  return {
    async fetch(request: Request, env: HostEnv): Promise<Response> {
      const { method } = request;
      const url = new URL(request.url);
      const privateLink = env.AUTH_MODE === 'private-link';
      const basic = env.AUTH_MODE === 'basic';
      let owner: string | null;
      if (basic) {
        if (!basicEnabled(request, env)) return json(403, { error: 'Private access is not configured.' });
        if (!await basicAuthorized(request, env)) {
          return new Response('Agent Office sign-in is required.', { status: 401, headers: {
            ...headers, 'Content-Type': 'text/plain; charset=utf-8', 'WWW-Authenticate': 'Basic realm="Agent Office"',
          } });
        }
        // Keep the existing one-owner workspace partition when changing sign-in methods.
        owner = 'private-link-owner';
      } else if (privateLink) {
        if (!linkEnabled(request, env)) return json(403, { error: 'Private access is not configured.' });
        if (method === 'GET' && url.pathname === '/session/unlock.js') {
          return new Response(unlockJS, { headers: { ...headers, 'Content-Type': 'text/javascript; charset=utf-8' } });
        }
        if (method === 'GET' && url.pathname === '/session/unlock.css') {
          return new Response(unlockCSS, { headers: { ...headers, 'Content-Type': 'text/css; charset=utf-8' } });
        }
        const hash = env.APP_ACCESS_HASH!;
        if (method === 'POST' && ['/session/unlock', '/session/end'].includes(url.pathname)) {
          if (request.headers.get('Origin') !== env.PUBLIC_ORIGIN) return json(403, { error: 'Workspace origin required.' });
          if (url.pathname === '/session/end') {
            return new Response(null, { status: 303, headers: { ...headers, Location: '/', 'Set-Cookie': sessionCookie('', 0) } });
          }
          if (request.headers.get('Content-Type')?.split(';', 1)[0] !== 'text/plain') return json(415, { error: 'Text key required.' });
          const reader = request.body?.getReader();
          if (!reader) return json(400, { error: 'Key required.' });
          let key = '';
          try {
            const decoder = new TextDecoder('utf-8', { fatal: true });
            let bytes = 0;
            for (;;) {
              const chunk = await reader.read();
              if (chunk.done) break;
              bytes += chunk.value.length;
              if (bytes > 43) {
                await reader.cancel();
                return json(403, { error: 'Invalid key.' });
              }
              key += decoder.decode(chunk.value, { stream: true });
            }
            key += decoder.decode();
          } catch { return json(403, { error: 'Invalid key.' }); }
          finally { reader.releaseLock(); }
          if (!await matchesPrivateKey(key, hash)) return json(403, { error: 'Invalid key.' });
          return new Response(null, { status: 204, headers: { ...headers, 'Set-Cookie': sessionCookie(key, 2592000) } });
        }
        owner = await matchesPrivateKey(sessionKey(request), hash) ? 'private-link-owner' : null;
        if (!owner && method === 'GET' && url.pathname === '/') {
          return new Response(unlockPage, { headers: { ...headers, 'Content-Type': 'text/html; charset=utf-8' } });
        }
        if (!owner) return json(403, { error: 'Private workspace sign-in is required.' });
      } else {
        owner = await ownerFor(request, env, testKeys);
        if (!owner) return json(403, { error: 'Cloudflare Access sign-in is required.' });
      }
      if (method === 'POST' && request.headers.get('Origin') !== env.PUBLIC_ORIGIN) {
        return json(403, { error: 'Workspace origin required.' });
      }
      if (method !== 'GET' && method !== 'POST' && method !== 'HEAD') return json(405, { error: 'Method not allowed.' });
      const path = url.pathname;
      const query = (sql: string, ...values: Value[]) => env.DB.prepare(sql).bind(...values);
      try {
        if ((privateLink || basic) && path.startsWith('/api/') && env.DB.batch && typeof PRIVATE_LINK_SCHEMA !== 'undefined') {
          previewSchema ??= env.DB.batch(PRIVATE_LINK_SCHEMA.map(sql => env.DB.prepare(sql)))
            .catch(error => { previewSchema = undefined; throw error; });
          await previewSchema;
        }
        if (path === '/api/items' && method === 'GET') {
          const { results } = await query(
            `SELECT ${columns} FROM work_items WHERE owner = ? ORDER BY created_at DESC, id`,
            owner,
          ).all<WorkItem>();
          return json(200, results);
        }
        if ((path === '/api/items' || path === '/api/items/intake') && method === 'POST') {
          if (request.headers.get('Content-Type')?.split(';', 1)[0]?.trim().toLowerCase() !== 'application/json') {
            return json(415, { error: 'JSON content required.' });
          }
          let input;
          try {
            input = parseIntake(await readJson(request));
          } catch (error) {
            return error instanceof PayloadTooLarge ? json(413, { error: 'Request too large.' }) : json(400, { error: 'Invalid JSON.' });
          }
          if (!input || (path === '/api/items/intake' && !input.requestId)) return json(400, { error: 'Provide a department, a title of 1–120 characters, details of up to 2,000 characters, and a valid save reference if supplied.' });
          const item: WorkItem = { id: input.requestId ?? crypto.randomUUID(), department: input.department,
            title: input.title, detail: input.detail, sourceId: null, createdAt: new Date().toISOString() };
          const inserted = await query(`INSERT INTO work_items (owner, id, department, title, detail, source_id, created_at)
            VALUES (?, ?, ?, ?, ?, NULL, ?) ON CONFLICT (owner, id) DO NOTHING
            RETURNING ${columns}`, owner, item.id, item.department, item.title, item.detail, item.createdAt).first<WorkItem>();
          if (inserted) return json(201, inserted);
          const existing = await query(`SELECT ${columns} FROM work_items WHERE owner = ? AND id = ?`, owner, item.id).first<WorkItem>();
          return existing && sameIntake(existing, item) ? json(201, existing) : json(409, { error: intakeConflictMessage });
        }
        const handoff = handoffPath.exec(path);
        if (handoff && method === 'POST') {
          const source = handoff[1];
          await query(`INSERT INTO work_items (owner, id, department, title, detail, source_id, created_at)
            SELECT owner, ?, 'engineering', title, detail, id, ? FROM work_items
            WHERE owner = ? AND id = ? AND department = 'sales' ON CONFLICT (owner, source_id) DO NOTHING`,
            crypto.randomUUID(), new Date().toISOString(), owner, source).run();
          const linked = await query(`SELECT ${columns} FROM work_items WHERE owner = ? AND source_id = ?`, owner, source).first<WorkItem>();
          return linked ? json(200, linked) : json(404, { error: 'Sales request not found.' });
        }
        if (path === '/api/engineering/runs' && method === 'GET') {
          return json(200, { enabled: false, canUseCodex: false, runs: [] });
        }
        if (path === '/api/runs' && method === 'GET') {
          const { results } = await query('SELECT id, payload FROM runs WHERE owner = ? ORDER BY id DESC LIMIT 10', owner)
            .all<{ id: number; payload: string }>();
          return json(200, results.map(({ id, payload }) => ({ id, ...JSON.parse(payload) })));
        }
        if (path === '/api/demo' && method === 'POST') {
          const scenario = url.searchParams.get('scenario') as Scenario;
          if (!scenarios.includes(scenario)) return json(400, { error: 'Unknown scenario.' });
          const result = simulate(scenario);
          const row = await query('INSERT INTO runs (owner, payload) VALUES (?, ?) RETURNING id', owner, JSON.stringify(result))
            .first<{ id: number }>();
          if (!row) throw new Error('Missing inserted run');
          return json(201, { id: row.id, ...result });
        }
        if (path.startsWith('/api/') || !['GET', 'HEAD'].includes(method) ||
            (path !== '/' && !/^\/assets\/[A-Za-z0-9_.-]+$/.test(path))) {
          return json(404, { error: 'Not found.' });
        }
        // Rebuild the asset request so no bearer tokens or identity headers go to the asset binding.
        const asset = await env.ASSETS.fetch(new Request(url.origin + path, { method }));
        const output = new Headers(asset.headers);
        for (const [name, value] of Object.entries(headers)) output.set(name, value);
        return new Response(asset.body, { status: asset.status, headers: output });
      } catch {
        return json(503, { error: 'Workspace storage is temporarily unavailable.' });
      }
    },
  };
}

export default createWorker();
