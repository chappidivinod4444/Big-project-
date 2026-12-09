const name = '__Host-agent-office';
const keyPattern = /^[A-Za-z0-9_-]{43}$/;
const digestPattern = /^[a-f0-9]{64}$/;

export interface LinkConfig {
  APP_ACCESS_HASH?: string;
  PUBLIC_ORIGIN?: string;
}

export function linkEnabled(request: Request, env: LinkConfig): boolean {
  const url = env.PUBLIC_ORIGIN && URL.parse(env.PUBLIC_ORIGIN);
  return Boolean(url && url.protocol === 'https:' && url.origin === env.PUBLIC_ORIGIN &&
    new URL(request.url).origin === url.origin && digestPattern.test(env.APP_ACCESS_HASH ?? ''));
}

export async function matchesPrivateKey(key: string, digest: string): Promise<boolean> {
  if (!keyPattern.test(key) || !digestPattern.test(digest)) return false;
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key)));
  let difference = 0;
  for (let i = 0; i < 32; i++) difference |= bytes[i] ^ parseInt(digest.slice(i * 2, i * 2 + 2), 16);
  return difference === 0;
}

export function sessionKey(request: Request): string {
  const matches = (request.headers.get('Cookie') ?? '').split(';').map(x => x.trim()).filter(x => x.startsWith(name + '='));
  return matches.length === 1 ? matches[0].slice(name.length + 1) : '';
}

export function sessionCookie(value: string, maxAge: number) {
  return name + '=' + value + '; Path=/; Max-Age=' + maxAge + '; HttpOnly; Secure; SameSite=Strict';
}

export const unlockPage = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>Agent Office | Private sign-in</title>
<link rel="stylesheet" href="/session/unlock.css">
<script type="module" src="/session/unlock.js"></script></head><body><main><p class="tag">AGENT OFFICE</p>
<h1>Private workspace</h1><p>Open the private sign-in link you were given, or paste its workspace key.</p>
<form method="post" action="/session/unlock"><label>Workspace key<input name="key" type="password" required autocomplete="current-password"></label>
<button type="submit">Unlock workspace</button></form><p id="status" role="status"></p></main></body></html>`;
export const unlockCSS = `:root{color-scheme:dark;font:16px/1.5 system-ui;background:#101923;color:#f1f5fa}
body{margin:0;min-height:100dvh;display:grid;place-items:center;padding:1rem;box-sizing:border-box}
main{width:min(28rem,100%);box-sizing:border-box;padding:clamp(1.25rem,5vw,2.5rem);border:1px solid #405469;border-radius:1rem;background:#192737}
.tag{color:#8be7cc;font-weight:700;letter-spacing:.12em;font-size:.78rem}
h1{margin:.3rem 0 0;line-height:1.18}p{color:#c3d1df}form,label{display:grid;gap:.6rem}
input,button{font:inherit;border-radius:.5rem;padding:.62rem .8rem;min-width:0}
input{background:#121e2a;color:inherit;border:1px solid #607287}button{font-weight:700;background:#8be7cc;color:#12231f;border:0;cursor:pointer}
button:focus-visible,input:focus-visible{outline:2px solid #8be7cc;outline-offset:3px}`;
export const unlockJS = `const form = document.querySelector('form');
const status = document.querySelector('#status');
const button = form.querySelector('button');
async function unlock(key) {
  button.disabled = true;
  status.textContent = 'Signing in…';
  try {
    const response = await fetch('/session/unlock', {method:'POST', headers:{'Content-Type':'text/plain'}, body:key.trim()});
    if (!response.ok) throw new Error('Invalid key');
    location.replace('/');
  } catch {
    status.textContent = 'Could not unlock. Check that the link is still active and try again.';
    button.disabled = false;
  }
}
form.addEventListener('submit', event => { event.preventDefault(); void unlock(new FormData(form).get('key')); });
const access = new URLSearchParams(location.hash.slice(1)).get('access');
if (access) {
  history.replaceState(null, '', '/');
  void unlock(access);
}
`;
