import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { config } from './config.js';
import { initSchema } from './db/database.js';
import { seedIfEmpty } from './db/seed.js';
import { errorHandler } from './middleware/errorHandler.js';
import authRoutes from './routes/auth.js';
import eventsRoutes from './routes/events.js';
import ordersRoutes from './routes/orders.js';
import ticketsRoutes from './routes/tickets.js';
import scanRoutes from './routes/scan.js';
import dashboardRoutes from './routes/dashboard.js';
import adminRoutes from './routes/admin.js';
import paymentsRoutes from './routes/payments.js';
import notificationsRoutes from './routes/notifications.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const isServerless = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);

export async function createApp({ skipSeed = false, deferInitOnError = false } = {}) {
  let dbReady = false;
  let dbInitPromise = null;

  async function ensureDatabaseReady() {
    if (dbReady) return;
    if (!dbInitPromise) {
      dbInitPromise = (async () => {
        await initSchema();
        if (!skipSeed) {
          await seedIfEmpty();
        }
        dbReady = true;
      })().catch((err) => {
        dbInitPromise = null;
        throw err;
      });
    }
    return dbInitPromise;
  }

  if (!deferInitOnError) {
    await ensureDatabaseReady();
  } else {
    void ensureDatabaseReady().catch((err) => {
      console.warn(
        `[FestivaX] Démarrage sans connexion DB immédiate (${err.message}). Nouvel essai automatique dès la prochaine requête API.`
      );
    });
  }

  const app = express();
  app.set('trust proxy', 1);
  app.use(helmet({ contentSecurityPolicy: false, crossOriginResourcePolicy: false }));
  app.use(cors({ origin: config.clientOrigin }));
  app.use(
    express.json({
      limit: '20mb',
      verify: (req, _res, buf) => {
        req.rawBody = buf.toString('utf8');
      },
    })
  );

  const uploadsDir = path.resolve(__dirname, '..', 'uploads');
  if (!isServerless) {
    fs.mkdirSync(uploadsDir, { recursive: true });
  }
  if (fs.existsSync(uploadsDir)) {
    app.use('/uploads', express.static(uploadsDir));
  }

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'festivax-api',
      database: dbReady ? 'postgresql' : 'postgresql_pending',
      timestamp: new Date().toISOString(),
    });
  });

  app.use('/api', async (_req, _res, next) => {
    try {
      await ensureDatabaseReady();
      next();
    } catch (err) {
      next(err);
    }
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/events', eventsRoutes);
  app.use('/api/orders', ordersRoutes);
  app.use('/api/tickets', ticketsRoutes);
  app.use('/api/scan', scanRoutes);
  app.use('/api/dashboard', dashboardRoutes);
  app.use('/api/admin', adminRoutes);
  app.use('/api/payments', paymentsRoutes);
  app.use('/api/notifications', notificationsRoutes);

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Route API introuvable.' });
  });

  // Servir le build frontend en production Node classique (hors Vercel CDN) avec compression gzip & cache
  const clientDist = path.resolve(__dirname, '..', '..', 'client', 'dist');
  if (!isServerless && fs.existsSync(clientDist)) {
    const gzipCache = new Map();
    const mimeByExt = {
      '.js': 'application/javascript; charset=utf-8',
      '.mjs': 'application/javascript; charset=utf-8',
      '.css': 'text/css; charset=utf-8',
      '.html': 'text/html; charset=utf-8',
      '.svg': 'image/svg+xml',
      '.json': 'application/json; charset=utf-8',
    };

    app.use((req, res, next) => {
      if (req.method !== 'GET' || req.path.startsWith('/api') || req.path.startsWith('/uploads')) {
        return next();
      }
      const ext = path.extname(req.path).toLowerCase();
      if (!mimeByExt[ext] || !String(req.headers['accept-encoding'] || '').includes('gzip')) {
        return next();
      }
      const relPath = req.path.replace(/^\/+/, '');
      const fullPath = path.resolve(clientDist, relPath);
      if (!fullPath.startsWith(clientDist + path.sep) || !fs.existsSync(fullPath)) {
        return next();
      }
      try {
        const stat = fs.statSync(fullPath);
        if (!stat.isFile()) return next();
        const cacheKey = `${fullPath}:${stat.mtimeMs}`;
        let gz = gzipCache.get(cacheKey);
        if (!gz) {
          gz = zlib.gzipSync(fs.readFileSync(fullPath), { level: 6 });
          gzipCache.set(cacheKey, gz);
        }
        res.setHeader('Content-Type', mimeByExt[ext]);
        res.setHeader('Content-Encoding', 'gzip');
        res.setHeader('Vary', 'Accept-Encoding');
        if (req.path.startsWith('/assets/chunk-')) {
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        } else {
          res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
        }
        return res.send(gz);
      } catch {
        return next();
      }
    });

    app.use(
      express.static(clientDist, {
        maxAge: '1d',
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('index.html')) {
            res.setHeader('Cache-Control', 'no-cache');
          }
        },
      })
    );
    app.get(/^(?!\/api).*/, (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(clientDist, 'index.html'));
    });
  }

  app.use(errorHandler);
  return app;
}

let cachedAppPromise = null;

async function getServerlessApp() {
  if (!cachedAppPromise) {
    cachedAppPromise = createApp({ skipSeed: true }).catch((err) => {
      cachedAppPromise = null;
      throw err;
    });
  }
  return cachedAppPromise;
}

export default async function handler(req, res) {
  try {
    const app = await getServerlessApp();
    return app(req, res);
  } catch (err) {
    console.error('[FestivaX Serverless Init Error]', err);
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ error: 'Erreur de démarrage du serveur API.' }));
  }
}

const isDirectRun =
  !isServerless &&
  process.argv[1] &&
  path.resolve(process.argv[1]) === __filename;

if (isDirectRun) {
  const app = await createApp({ deferInitOnError: true });
  const server = app.listen(config.port, config.host, (err) => {
    if (err) {
      console.error(
        `Impossible de démarrer Guinée-Event API sur http://${config.host}:${config.port} (${err.code || err.message})`
      );
      process.exit(1);
    }
    console.log(`Guinée-Event API prête sur http://localhost:${config.port} (PostgreSQL)`);
  });
  server.on('error', (err) => {
    console.error(
      `Erreur serveur Guinée-Event sur http://${config.host}:${config.port} (${err.code || err.message})`
    );
    process.exit(1);
  });
}
