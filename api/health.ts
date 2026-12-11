import type { IncomingMessage, ServerResponse } from 'node:http';

interface VercelResponse extends ServerResponse {
  status(code: number): VercelResponse;
  json(data: unknown): void;
}

export default function handler(
  _req: IncomingMessage,
  res: VercelResponse
) {
  const aiConfigured = Boolean(
    process.env.GEMINI_API_KEY &&
      process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'
  );
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.statusCode = 200;
  res.end(
    JSON.stringify({
      ok: true,
      mode: process.env.NODE_ENV === 'production' ? 'production' : 'development',
      runtime: 'vercel-serverless',
      aiConfigured,
      statelessMultiUser: true,
    })
  );
}
