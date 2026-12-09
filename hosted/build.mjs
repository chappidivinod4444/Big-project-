import { readFile, writeFile } from 'node:fs/promises';
import { build } from 'vite';

await build({ configFile: false, build: { outDir: 'dist/cloudflare/client', emptyOutDir: true } });
const path = 'dist/cloudflare/client/index.html';
const html = await readFile(path, 'utf8');
if (!html.includes('<html lang="en">')) throw new Error('Expected dashboard document');
const mode = process.env.AGENT_OFFICE_HOSTED_LINK === '1' ? 'private-link' : 'private';
await writeFile(path, html.replace('<html lang="en">', '<html lang="en" data-workspace="' + mode + '">'));
const schema = (await readFile('hosted/migrations/0001_workspace.sql', 'utf8')).split(';')
  .map(sql => sql.trim()).filter(Boolean).map(sql => sql.replace(/^CREATE (TABLE|INDEX) /, 'CREATE $1 IF NOT EXISTS '));
await build({ configFile: false, define: { PRIVATE_LINK_SCHEMA: JSON.stringify(schema) }, ssr: { noExternal: true }, build: {
  ssr: 'hosted/worker.ts', outDir: 'dist/cloudflare/worker', emptyOutDir: true,
  target: 'es2024', rolldownOptions: { output: { entryFileNames: 'index.js' } },
} });
