import { Router } from 'express';
import { z } from 'zod';
import { query } from '../../shared/db.js';
import { validate } from '../../middleware/validate.js';
import { NotFoundError, ForbiddenError } from '../../shared/errors.js';
import { DEFAULT_WORKSHOP_ID } from '../../middleware/auth.js';

const router = Router();

const updateOrgSchema = z.object({
  name: z.string().min(2).optional(),
  city: z.string().optional(),
  address: z.string().optional(),
  phone: z.string().optional(),
  email: z.string().email().optional(),
  ntn: z.string().optional(),
  strn: z.string().optional(),
});

// GET /api/organization
router.get('/', async (req, res, next) => {
  try {
    const dealershipId = req.dealershipId || req.workshopId || DEFAULT_WORKSHOP_ID;

    const { rows: dRows } = await query(
      `SELECT id, name, code, ntn, strn, city, address, phone, email, is_active, created_at
       FROM dealerships
       WHERE id = $1`,
      [dealershipId]
    );

    if (dRows.length === 0) {
      throw new NotFoundError('Organization / Dealership');
    }

    const { rows: deptRows } = await query(
      `SELECT id, name, code, is_active, created_at
       FROM departments
       WHERE dealership_id = $1 AND is_active = true
       ORDER BY code ASC`,
      [dealershipId]
    );

    res.json({
      organization: dRows[0],
      departments: deptRows,
      activeDepartment: req.departmentCode || 'DEP-MEC',
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/organization/departments
router.get('/departments', async (req, res, next) => {
  try {
    const dealershipId = req.dealershipId || req.workshopId || DEFAULT_WORKSHOP_ID;

    const { rows } = await query(
      `SELECT id, name, code, is_active, created_at
       FROM departments
       WHERE dealership_id = $1 AND is_active = true
       ORDER BY code ASC`,
      [dealershipId]
    );

    res.json({
      departments: rows,
      activeDepartment: req.departmentCode || 'DEP-MEC',
    });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/organization
router.patch('/', validate(updateOrgSchema), async (req, res, next) => {
  try {
    const dealershipId = req.dealershipId || req.workshopId || DEFAULT_WORKSHOP_ID;

    // Only owner/manager can update organization profile
    const role = req.membership?.role;
    if (role && !['owner', 'manager', 'director'].includes(role.toLowerCase())) {
      throw new ForbiddenError('Only Organization Owner or Director may update profile');
    }

    const fields = req.body;
    const setClauses = [];
    const values = [];
    let idx = 1;

    for (const [key, val] of Object.entries(fields)) {
      if (val !== undefined) {
        setClauses.push(`${key} = $${idx}`);
        values.push(val);
        idx++;
      }
    }

    if (setClauses.length === 0) {
      return res.json({ message: 'No fields to update' });
    }

    setClauses.push(`updated_at = NOW()`);
    values.push(dealershipId);

    const updateQuery = `
      UPDATE dealerships 
      SET ${setClauses.join(', ')} 
      WHERE id = $${idx}
      RETURNING id, name, code, ntn, strn, city, address, phone, email, updated_at
    `;

    const { rows } = await query(updateQuery, values);
    if (rows.length === 0) {
      throw new NotFoundError('Organization');
    }

    res.json({
      message: 'Organization profile updated successfully',
      organization: rows[0],
    });
  } catch (err) {
    next(err);
  }
});

export default router;

