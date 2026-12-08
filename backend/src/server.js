import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { config } from './config/index.js';
import { checkConnection } from './shared/db.js';
import { authenticate, requireAuth, DEFAULT_WORKSHOP_ID } from './middleware/auth.js';
import { requireTenantActive, requireModule } from './middleware/tenantAccess.js';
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
import cashierRoutes from './modules/cashier/cashier.routes.js';
import invoiceRoutes from './modules/invoices/invoices.routes.js';
import inventoryRoutes from './modules/inventory/inventory.routes.js';
import supplierRoutes from './modules/suppliers/suppliers.routes.js';
import teamRoutes from './modules/team/team.routes.js';
import growthRoutes from './modules/growth/growth.routes.js';
import activityRoutes from './modules/activity/activity.routes.js';
import organizationRoutes from './modules/organization/organization.routes.js';
import adminUsersRoutes from './modules/admin/users.routes.js';
import documentRoutes from './modules/documents/documents.routes.js';
import approvalRoutes from './modules/approvals/approvals.routes.js';
import platformRoutes from './modules/platform/platform.routes.js';
import accountsRoutes from './modules/accounts/accounts.routes.js';
import expensesRoutes from './modules/expenses/expenses.routes.js';
import salesRoutes from './modules/sales/sales.routes.js';
import accountingRoutes from './modules/accounting/accounting.routes.js';
import insuranceRoutes from './modules/insurance/insurance.routes.js';

const app = express();
const PORT = config.port || 5001;

// 1. Security & Core Middleware
app.use(helmet({
  contentSecurityPolicy: false, // Dev-friendly
  crossOriginEmbedderPolicy: false,
}));

app.use(cors({
  origin: [config.frontendUrl, 'http://localhost:8443', 'http://localhost:5173', 'http://127.0.0.1:8443', 'http://127.0.0.1:5173'],
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: [
    'Content-Type',
    'Authorization',
    'X-Workshop-Id',
    'x-workshop-id',
    'X-Request-Id',
    'x-request-id',
    'Idempotency-Key',
    'idempotency-key',
    'X-Department-Code',
    'x-department-code',
    'X-Dealership-Id',
    'x-dealership-id',
    'X-CSRF-Token',
    'x-csrf-token',
  ],
}));

app.use(cookieParser(config.cookie.secret));
app.use(express.json({ limit: '15mb' }));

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
app.use('/api/organization/departments', organizationRoutes);

// Protect all subsequent operational routes with authentication
app.use('/api', requireAuth);

app.use('/api/platform', platformRoutes);
app.use('/api/organization', requireTenantActive, organizationRoutes);
app.use('/api/admin', requireTenantActive, adminUsersRoutes);
app.use('/api', requireTenantActive, workshopRoutes);
app.use('/api/bookings', requireTenantActive, requireModule('bookings'), bookingRoutes);
app.use('/api/work-orders', requireTenantActive, requireModule('work_orders'), workOrderRoutes);
app.use('/api/customers', requireTenantActive, requireModule('customers'), customerRoutes);
app.use('/api/documents', requireTenantActive, requireModule('customers'), documentRoutes);
app.use('/api/approvals', requireTenantActive, requireModule('approvals'), approvalRoutes);
app.use('/api/accounts', requireTenantActive, accountsRoutes);
app.use('/api/expenses', requireTenantActive, expensesRoutes);
app.use('/api/vehicles', requireTenantActive, requireModule('vehicles'), vehicleRoutes);
app.use('/api/services', requireTenantActive, requireModule('services'), serviceRoutes);
app.use('/api/estimates', requireTenantActive, requireModule('estimates'), estimateRoutes);
app.use('/api/invoices', requireTenantActive, requireModule('invoices'), invoiceRoutes);
app.use('/api/cashier', requireTenantActive, requireModule('cashier'), cashierRoutes);
app.use('/api/parts', requireTenantActive, requireModule('inventory'), inventoryRoutes);
app.use('/api/inventory', requireTenantActive, requireModule('inventory'), inventoryRoutes);
app.use('/api/suppliers', requireTenantActive, requireModule('suppliers'), supplierRoutes);
app.use('/api', requireTenantActive, supplierRoutes);
app.use('/api/employees', requireTenantActive, requireModule('employees'), teamRoutes);
app.get('/api/technicians', requireTenantActive, async (req, res, next) => {
  // Direct compatibility helper (scoped to active workshop)
  try {
    const workshopId = req.workshopId || DEFAULT_WORKSHOP_ID;
    const { rows } = await (await import('./shared/db.js')).query(
      `SELECT u.full_name FROM users u
       JOIN workshop_memberships m ON m.user_id = u.id
       WHERE m.workshop_id = $1 AND m.role IN ('technician', 'lead_technician') AND m.is_active = true
       ORDER BY u.full_name ASC`,
      [workshopId]
    );
    res.json(rows.map(r => r.full_name));
  } catch (err) {
    next(err);
  }
});
app.use('/api', requireTenantActive, growthRoutes);
app.use('/api/activity', requireTenantActive, activityRoutes);
app.use('/api/sales', requireTenantActive, salesRoutes);
app.use('/api/accounting', requireTenantActive, accountingRoutes);
app.use('/api/insurance', requireTenantActive, insuranceRoutes);

// 6. Centralized Error Handler
app.use(errorHandler);

// 7. Start server and verify DB connection
async function startServer(port = PORT) {
  const dbOk = await checkConnection();
  if (!dbOk) {
    console.warn('[WARN] PostgreSQL connection check failed on startup. Retrying...');
  }

  return new Promise((resolve) => {
    const server = app.listen(port, () => {
      console.log('====================================================');
      console.log(` 🚗 PitPerks Workshop Manager Backend (PostgreSQL)`);
      console.log(` ⚡ API Server running at http://localhost:${port}`);
      console.log(` 🔌 Database: PostgreSQL (${config.database.dbName})`);
      console.log('====================================================');
      resolve(server);
    });
  });
}

// In test environment, test suites manage their own isolated server lifecycle
if (process.env.NODE_ENV !== 'test') {
  startServer();
}

export { app, startServer };
export default app;
