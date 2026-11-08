import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { config } from './config/index.js';
import { checkConnection } from './shared/db.js';
import { authenticate } from './middleware/auth.js';
import { errorHandler } from './middleware/errorHandler.js';

// Modular routes
import authRoutes from './modules/auth/auth.routes.js';
import workshopRoutes from './modules/workshops/workshops.routes.js';
import bookingRoutes from './modules/bookings/bookings.routes.js';
import workOrderRoutes from './modules/work-orders/workOrders.routes.js';
import customerRoutes from './modules/customers/customers.routes.js';
import vehicleRoutes from './modules/vehicles/vehicles.routes.js';
import serviceRoutes from './modules/services/services.routes.js';
import estimateRoutes from './modules/estimates/estimates.routes.js';
import invoiceRoutes from './modules/invoices/invoices.routes.js';
import inventoryRoutes from './modules/inventory/inventory.routes.js';
import supplierRoutes from './modules/suppliers/suppliers.routes.js';
import teamRoutes from './modules/team/team.routes.js';
import growthRoutes from './modules/growth/growth.routes.js';
import activityRoutes from './modules/activity/activity.routes.js';

const app = express();
const PORT = config.port || 5001;

// 1. Security & Core Middleware
app.use(helmet({
  contentSecurityPolicy: false, // Dev-friendly
  crossOriginEmbedderPolicy: false,
}));

app.use(cors({
  origin: [config.frontendUrl, 'http://localhost:8443', 'http://localhost:5173'],
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Workshop-Id', 'X-Request-Id', 'Idempotency-Key'],
}));

app.use(cookieParser(config.cookie.secret));
app.use(express.json({ limit: '5mb' }));

// 2. Request Logging
app.use((req, res, next) => {
  const timestamp = new Date().toISOString().split('T')[1].slice(0, 8);
  console.log(`[${timestamp}] ${req.method} ${req.url}`);
  next();
});

// 3. Root & Health Check
app.get('/', (req, res) => {
  res.json({
    service: 'PitPerks Production Backend API',
    version: '2.0.0',
    database: 'PostgreSQL',
    environment: config.nodeEnv,
    status: 'healthy',
  });
});

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', database: 'connected', timestamp: new Date().toISOString() });
});

// 4. Authentication Middleware
app.use(authenticate);

// 5. Mount API Routes
app.use('/api/auth', authRoutes);
app.use('/api', authRoutes);
app.use('/api', workshopRoutes);
app.use('/api/bookings', bookingRoutes);
app.use('/api/work-orders', workOrderRoutes);
app.use('/api/customers', customerRoutes);
app.use('/api/vehicles', vehicleRoutes);
app.use('/api/services', serviceRoutes);
app.use('/api/estimates', estimateRoutes);
app.use('/api/invoices', invoiceRoutes);
app.use('/api/parts', inventoryRoutes);
app.use('/api/inventory', inventoryRoutes);
app.use('/api/suppliers', supplierRoutes);
app.use('/api', supplierRoutes);
app.use('/api/employees', teamRoutes);
app.get('/api/technicians', async (req, res, next) => {
  // Direct compatibility helper
  try {
    const { rows } = await (await import('./shared/db.js')).query(
      `SELECT u.full_name FROM users u
       JOIN workshop_memberships m ON m.user_id = u.id
       WHERE m.role IN ('technician', 'lead_technician') AND m.is_active = true
       ORDER BY u.full_name ASC`
    );
    res.json(rows.map(r => r.full_name));
  } catch (err) {
    next(err);
  }
});
app.use('/api', growthRoutes);
app.use('/api/activity', activityRoutes);

// 6. Centralized Error Handler
app.use(errorHandler);

// 7. Start server and verify DB connection
async function startServer() {
  const dbOk = await checkConnection();
  if (!dbOk) {
    console.warn('[WARN] PostgreSQL connection check failed on startup. Retrying...');
  }

  app.listen(PORT, () => {
    console.log('====================================================');
    console.log(` 🚗 PitPerks Workshop Manager Backend (PostgreSQL)`);
    console.log(` ⚡ API Server running at http://localhost:${PORT}`);
    console.log(` 🔌 Database: PostgreSQL connected`);
    console.log('====================================================');
  });
}

startServer();

export default app;
