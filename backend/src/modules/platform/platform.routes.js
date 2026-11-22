import { Router } from 'express';
import bcryptjs from 'bcryptjs';
import { z } from 'zod';
import { query, withTransaction } from '../../shared/db.js';
import { requirePlatformAdmin } from '../../middleware/auth.js';
import { ValidationError, ConflictError } from '../../shared/errors.js';
import { logAudit } from '../../middleware/audit.js';

const router = Router();

// Protect all platform routes with Platform Admin privilege
router.use(requirePlatformAdmin);

// GET /api/platform/overview
router.get('/overview', async (req, res, next) => {
  try {
    const { rows: dlRows } = await query(`SELECT COUNT(*) as count FROM dealerships`);
    const { rows: wsRows } = await query(`SELECT COUNT(*) as count FROM workshops`);
    const { rows: userRows } = await query(`SELECT COUNT(*) as count FROM users WHERE is_active = true`);
    const { rows: woRows } = await query(`SELECT COUNT(*) as count FROM work_orders WHERE status NOT IN ('delivered', 'cancelled')`);

    res.json({
      totalDealerships: parseInt(dlRows[0]?.count || 0, 10),
      totalWorkshops: parseInt(wsRows[0]?.count || 0, 10),
      totalActiveUsers: parseInt(userRows[0]?.count || 0, 10),
      totalActiveWorkOrders: parseInt(woRows[0]?.count || 0, 10),
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/platform/tenants
router.get('/tenants', async (req, res, next) => {
  try {
    const { rows: dealerships } = await query(`
      SELECT 
        d.id, d.name, d.code, d.city, d.address, d.phone, d.email, d.ntn, d.strn, d.created_at,
        COUNT(DISTINCT w.id) as workshop_count,
        COUNT(DISTINCT m.user_id) as user_count
      FROM dealerships d
      LEFT JOIN workshops w ON w.dealership_id = d.id
      LEFT JOIN workshop_memberships m ON m.workshop_id = w.id
      GROUP BY d.id
      ORDER BY d.created_at ASC
    `);

    const { rows: workshops } = await query(`
      SELECT id, dealership_id, name, city, phone, email, is_active
      FROM workshops
      ORDER BY name ASC
    `);

    const tenants = dealerships.map((dl) => ({
      ...dl,
      workshops: workshops.filter((w) => w.dealership_id === dl.id),
    }));

    res.json({ total: tenants.length, items: tenants });
  } catch (err) {
    next(err);
  }
});

const onboardTenantSchema = z.object({
  dealershipName: z.string().min(3),
  dealershipCode: z.string().min(2).max(20).toUpperCase(),
  city: z.string().min(2),
  address: z.string().optional().default(''),
  phone: z.string().optional().default(''),
  email: z.string().email(),
  directorName: z.string().min(2),
  directorEmail: z.string().email(),
  directorPassword: z.string().min(8),
});

// POST /api/platform/tenants - Onboard new tenant business
router.post('/tenants', async (req, res, next) => {
  try {
    const parsed = onboardTenantSchema.safeParse(req.body);
    if (!parsed.success) {
      console.error('[ONBOARD VALIDATION FAIL]:', parsed.error);
      const msg = parsed.error?.issues?.[0]?.message || parsed.error?.message || 'Invalid tenant onboarding data';
      throw new ValidationError(msg);
    }
    const data = parsed.data;

    // Check code uniqueness
    const { rows: existingCode } = await query(
      `SELECT id FROM dealerships WHERE code = $1`,
      [data.dealershipCode]
    );
    if (existingCode.length > 0) {
      throw new ConflictError(`Dealership code '${data.dealershipCode}' is already registered.`);
    }

    const result = await withTransaction(async (client) => {
      // 1. Create Dealership
      const { rows: dlRows } = await client.query(
        `INSERT INTO dealerships (name, code, city, address, phone, email)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING id, name, code, city`,
        [data.dealershipName, data.dealershipCode, data.city, data.address, data.phone, data.email]
      );
      const dealership = dlRows[0];

      // 2. Create Default Workshop
      const { rows: wsRows } = await client.query(
        `INSERT INTO workshops (dealership_id, name, address, city, phone, email)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING id, name`,
        [dealership.id, `${dealership.name} Main Workshop`, data.address, data.city, data.phone, data.email]
      );
      const workshop = wsRows[0];

      // 3. Create Standard Departments
      const standardDepts = [
        { code: 'DEP-SLS', name: 'Vehicle Sales' },
        { code: 'DEP-MEC', name: 'Mechanical Workshop' },
        { code: 'DEP-BNP', name: 'Body & Paint' },
        { code: 'DEP-PRT', name: 'Spare Parts' },
        { code: 'DEP-ACC', name: 'Accounts & Finance' },
      ];
      for (const d of standardDepts) {
        await client.query(
          `INSERT INTO departments (dealership_id, code, name)
           VALUES ($1, $2, $3)`,
          [dealership.id, d.code, d.name]
        );
      }

      // 4. Create Standard 7 Roles with Permissions
      const standardRoles = [
        {
          code: 'director',
          name: 'Managing Director',
          dept: 'DEP-ACC',
          desc: 'Full operational and executive authority across all dealership modules.',
          perms: [
            ['work_orders', true, true, true, true, true, true, true],
            ['bookings', true, true, true, true, true, true, true],
            ['invoices', true, true, true, true, true, true, true],
            ['payments', true, true, true, true, true, true, true],
            ['inventory', true, true, true, true, true, true, true],
            ['suppliers', true, true, true, true, true, true, true],
            ['customers', true, true, true, true, true, true, true],
            ['vehicles', true, true, true, true, true, true, true],
            ['documents', true, true, true, true, true, true, true],
            ['approvals', true, true, true, true, true, true, true],
            ['expenses', true, true, true, true, true, true, true],
            ['reports', true, true, true, true, true, true, true],
            ['organization', true, true, true, true, true, true, true],
          ],
        },
        {
          code: 'service_advisor',
          name: 'Service Advisor',
          dept: 'DEP-MEC',
          desc: 'Front desk reception, customer bookings, job estimates, and work orders.',
          perms: [
            ['work_orders', true, true, true, false, true, false, false],
            ['bookings', true, true, true, false, true, false, false],
            ['customers', true, true, true, false, true, false, false],
            ['vehicles', true, true, true, false, true, false, false],
            ['invoices', true, true, false, false, false, false, false],
            ['inventory', true, false, false, false, false, false, false],
            ['approvals', true, true, false, false, false, false, false],
          ],
        },
        {
          code: 'technician',
          name: 'Technician',
          dept: 'DEP-MEC',
          desc: 'Mechanical bay diagnostics, checklist completion, and labor recording.',
          perms: [
            ['work_orders', true, false, true, false, false, false, false],
            ['bookings', true, false, false, false, false, false, false],
            ['vehicles', true, false, false, false, false, false, false],
            ['inventory', true, false, false, false, false, false, false],
          ],
        },
        {
          code: 'storekeeper',
          name: 'Parts Storekeeper',
          dept: 'DEP-PRT',
          desc: 'Warehouse parts catalog, parts issuance, and stock adjustments.',
          perms: [
            ['inventory', true, true, true, false, true, false, false],
            ['parts', true, true, true, false, true, false, false],
            ['suppliers', true, true, true, false, false, false, false],
            ['work_orders', true, false, false, false, false, false, false],
          ],
        },
        {
          code: 'cashier',
          name: 'Cashier',
          dept: 'DEP-ACC',
          desc: 'Customer payment collection, receipt issuance, and cashier settlement.',
          perms: [
            ['invoices', true, false, false, false, true, false, false],
            ['payments', true, true, false, false, true, false, false],
            ['customers', true, false, false, false, false, false, false],
            ['cashier', true, true, true, false, true, false, false],
          ],
        },
        {
          code: 'accounts_manager',
          name: 'Accounts Manager',
          dept: 'DEP-ACC',
          desc: 'General ledger, invoice approvals, financial reports, and expenses.',
          perms: [
            ['invoices', true, true, true, true, true, true, false],
            ['payments', true, true, true, true, true, true, false],
            ['expenses', true, true, true, true, true, false, false],
            ['approvals', true, false, false, true, false, false, false],
            ['reports', true, false, false, false, true, false, false],
            ['customers', true, false, false, false, true, false, false],
          ],
        },
        {
          code: 'salesperson',
          name: 'Salesperson',
          dept: 'DEP-SLS',
          desc: 'Vehicle sales leads, customer inquiries, and KYC document uploads.',
          perms: [
            ['customers', true, true, true, false, false, false, false],
            ['documents', true, true, false, false, false, false, false],
            ['vehicles', true, true, false, false, false, false, false],
            ['work_orders', true, false, false, false, false, false, false],
          ],
        },
      ];

      let directorRoleId = null;
      for (const r of standardRoles) {
        const { rows: roleRows } = await client.query(
          `INSERT INTO roles (dealership_id, code, name, department_code, description)
           VALUES ($1, $2, $3, $4, $5)
           RETURNING id`,
          [dealership.id, r.code, r.name, r.dept, r.desc]
        );
        const roleId = roleRows[0].id;
        if (r.code === 'director') {
          directorRoleId = roleId;
        }

        for (const p of r.perms) {
          await client.query(
            `INSERT INTO role_permissions (
              role_id, resource, can_view, can_create, can_edit,
              can_approve, can_export, can_reverse, can_delete
             ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
            [roleId, p[0], p[1], p[2], p[3], p[4], p[5], p[6], p[7]]
          );
        }
      }

      await client.query('SELECT provision_cashier_workshop($1)', [workshop.id]);

      // 5. Seed Document Sequences for current fiscal year
      const seqTypes = ['job_card', 'sales_booking', 'money_receipt', 'sales_invoice', 'purchase_order', 'gate_pass'];
      for (const st of seqTypes) {
        await client.query(
          `INSERT INTO document_sequences (dealership_id, department_code, document_type, fiscal_year, last_number, prefix)
           VALUES ($1, 'DEP-MEC', $2, 2026, 0, $3)
           ON CONFLICT DO NOTHING`,
          [dealership.id, st, `${dealership.code}-MEC`]
        );
      }

      // 6. Create Director User and Membership
      const hash = bcryptjs.hashSync(data.directorPassword, 10);
      let directorUserId;
      const { rows: existingUser } = await client.query(
        `SELECT id FROM users WHERE email = $1`,
        [data.directorEmail]
      );
      if (existingUser.length > 0) {
        directorUserId = existingUser[0].id;
      } else {
        const { rows: newUser } = await client.query(
          `INSERT INTO users (full_name, email, password_hash, is_active)
           VALUES ($1, $2, $3, true)
           RETURNING id`,
          [data.directorName, data.directorEmail, hash]
        );
        directorUserId = newUser[0].id;
      }

      await client.query(
        `INSERT INTO workshop_memberships (workshop_id, user_id, role, role_id, department_code, is_active)
         VALUES ($1, $2, 'owner', $3, 'DEP-ACC', true)
         ON CONFLICT (workshop_id, user_id) DO UPDATE SET role_id = $3, is_active = true`,
        [workshop.id, directorUserId, directorRoleId]
      );

      return {
        dealership,
        workshop,
        director: {
          id: directorUserId,
          email: data.directorEmail,
          fullName: data.directorName,
          role: 'director',
        },
      };
    });

    res.status(201).json({
      success: true,
      message: `Tenant '${result.dealership.name}' (${result.dealership.code}) onboarded successfully.`,
      tenant: result.dealership,
      workshop: result.workshop,
      director: result.director,
    });
  } catch (err) {
    console.error('[PLATFORM ONBOARD ERROR]:', err);
    next(err);
  }
});

// GET /api/platform/audit-trail - Global cross-tenant audit log
router.get('/audit-trail', async (req, res, next) => {
  try {
    const { limit = 50, offset = 0 } = req.query;
    const { rows } = await query(`
      SELECT 
        a.id, a.action, a.entity_type, a.entity_id, a.department_code,
        a.before_state, a.after_state as details, a.metadata, a.created_at,
        u.full_name as actor_name, u.email as actor_email,
        d.name as dealership_name, d.code as dealership_code,
        w.name as workshop_name
      FROM audit_log a
      LEFT JOIN users u ON u.id = a.user_id
      LEFT JOIN workshops w ON w.id = a.workshop_id
      LEFT JOIN dealerships d ON d.id = w.dealership_id OR d.id = a.dealership_id
      ORDER BY a.created_at DESC
      LIMIT $1 OFFSET $2
    `, [Math.min(parseInt(limit, 10) || 50, 100), parseInt(offset, 10) || 0]);

    res.json({ total: rows.length, items: rows });
  } catch (err) {
    next(err);
  }
});

export default router;
