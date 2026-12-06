import { Router } from 'express';
import { query } from '../../shared/db.js';
import { DEFAULT_WORKSHOP_ID, requirePermission } from '../../middleware/auth.js';
import { requireModule, requireFeature } from '../../middleware/tenantAccess.js';
import { ValidationError, NotFoundError } from '../../shared/errors.js';

const router = Router();

router.use(requireModule('insurance'));

// GET /api/insurance/companies
router.get('/companies', requirePermission('customers', 'view'), async (req, res, next) => {
  try {
    const dealershipId = req.dealershipId || DEFAULT_WORKSHOP_ID;
    const { rows } = await query(
      `SELECT * FROM insurance_companies WHERE dealership_id = $1 ORDER BY name ASC`,
      [dealershipId]
    );
    res.json({ total: rows.length, items: rows });
  } catch (err) {
    next(err);
  }
});

// POST /api/insurance/companies
router.post('/companies', requirePermission('customers', 'create'), async (req, res, next) => {
  try {
    const dealershipId = req.dealershipId || DEFAULT_WORKSHOP_ID;
    const { name, panelCode, contactPerson, phone, email } = req.body || {};
    if (!name) throw new ValidationError('Insurance company name is required.');
    const { rows } = await query(
      `INSERT INTO insurance_companies (dealership_id, name, panel_code, contact_person, phone, email)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING *`,
      [dealershipId, name, panelCode || null, contactPerson || null, phone || null, email || null]
    );
    res.status(201).json(rows[0]);
  } catch (err) {
    next(err);
  }
});

// GET /api/insurance/claims
router.get('/claims', requireFeature('insurance.claims_split_billing'), requirePermission('customers', 'view'), async (req, res, next) => {
  try {
    const dealershipId = req.dealershipId || DEFAULT_WORKSHOP_ID;
    const { rows } = await query(
      `SELECT cl.*, ic.name AS insurer_name, c.full_name AS customer_name,
              v.make, v.model, v.registration
       FROM insurance_claims cl
       JOIN insurance_companies ic ON ic.id = cl.insurance_company_id
       JOIN customers c ON c.id = cl.customer_id
       LEFT JOIN vehicles v ON v.id = cl.vehicle_id
       WHERE cl.dealership_id = $1
       ORDER BY cl.created_at DESC`,
      [dealershipId]
    );
    res.json({ total: rows.length, items: rows });
  } catch (err) {
    next(err);
  }
});

// POST /api/insurance/claims
router.post('/claims', requireFeature('insurance.claims_split_billing'), requirePermission('customers', 'create'), async (req, res, next) => {
  try {
    const dealershipId = req.dealershipId || DEFAULT_WORKSHOP_ID;
    const { insuranceCompanyId, customerId, vehicleId, workOrderId, totalEstimate, insurerPayable, customerDeductible, notes } = req.body || {};
    if (!insuranceCompanyId || !customerId) {
      throw new ValidationError('insuranceCompanyId and customerId are required.');
    }
    const claimNumber = `CLM-${Date.now().toString().slice(-6)}`;
    const { rows } = await query(
      `INSERT INTO insurance_claims (
         dealership_id, claim_number, insurance_company_id, customer_id, vehicle_id, work_order_id,
         total_estimate, insurer_payable, customer_deductible, notes
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       RETURNING *`,
      [
        dealershipId,
        claimNumber,
        insuranceCompanyId,
        customerId,
        vehicleId || null,
        workOrderId || null,
        Number(totalEstimate) || 0,
        Number(insurerPayable) || 0,
        Number(customerDeductible) || 0,
        notes || null,
      ]
    );
    res.status(201).json(rows[0]);
  } catch (err) {
    next(err);
  }
});

// PATCH /api/insurance/claims/:id
router.patch('/claims/:id', requireFeature('insurance.claims_split_billing'), requirePermission('customers', 'edit'), async (req, res, next) => {
  try {
    const dealershipId = req.dealershipId || DEFAULT_WORKSHOP_ID;
    const { status, insurerPayable, customerDeductible, notes } = req.body || {};
    const { rows } = await query(
      `UPDATE insurance_claims
       SET status = COALESCE($3, status),
           insurer_payable = COALESCE($4, insurer_payable),
           customer_deductible = COALESCE($5, customer_deductible),
           notes = COALESCE($6, notes),
           updated_at = NOW()
       WHERE id = $1 AND dealership_id = $2
       RETURNING *`,
      [req.params.id, dealershipId, status || null, insurerPayable ?? null, customerDeductible ?? null, notes ?? null]
    );
    if (rows.length === 0) throw new NotFoundError('Insurance Claim');
    res.json(rows[0]);
  } catch (err) {
    next(err);
  }
});

export default router;
