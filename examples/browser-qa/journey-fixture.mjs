import { createServer } from 'node:http';

const encodeHtml = s => s.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);

export async function startJourneyFixture({ discardSaves = false } = {}) {
  const saved = [];
  const server = createServer(async (req, res) => {
    if (req.method === 'POST' && req.url === '/api/notes') {
      try {
        let input = '';
        for await (const value of req) {
          input += value;
          if (input.length > 2048) { res.writeHead(413).end(); return; }
        }
        const { title } = JSON.parse(input);
        if (typeof title !== 'string' || !title.trim() || title.length > 100) {
          res.writeHead(400).end(); return;
        }
        if (!discardSaves) saved.push(title);
        res.writeHead(201, { 'Content-Type': 'application/json' }).end('{"accepted":true}');
      } catch { res.writeHead(400).end(); }
      return;
    }
    if (req.url === '/favicon.ico') return res.writeHead(204).end();
    if (req.method !== 'GET' || req.url !== '/') return res.writeHead(404).end();
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(`<!doctype html><html lang="en"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width,initial-scale=1"><title>Project Notes fixture</title>
      <style>body{margin:auto;max-width:680px;padding:32px;font:16px system-ui;background:#f2f5fa;color:#18243b}main{padding:24px;background:white;border:1px solid #dde4ef;border-radius:12px}label{display:block}input,button{font:inherit;padding:8px;margin:6px 0}input{width:min(95%,26rem)}button{background:#254caa;color:white;border:0;border-radius:6px}li{margin:.35rem 0}</style>
      </head><body><main>
      <h1>Project Notes</h1>
      <form><label for="note">Note title</label><input id="note" name="title" required maxlength="100"><br>
      <button type="submit">Save note</button></form>
      <p role="status" id="feedback"></p>
      <h2>Saved notes</h2><ul>${saved.map(title => '<li>' + encodeHtml(title) + '</li>').join('')}</ul>
      </main><script>
      const form=document.querySelector('form');
      form.addEventListener('submit', async event => {
        event.preventDefault();
        const feedback=document.getElementById('feedback');
        try {
          const title=String(new FormData(form).get('title'));
          const reply=await fetch('/api/notes',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({title})});
          feedback.textContent=reply.ok?'Note saved':'Save rejected';
          if(reply.ok) form.reset();
        } catch { feedback.textContent='Save rejected'; }
      });
      </script></body></html>`);
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  return {
    url: 'http://127.0.0.1:' + server.address().port,
    savedCount: () => saved.length,
    close: () => new Promise((resolve, reject) => {
      server.close(error => error ? reject(error) : resolve());
      server.closeAllConnections();
    }),
  };
}
