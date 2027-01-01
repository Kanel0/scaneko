import 'dotenv/config';
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import { pool } from './db.js';
import authRoutes from './routes/auth.js';
import operatorRoutes from './routes/operators.js';
import withdrawalRoutes from './routes/withdrawals.js';
import favoriteRoutes from './routes/favorites.js';
import notificationRoutes from './routes/notifications.js';
import webhookRoutes from './routes/webhooks.js';
import adminRoutes from './routes/admin.js';
import { notFoundHandler, errorHandler } from './middleware/error.js';

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

const corsOrigins = (process.env.CORS_ORIGINS || '*').split(',').map((o) => o.trim()).filter(Boolean);
app.use(helmet({ crossOriginResourcePolicy: false }));
app.use(cors({
  origin: corsOrigins.includes('*') ? true : corsOrigins,
  allowedHeaders: ['Content-Type', 'Authorization', 'Idempotency-Key', 'X-Device-Id', 'X-Signature'],
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
}));

app.use(express.json({
  limit: '1mb',
  verify: (req, _res, buf) => { req.rawBody = buf; },
}));

const rateLimitDisabled = () => process.env.RATE_LIMIT_DISABLED === 'true';
const globalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: Number(process.env.RATE_LIMIT_MAX || 600),
  standardHeaders: true,
  legacyHeaders: false,
  skip: rateLimitDisabled,
  message: { error: { code: 'RATE_LIMITED', message: 'Trop de requêtes, réessayez plus tard' } },
});
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: Number(process.env.AUTH_RATE_LIMIT_MAX || 60),
  standardHeaders: true,
  legacyHeaders: false,
  skip: rateLimitDisabled,
  message: { error: { code: 'RATE_LIMITED', message: 'Trop de tentatives, réessayez plus tard' } },
});

app.use('/api', globalLimiter);

app.get('/health', async (_req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ status: 'ok', service: 'scanmoney-api', time: new Date().toISOString() });
  } catch {
    res.status(503).json({ status: 'degraded', service: 'scanmoney-api' });
  }
});

app.use('/api/auth', authLimiter, authRoutes);
app.use('/api/operators', operatorRoutes);
app.use('/api/withdrawals', withdrawalRoutes);
app.use('/api/favorites', favoriteRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/webhooks', webhookRoutes);
app.use('/api/admin', adminRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

export default app;
