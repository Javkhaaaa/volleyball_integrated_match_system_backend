import express from 'express';
import cors from 'cors';
import morgan from 'morgan';
import session from 'express-session';
import RedisStore from 'connect-redis';
import rateLimit from 'express-rate-limit';
import { env, isProd } from '../config/env';
import { redisClient } from '../config/redis';
import { errorHandler } from '../middlewares/error-handler';
import authRoutes from '../routes/auth';
import adminRoutes from '../routes/admin';
import tournamentsRoutes from '../routes/tournaments';
import teamsRoutes from '../routes/teams';
import playersRoutes from '../routes/players';
import matchesRoutes from '../routes/matches';
import announcementsRoutes from '../routes/announcements';
import sponsorsRoutes from '../routes/sponsors';
import siteSettingsRoutes from '../routes/site-settings';
import siteStatsRoutes from '../routes/site-stats';
import registrationsRoutes from '../routes/registrations';

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(morgan(isProd ? 'combined' : 'dev'));
  app.use(cors({ origin: env.clientOrigin, credentials: true }));
  app.use(express.json({ limit: '1mb' }));

  const store = new RedisStore({ client: redisClient, prefix: 'sess:' });

  app.use(session({
    store,
    name: 'volley.sid',
    secret: env.sessionSecret,
    resave: false,
    saveUninitialized: false,
    rolling: true,
    cookie: {
      httpOnly: true,
      sameSite: 'lax',
      secure: isProd,
      maxAge: 1000 * 60 * 60 * 8, // 8 hours
    },
  }));

  // Lightweight rate limiting for auth.
  const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 30 });
  app.use('/api/auth', authLimiter);

  // Routes
  app.get('/api/health', (req, res) => res.json({ ok: true }));
  app.use('/api/auth', authRoutes);
  app.use('/api/admin', adminRoutes);
  app.use('/api/tournaments', tournamentsRoutes);
  app.use('/api/teams', teamsRoutes);
  app.use('/api/players', playersRoutes);
  app.use('/api/matches', matchesRoutes);
  app.use('/api/announcements', announcementsRoutes);
  app.use('/api/sponsors', sponsorsRoutes);
  app.use('/api/site-settings', siteSettingsRoutes);
  app.use('/api/site-stats', siteStatsRoutes);
  app.use('/api/registrations', registrationsRoutes);

  app.use(errorHandler);
  return app;
}
