import { Router } from 'express';
import { query } from '../../shared/db.js';
import { DEFAULT_WORKSHOP_ID, DEFAULT_USER_ID, requirePermission } from '../../middleware/auth.js';
import { requireModule } from '../../middleware/tenantAccess.js';

const router = Router();

// GET /api/suppliers
router.get('/', requireModule('suppliers'), requirePermission('suppliers', 'view'), async (req, res, next) => {
  try {
    const workshopId = req.workshopId || DEFAULT_WORKSHOP_ID;
    const { rows } = await query(
      `SELECT id, name, contact_name, phone, email, category
       FROM suppliers WHERE workshop_id = $1 AND status = 'active'
       ORDER BY name ASC`,
      [workshopId]
    );

    const items = rows.map(r => ({
      id: r.id,
      name: r.name,
      contact: r.contact_name || '',
      phone: r.phone || '',
      email: r.email || '',
      category: r.category || 'Parts',
    }));

    res.json({ total: items.length, items });
  } catch (err) {
    next(err);
  }
});

// GET /api/purchase-orders
router.get('/purchase-orders', requireModule('purchase_orders'), requirePermission('suppliers', 'view'), async (req, res, next) => {
  try {
    const workshopId = req.workshopId || DEFAULT_WORKSHOP_ID;
    const { rows } = await query(
      `SELECT po.id, po.reference, po.status, po.total, po.order_date, po.expected_date, po.created_at, s.name as supplier_name
       FROM purchase_orders po
       JOIN suppliers s ON s.id = po.supplier_id
       WHERE po.workshop_id = $1
       ORDER BY po.created_at DESC`,
      [workshopId]
    );

    const items = rows.map(r => ({
      id: r.reference || r.id,
      supplier: r.supplier_name,
      status: r.status.charAt(0).toUpperCase() + r.status.slice(1).replace('_', ' '),
      amount: Number(r.total || 0),
      orderDate: r.order_date ? new Date(r.order_date).toISOString().split('T')[0] : new Date(r.created_at).toISOString().split('T')[0],
      deliveryDate: r.expected_date ? new Date(r.expected_date).toISOString().split('T')[0] : '—',
    }));

    res.json({ total: items.length, items });
  } catch (err) {
    next(err);
  }
});

export default router;
