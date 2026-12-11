import crypto from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';

export default function handler(req: IncomingMessage, res: ServerResponse) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'POST') {
    res.statusCode = 405;
    res.end(JSON.stringify({ error: 'Method not allowed.' }));
    return;
  }

  const origin = req.headers.origin;
  const expectedHost =
    (typeof req.headers['x-forwarded-host'] === 'string'
      ? req.headers['x-forwarded-host'].split(',')[0].trim()
      : undefined) || req.headers.host;
  const customHeader = req.headers['x-requested-with'];

  if (origin && expectedHost) {
    try {
      const originHost = new URL(origin).host;
      if (originHost !== expectedHost && customHeader !== 'MeridianAudit') {
        res.statusCode = 403;
        res.end(JSON.stringify({ error: 'Forbidden request origin.' }));
        return;
      }
    } catch {
      res.statusCode = 403;
      res.end(JSON.stringify({ error: 'Invalid request origin.' }));
      return;
    }
  } else if (customHeader !== 'MeridianAudit') {
    res.statusCode = 403;
    res.end(JSON.stringify({ error: 'Missing required request header.' }));
    return;
  }

  const rawCookieHeader = req.headers.cookie ?? '';
  const cookies: Record<string, string> = {};
  for (const pair of rawCookieHeader.split(';')) {
    const eqIdx = pair.indexOf('=');
    if (eqIdx === -1) continue;
    const name = pair.slice(0, eqIdx).trim();
    const val = pair.slice(eqIdx + 1).trim();
    if (name && val) {
      try {
        cookies[name] = decodeURIComponent(val);
      } catch {
        cookies[name] = val;
      }
    }
  }

  const existingVid = cookies.meridian_vid;
  const existingSid = cookies.meridian_sid;
  const vidValid =
    typeof existingVid === 'string' &&
    /^v_[a-zA-Z0-9_-]{16,48}$/.test(existingVid);
  const sidValid =
    typeof existingSid === 'string' &&
    /^s_[a-zA-Z0-9_-]{16,48}$/.test(existingSid);

  const visitorId = vidValid
    ? existingVid
    : `v_${crypto.randomUUID().replace(/-/g, '')}`;
  const sessionId = sidValid
    ? existingSid
    : `s_${crypto.randomUUID().replace(/-/g, '')}`;

  const isHttps =
    req.headers['x-forwarded-proto'] === 'https' ||
    Boolean((req.socket as { encrypted?: boolean } | undefined)?.encrypted);
  const cookieFlags = isHttps
    ? 'Path=/; HttpOnly; Secure; SameSite=None; Partitioned'
    : 'Path=/; HttpOnly; SameSite=Lax';

  res.setHeader('Set-Cookie', [
    `meridian_vid=${encodeURIComponent(visitorId)}; Max-Age=31536000; ${cookieFlags}`,
    `meridian_sid=${encodeURIComponent(sessionId)}; Max-Age=1800; ${cookieFlags}`,
  ]);

  res.statusCode = 200;
  res.end(
    JSON.stringify({
      visitorId,
      sessionId,
      isNewVisitor: !vidValid,
      isNewSession: !sidValid,
      cookieMode: 'httpOnly',
    })
  );
}
