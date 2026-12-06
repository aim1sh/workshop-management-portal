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

// GET /api/organization/settings - Load persisted workshop profile & tab settings
router.get('/settings', async (req, res, next) => {
  try {
    const workshopId = req.workshopId || DEFAULT_WORKSHOP_ID;
    const [wsRes, setRes] = await Promise.all([
      query(`SELECT id, name, city, address, phone, email FROM workshops WHERE id = $1`, [workshopId]),
      query(`SELECT key, value FROM workshop_settings WHERE workshop_id = $1`, [workshopId]),
    ]);
    if (wsRes.rows.length === 0) throw new NotFoundError('Workshop');

    const ws = wsRes.rows[0];
    const stored = {};
    for (const row of setRes.rows) {
      stored[row.key] = row.value;
    }
    if (!stored['Workshop profile']) {
      stored['Workshop profile'] = {
        '0': ws.name || 'AutoCare Workshop',
        '1': ws.phone || '',
        '2': ws.email || '',
        '3': ws.address || '',
      };
    }

    res.json({ workshop: ws, settings: stored });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/organization/settings - Persist workshop profile & settings tabs
router.patch('/settings', async (req, res, next) => {
  try {
    const workshopId = req.workshopId || DEFAULT_WORKSHOP_ID;
    const role = req.membership?.roleCode || req.membership?.role;
    if (role && !['owner', 'manager', 'director'].includes(String(role).toLowerCase())) {
      throw new ForbiddenError('Only Workshop Owner, Director, or Manager may update settings.');
    }

    const { tab, values } = req.body || {};
    if (!tab || !values || typeof values !== 'object') {
      return res.status(400).json({ error: 'tab and values object are required.' });
    }

    if (tab === 'Workshop profile') {
      const name = values['0'] ? String(values['0']).trim() : null;
      const phone = values['1'] !== undefined ? String(values['1']).trim() : null;
      const email = values['2'] !== undefined ? String(values['2']).trim() : null;
      const address = values['3'] !== undefined ? String(values['3']).trim() : null;
      await query(
        `UPDATE workshops
         SET name = COALESCE($2, name),
             phone = COALESCE($3, phone),
             email = COALESCE($4, email),
             address = COALESCE($5, address),
             updated_at = NOW()
         WHERE id = $1`,
        [workshopId, name || null, phone, email, address]
      );
    }

    await query(
      `INSERT INTO workshop_settings (workshop_id, key, value, updated_at)
       VALUES ($1, $2, $3::jsonb, NOW())
       ON CONFLICT (workshop_id, key)
       DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
      [workshopId, String(tab), JSON.stringify(values)]
    );

    const { rows: allRows } = await query(`SELECT key, value FROM workshop_settings WHERE workshop_id = $1`, [workshopId]);
    const merged = {};
    for (const r of allRows) merged[r.key] = r.value;

    res.json({ success: true, message: `${tab} saved to PostgreSQL.`, settings: merged });
  } catch (err) {
    next(err);
  }
});

export default router;

