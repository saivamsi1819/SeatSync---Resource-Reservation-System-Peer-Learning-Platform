const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');

const config = require('./config/env');
const db = require('./config/db');
const { requestLogger } = require('./middleware/logger');
const { attachCsrfToken, requireCsrf } = require('./middleware/csrf');
const { rateLimit } = require('./middleware/rateLimit');
const { errorHandler, notFound } = require('./middleware/errorHandler');
const authRoutes = require('./modules/auth/auth.routes');
const resourceRoutes = require('./modules/resources/resource.routes');
const bookingRoutes = require('./modules/bookings/booking.routes');
const adminRoutes = require('./modules/admin/admin.routes');
const learningRoutes = require('./modules/learning/learning.routes');
const equipmentRoutes = require('./modules/equipment/equipment.routes');
const eventRoutes = require('./modules/events/event.routes');
const walletRoutes = require('./modules/wallet/wallet.routes');

function createApp() {
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use(helmet());
  const allowedOrigins = config.CORS_ORIGIN
    ? config.CORS_ORIGIN.split(',').map((s) => s.trim())
    : config.NODE_ENV === 'production'
      ? false
      : true;

  app.use(
    cors({
      origin: allowedOrigins,
      credentials: true,
    })
  );
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());
  app.use(requestLogger);
  app.use(attachCsrfToken);
  app.use(requireCsrf);

  app.get('/', (req, res) => {
    res.json({
      name: 'SeatSync API',
      status: 'running',
      version: '2.0.0-phase1',
      health: '/api/health',
    });
  });

  app.get('/api/health', async (req, res) => {
    const database = await db.testConnection();
    res.status(database.connected ? 200 : 503).json({
      success: database.connected,
      status: database.connected ? 'ok' : 'database_unavailable',
      database,
      timestamp: new Date().toISOString(),
    });
  });

  const apiLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 200,
    message: 'Too many requests across the platform. Please slow down.',
    errorCode: 'API_RATE_LIMIT_EXCEEDED',
  });

  app.use('/api', apiLimiter);

  app.use('/api/auth', authRoutes);
  app.use('/api/resources', resourceRoutes);
  app.use('/api/bookings', bookingRoutes);
  app.use('/api/admin', adminRoutes);
  app.use('/api/learning', learningRoutes);
  app.use('/api/equipment', equipmentRoutes);
  app.use('/api/events', eventRoutes);
  app.use('/api/wallet', walletRoutes);

  app.use(notFound);
  app.use(errorHandler);

  return app;
}

module.exports = { createApp };
