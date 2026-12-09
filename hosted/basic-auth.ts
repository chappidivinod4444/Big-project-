import { matchesPrivateKey, linkEnabled, type LinkConfig } from './private-link.ts';

export interface BasicConfig {
  PUBLIC_ORIGIN?: string;
  APP_BASIC_USER?: string;
  APP_BASIC_HASH?: string;
}

export function basicEnabled(request: Request, env: BasicConfig): boolean {
  const user = env.APP_BASIC_USER;
  if (!user || !/^[\x21-\x39\x3b-\x7e]{1,128}$/.test(user)) return false;
  const config: LinkConfig = { PUBLIC_ORIGIN: env.PUBLIC_ORIGIN, APP_ACCESS_HASH: env.APP_BASIC_HASH };
  return linkEnabled(request, config);
}

export async function basicAuthorized(request: Request, env: BasicConfig): Promise<boolean> {
  if (!basicEnabled(request, env)) return false;
  const authorization = request.headers.get('Authorization');
  if (!authorization || authorization.length > 256) return false;
  const basic = /^Basic ([A-Za-z0-9+/]+={0,2})$/i.exec(authorization);
  if (!basic) return false;
  try {
    const pair = atob(basic[1]);
    const separator = pair.indexOf(':');
    if (separator < 1 || pair.slice(0, separator) !== env.APP_BASIC_USER) return false;
    return await matchesPrivateKey(pair.slice(separator + 1), env.APP_BASIC_HASH!);
  } catch {
    return false;
  }
}
