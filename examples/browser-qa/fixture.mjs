import { createServer } from 'node:http';

const routes = {
  '/': ['Northstar Orders', 'Dashboard', 'Monitor sample orders and account activity.'],
  '/orders': ['Orders', 'Orders', 'Three archived orders are available for review.'],
  '/help': ['Help', 'Help center', 'Find answers about this synthetic demo.'],
};

export async function startFixture({ defect = false } = {}) {
  const server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    if (url.pathname === '/favicon.ico') return res.writeHead(204).end();
    const route = routes[url.pathname];
    if (!route) return res.writeHead(404, { 'Content-Type': 'text/html' }).end('<!doctype html><title>Not found</title><h1>Not found</h1>');
    const [title, heading, text] = route;
    const breakOrder = defect && url.pathname === '/orders';
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(`<!doctype html><html lang="en"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title>
      <style>body{margin:auto;max-width:960px;padding:24px;font:16px system-ui;color:#17243a;background:#f1f5fb}nav{display:flex;gap:16px;flex-wrap:wrap}main{margin-top:24px;padding:20px;border:1px solid #d9e2f0;border-radius:14px;background:white}h1{margin:0}</style>
      </head><body><nav aria-label="Main"><a href="/">Dashboard</a><a href="/orders">Orders</a><a href="/help">Help</a>
      ${defect ? '<a href="/missing">Missing page</a>' : ''}</nav><main>
      ${breakOrder ? '<p style="width:1200px">Oversized order grid</p>' : '<h1>' + heading + '</h1>'}
      <p>${text}</p></main>${breakOrder ? '<script>throw new Error("Synthetic browser exception");</script>' : ''}</body></html>`);
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  return {
    url: 'http://127.0.0.1:' + address.port,
    close: () => new Promise((resolve, reject) => {
      server.close(error => error ? reject(error) : resolve());
      server.closeAllConnections();
    }),
  };
}
