import { createServer } from 'node:http';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { simulate, type Scenario } from './workflow.ts';
import { Portfolio } from './portfolio.ts';
import { IntakeConflict, parseIntake } from './intake.ts';
import { EngineeringRunner } from './engineering-runner.ts';

const assets = new URL('../dist/', import.meta.url);
const data = process.env.AGENT_OFFICE_DATA_DIR ?? fileURLToPath(new URL('../data/', import.meta.url));
mkdirSync(data, { recursive: true });
const db = new DatabaseSync(join(data, 'runs.sqlite'));
db.exec('CREATE TABLE IF NOT EXISTS runs (id INTEGER PRIMARY KEY, payload TEXT NOT NULL)');
const portfolio = new Portfolio(db);
const engineering = process.argv.includes('--engineering-runner')
  ? new EngineeringRunner(db, fileURLToPath(new URL('../', import.meta.url)), join(data, 'proposals'), process.env.AGENT_OFFICE_CODEX_EXECUTABLE)
  : null;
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
  if (req.method === 'POST' && (url.pathname === '/api/items' || url.pathname === '/api/items/intake')) {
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
      const input = parseIntake(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      if (!input || (url.pathname === '/api/items/intake' && !input.requestId)) return json(400, { error: 'Provide a department, a title of 1–120 characters, details of up to 2,000 characters, and a valid save reference if supplied.' });
      return json(201, portfolio.add(input.department, input.title, input.detail, input.requestId));
    } catch (error) {
      if (error instanceof IntakeConflict) return json(409, { error: error.message });
      return json(error instanceof SyntaxError ? 400 : 500, { error: 'Could not save the work item.' });
    }
  }
  const handoffMatch = /^\/api\/items\/([a-f0-9-]{36})\/handoff$/.exec(url.pathname);
  if (req.method === 'POST' && handoffMatch) {
    const linked = portfolio.handoff(handoffMatch[1]);
    return linked ? json(200, linked) : json(404, { error: 'Sales request not found.' });
  }
  if (req.method === 'GET' && url.pathname === '/api/engineering/runs') {
    return json(200, { enabled: Boolean(engineering), canUseCodex: Boolean(engineering?.canUseCodex), runs: engineering?.list() ?? [] });
  }
  const engineeringMatch = /^\/api\/items\/([a-f0-9-]{36})\/engineering$/.exec(url.pathname);
  if (req.method === 'POST' && engineeringMatch) {
    if (!engineering) return json(403, { error: 'Start Agent Office with the Engineering runner enabled.' });
    const mode = url.searchParams.get('mode');
    if (mode !== 'verify' && mode !== 'codex') return json(400, { error: 'Choose verification or Codex proposal.' });
    const item = portfolio.list().find(candidate => candidate.id === engineeringMatch[1] && candidate.department === 'engineering');
    if (!item) return json(404, { error: 'Engineering work item not found.' });
    if (engineering.busy) return json(409, { error: 'An Engineering run is already in progress.' });
    try { return json(200, await engineering.run(item, mode)); }
    catch { return json(500, { error: 'The Engineering run could not be recorded.' }); }
  }
  const patchMatch = /^\/api\/engineering\/runs\/([a-f0-9-]{36})\/patch$/.exec(url.pathname);
  if (req.method === 'GET' && patchMatch) {
    const patch = await engineering?.patch(patchMatch[1]);
    if (!patch) return json(404, { error: 'No patch is available for this run.' });
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store',
      'Content-Disposition': 'attachment; filename="browser-qa-proposal.patch"', 'X-Content-Type-Options': 'nosniff' });
    return res.end(patch);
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
