import type { IncomingMessage } from 'node:http';

interface PrivateAccess {
  origin: string;
  host: string;
  login: string;
}

export function privateAccessFromEnv(env: NodeJS.ProcessEnv): PrivateAccess | undefined {
  const origin = env.AGENT_OFFICE_PRIVATE_ORIGIN;
  const login = env.AGENT_OFFICE_TAILSCALE_LOGIN;
  if (origin === undefined && login === undefined) return;
  const url = origin ? URL.parse(origin) : null;
  if (!url || url.protocol !== 'https:' || !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.){2,}ts\.net$/.test(url.hostname) ||
      origin !== url.origin) {
    throw new Error('Set AGENT_OFFICE_PRIVATE_ORIGIN to the exact HTTPS Tailscale Serve origin, with no trailing slash.');
  }
  if (!login || !/^[!-~]+$/.test(login) || login.includes(',')) {
    throw new Error('Set AGENT_OFFICE_TAILSCALE_LOGIN to one exact Tailscale sign-in identity.');
  }
  return { origin, host: url.host, login };
}

export function isPrivateRequest(config: PrivateAccess, req: IncomingMessage): boolean {
  // Tailscale Serve verifies the caller and replaces incoming identity/forwarded headers.
  // The backend is loopback-only: no other proxy or untrusted process may reach it.
  return req.socket.remoteAddress === '127.0.0.1' &&
    req.headers.host === config.host &&
    req.headers['x-forwarded-host'] === config.host &&
    req.headers['x-forwarded-proto'] === 'https' &&
    req.headers['tailscale-funnel-request'] === undefined &&
    req.headers['tailscale-user-login'] === config.login &&
    req.headersDistinct['tailscale-user-login']?.length === 1;
}
