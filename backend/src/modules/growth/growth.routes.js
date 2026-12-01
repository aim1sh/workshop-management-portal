import { Router } from 'express';
import { query } from '../../shared/db.js';
import { DEFAULT_WORKSHOP_ID, DEFAULT_USER_ID, requirePermission } from '../../middleware/auth.js';
import { requireModule } from '../../middleware/tenantAccess.js';

const router = Router();

// GET /api/offers
router.get('/offers', requireModule('growth_offers'), async (req, res, next) => {
  try {
    const workshopId = req.workshopId || DEFAULT_WORKSHOP_ID;
    const { rows } = await query(
      `SELECT o.id, o.title, o.discount_type, o.discount_value, o.status, o.ends_at, s.name as service_name
       FROM offers o
       LEFT JOIN services s ON s.id = o.service_id
       WHERE o.workshop_id = $1
       ORDER BY o.created_at DESC`,
      [workshopId]
    );

    const items = rows.map(r => ({
      id: r.id,
      title: r.title,
      service: r.service_name || 'All Services',
      discount: r.discount_type === 'percentage' ? `${r.discount_value}%` : `PKR ${r.discount_value}`,
      status: r.status.charAt(0).toUpperCase() + r.status.slice(1),
      expires: r.ends_at ? new Date(r.ends_at).toISOString().split('T')[0] : '2024-10-31',
    }));

    res.json({ total: items.length, items });
  } catch (err) {
    next(err);
  }
});

// GET /api/redemptions
router.get('/redemptions', requireModule('growth_redemptions'), async (req, res, next) => {
  try {
    const workshopId = req.workshopId || DEFAULT_WORKSHOP_ID;
    const { rows } = await query(
      `SELECT r.id, r.reference, r.discount_applied, r.status, r.created_at, o.title as offer_title, c.full_name as customer_name
       FROM offer_redemptions r
       JOIN offers o ON o.id = r.offer_id
       LEFT JOIN customers c ON c.id = r.customer_id
       WHERE o.workshop_id = $1
       ORDER BY r.created_at DESC`,
      [workshopId]
    );

    const items = rows.map(r => ({
      id: r.reference || r.id,
      offer: r.offer_title,
      customer: r.customer_name || 'Customer',
      discount: Number(r.discount_applied),
      status: r.status.charAt(0).toUpperCase() + r.status.slice(1),
      date: new Date(r.created_at).toISOString().split('T')[0],
    }));

    res.json({ total: items.length, items });
  } catch (err) {
    next(err);
  }
});

// GET /api/reviews
router.get('/reviews', requireModule('growth_reviews'), async (req, res, next) => {
  try {
    const workshopId = req.workshopId || DEFAULT_WORKSHOP_ID;
    const { rows } = await query(
      `SELECT r.id, r.rating, r.review_text, r.created_at, c.full_name as customer_name
       FROM reviews r
       LEFT JOIN customers c ON c.id = r.customer_id
       WHERE r.workshop_id = $1
       ORDER BY r.created_at DESC`,
      [workshopId]
    );

    const items = rows.map(r => ({
      id: r.id,
      customer: r.customer_name || 'Verified Customer',
      rating: r.rating,
      comment: r.review_text || '',
      date: new Date(r.created_at).toISOString().split('T')[0],
    }));

    res.json({ total: items.length, items });
  } catch (err) {
    next(err);
  }
});

// GET /api/expenses
router.get('/expenses', requireModule('expenses'), requirePermission('expenses', 'view'), async (req, res, next) => {
  try {
    const workshopId = req.workshopId || DEFAULT_WORKSHOP_ID;
    const { rows } = await query(
      `SELECT e.id, e.reference, e.description, e.amount, e.expense_date, c.name as category_name
       FROM expenses e
       LEFT JOIN expense_categories c ON c.id = e.category_id
       WHERE e.workshop_id = $1
       ORDER BY e.expense_date DESC`,
      [workshopId]
    );

    const items = rows.map(r => ({
      id: r.reference || r.id,
      description: r.description,
      category: r.category_name || 'General',
      amount: Number(r.amount),
      date: new Date(r.expense_date).toISOString().split('T')[0],
    }));

    res.json({ total: items.length, items });
  } catch (err) {
    next(err);
  }
});

// POST /api/expenses
router.post('/expenses', requireModule('expenses'), requirePermission('expenses', 'create'), async (req, res, next) => {
  try {
    const workshopId = req.workshopId || DEFAULT_WORKSHOP_ID;
    const actorId = req.user?.id || DEFAULT_USER_ID;
    const { description, category, amount, date, reference } = req.body;

    const ref = reference || `EXP-0${Math.floor(123 + Math.random() * 50)}`;
    const { rows } = await query(
      `INSERT INTO expenses (workshop_id, reference, description, amount, expense_date, recorded_by)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
      [workshopId, ref, description, parseFloat(amount) || 0, date || '2024-10-24', actorId]
    );

    res.status(201).json({ id: ref, description, amount });
  } catch (err) {
    next(err);
  }
});

export default router;
