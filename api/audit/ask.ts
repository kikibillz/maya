import type { IncomingMessage, ServerResponse } from 'node:http';
import { mapGeminiError, runAnalystQuestion } from '../_auditEngine';

interface VercelIncomingMessage extends IncomingMessage {
  body?: Record<string, unknown>;
}

async function readJsonBody(
  req: VercelIncomingMessage
): Promise<Record<string, unknown>> {
  if (req.body && typeof req.body === 'object') {
    return req.body;
  }
  const chunks: Buffer[] = [];
  let totalBytes = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    totalBytes += buf.length;
    if (totalBytes > 4_000_000) {
      throw new Error('PAYLOAD_TOO_LARGE');
    }
    chunks.push(buf);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {};
  return JSON.parse(raw) as Record<string, unknown>;
}

export default async function handler(
  req: VercelIncomingMessage,
  res: ServerResponse
) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'POST') {
    res.statusCode = 405;
    res.end(JSON.stringify({ error: 'Method not allowed.' }));
    return;
  }

  try {
    const body = await readJsonBody(req);
    const { question, summaryContext } = body ?? {};
    if (typeof question !== 'string' || !question.trim()) {
      res.statusCode = 400;
      res.end(JSON.stringify({ error: 'Question cannot be empty.' }));
      return;
    }

    const result = await runAnalystQuestion({
      question,
      summaryContext,
    });

    res.statusCode = 200;
    res.end(JSON.stringify(result));
  } catch (err) {
    if (err instanceof Error && err.message === 'CONTEXT_TOO_LARGE') {
      res.statusCode = 413;
      res.end(
        JSON.stringify({
          error:
            'Summary context is too large for a single inquiry. Filter by year and retry.',
        })
      );
      return;
    }
    if (err instanceof Error && err.message === 'PAYLOAD_TOO_LARGE') {
      res.statusCode = 413;
      res.end(
        JSON.stringify({
          error: 'Summary context is too large for this request.',
        })
      );
      return;
    }
    const mapped = mapGeminiError(err);
    res.statusCode = mapped.status;
    res.end(JSON.stringify({ error: mapped.message }));
  }
}
