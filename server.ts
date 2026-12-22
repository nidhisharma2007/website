import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { APP_CONFIG } from './server/config.js';
import { apiRouter } from './server/routes/api.js';
import { resolveActiveAiConfig } from './server/services/settingsService.js';

async function startServer() {
  const app = express();
  app.set('trust proxy', true);
  app.use(express.json({ limit: '5mb' }));
  app.use(express.urlencoded({ extended: true, limit: '5mb' }));

  // Health endpoint (never exposes secrets or private config)
  app.get('/api/health', async (_req, res) => {
    try {
      const cfg = await resolveActiveAiConfig();
      res.json({
        status: 'ok',
        service: 'BriefReady',
        aiConfigured: Boolean(cfg.apiKey),
        aiProviderName: cfg.providerName,
        aiSource: cfg.source,
      });
    } catch {
      res.json({ status: 'ok', service: 'BriefReady', aiConfigured: false });
    }
  });

  app.use('/api', apiRouter);

  if (APP_CONFIG.nodeEnv !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(APP_CONFIG.port, '0.0.0.0', () => {
    console.log(`BriefReady server listening on http://localhost:${APP_CONFIG.port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start BriefReady server:', err instanceof Error ? err.message : err);
  process.exit(1);
});
