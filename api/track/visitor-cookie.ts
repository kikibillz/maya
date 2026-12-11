import type { IncomingMessage, ServerResponse } from 'node:http';
import { issueVisitorCookies } from '../_auditEngine';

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

  const isHttps =
    req.headers['x-forwarded-proto'] === 'https' ||
    Boolean((req.socket as { encrypted?: boolean } | undefined)?.encrypted);

  const issued = issueVisitorCookies({
    cookieHeader: req.headers.cookie,
    isHttps,
  });

  res.setHeader('Set-Cookie', issued.setCookieHeaders);
  res.statusCode = 200;
  res.end(JSON.stringify(issued.payload));
}
