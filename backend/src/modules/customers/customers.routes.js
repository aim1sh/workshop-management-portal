import { Router } from 'express';
import { query } from '../../shared/db.js';
import { DEFAULT_WORKSHOP_ID, requirePermission } from '../../middleware/auth.js';
import { encrypt, decrypt, maskCnic } from '../../shared/crypto.js';

const router = Router();

// GET /api/customers
router.get('/', requirePermission('customers', 'view'), async (req, res, next) => {
  try {
    const workshopId = req.workshopId || DEFAULT_WORKSHOP_ID;
    const dealershipId = req.dealershipId || req.membership?.dealership_id || '00000000-0000-0000-0000-000000000001';
    const userRole = req.membership?.role;
    const isDirectorOrManager = ['owner', 'director', 'sales_manager', 'accounts_manager'].includes(userRole);
    const { search } = req.query;

    let sql = `
      SELECT 
        c.id,
        c.full_name,
        c.phone,
        c.email,
        c.cnic_masked,
        c.cnic_encrypted,
        c.salesperson_id,
        c.notes,
        c.total_visits,
        c.created_at,
        COUNT(DISTINCT v.id) as vehicle_count,
        MAX(wo.created_at) as last_visit
      FROM customers c
      LEFT JOIN customer_vehicle_ownerships cvo ON cvo.customer_id = c.id
      LEFT JOIN vehicles v ON v.id = cvo.vehicle_id
      LEFT JOIN work_orders wo ON wo.customer_id = c.id
      WHERE (c.workshop_id = $1 OR c.dealership_id = $2) AND c.is_active = true
    `;
    const params = [workshopId, dealershipId];

    // Enforce salesperson ownership boundary: salespersons only see assigned leads or unassigned pool
    if (req.membership && (req.membership.roleCode === 'salesperson' || req.membership.role === 'salesperson') && req.user?.id) {
      params.push(req.user.id);
      sql += ` AND (c.salesperson_id = $${params.length} OR c.salesperson_id IS NULL)`;
    }

    if (search) {
      params.push(`%${search}%`);
      sql += ` AND (c.full_name ILIKE $${params.length} OR c.phone ILIKE $${params.length} OR c.cnic_masked ILIKE $${params.length})`;
    }

    sql += ` GROUP BY c.id ORDER BY c.full_name ASC`;

    const { rows } = await query(sql, params);
    const items = rows.map((r, i) => {
      // Privilege check for plaintext CNIC decryption
      let cnicDisplay = r.cnic_masked || '';
      if (req.query.decrypt === 'true' && isDirectorOrManager && r.cnic_encrypted) {
        try {
          cnicDisplay = decrypt(r.cnic_encrypted);
        } catch {
          cnicDisplay = r.cnic_masked;
        }
      }

      return {
        id: r.id,
        name: r.full_name,
        phone: r.phone || '',
        email: r.email || '',
        cnic: cnicDisplay,
        cnicMasked: r.cnic_masked || '',
        salespersonId: r.salesperson_id || null,
        vehicles: parseInt(r.vehicle_count || 0, 10),
        visits: parseInt(r.total_visits || 0, 10),
        lastVisit: r.last_visit ? new Date(r.last_visit).toISOString().split('T')[0] : new Date().toISOString().split('T')[0],
        status: 'Active',
        notes: r.notes || '',
      };
    });

    res.json({ total: items.length, items });
  } catch (err) {
    next(err);
  }
});

// POST /api/customers
router.post('/', requirePermission('customers', 'create'), async (req, res, next) => {
  try {
    const workshopId = req.workshopId || DEFAULT_WORKSHOP_ID;
    const dealershipId = req.dealershipId || req.membership?.dealership_id || '00000000-0000-0000-0000-000000000001';
    const { name, phone, email, notes, cnic, salespersonId } = req.body;

    // Prevent duplicate customer profiles if same phone already exists
    if (phone && phone.trim()) {
      const { rows: existing } = await query(
        `SELECT id, full_name, phone, email, cnic_masked, created_at FROM customers 
         WHERE (workshop_id = $1 OR dealership_id = $2) AND phone = $3 AND is_active = true LIMIT 1`,
        [workshopId, dealershipId, phone.trim()]
      );
      if (existing.length > 0) {
        const cust = existing[0];
        return res.status(200).json({
          ...cust,
          cnic: cust.cnic_masked,
        });
      }
    }

    let cnicEncrypted = null;
    let cnicMasked = null;

    if (cnic) {
      cnicEncrypted = encrypt(cnic);
      cnicMasked = maskCnic(cnic);
    }

    const assignedSalesperson = salespersonId || req.user?.id || null;

    const { rows } = await query(
      `INSERT INTO customers (
        workshop_id, dealership_id, full_name, phone, email, notes,
        cnic_encrypted, cnic_masked, salesperson_id
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
      RETURNING id, full_name, phone, email, cnic_masked, created_at`,
      [
        workshopId,
        dealershipId,
        name,
        phone || null,
        email || null,
        notes || null,
        cnicEncrypted,
        cnicMasked,
        assignedSalesperson,
      ]
    );

    const created = rows[0];
    res.status(201).json({
      ...created,
      cnic: created.cnic_masked,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
