/**
 * Idempotent Seed Script for Synthetic Demo Accounts across Two Businesses:
 * 1. AutoCare Workshop / PitPerks Flagship Dealership (Faisalabad/Lahore)
 * 2. Apex Premier Workshop / Apex Motors Dealership (Karachi)
 * 
 * Provides accounts for all 7 RBAC roles per business for multi-tenant & RBAC testing.
 */
import pg from 'pg';
import bcryptjs from 'bcryptjs';
import { config } from '../../../config/index.js';

export async function seedDemoAccounts(externalPool = null) {
  const pool = externalPool || new pg.Pool({ connectionString: config.database.url });
  const client = await pool.connect();

  try {
    await client.query('BEGIN');
    console.log('[demo-seed] Seeding multi-tenant demonstration accounts...');

    const demoPasswordHash = await bcryptjs.hash(config.demoUserPassword || 'DemoPassword123!', 10);

    // ==========================================
    // 1. TENANT 1: AutoCare / PitPerks Flagship
    // ==========================================
    const DEALERSHIP_1_ID = '00000000-0000-0000-0000-000000000001';
    const WORKSHOP_1_ID = '00000000-0000-0000-0000-000000000001';

    await client.query(`
      INSERT INTO dealerships (id, name, code, city, address, phone, email, is_active)
      VALUES ($1, 'PitPerks Flagship Dealership', 'PP-01', 'Lahore', '24 Main Boulevard, Gulberg III', '042 35761234', 'contact@autocare.example', true)
      ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, city = EXCLUDED.city;
    `, [DEALERSHIP_1_ID]);

    await client.query(`
      INSERT INTO workshops (id, dealership_id, name, address, city, phone, email, timezone, currency_code, operating_hours)
      VALUES ($1, $2, 'AutoCare Workshop', '24 Main Boulevard, Gulberg III', 'Lahore', '042 35761234', 'hello@autocare.example', 'Asia/Karachi', 'PKR', '09:00 - 18:00 (Mon - Sat)')
      ON CONFLICT (id) DO UPDATE SET dealership_id = EXCLUDED.dealership_id, name = EXCLUDED.name;
    `, [WORKSHOP_1_ID, DEALERSHIP_1_ID]);

    const deptCodes = [
      ['DEP-ACC', 'Accounts & Finance'],
      ['DEP-MEC', 'Mechanical Workshop'],
      ['DEP-BNP', 'Body & Paint'],
      ['DEP-PRT', 'Spare Parts'],
      ['DEP-SLS', 'Vehicle Sales'],
    ];

    for (const [code, name] of deptCodes) {
      await client.query(`
        INSERT INTO departments (dealership_id, name, code, is_active)
        VALUES ($1, $2, $3, true)
        ON CONFLICT (dealership_id, code) DO NOTHING;
      `, [DEALERSHIP_1_ID, name, code]);
    }

    // Role definitions for Tenant 1
    const rolesTenant1 = [
      ['00000000-0000-0000-0000-000000000101', 'Managing Director', 'director', 'DEP-ACC', 'Full administrative authority across all modules and departments'],
      ['00000000-0000-0000-0000-000000000102', 'Service Advisor', 'service_advisor', 'DEP-MEC', 'Mechanical service reception, job card creation, and customer estimates'],
      ['00000000-0000-0000-0000-000000000103', 'Technician', 'technician', 'DEP-MEC', 'Mechanical floor execution and task completion'],
      ['00000000-0000-0000-0000-000000000104', 'Parts Storekeeper', 'storekeeper', 'DEP-PRT', 'Inventory replenishment, issuing, and stock counts'],
      ['00000000-0000-0000-0000-000000000105', 'Cashier', 'cashier', 'DEP-ACC', 'Payment collection, receipt issuance, and cashier reconciliation'],
      ['00000000-0000-0000-0000-000000000106', 'Accounts Manager', 'accounts_manager', 'DEP-ACC', 'Financial approvals, ledger oversight, and tax invoicing'],
      ['00000000-0000-0000-0000-000000000107', 'Salesperson', 'salesperson', 'DEP-SLS', 'Vehicle sales orders, customer leads, and vehicle delivery'],
    ];

    for (const [rId, rName, rCode, rDept, rDesc] of rolesTenant1) {
      await client.query(`
        INSERT INTO roles (id, dealership_id, name, code, department_code, description, is_system)
        VALUES ($1, $2, $3, $4, $5, $6, true)
        ON CONFLICT (dealership_id, code) DO UPDATE SET name = EXCLUDED.name, department_code = EXCLUDED.department_code, description = EXCLUDED.description;
      `, [rId, DEALERSHIP_1_ID, rName, rCode, rDept, rDesc]);
    }

    // Role permissions for Tenant 1 roles
    // Director
    await client.query(`
      INSERT INTO role_permissions (role_id, resource, can_view, can_create, can_edit, can_approve, can_export, can_reverse, can_delete)
      SELECT '00000000-0000-0000-0000-000000000101', res, true, true, true, true, true, true, true
      FROM unnest(ARRAY['work_orders', 'bookings', 'customers', 'vehicles', 'invoices', 'payments', 'inventory', 'expenses', 'reports', 'organization', 'users', 'approvals', 'documents']) AS res
      ON CONFLICT (role_id, resource) DO NOTHING;
    `);

    // Service Advisor
    const saPerms1 = [
      ['work_orders', true, true, true, false, false, false, false],
      ['bookings', true, true, true, false, false, false, false],
      ['customers', true, true, true, false, false, false, false],
      ['vehicles', true, true, true, false, false, false, false],
      ['invoices', true, true, false, false, false, false, false],
      ['inventory', true, false, false, false, false, false, false],
      ['approvals', true, true, false, false, false, false, false],
    ];
    for (const [res, v, c, e, a, exp, rev, d] of saPerms1) {
      await client.query(`
        INSERT INTO role_permissions (role_id, resource, can_view, can_create, can_edit, can_approve, can_export, can_reverse, can_delete)
        VALUES ('00000000-0000-0000-0000-000000000102', $1, $2, $3, $4, $5, $6, $7, $8)
        ON CONFLICT (role_id, resource) DO UPDATE SET
          can_view = EXCLUDED.can_view,
          can_create = EXCLUDED.can_create,
          can_edit = EXCLUDED.can_edit,
          can_approve = EXCLUDED.can_approve,
          can_export = EXCLUDED.can_export,
          can_reverse = EXCLUDED.can_reverse,
          can_delete = EXCLUDED.can_delete;
      `, [res, v, c, e, a, exp, rev, d]);
    }

    // Technician
    const techPerms1 = [
      ['work_orders', true, false, true, false, false, false, false],
      ['bookings', true, false, false, false, false, false, false],
      ['vehicles', true, false, false, false, false, false, false],
      ['inventory', true, false, false, false, false, false, false],
    ];
    for (const [res, v, c, e, a, exp, rev, d] of techPerms1) {
      await client.query(`
        INSERT INTO role_permissions (role_id, resource, can_view, can_create, can_edit, can_approve, can_export, can_reverse, can_delete)
        VALUES ('00000000-0000-0000-0000-000000000103', $1, $2, $3, $4, $5, $6, $7, $8)
        ON CONFLICT (role_id, resource) DO NOTHING;
      `, [res, v, c, e, a, exp, rev, d]);
    }

    // Storekeeper
    const storePerms1 = [
      ['inventory', true, true, true, false, true, false, false],
      ['suppliers', true, true, true, false, false, false, false],
      ['parts', true, true, true, false, true, false, false],
      ['work_orders', true, false, false, false, false, false, false],
    ];
    for (const [res, v, c, e, a, exp, rev, d] of storePerms1) {
      await client.query(`
        INSERT INTO role_permissions (role_id, resource, can_view, can_create, can_edit, can_approve, can_export, can_reverse, can_delete)
        VALUES ('00000000-0000-0000-0000-000000000104', $1, $2, $3, $4, $5, $6, $7, $8)
        ON CONFLICT (role_id, resource) DO NOTHING;
      `, [res, v, c, e, a, exp, rev, d]);
    }

    // Cashier
    const cashierPerms1 = [
      ['invoices', true, false, false, false, false, false, false],
      ['payments', true, true, false, false, true, false, false],
      ['customers', true, false, false, false, false, false, false],
      ['cashier', true, true, true, false, true, false, false],
    ];
    for (const [res, v, c, e, a, exp, rev, d] of cashierPerms1) {
      await client.query(`
        INSERT INTO role_permissions (role_id, resource, can_view, can_create, can_edit, can_approve, can_export, can_reverse, can_delete)
        VALUES ('00000000-0000-0000-0000-000000000105', $1, $2, $3, $4, $5, $6, $7, $8)
        ON CONFLICT (role_id, resource) DO NOTHING;
      `, [res, v, c, e, a, exp, rev, d]);
    }

    // Accounts Manager
    const accMgrPerms1 = [
      ['invoices', true, true, true, true, true, true, false],
      ['payments', true, true, true, true, true, true, false],
      ['expenses', true, true, true, true, true, false, false],
      ['reports', true, false, false, false, true, false, false],
      ['approvals', true, false, false, true, false, false, false],
    ];
    for (const [res, v, c, e, a, exp, rev, d] of accMgrPerms1) {
      await client.query(`
        INSERT INTO role_permissions (role_id, resource, can_view, can_create, can_edit, can_approve, can_export, can_reverse, can_delete)
        VALUES ('00000000-0000-0000-0000-000000000106', $1, $2, $3, $4, $5, $6, $7, $8)
        ON CONFLICT (role_id, resource) DO NOTHING;
      `, [res, v, c, e, a, exp, rev, d]);
    }

    // Salesperson
    const salesPerms1 = [
      ['customers', true, true, true, false, false, false, false],
      ['vehicles', true, true, false, false, false, false, false],
      ['documents', true, true, false, false, false, false, false],
      ['work_orders', true, false, false, false, false, false, false],
    ];
    for (const [res, v, c, e, a, exp, rev, d] of salesPerms1) {
      await client.query(`
        INSERT INTO role_permissions (role_id, resource, can_view, can_create, can_edit, can_approve, can_export, can_reverse, can_delete)
        VALUES ('00000000-0000-0000-0000-000000000107', $1, $2, $3, $4, $5, $6, $7, $8)
        ON CONFLICT (role_id, resource) DO NOTHING;
      `, [res, v, c, e, a, exp, rev, d]);
    }

    // Seed Demo Users for Tenant 1
    const usersTenant1 = [
      ['00000000-0000-0000-0000-000000000010', 'hassan@autocare.example', 'Hassan Ahmed', 'owner', '00000000-0000-0000-0000-000000000101', 'DEP-ACC', '0300 1234560'],
      ['00000000-0000-0000-0000-000000000014', 'hamza@autocare.example', 'Hamza Malik', 'service_advisor', '00000000-0000-0000-0000-000000000102', 'DEP-MEC', '0300 1234561'],
      ['00000000-0000-0000-0000-000000000011', 'ali@autocare.example', 'Ali Raza', 'technician', '00000000-0000-0000-0000-000000000103', 'DEP-MEC', '0300 1234562'],
      ['00000000-0000-0000-0000-000000000015', 'bilal@autocare.example', 'Bilal Qureshi', 'storekeeper', '00000000-0000-0000-0000-000000000104', 'DEP-PRT', '0300 1234563'],
      ['00000000-0000-0000-0000-000000000016', 'zainab@autocare.example', 'Zainab Bibi', 'cashier', '00000000-0000-0000-0000-000000000105', 'DEP-ACC', '0300 1234564'],
      ['00000000-0000-0000-0000-000000000017', 'omair@autocare.example', 'Omair Farooq', 'accounts_manager', '00000000-0000-0000-0000-000000000106', 'DEP-ACC', '0300 1234565'],
      ['00000000-0000-0000-0000-000000000018', 'danish@autocare.example', 'Danish Sheikh', 'salesperson', '00000000-0000-0000-0000-000000000107', 'DEP-SLS', '0300 1234566'],
    ];

    for (const [uId, email, fullName, roleCode, roleId, deptCode, phone] of usersTenant1) {
      await client.query(`
        INSERT INTO users (id, email, password_hash, full_name, is_active, failed_login_attempts)
        VALUES ($1, $2, $3, $4, true, 0)
        ON CONFLICT (id) DO UPDATE SET email = EXCLUDED.email, password_hash = EXCLUDED.password_hash, full_name = EXCLUDED.full_name, is_active = true, failed_login_attempts = 0;
      `, [uId, email, demoPasswordHash, fullName]);

      const { rows: memRows } = await client.query(`
        INSERT INTO workshop_memberships (workshop_id, user_id, role, role_id, department_code, is_active, joined_at)
        VALUES ($1, $2, $3, $4, $5, true, NOW())
        ON CONFLICT (workshop_id, user_id) DO UPDATE 
        SET role = EXCLUDED.role, role_id = EXCLUDED.role_id, department_code = EXCLUDED.department_code, is_active = true
        RETURNING id;
      `, [WORKSHOP_1_ID, uId, roleCode, roleId, deptCode]);

      const membershipId = memRows[0].id;

      await client.query(`
        INSERT INTO employee_profiles (id, membership_id, workshop_id, user_id, phone, specialty, status)
        VALUES (gen_random_uuid(), $1, $2, $3, $4, 'AutoCare Specialist', 'active')
        ON CONFLICT (membership_id) DO UPDATE SET phone = EXCLUDED.phone, specialty = EXCLUDED.specialty;
      `, [membershipId, WORKSHOP_1_ID, uId, phone]);
    }

    // ==========================================
    // 2. TENANT 2: Apex Motors / Apex Premier (Karachi)
    // ==========================================
    const DEALERSHIP_2_ID = '00000000-0000-0000-0000-000000000002';
    const WORKSHOP_2_ID = '00000000-0000-0000-0000-000000000002';

    await client.query(`
      INSERT INTO dealerships (id, name, code, city, address, phone, email, is_active)
      VALUES ($1, 'Apex Motors Dealership', 'PP-02', 'Karachi', 'Block 4, Clifton Marine Drive', '021 35871234', 'contact@apexmotors.example', true)
      ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, city = EXCLUDED.city;
    `, [DEALERSHIP_2_ID]);

    await client.query(`
      INSERT INTO workshops (id, dealership_id, name, address, city, phone, email, timezone, currency_code, operating_hours)
      VALUES ($1, $2, 'Apex Premier Workshop', 'Block 4, Clifton Marine Drive', 'Karachi', '021 35871234', 'hello@apexmotors.example', 'Asia/Karachi', 'PKR', '09:00 - 18:00 (Mon - Sat)')
      ON CONFLICT (id) DO UPDATE SET dealership_id = EXCLUDED.dealership_id, name = EXCLUDED.name;
    `, [WORKSHOP_2_ID, DEALERSHIP_2_ID]);

    for (const [code, name] of deptCodes) {
      await client.query(`
        INSERT INTO departments (dealership_id, name, code, is_active)
        VALUES ($1, $2, $3, true)
        ON CONFLICT (dealership_id, code) DO NOTHING;
      `, [DEALERSHIP_2_ID, name, code]);
    }

    // Role definitions for Tenant 2 (Apex)
    const rolesTenant2 = [
      ['00000000-0000-0000-0000-000000000201', 'Managing Director', 'director', 'DEP-ACC', 'Full administrative authority across all modules and departments'],
      ['00000000-0000-0000-0000-000000000202', 'Service Advisor', 'service_advisor', 'DEP-MEC', 'Mechanical service reception, job card creation, and customer estimates'],
      ['00000000-0000-0000-0000-000000000203', 'Technician', 'technician', 'DEP-MEC', 'Mechanical floor execution and task completion'],
      ['00000000-0000-0000-0000-000000000204', 'Parts Storekeeper', 'storekeeper', 'DEP-PRT', 'Inventory replenishment, issuing, and stock counts'],
      ['00000000-0000-0000-0000-000000000205', 'Cashier', 'cashier', 'DEP-ACC', 'Payment collection, receipt issuance, and cashier reconciliation'],
      ['00000000-0000-0000-0000-000000000206', 'Accounts Manager', 'accounts_manager', 'DEP-ACC', 'Financial approvals, ledger oversight, and tax invoicing'],
      ['00000000-0000-0000-0000-000000000207', 'Salesperson', 'salesperson', 'DEP-SLS', 'Vehicle sales orders, customer leads, and vehicle delivery'],
    ];

    for (const [rId, rName, rCode, rDept, rDesc] of rolesTenant2) {
      await client.query(`
        INSERT INTO roles (id, dealership_id, name, code, department_code, description, is_system)
        VALUES ($1, $2, $3, $4, $5, $6, true)
        ON CONFLICT (dealership_id, code) DO UPDATE SET name = EXCLUDED.name, department_code = EXCLUDED.department_code, description = EXCLUDED.description;
      `, [rId, DEALERSHIP_2_ID, rName, rCode, rDept, rDesc]);
    }

    // Role permissions for Tenant 2 roles
    // Director
    await client.query(`
      INSERT INTO role_permissions (role_id, resource, can_view, can_create, can_edit, can_approve, can_export, can_reverse, can_delete)
      SELECT '00000000-0000-0000-0000-000000000201', res, true, true, true, true, true, true, true
      FROM unnest(ARRAY['work_orders', 'bookings', 'customers', 'vehicles', 'invoices', 'payments', 'inventory', 'expenses', 'reports', 'organization', 'users', 'approvals', 'documents']) AS res
      ON CONFLICT (role_id, resource) DO NOTHING;
    `);

    // Mirror permissions for other roles in Tenant 2
    for (const [res, v, c, e, a, exp, rev, d] of saPerms1) {
      await client.query(`
        INSERT INTO role_permissions (role_id, resource, can_view, can_create, can_edit, can_approve, can_export, can_reverse, can_delete)
        VALUES ('00000000-0000-0000-0000-000000000202', $1, $2, $3, $4, $5, $6, $7, $8)
        ON CONFLICT (role_id, resource) DO UPDATE SET
          can_view = EXCLUDED.can_view,
          can_create = EXCLUDED.can_create,
          can_edit = EXCLUDED.can_edit,
          can_approve = EXCLUDED.can_approve,
          can_export = EXCLUDED.can_export,
          can_reverse = EXCLUDED.can_reverse,
          can_delete = EXCLUDED.can_delete;
      `, [res, v, c, e, a, exp, rev, d]);
    }
    for (const [res, v, c, e, a, exp, rev, d] of techPerms1) {
      await client.query(`
        INSERT INTO role_permissions (role_id, resource, can_view, can_create, can_edit, can_approve, can_export, can_reverse, can_delete)
        VALUES ('00000000-0000-0000-0000-000000000203', $1, $2, $3, $4, $5, $6, $7, $8)
        ON CONFLICT (role_id, resource) DO NOTHING;
      `, [res, v, c, e, a, exp, rev, d]);
    }
    for (const [res, v, c, e, a, exp, rev, d] of storePerms1) {
      await client.query(`
        INSERT INTO role_permissions (role_id, resource, can_view, can_create, can_edit, can_approve, can_export, can_reverse, can_delete)
        VALUES ('00000000-0000-0000-0000-000000000204', $1, $2, $3, $4, $5, $6, $7, $8)
        ON CONFLICT (role_id, resource) DO NOTHING;
      `, [res, v, c, e, a, exp, rev, d]);
    }
    for (const [res, v, c, e, a, exp, rev, d] of cashierPerms1) {
      await client.query(`
        INSERT INTO role_permissions (role_id, resource, can_view, can_create, can_edit, can_approve, can_export, can_reverse, can_delete)
        VALUES ('00000000-0000-0000-0000-000000000205', $1, $2, $3, $4, $5, $6, $7, $8)
        ON CONFLICT (role_id, resource) DO NOTHING;
      `, [res, v, c, e, a, exp, rev, d]);
    }
    for (const [res, v, c, e, a, exp, rev, d] of accMgrPerms1) {
      await client.query(`
        INSERT INTO role_permissions (role_id, resource, can_view, can_create, can_edit, can_approve, can_export, can_reverse, can_delete)
        VALUES ('00000000-0000-0000-0000-000000000206', $1, $2, $3, $4, $5, $6, $7, $8)
        ON CONFLICT (role_id, resource) DO NOTHING;
      `, [res, v, c, e, a, exp, rev, d]);
    }
    for (const [res, v, c, e, a, exp, rev, d] of salesPerms1) {
      await client.query(`
        INSERT INTO role_permissions (role_id, resource, can_view, can_create, can_edit, can_approve, can_export, can_reverse, can_delete)
        VALUES ('00000000-0000-0000-0000-000000000207', $1, $2, $3, $4, $5, $6, $7, $8)
        ON CONFLICT (role_id, resource) DO NOTHING;
      `, [res, v, c, e, a, exp, rev, d]);
    }

    // Seed Demo Users for Tenant 2
    const usersTenant2 = [
      ['00000000-0000-0000-0000-000000000090', 'tariq@apexmotors.example', 'Tariq Mehmood', 'owner', '00000000-0000-0000-0000-000000000201', 'DEP-ACC', '0321 9900001'],
      ['00000000-0000-0000-0000-000000000091', 'farhan@apexmotors.example', 'Farhan Siddiqui', 'service_advisor', '00000000-0000-0000-0000-000000000202', 'DEP-MEC', '0321 9900002'],
      ['00000000-0000-0000-0000-000000000092', 'kamran@apexmotors.example', 'Kamran Khan', 'technician', '00000000-0000-0000-0000-000000000203', 'DEP-MEC', '0321 9900003'],
      ['00000000-0000-0000-0000-000000000093', 'saad@apexmotors.example', 'Saad Rehan', 'storekeeper', '00000000-0000-0000-0000-000000000204', 'DEP-PRT', '0321 9900004'],
      ['00000000-0000-0000-0000-000000000094', 'anita@apexmotors.example', 'Anita Bano', 'cashier', '00000000-0000-0000-0000-000000000205', 'DEP-ACC', '0321 9900005'],
      ['00000000-0000-0000-0000-000000000095', 'mustafa@apexmotors.example', 'Mustafa Kamal', 'accounts_manager', '00000000-0000-0000-0000-000000000206', 'DEP-ACC', '0321 9900006'],
      ['00000000-0000-0000-0000-000000000096', 'salman@apexmotors.example', 'Salman Rafi', 'salesperson', '00000000-0000-0000-0000-000000000207', 'DEP-SLS', '0321 9900007'],
    ];

    for (const [uId, email, fullName, roleCode, roleId, deptCode, phone] of usersTenant2) {
      await client.query(`
        INSERT INTO users (id, email, password_hash, full_name, is_active, failed_login_attempts)
        VALUES ($1, $2, $3, $4, true, 0)
        ON CONFLICT (id) DO UPDATE SET email = EXCLUDED.email, password_hash = EXCLUDED.password_hash, full_name = EXCLUDED.full_name, is_active = true, failed_login_attempts = 0;
      `, [uId, email, demoPasswordHash, fullName]);

      const { rows: memRows } = await client.query(`
        INSERT INTO workshop_memberships (workshop_id, user_id, role, role_id, department_code, is_active, joined_at)
        VALUES ($1, $2, $3, $4, $5, true, NOW())
        ON CONFLICT (workshop_id, user_id) DO UPDATE 
        SET role = EXCLUDED.role, role_id = EXCLUDED.role_id, department_code = EXCLUDED.department_code, is_active = true
        RETURNING id;
      `, [WORKSHOP_2_ID, uId, roleCode, roleId, deptCode]);

      const membershipId = memRows[0].id;

      await client.query(`
        INSERT INTO employee_profiles (id, membership_id, workshop_id, user_id, phone, specialty, status)
        VALUES (gen_random_uuid(), $1, $2, $3, $4, 'Apex Motors Specialist', 'active')
        ON CONFLICT (membership_id) DO UPDATE SET phone = EXCLUDED.phone, specialty = EXCLUDED.specialty;
      `, [membershipId, WORKSHOP_2_ID, uId, phone]);
    }

    // Sample data for Tenant 2 to demonstrate isolated records
    await client.query(`
      INSERT INTO customers (id, workshop_id, dealership_id, full_name, phone, email, notes, is_active)
      VALUES ('00000000-0000-0000-0000-000000000210', $1, $2, 'Nadeem Akhtar (Karachi VIP)', '0321 8899001', 'nadeem@apexexample.com', 'Apex Motors Premier Customer', true)
      ON CONFLICT (id) DO NOTHING;
    `, [WORKSHOP_2_ID, DEALERSHIP_2_ID]);

    await client.query(`
      INSERT INTO vehicles (id, workshop_id, make, model, year, registration, vin, current_mileage_km, is_active)
      VALUES ('00000000-0000-0000-0000-000000000220', $1, 'Toyota', 'Yaris ATIV', 2023, 'KHI-4921', 'AEXYARIS202399120', 14500, true)
      ON CONFLICT (id) DO NOTHING;
    `, [WORKSHOP_2_ID]);

    await client.query(`
      INSERT INTO parts (id, workshop_id, name, sku, qty_on_hand, qty_reserved, reorder_at, unit_cost, status)
      VALUES ('00000000-0000-0000-0000-000000000230', $1, 'Apex Synthetic Engine Oil 5W-40', 'OIL-APX-5W40', 15, 2, 5, 7200, 'active')
      ON CONFLICT (id) DO NOTHING;
    `, [WORKSHOP_2_ID]);

    await client.query(`
      INSERT INTO inventory_locations (id, dealership_id, workshop_id, code, name, type, description)
      VALUES
        ('00000000-0000-0000-0000-000000000311', $1, $2, 'LOC-MAIN', 'Apex Central Warehouse', 'main', 'Primary parts warehouse for Apex Motors Dealership'),
        ('00000000-0000-0000-0000-000000000312', $1, $2, 'LOC-MEC', 'Apex Workshop Dispensing Store', 'workshop', 'Service bay dispensing store for Apex Motors'),
        ('00000000-0000-0000-0000-000000000313', $1, $2, 'LOC-BNP', 'Apex Paint & Body Materials', 'bnp', 'Body and paint materials storage for Apex Motors')
      ON CONFLICT (dealership_id, code) DO NOTHING;
    `, [DEALERSHIP_2_ID, WORKSHOP_2_ID]);

    await client.query(`
      INSERT INTO document_sequences (dealership_id, department_code, document_type, fiscal_year, last_number, prefix)
      VALUES
        ($1, 'DEP-PRT', 'grn', 2026, 0, 'AP-GRN'),
        ($1, 'DEP-PRT', 'transfer', 2026, 0, 'AP-TRF'),
        ($1, 'DEP-PRT', 'issue', 2026, 0, 'AP-ISS'),
        ($1, 'DEP-PRT', 'counter_sale', 2026, 0, 'AP-CS'),
        ($1, 'DEP-PRT', 'adjustment', 2026, 0, 'AP-ADJ'),
        ($1, 'DEP-PRT', 'return', 2026, 0, 'AP-RET')
      ON CONFLICT (dealership_id, department_code, document_type, fiscal_year) DO NOTHING;
    `, [DEALERSHIP_2_ID]);

    for (const workshopId of [WORKSHOP_1_ID, WORKSHOP_2_ID]) {
      await client.query('SELECT provision_cashier_workshop($1)', [workshopId]);
      await client.query(
        `INSERT INTO cash_registers (workshop_id, code, name) VALUES ($1, 'REG-02', 'Parts register')
         ON CONFLICT (workshop_id, code) DO NOTHING`, [workshopId]
      );
    }
    await client.query(
      `WITH added AS (
         INSERT INTO parts (workshop_id, dealership_id, name, sku, oem_number, barcode,
           unit, qty_on_hand, unit_cost, selling_price, category)
         VALUES ($1,$2,'Oil Filter','DEMO-OIL-5000','PP-OIL-F01','9900000005000','piece',10,3000,5000,'mechanical'),
                ($1,$2,'Wiper Set','DEMO-WIPER-2500','PP-WIPER-S01','9900000002500','set',5,1500,2500,'mechanical')
         ON CONFLICT (workshop_id, sku) DO NOTHING RETURNING *
       )
       INSERT INTO part_location_stocks (dealership_id, part_id, location_id, qty_on_hand, unit_cost)
       SELECT p.dealership_id, p.id, l.id, p.qty_on_hand, p.unit_cost FROM added p
       JOIN inventory_locations l ON l.dealership_id = p.dealership_id AND l.code = 'LOC-MAIN'`,
      [WORKSHOP_1_ID, DEALERSHIP_1_ID]
    );
    const { rows: [posUser] } = await client.query(
      `INSERT INTO users (id, email, full_name, password_hash, is_active)
       VALUES ('00000000-0000-0000-0000-000000000020', 'pos@autocare.example', 'Nadia Zahid', $1, true)
       ON CONFLICT (email) DO UPDATE SET email = EXCLUDED.email RETURNING id`, [demoPasswordHash]
    );
    await client.query(
      `INSERT INTO workshop_memberships (workshop_id, user_id, role, role_id, department_code, is_active)
       SELECT $1, $2, 'pos_cashier', id, 'DEP-ACC', true FROM roles WHERE dealership_id = $3 AND code = 'pos_cashier'
       ON CONFLICT (workshop_id, user_id) DO NOTHING`, [WORKSHOP_1_ID, posUser.id, DEALERSHIP_1_ID]
    );

    await client.query('COMMIT');
    console.log('[demo-seed] Synthetic demo accounts successfully seeded for both businesses.');
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('[demo-seed] Error seeding demo accounts:', err);
    throw err;
  } finally {
    client.release();
    if (!externalPool) {
      await pool.end();
    }
  }
}

// Auto-run if executed directly via CLI
if (process.argv[1]?.endsWith('seed_demo_accounts.js')) {
  seedDemoAccounts()
    .then(() => process.exit(0))
    .catch(() => process.exit(1));
}
