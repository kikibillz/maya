import type { IncomingMessage, ServerResponse } from 'node:http';
import { mapGeminiError, runStatementAudit } from '../_auditEngine';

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
    if (totalBytes > 25_000_000) {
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
    const { fileName, mimeType, base64Data, sourceType } = body ?? {};
    if (
      typeof fileName !== 'string' ||
      !fileName.trim() ||
      typeof base64Data !== 'string' ||
      !base64Data.trim()
    ) {
      res.statusCode = 400;
      res.end(
        JSON.stringify({ error: 'Valid fileName and base64Data are required.' })
      );
      return;
    }

    const allowedTypes = ['application/pdf', 'text/csv', 'text/plain'];
    const safeMime =
      typeof mimeType === 'string' && allowedTypes.includes(mimeType)
        ? mimeType
        : 'application/pdf';

    if (base64Data.length > 28_000_000) {
      res.statusCode = 413;
      res.end(
        JSON.stringify({
          error: 'Statement file is too large. Maximum supported size is 20 MB.',
        })
      );
      return;
    }

    const result = await runStatementAudit({
      fileName: fileName.trim().slice(0, 180),
      mimeType: safeMime,
      base64Data,
      sourceType:
        sourceType === 'gmail_attachment' ? 'gmail_attachment' : 'pdf_upload',
    });

    res.statusCode = 200;
    res.end(JSON.stringify(result));
  } catch (err) {
    if (err instanceof Error && err.message === 'PAYLOAD_TOO_LARGE') {
      res.statusCode = 413;
      res.end(
        JSON.stringify({
          error: 'Request payload is too large for upload.',
        })
      );
      return;
    }
    const mapped = mapGeminiError(err);
    res.statusCode = mapped.status;
    res.end(JSON.stringify({ error: mapped.message }));
  }
}
