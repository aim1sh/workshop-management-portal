import { Router } from 'express';
import { query, withTransaction } from '../../shared/db.js';
import { BusinessRuleError, NotFoundError, ValidationError } from '../../shared/errors.js';
import { logAudit } from '../../middleware/audit.js';
import { DEFAULT_WORKSHOP_ID, DEFAULT_USER_ID, requirePermission } from '../../middleware/auth.js';

const router = Router();

// GET /api/parts
router.get('/', requirePermission('inventory', 'view'), async (req, res, next) => {
  try {
    const workshopId = req.workshopId || DEFAULT_WORKSHOP_ID;
    const { rows } = await query(
      `SELECT 
        p.id,
        p.name,
        p.sku,
        p.qty_on_hand,
        p.qty_reserved,
        p.reorder_at,
        p.unit_cost,
        s.name as supplier_name
       FROM parts p
       LEFT JOIN suppliers s ON s.id = p.supplier_id
       WHERE p.workshop_id = $1 AND p.status = 'active'
       ORDER BY p.name ASC`,
      [workshopId]
    );

    const items = rows.map(r => ({
      id: r.sku,
      dbId: r.id,
      name: r.name,
      sku: r.sku,
      stock: r.qty_on_hand,
      reserved: r.qty_reserved,
      reorder: r.reorder_at,
      unitCost: Number(r.unit_cost),
      supplier: r.supplier_name || 'Direct',
    }));

    res.json({ total: items.length, items });
  } catch (err) {
    next(err);
  }
});

// POST /api/parts/:id/movements (Transactional stock issue/return/adjustment)
router.post('/:id/movements', requirePermission('inventory', 'edit'), async (req, res, next) => {
  try {
    const workshopId = req.workshopId || DEFAULT_WORKSHOP_ID;
    const actorId = req.user?.id || DEFAULT_USER_ID;
    const { id } = req.params;
    const { movementType, quantity, notes, reference } = req.body;

    const qty = parseInt(quantity, 10);
    if (isNaN(qty) || qty === 0) {
      throw new ValidationError('Quantity must be a non-zero integer.');
    }

    const result = await withTransaction(async (client) => {
      // Lock row FOR UPDATE to prevent race conditions
      const { rows: partRows } = await client.query(
        `SELECT id, name, sku, qty_on_hand FROM parts 
         WHERE workshop_id = $1 AND (sku = $2 OR id::text = $2)
         FOR UPDATE`,
        [workshopId, id]
      );

      if (partRows.length === 0) {
        throw new NotFoundError('Part');
      }

      const part = partRows[0];
      const newQty = part.qty_on_hand + qty;

      if (newQty < 0) {
        throw new BusinessRuleError(`Insufficient stock for ${part.name} (${part.sku}): current stock is ${part.qty_on_hand}, cannot deduct ${Math.abs(qty)}.`);
      }

      // Update part stock
      await client.query(
        `UPDATE parts SET qty_on_hand = $1, updated_at = NOW() WHERE id = $2`,
        [newQty, part.id]
      );

      // Record immutable movement
      const { rows: movRows } = await client.query(
        `INSERT INTO stock_movements (part_id, workshop_id, movement_type, quantity, unit_cost, notes, created_by)
         VALUES ($1, $2, $3, $4, 0, $5, $6) RETURNING id, created_at`,
        [part.id, workshopId, movementType || (qty > 0 ? 'receipt' : 'issue'), qty, notes || reference || null, actorId]
      );

      return {
        movementId: movRows[0].id,
        partSku: part.sku,
        previousStock: part.qty_on_hand,
        newStock: newQty,
      };
    });

    await logAudit(workshopId, actorId, 'STOCK_MOVEMENT', 'part', id, result);

    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
});

export default router;
