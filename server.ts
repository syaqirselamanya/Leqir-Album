import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { aiRouter } from './server/aiRoutes';
import { commerceRouter, paymentsRouter } from './server/commerceRoutes';
import { adminRouter } from './server/adminRoutes';
import { ownerRouter } from './server/ownerRoutes';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;
  const isProd = process.env.NODE_ENV === 'production';

  app.set('trust proxy', 1);

  // Strict JSON size cap (12 MB accommodates up to 16 opt-in 512px JPEG thumbnails for Gemini Vision)
  app.use('/api/ai', express.json({ limit: '12mb' }));
  app.use('/api/ai', aiRouter);

  // Commercial SaaS, Payments (currently ON HOLD by default), Admin, and Owner Control Center APIs
  app.use('/api/commerce', express.json({ limit: '2mb' }));
  app.use('/api/commerce', commerceRouter);

  app.use('/api/payments', express.json({ limit: '1mb' }));
  app.use('/api/payments', express.urlencoded({ extended: false, limit: '1mb' }));
  app.use('/api/payments', paymentsRouter);

  app.use('/api/admin', express.json({ limit: '2mb' }));
  app.use('/api/admin', adminRouter);

  app.use('/api/owner', express.json({ limit: '2mb' }));
  app.use('/api/owner', ownerRouter);

  // Health check endpoint
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'leqir-album' });
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`LEQIR ALBUM server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start LEQIR ALBUM server:', err);
  process.exit(1);
});
