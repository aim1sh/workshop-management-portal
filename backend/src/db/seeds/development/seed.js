/**
 * Development seed — inserts PitPerks demo data into PostgreSQL.
 * Idempotent: uses ON CONFLICT DO NOTHING.
 * Run: node src/db/seeds/development/seed.js
 */
import pg from 'pg';
import bcryptjs from 'bcryptjs';
import { v4 as uuidv4 } from 'uuid';
import { fileURLToPath } from 'url';
import { config } from '../../../config/index.js';

function getSeedPool() {
  if (config.isTest && !config.database.dbName.includes('test') && !process.env.ALLOW_UNSAFE_TEST_DB) {
    throw new Error(
      `[PitPerks Security Error] Refusing to seed non-test database '${config.database.dbName}' in test mode.`
    );
  }
  return new pg.Pool({
    connectionString: config.database.url,
  });
}

// Stable seed UUIDs (deterministic so seeds are idempotent)
const IDS = {
  workshop:   '00000000-0000-0000-0000-000000000001',
  owner:      '00000000-0000-0000-0000-000000000010',
  tech_ali:   '00000000-0000-0000-0000-000000000011',
  tech_usman: '00000000-0000-0000-0000-000000000012',
  tech_hassan:'00000000-0000-0000-0000-000000000013',
  role_director:   '00000000-0000-0000-0000-000000000101',
  role_technician: '00000000-0000-0000-0000-000000000103',
  cust_ahmed: '00000000-0000-0000-0000-000000000020',
  cust_sara:  '00000000-0000-0000-0000-000000000021',
  cust_bilal: '00000000-0000-0000-0000-000000000022',
  cust_fatima:'00000000-0000-0000-0000-000000000023',
  cust_omar:  '00000000-0000-0000-0000-000000000024',
  cust_ayesha:'00000000-0000-0000-0000-000000000025',
  veh_corolla:'00000000-0000-0000-0000-000000000030',
  veh_civic:  '00000000-0000-0000-0000-000000000031',
  veh_swift:  '00000000-0000-0000-0000-000000000032',
  veh_sportage:'00000000-0000-0000-0000-000000000033',
  veh_tucson: '00000000-0000-0000-0000-000000000034',
  veh_city:   '00000000-0000-0000-0000-000000000035',
  svc_oil:    '00000000-0000-0000-0000-000000000040',
  svc_brake:  '00000000-0000-0000-0000-000000000041',
  svc_wheel:  '00000000-0000-0000-0000-000000000042',
  svc_ac:     '00000000-0000-0000-0000-000000000043',
  svc_inspect:'00000000-0000-0000-0000-000000000044',
  svc_battery:'00000000-0000-0000-0000-000000000045',
  svc_cat:    '00000000-0000-0000-0000-000000000046',
  bk_1048:    '00000000-0000-0000-0000-000000000050',
  bk_1049:    '00000000-0000-0000-0000-000000000051',
  bk_1050:    '00000000-0000-0000-0000-000000000052',
  bk_1051:    '00000000-0000-0000-0000-000000000053',
  bk_1052:    '00000000-0000-0000-0000-000000000054',
  bk_1053:    '00000000-0000-0000-0000-000000000055',
  wo_2041:    '00000000-0000-0000-0000-000000000060',
  wo_2042:    '00000000-0000-0000-0000-000000000061',
  wo_2038:    '00000000-0000-0000-0000-000000000062',
  wo_2039:    '00000000-0000-0000-0000-000000000063',
  wo_2040:    '00000000-0000-0000-0000-000000000064',
  wo_2043:    '00000000-0000-0000-0000-000000000065',
  inv_3021:   '00000000-0000-0000-0000-000000000070',
  inv_3022:   '00000000-0000-0000-0000-000000000071',
  inv_3023:   '00000000-0000-0000-0000-000000000072',
  inv_3024:   '00000000-0000-0000-0000-000000000073',
  pay_501:    '00000000-0000-0000-0000-000000000080',
  supplier_1: '00000000-0000-0000-0000-000000000090',
  supplier_2: '00000000-0000-0000-0000-000000000091',
  part_oil_f: '00000000-0000-0000-0000-0000000000a0',
  part_oil_5: '00000000-0000-0000-0000-0000000000a1',
  part_brake: '00000000-0000-0000-0000-0000000000a2',
  part_batt:  '00000000-0000-0000-0000-0000000000a3',
  offer_1:    '00000000-0000-0000-0000-0000000000b0',
  offer_2:    '00000000-0000-0000-0000-0000000000b1',
};

async function seed(externalPool = null) {
  const pool = externalPool || getSeedPool();
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    console.log('[seed] Starting...');

    const demoPassword = await bcryptjs.hash('DemoPassword123!', 12);
    const DEMO_DATE = '2024-10-24T09:00:00+05:00';

    // 1. Workshop
    await client.query(`
      INSERT INTO workshops (id, name, address, city, phone, email, timezone, currency_code, operating_hours, dealership_id)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'00000000-0000-0000-0000-000000000001')
      ON CONFLICT (id) DO UPDATE SET dealership_id = EXCLUDED.dealership_id
      WHERE workshops.dealership_id IS NULL
    `, [IDS.workshop,'AutoCare Workshop','24 Main Boulevard, Gulberg III','Lahore',
        '042 35761234','hello@autocare.example','Asia/Karachi','PKR','09:00 - 18:00 (Mon - Sat)']);

    // Link inventory_locations to default workshop if unlinked
    await client.query(`
      UPDATE inventory_locations
      SET workshop_id = $1
      WHERE workshop_id IS NULL AND dealership_id = '00000000-0000-0000-0000-000000000001';
    `, [IDS.workshop]);

    // 2. Users
    const users = [
      [IDS.owner,   'hassan@autocare.example', 'Hassan Ahmed'],
      [IDS.tech_ali,'ali@autocare.example',    'Ali Raza'],
      [IDS.tech_usman,'usman@autocare.example','Usman Shah'],
      [IDS.tech_hassan,'hassan.ali@autocare.example','Hassan Ali'],
    ];
    for (const [id, email, full_name] of users) {
      await client.query(`
        INSERT INTO users (id, email, password_hash, full_name)
        VALUES ($1,$2,$3,$4) ON CONFLICT (id) DO NOTHING
      `, [id, email, demoPassword, full_name]);
    }

    // 3. Memberships
    const memberships = [
      [IDS.owner,       'owner',      IDS.role_director,   'DEP-ACC'],
      [IDS.tech_ali,    'technician', IDS.role_technician, 'DEP-MEC'],
      [IDS.tech_usman,  'technician', IDS.role_technician, 'DEP-MEC'],
      [IDS.tech_hassan, 'technician', IDS.role_technician, 'DEP-MEC'],
    ];
    for (const [userId, role, roleId, deptCode] of memberships) {
      await client.query(`
        INSERT INTO workshop_memberships (workshop_id, user_id, role, role_id, department_code, permissions, joined_at)
        VALUES ($1, $2, $3, $4, $5, CASE WHEN $3 IN ('owner', 'director') THEN '{"*"}'::text[] ELSE '{}'::text[] END, NOW())
        ON CONFLICT (workshop_id, user_id) DO UPDATE 
        SET role = EXCLUDED.role,
            role_id = EXCLUDED.role_id,
            department_code = EXCLUDED.department_code,
            permissions = EXCLUDED.permissions
      `, [IDS.workshop, userId, role, roleId, deptCode]);
    }

    // 4. Service category
    await client.query(`
      INSERT INTO service_categories (id, workshop_id, name)
      VALUES ($1,$2,$3) ON CONFLICT DO NOTHING
    `, [IDS.svc_cat, IDS.workshop, 'General Services']);

    // 5. Services
    const services = [
      [IDS.svc_oil,    'Oil & filter change',  45, 8500],
      [IDS.svc_brake,  'Brake inspection',     30, 2500],
      [IDS.svc_wheel,  'Wheel alignment',      45, 3000],
      [IDS.svc_ac,     'AC diagnostics',       60, 4500],
      [IDS.svc_inspect,'General inspection',   60, 3500],
      [IDS.svc_battery,'Battery replacement',  30, 21000],
    ];
    for (const [id, name, dur, price] of services) {
      await client.query(`
        INSERT INTO services (id, workshop_id, category_id, name, duration_minutes, base_price)
        VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (id) DO NOTHING
      `, [id, IDS.workshop, IDS.svc_cat, name, dur, price]);
    }

    // 6. Customers
    const customers = [
      [IDS.cust_ahmed,'Ahmed Khan', '0300 1234567'],
      [IDS.cust_sara, 'Sara Malik', '0321 7654321'],
      [IDS.cust_bilal,'Bilal Ahmed','0333 9876543'],
      [IDS.cust_fatima,'Fatima Asif','0301 4567890'],
      [IDS.cust_omar, 'Omar Farooq','0322 2345678'],
      [IDS.cust_ayesha,'Ayesha Rehman','0302 8765432'],
    ];
    for (const [id, name, phone] of customers) {
      await client.query(`
        INSERT INTO customers (id, workshop_id, full_name, phone)
        VALUES ($1,$2,$3,$4) ON CONFLICT (id) DO NOTHING
      `, [id, IDS.workshop, name, phone]);
    }

    // 7. Vehicles
    const vehicles = [
      [IDS.veh_corolla,'Toyota','Corolla','LEA-2847',2020,42000],
      [IDS.veh_civic,  'Honda', 'Civic',  'LEB-9132',2021,38000],
      [IDS.veh_swift,  'Suzuki','Swift',  'LED-5621',2022,25000],
      [IDS.veh_sportage,'Kia',  'Sportage','LEF-7084',2023,15000],
      [IDS.veh_tucson, 'Hyundai','Tucson','LEG-3390',2022,48000],
      [IDS.veh_city,   'Honda','City',   'LEH-4206',2021,32000],
    ];
    for (const [id, make, model, reg, year, mileage] of vehicles) {
      await client.query(`
        INSERT INTO vehicles (id, workshop_id, make, model, registration, year, current_mileage_km)
        VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (workshop_id, registration) DO NOTHING
      `, [id, IDS.workshop, make, model, reg, year, mileage]);
    }

    // 8. Customer-vehicle ownerships
    const cvPairs = [
      [IDS.cust_ahmed,  IDS.veh_corolla],
      [IDS.cust_sara,   IDS.veh_civic],
      [IDS.cust_bilal,  IDS.veh_swift],
      [IDS.cust_fatima, IDS.veh_sportage],
      [IDS.cust_omar,   IDS.veh_tucson],
      [IDS.cust_ayesha, IDS.veh_city],
    ];
    for (const [cid, vid] of cvPairs) {
      await client.query(`
        INSERT INTO customer_vehicle_ownerships (customer_id, vehicle_id)
        VALUES ($1,$2) ON CONFLICT DO NOTHING
      `, [cid, vid]);
    }

    // 9. Bookings
    const bookings = [
      [IDS.bk_1048,IDS.cust_ahmed,  IDS.veh_corolla, IDS.tech_ali,  IDS.svc_oil,    'Oil & filter change',  '2024-10-24 09:00:00+05','checked_in','PitPerks'],
      [IDS.bk_1049,IDS.cust_sara,   IDS.veh_civic,   IDS.tech_usman,IDS.svc_brake,  'Brake inspection',     '2024-10-24 09:30:00+05','in_progress','manual'],
      [IDS.bk_1050,IDS.cust_bilal,  IDS.veh_swift,   IDS.tech_hassan,IDS.svc_wheel, 'Wheel alignment',      '2024-10-24 10:00:00+05','confirmed', 'PitPerks'],
      [IDS.bk_1051,IDS.cust_fatima, IDS.veh_sportage,IDS.tech_ali,  IDS.svc_ac,     'AC diagnostics',       '2024-10-24 10:30:00+05','pending',   'PitPerks'],
      [IDS.bk_1052,IDS.cust_omar,   IDS.veh_tucson,  IDS.tech_usman,IDS.svc_inspect,'General inspection',   '2024-10-24 11:00:00+05','confirmed', 'manual'],
      [IDS.bk_1053,IDS.cust_ayesha, IDS.veh_city,    IDS.tech_hassan,IDS.svc_battery,'Battery check',       '2024-10-24 11:30:00+05','confirmed', 'PitPerks'],
    ];
    for (const [id,cid,vid,tid,sid,sname,sched,status,source] of bookings) {
      await client.query(`
        INSERT INTO bookings (id,workshop_id,customer_id,vehicle_id,technician_id,service_id,service_name,scheduled_at,status,source)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT (id) DO NOTHING
      `, [id,IDS.workshop,cid,vid,tid,sid,sname,sched,status,source]);
    }

    // 10. Work orders
    const workOrders = [
      [IDS.wo_2041,IDS.bk_1048,IDS.cust_ahmed,  IDS.veh_corolla, IDS.tech_ali,   'inspection',        'normal','Oil & filter change',      '2024-10-24 11:30:00+05',8500],
      [IDS.wo_2042,IDS.bk_1049,IDS.cust_sara,   IDS.veh_civic,   IDS.tech_usman, 'in_progress',       'high',  'Brake pads & rotor service','2024-10-24 12:00:00+05',24500],
      [IDS.wo_2038,IDS.bk_1050,IDS.cust_bilal,  IDS.veh_swift,   IDS.tech_hassan,'awaiting_approval', 'normal','Suspension & wheel alignment','2024-10-24 14:00:00+05',18500],
      [IDS.wo_2039,IDS.bk_1051,IDS.cust_fatima, IDS.veh_sportage,IDS.tech_ali,   'waiting_for_parts', 'high',  'AC compressor replacement', '2024-10-24 15:00:00+05',42000],
      [IDS.wo_2040,IDS.bk_1052,IDS.cust_omar,   IDS.veh_tucson,  IDS.tech_usman, 'ready_for_pickup',  'normal','Periodic maintenance',      '2024-10-24 10:00:00+05',15500],
      [IDS.wo_2043,IDS.bk_1053,IDS.cust_ayesha, IDS.veh_city,    IDS.tech_hassan,'quality_check',     'normal','Battery replacement',       '2024-10-24 13:00:00+05',21000],
    ];
    for (const [id,bid,cid,vid,tid,status,priority,svc,due,amount] of workOrders) {
      await client.query(`
        INSERT INTO work_orders (id,workshop_id,booking_id,customer_id,vehicle_id,technician_id,status,priority,service_summary,due_at,created_by)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) ON CONFLICT (id) DO NOTHING
      `, [id,IDS.workshop,bid,cid,vid,tid,status,priority,svc,due,IDS.owner]);
    }

    // 11. Invoices (matching domain test expectations)
    // INV-3021 Paid: 8500, INV-3022 Unpaid: 24500, INV-3023 Draft (excluded): 18500, INV-3024 Overdue: 42000
    // Issued total = 8500 + 24500 + 42000 = 75000. Outstanding = 75000 - 8500 = 66500
    const invoices = [
      [IDS.inv_3021,'INV-3021',IDS.cust_ahmed, IDS.wo_2041,8500, 'issued','2024-10-24T09:00:00+05:00'],
      [IDS.inv_3022,'INV-3022',IDS.cust_sara,  IDS.wo_2042,24500,'issued','2024-10-24T09:00:00+05:00'],
      [IDS.inv_3023,'INV-3023',IDS.cust_bilal, IDS.wo_2038,18500,'draft', null],
      [IDS.inv_3024,'INV-3024',IDS.cust_fatima,IDS.wo_2039,42000,'issued','2024-10-24T09:00:00+05:00'],
    ];
    for (const [id,ref,cid,woid,total,status,issued_at] of invoices) {
      await client.query(`
        INSERT INTO invoices (id,workshop_id,work_order_id,customer_id,reference,status,total,subtotal,issued_at,created_by,amount_paid)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$7,$8,$9,$10) ON CONFLICT (id) DO NOTHING
      `, [id,IDS.workshop,woid,cid,ref,status,total,issued_at,IDS.owner,ref === 'INV-3021' ? 8500 : 0]);
    }

    // 12. Payment (PAY-501: PKR 8500 for INV-3021)
    await client.query(`
      INSERT INTO payments (id,workshop_id,invoice_id,amount,payment_method,reference_num,idempotency_key,recorded_by,paid_at)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT (id) DO NOTHING
    `, [IDS.pay_501,IDS.workshop,IDS.inv_3021,8500,'cash','PAY-501','seed-pay-501',IDS.owner,'2024-10-24T09:00:00+05:00']);

    // 13. Suppliers
    await client.query(`
      INSERT INTO suppliers (id,workshop_id,name,contact_name,phone,category)
      VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (id) DO NOTHING
    `, [IDS.supplier_1,IDS.workshop,'Pak Auto Parts','Imran Akhtar','042 35761234','Filters & brakes']);
    await client.query(`
      INSERT INTO suppliers (id,workshop_id,name,contact_name,phone,category)
      VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (id) DO NOTHING
    `, [IDS.supplier_2,IDS.workshop,'Total Lubricants Lahore','Waqas Javed','042 35871234','Oil & lubricants']);

    // 14. Parts
    const parts = [
      [IDS.part_oil_f,'Toyota oil filter','FLT-TOY-001',3,1,5,1200,IDS.supplier_1],
      [IDS.part_oil_5,'5W-30 engine oil 4L','OIL-5W30-04',4,2,6,6500,IDS.supplier_2],
      [IDS.part_brake,'Honda front brake pads','BRK-HON-012',12,1,4,8500,IDS.supplier_1],
      [IDS.part_batt, 'AGS battery 60Ah','BAT-AGS-060',8,1,3,17500,IDS.supplier_1],
    ];
    for (const [id,name,sku,on_hand,reserved,reorder,cost,sup] of parts) {
      await client.query(`
        WITH added AS (
          INSERT INTO parts (id,workshop_id,supplier_id,name,sku,qty_on_hand,qty_reserved,reorder_at,unit_cost,selling_price,dealership_id)
          SELECT $1,w.id,$3,$4,$5,$6,$7,$8,$9,$9,w.dealership_id FROM workshops w WHERE w.id = $2
          ON CONFLICT (id) DO NOTHING RETURNING *
        )
        INSERT INTO part_location_stocks (dealership_id, part_id, location_id, qty_on_hand, qty_reserved, unit_cost)
        SELECT p.dealership_id, p.id, l.id, p.qty_on_hand, p.qty_reserved, p.unit_cost
        FROM added p JOIN inventory_locations l ON l.dealership_id = p.dealership_id AND l.code = 'LOC-MAIN'
        ON CONFLICT (part_id, location_id) DO NOTHING
      `, [id,IDS.workshop,sup,name,sku,on_hand,reserved,reorder,cost]);
    }

    // 15. Offers
    await client.query(`
      INSERT INTO offers (id,workshop_id,title,service_id,discount_type,discount_value,status,ends_at,created_by)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT (id) DO NOTHING
    `, [IDS.offer_1,IDS.workshop,'A little care goes a long way',IDS.svc_oil,'percentage',15,'active','2024-10-31T23:59:59+05:00',IDS.owner]);
    await client.query(`
      INSERT INTO offers (id,workshop_id,title,service_id,discount_type,discount_value,status,starts_at,ends_at,created_by)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT (id) DO NOTHING
    `, [IDS.offer_2,IDS.workshop,'Winter-ready checkup',IDS.svc_inspect,'fixed',1000,'scheduled','2024-11-01T00:00:00+05:00','2024-11-30T23:59:59+05:00',IDS.owner]);

    // 16. Expense categories + expenses
    const cat1 = await client.query(`
      INSERT INTO expense_categories (id,workshop_id,name) VALUES ($1,$2,$3)
      ON CONFLICT (workshop_id, name) DO UPDATE SET name = EXCLUDED.name
      RETURNING id
    `, [uuidv4(), IDS.workshop, 'Utilities']);
    const expCatId = cat1.rows[0].id;

    const cat2 = await client.query(`
      INSERT INTO expense_categories (id,workshop_id,name) VALUES ($1,$2,$3)
      ON CONFLICT (workshop_id, name) DO UPDATE SET name = EXCLUDED.name
      RETURNING id
    `, [uuidv4(), IDS.workshop, 'Supplies']);
    const expCatId2 = cat2.rows[0].id;
    await client.query(`
      INSERT INTO expenses (workshop_id,dealership_id,category_id,reference,description,amount,expense_date,recorded_by)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT DO NOTHING
    `, [IDS.workshop,'00000000-0000-0000-0000-000000000001',expCatId,'EXP-0121','Workshop electricity bill',18500,'2024-10-22',IDS.owner]);
    await client.query(`
      INSERT INTO expenses (workshop_id,dealership_id,category_id,reference,description,amount,expense_date,recorded_by)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT DO NOTHING
    `, [IDS.workshop,'00000000-0000-0000-0000-000000000001',expCatId2,'EXP-0122','Shop consumables',4200,'2024-10-23',IDS.owner]);

    await client.query('COMMIT');
    console.log('[seed] ✓ Seed complete.');
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('[seed] ✗ Failed:', err.message);
    throw err;
  } finally {
    client.release();
    if (!externalPool && pool.end) {
      await pool.end();
    }
  }
}

export { seed };

const isDirectRun = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isDirectRun) {
  seed().catch(e => { console.error(e); process.exit(1); });
}
