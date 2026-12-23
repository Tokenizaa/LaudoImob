import type { Request, Response } from 'express';
import express from 'express';

/** One Express application handles all /api/* requests on Vercel. */
let appPromise: Promise<import('express').Express> | undefined;

/**
 * Bootstrap da aplicação Express. Se createApp() falhar (ex: variáveis de
 * ambiente ausentes no serverless), ainda servimos um app mínimo com os
 * endpoints de saúde, para que liveness/readiness/integrations respondam
 * em vez de retornar 500 genérico.
 */
async function bootstrapApp(): Promise<import('express').Express> {
  try {
    const { createApp } = await import('../server.ts');
    return await createApp();
  } catch (error: unknown) {
    console.error('Vercel Express application bootstrap failed:', error);
    const app = express();
    app.disable('x-powered-by');
    app.use(express.json({ limit: '2mb' }));

    // Minimal health surface available even when full bootstrap fails.
    app.get('/api/health', (_req: Request, res: Response) => {
      res.json({
        status: 'ok',
        service: 'basetecnica',
        runtime: process.env.VERCEL === '1' ? 'vercel_serverless' : 'node_express',
        timestamp: new Date().toISOString(),
        bootstrap: 'minimal_fallback',
      });
    });
    app.get('/api/health/ready', (_req: Request, res: Response) => {
      res.status(503).json({
        status: 'degraded',
        code: 'BOOTSTRAP_FAILED',
        dependencies: [],
        timestamp: new Date().toISOString(),
      });
    });
    app.get('/api/health/integrations', (_req: Request, res: Response) => {
      res.status(503).json({
        code: 'BOOTSTRAP_FAILED',
        timestamp: new Date().toISOString(),
      });
    });
    // 404 for everything else
    app.all('/api/*', (_req: Request, res: Response) => {
      res.status(404).json({
        error: 'Rota da API indisponível (bootstrap falhou).',
        code: 'API_ROUTE_NOT_FOUND',
        path: _req.path,
      });
    });
    return app;
  }
}

export default async function handler(req: Request, res: Response): Promise<void> {
  try {
    if (!appPromise) {
      appPromise = bootstrapApp();
    }
    const app = await appPromise;
    app(req, res);
  } catch (error: unknown) {
    console.error('Vercel Express handler error:', error);
    if (!res.headersSent) {
      res.status(500).json({
        error: 'Falha ao processar a requisição.',
        code: 'HANDLER_ERROR',
      });
    }
  }
}
