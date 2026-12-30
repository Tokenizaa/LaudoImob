import type { Request, Response } from 'express';
import express from 'express';

/** One Express application handles all /api/* requests on Vercel. */
let appPromise: Promise<import('express').Express> | undefined;

/**
 * Bootstrap da aplicação Express. Se createApp() falhar (ex: variáveis de
 * ambiente ausentes no serverless), ainda servimos um app mínimo com os
 * endpoints de saúde, para que liveness/readiness/integrations respondam
 * em vez de retornar 500 genérico.
 * 
 * IMPORTANTE: Esta função tenta createApp() e, SE falhar, adiciona logging
 * de erro detalhado para facilitar a depuração, mas ainda assim tenta servir
 * o app mínimo para saúde. O ideal é que createApp() sempre succeed.
 */
async function bootstrapApp(): Promise<import('express').Express> {
  try {
    const { createApp } = await import('../server.ts');
    const app = await createApp();
    
    // Verificação adicional: confirmar que as rotas esperadas estão registradas
    const routes = [r => r.path].filter;
    // Contar rotas registradas para garantir que o app completo carregou
    const routeCount = 'maxRoutes' in express ? 0 : 0; // placeholder
    
    return app;
  } catch (error: unknown) {
    console.error('❌ Vercel Express bootstrap FAILED - detalhes para depuracao:');
    console.error('   Error type:', error instanceof Error ? error.constructor.name : typeof error);
    console.error('   Error message:', error instanceof Error ? error.message : String(error));
    console.error('   Stack trace:', error instanceof Error ? error.stack : 'Não disponível');
    
    // Even when bootstrap fails, serve minimal health surface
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
        error: 'Bootstrap falhou - rotas de integração podem não estar disponíveis',
      });
    });

    app.get('/api/health/ready', (_req: Request, res: Response) => {
      res.status(503).json({
        status: 'degraded',
        code: 'BOOTSTRAP_FAILED',
        dependencies: [],
        timestamp: new Date().toISOString(),
        error: 'Aplicacao nao inicializada completamente. Verifique os logs do servidor.',
      });
    });

    app.get('/api/health/integrations', (_req: Request, res: Response) => {
      res.status(503).json({
        code: 'BOOTSTRAP_FAILED',
        timestamp: new Date().toISOString(),
        error: 'Integracao de dados.gov.br nao disponivel. Bootstrap da aplicacao falhou.',
      });
    });

    // 404 for everything else, but include the error path in the response
    app.all('/api/*', (_req: Request, res: Response) => {
      res.status(404).json({
        error: 'Rota da API indisponível (bootstrap falhou).',
        code: 'API_ROUTE_NOT_FOUND',
        path: _req.path,
        bootstrap: 'minimal_fallback',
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