import 'dotenv/config';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  issueVisitorCookies,
  mapGeminiError,
  runAnalystQuestion,
  runStatementAudit,
} from './api/_auditEngine.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

function getClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  return req.ip || req.socket.remoteAddress || 'unknown';
}

function createIpRateLimiter(options: {
  windowMs: number;
  maxRequests: number;
  label: string;
}) {
  const buckets = new Map<string, number[]>();

  const cleanup = setInterval(() => {
    const cutoff = Date.now() - options.windowMs;
    for (const [ip, timestamps] of buckets.entries()) {
      const fresh = timestamps.filter((t) => t > cutoff);
      if (fresh.length === 0) buckets.delete(ip);
      else buckets.set(ip, fresh);
    }
  }, 5 * 60 * 1000);
  cleanup.unref();

  return (req: Request, res: Response, next: NextFunction) => {
    const ip = getClientIp(req);
    const now = Date.now();
    const cutoff = now - options.windowMs;
    const recent = (buckets.get(ip) ?? []).filter((t) => t > cutoff);

    if (recent.length >= options.maxRequests) {
      const oldest = recent[0] ?? now;
      const retryAfterSec = Math.max(
        1,
        Math.ceil((oldest + options.windowMs - now) / 1000)
      );
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({
        error: `Too many ${options.label} requests from this device. Please wait ${retryAfterSec}s and try again.`,
      });
      return;
    }

    recent.push(now);
    buckets.set(ip, recent);
    next();
  };
}

async function createServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Safe security headers compatible with iframe embedding and external Google Fonts
  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader(
      'Permissions-Policy',
      'camera=(), microphone=(), geolocation=()'
    );
    next();
  });

  app.use(express.json({ limit: '25mb' }));

  const statementRateLimiter = createIpRateLimiter({
    windowMs: 10 * 60 * 1000,
    maxRequests: 25,
    label: 'statement audit',
  });

  const askRateLimiter = createIpRateLimiter({
    windowMs: 10 * 60 * 1000,
    maxRequests: 45,
    label: 'analyst inquiry',
  });

  const visitorCookieLimiter = createIpRateLimiter({
    windowMs: 10 * 60 * 1000,
    maxRequests: 120,
    label: 'visitor session',
  });

  app.get('/api/health', (_req: Request, res: Response) => {
    const aiConfigured = Boolean(
      process.env.GEMINI_API_KEY &&
        process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'
    );
    res.json({
      ok: true,
      mode: process.env.NODE_ENV === 'production' ? 'production' : 'development',
      aiConfigured,
      statelessMultiUser: true,
    });
  });

  app.post(
    '/api/track/visitor-cookie',
    visitorCookieLimiter,
    (req: Request, res: Response) => {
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
            res.status(403).json({ error: 'Forbidden request origin.' });
            return;
          }
        } catch {
          res.status(403).json({ error: 'Invalid request origin.' });
          return;
        }
      } else if (customHeader !== 'MeridianAudit') {
        res.status(403).json({ error: 'Missing required request header.' });
        return;
      }

      const isHttps =
        req.secure || req.headers['x-forwarded-proto'] === 'https';
      const issued = issueVisitorCookies({
        cookieHeader: req.headers.cookie,
        isHttps,
      });

      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Set-Cookie', issued.setCookieHeaders);
      res.json(issued.payload);
    }
  );

  app.post(
    '/api/audit/statement',
    statementRateLimiter,
    async (req: Request, res: Response) => {
      try {
        const { fileName, mimeType, base64Data, sourceType } = req.body ?? {};
        if (
          typeof fileName !== 'string' ||
          !fileName.trim() ||
          typeof base64Data !== 'string' ||
          !base64Data.trim()
        ) {
          res
            .status(400)
            .json({ error: 'Valid fileName and base64Data are required.' });
          return;
        }

        const allowedTypes = ['application/pdf', 'text/csv', 'text/plain'];
        const safeMime =
          typeof mimeType === 'string' && allowedTypes.includes(mimeType)
            ? mimeType
            : 'application/pdf';

        if (base64Data.length > 28_000_000) {
          res.status(413).json({
            error: 'Statement file is too large. Maximum supported size is 20 MB.',
          });
          return;
        }

        const result = await runStatementAudit({
          fileName: fileName.trim().slice(0, 180),
          mimeType: safeMime,
          base64Data,
          sourceType:
            sourceType === 'gmail_attachment' ? 'gmail_attachment' : 'pdf_upload',
        });

        res.json(result);
      } catch (err) {
        const mapped = mapGeminiError(err);
        res.status(mapped.status).json({ error: mapped.message });
      }
    }
  );

  app.post('/api/audit/ask', askRateLimiter, async (req: Request, res: Response) => {
    try {
      const { question, summaryContext } = req.body ?? {};
      if (typeof question !== 'string' || !question.trim()) {
        res.status(400).json({ error: 'Question cannot be empty.' });
        return;
      }

      const result = await runAnalystQuestion({
        question,
        summaryContext,
      });

      res.json(result);
    } catch (err) {
      if (err instanceof Error && err.message === 'CONTEXT_TOO_LARGE') {
        res.status(413).json({
          error:
            'Summary context is too large for a single inquiry. Filter by year and retry.',
        });
        return;
      }
      const mapped = mapGeminiError(err);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  // Never fall through to SPA HTML on unknown /api/* routes
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Ensure JSON parse errors or oversized uploads on /api/* always return JSON
  app.use(
    (
      err: unknown,
      req: Request,
      res: Response,
      next: NextFunction
    ): void => {
      if (!err) {
        next();
        return;
      }
      const errObj = err as { type?: string; status?: number; message?: string };
      if (req.path.startsWith('/api')) {
        if (errObj.type === 'entity.too.large' || errObj.status === 413) {
          res.status(413).json({
            error:
              'Request payload is too large. Keep statements under 20 MB per upload.',
          });
          return;
        }
        if (errObj.type === 'entity.parse.failed' || errObj.status === 400) {
          res.status(400).json({ error: 'Invalid JSON request payload.' });
          return;
        }
        res.status(errObj.status && errObj.status >= 400 ? errObj.status : 500).json({
          error: errObj.message || 'Unexpected server error.',
        });
        return;
      }
      next(err);
    }
  );

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    const indexHtmlPath = path.resolve(distDir, 'index.html');
    app.use(
      '/assets',
      express.static(path.resolve(distDir, 'assets'), {
        maxAge: '7d',
        immutable: true,
      })
    );
    app.use(
      express.static(distDir, {
        index: false,
      })
    );
    app.get('*', (_req: Request, res: Response) => {
      if (!fs.existsSync(indexHtmlPath)) {
        res
          .status(503)
          .send('Application bundle is not built yet. Run npm run build first.');
        return;
      }
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(indexHtmlPath);
    });
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`Meridian Audit server listening on port ${PORT}`);
  });

  const gracefulShutdown = (signal: string) => {
    console.log(`Received ${signal}, shutting down Meridian Audit server...`);
    server.close(() => {
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };

  process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
  process.on('SIGINT', () => gracefulShutdown('SIGINT'));
}

createServer().catch((err) => {
  console.error('Failed to start Meridian Audit server:', err);
  process.exit(1);
});
