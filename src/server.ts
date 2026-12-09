import { createServer } from 'node:http';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { simulate, type Scenario } from './workflow.ts';
import { Portfolio } from './portfolio.ts';

const assets = new URL('../dist/', import.meta.url);
const data = process.env.AGENT_OFFICE_DATA_DIR ?? fileURLToPath(new URL('../data/', import.meta.url));
mkdirSync(data, { recursive: true });
const db = new DatabaseSync(join(data, 'runs.sqlite'));
db.exec('CREATE TABLE IF NOT EXISTS runs (id INTEGER PRIMARY KEY, payload TEXT NOT NULL)');
const portfolio = new Portfolio(db);
const getRuns = db.prepare('SELECT id, payload FROM runs ORDER BY id DESC LIMIT 10');
const saveRun = db.prepare('INSERT INTO runs (payload) VALUES (?)');
const types: Record<string, string> = { html: 'text/html', js: 'text/javascript', css: 'text/css' };
const scenarios: Scenario[] = ['handoff', 'warning', 'uncertain', 'failed-test'];
const requestedPort = Number(process.env.PORT ?? 4173);
if (!Number.isInteger(requestedPort) || requestedPort < 0 || requestedPort > 65535) throw new RangeError('Invalid PORT.');
let port = requestedPort;
let origin = '';

const server = createServer(async (req, res) => {
  // Only the local browser UI can mutate the demo database.
  if (req.headers.host !== '127.0.0.1:' + port && req.headers.host !== 'localhost:' + port) {
    res.writeHead(403).end();
    return;
  }
  const json = (status: number, body: object) => {
    res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(body));
  };
  const url = new URL(req.url ?? '/', origin);
  if (req.method === 'POST' && ![origin, 'http://localhost:' + port].includes(req.headers.origin ?? '')) {
    return json(403, { error: 'Local UI origin required.' });
  }
  if (req.method === 'GET' && url.pathname === '/api/items') {
    return json(200, portfolio.list());
  }
  if (req.method === 'POST' && url.pathname === '/api/items') {
    if (req.headers['content-type']?.split(';')[0] !== 'application/json') {
      return json(415, { error: 'JSON content required.' });
    }
    const chunks: Buffer[] = [];
    let bytes = 0;
    try {
      for await (const chunk of req) {
        const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        bytes += buffer.length;
        if (bytes > 16384) {
          res.setHeader('Connection', 'close');
          return json(413, { error: 'Request too large.' });
        }
        chunks.push(buffer);
      }
      const input = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      if (!input || !['sales', 'engineering'].includes(input.department) ||
          typeof input.title !== 'string' || typeof input.detail !== 'string') {
        return json(400, { error: 'Department, title, and details are required.' });
      }
      return json(201, portfolio.add(input.department, input.title, input.detail));
    } catch (error) {
      return json(error instanceof TypeError || error instanceof RangeError || error instanceof SyntaxError ? 400 : 500,
        { error: error instanceof RangeError ? error.message : 'Could not save the work item.' });
    }
  }
  const handoffMatch = /^\/api\/items\/([a-f0-9-]{36})\/handoff$/.exec(url.pathname);
  if (req.method === 'POST' && handoffMatch) {
    const linked = portfolio.handoff(handoffMatch[1]);
    return linked ? json(200, linked) : json(404, { error: 'Sales request not found.' });
  }
  if (req.method === 'GET' && url.pathname === '/api/runs') {
    return json(200, getRuns.all().map(row => ({ id: row.id, ...JSON.parse(String(row.payload)) })));
  }
  if (req.method === 'POST' && url.pathname === '/api/demo') {
    const scenario = url.searchParams.get('scenario') as Scenario;
    if (!scenarios.includes(scenario)) return json(400, { error: 'Unknown scenario.' });
    const result = simulate(scenario);
    const row = saveRun.run(JSON.stringify(result));
    return json(201, { id: Number(row.lastInsertRowid), ...result });
  }
  if (req.method !== 'GET') return json(405, { error: 'Method not allowed.' });
  const path = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
  if (path !== 'index.html' && !/^assets\/[a-zA-Z0-9_.-]+$/.test(path)) return json(404, { error: 'Not found.' });
  try {
    const body = readFileSync(new URL(path, assets));
    res.writeHead(200, { 'Content-Type': (types[path.split('.').at(-1) ?? ''] ?? 'application/octet-stream') + '; charset=utf-8' });
    res.end(body);
  } catch {
    json(404, { error: 'Build the dashboard with npm run build first.' });
  }
});
server.listen(requestedPort, '127.0.0.1', () => {
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Expected a local TCP address.');
  port = address.port;
  origin = 'http://127.0.0.1:' + port;
  console.log('Agent Office: ' + origin);
});
