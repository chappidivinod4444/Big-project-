import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose';

export interface AccessConfig {
  PUBLIC_ORIGIN?: string;
  ACCESS_ISSUER?: string;
  ACCESS_AUDIENCE?: string;
  OWNER_EMAIL?: string;
}

const keySets = new Map<string, JWTVerifyGetKey>();
function getKeySet(issuer: string): JWTVerifyGetKey {
  let keys = keySets.get(issuer);
  if (!keys) {
    keys = createRemoteJWKSet(new URL('/cdn-cgi/access/certs', issuer));
    keySets.set(issuer, keys);
  }
  return keys;
}

export async function ownerFor(request: Request, env: AccessConfig, localKeys?: JWTVerifyGetKey): Promise<string | null> {
  const issuer = env.ACCESS_ISSUER;
  const audience = env.ACCESS_AUDIENCE;
  const email = env.OWNER_EMAIL?.trim().toLowerCase();
  const publicOrigin = env.PUBLIC_ORIGIN ? URL.parse(env.PUBLIC_ORIGIN) : null;
  if (!issuer || !/^https:\/\/[a-z0-9][a-z0-9-]*\.cloudflareaccess\.com$/.test(issuer) ||
      !audience || !email || !publicOrigin || publicOrigin.protocol !== 'https:' ||
      env.PUBLIC_ORIGIN !== publicOrigin.origin || new URL(request.url).origin !== publicOrigin.origin) {
    return null;
  }
  const token = request.headers.get('Cf-Access-Jwt-Assertion');
  if (!token || token.length > 16384) return null;
  try {
    const { payload } = await jwtVerify(token, localKeys ?? getKeySet(issuer), {
      issuer, audience, algorithms: ['RS256'], requiredClaims: ['exp', 'iat', 'sub', 'email'],
    });
    if (typeof payload.email !== 'string' || payload.email.toLowerCase() !== email || !payload.sub) return null;
    return payload.sub;
  } catch {
    return null;
  }
}
