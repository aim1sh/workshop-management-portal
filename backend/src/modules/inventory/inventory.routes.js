import { Router } from 'express';
import { query, withTransaction } from '../../shared/db.js';
import { BusinessRuleError, ForbiddenError, NotFoundError, ValidationError } from '../../shared/errors.js';
import { cashierContext, once } from '../cashier/cashierData.js';
import { logAudit } from '../../middleware/audit.js';
import { DEFAULT_WORKSHOP_ID, DEFAULT_USER_ID, requirePermission } from '../../middleware/auth.js';
import { requireModule, requireFeature } from '../../middleware/tenantAccess.js';
import {
  listLocations,
  listPartsCatalog,
  createOrUpdatePart,
  receiveGoods,
  transferStock,
  issueToJob,
  createCounterSale,
  processReturn,
  requestStockAdjustment,
  getLowStockAlerts,
  getMovementHistory,
  getValuationReport,
} from './inventoryService.js';

const router = Router();

// Helper to extract multi-tenant IDs
function getTenantContext(req) {
  const dealershipId = req.dealershipId || req.membership?.dealership_id || DEFAULT_WORKSHOP_ID;
  const workshopId = req.workshopId || req.membership?.workshop_id || DEFAULT_WORKSHOP_ID;
  const userId = req.user?.id || DEFAULT_USER_ID;
  return { dealershipId, workshopId, userId };
}

// ==========================================
// 1. Locations
// ==========================================
router.get('/locations', requirePermission('inventory', 'view'), async (req, res, next) => {
  try {
    const { dealershipId } = getTenantContext(req);
    const locations = await listLocations(dealershipId);
    res.json({ total: locations.length, items: locations });
  } catch (err) {
    next(err);
  }
});

// ==========================================
// 2. Parts Catalog (Multi-Location & Detailed)
// ==========================================
router.get('/catalog', requirePermission('inventory', 'view'), async (req, res, next) => {
  try {
    const { dealershipId } = getTenantContext(req);
    const items = await listPartsCatalog(dealershipId, req.query);
    res.json({ total: items.length, items });
  } catch (err) {
    next(err);
  }
});

router.post('/catalog', requirePermission('inventory', 'create'), async (req, res, next) => {
  try {
    const { dealershipId, userId } = getTenantContext(req);
    const result = await createOrUpdatePart(dealershipId, req.body, userId);
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
});

// ==========================================
// 3. Goods Receipt Notes (GRN) Receiving
// ==========================================
router.post('/goods-receipt', requireFeature('purchase_orders.grn_receiving'), requirePermission('inventory', 'edit'), async (req, res, next) => {
  try {
    const { dealershipId, workshopId, userId } = getTenantContext(req);
    const result = await receiveGoods({
      dealershipId,
      workshopId,
      supplierId: req.body.supplierId,
      locationId: req.body.locationId,
      deliveryChallan: req.body.deliveryChallan,
      supplierInvoice: req.body.supplierInvoice,
      purchaseOrderId: req.body.purchaseOrderId,
      items: req.body.items,
      notes: req.body.notes,
      receivedBy: userId,
      idempotencyKey: req.headers['idempotency-key'],
    });
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
});

// ==========================================
// 4. Inter-Store Transfers
// ==========================================
router.post('/transfers', requireFeature('inventory.transfers'), requirePermission('inventory', 'edit'), async (req, res, next) => {
  try {
    const { dealershipId, userId } = getTenantContext(req);
    const result = await transferStock({
      dealershipId,
      fromLocationId: req.body.fromLocationId,
      toLocationId: req.body.toLocationId,
      partId: req.body.partId,
      quantity: req.body.quantity,
      notes: req.body.notes,
      transferredBy: userId,
    });
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
});

// ==========================================
// 5. Job Card Dispensing
// ==========================================
router.post('/issue-to-job', requireFeature('work_orders.parts_issuance'), requirePermission('inventory', 'edit'), async (req, res, next) => {
  try {
    const { dealershipId, workshopId, userId } = getTenantContext(req);
    const result = await issueToJob({
      dealershipId,
      workshopId,
      workOrderId: req.body.workOrderId,
      locationId: req.body.locationId,
      items: req.body.items,
      issuedBy: userId,
      notes: req.body.notes,
    });
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
});

// ==========================================
// 6. Counter Sales
// ==========================================
router.post('/counter-sales', requireModule('counter_sales'), requireFeature('counter_sales.retail_pos'), requirePermission('inventory', 'create'), requirePermission('counter_sales', 'create'), async (req, res, next) => {
  try {
    const { dealershipId, workshopId, userId } = getTenantContext(req);
    if (req.membership.isPlatformAdmin) throw new ForbiddenError('An active business membership is required.');
    const create = (transaction) => createCounterSale({
      transaction,
      allowPriceOverride: Boolean(
        (req.tenantCapabilities?.features?.['counter_sales.price_override'] === true) &&
        (req.membership.isSuper || req.membership.actions?.counter_sale_prices?.create)
      ),
      dealershipId,
      workshopId,
      customerName: req.body.customerName,
      customerPhone: req.body.customerPhone,
      locationId: req.body.locationId,
      items: req.body.items,
      soldBy: userId,
      notes: req.body.notes,
    });
    const result = req.body.key
      ? await withTransaction((client) => once(client, cashierContext(req), req.body.key,
        { ...req.body, action: 'storekeeper_counter_sale' }, () => create(client)))
      : await create();
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
});

// ==========================================
// 7. Multi-Channel Returns
// ==========================================
router.post('/returns', requireFeature('inventory.returns'), requirePermission('inventory', 'edit'), async (req, res, next) => {
  try {
    const { dealershipId, userId } = getTenantContext(req);
    const result = await processReturn({
      dealershipId,
      returnType: req.body.returnType,
      locationId: req.body.locationId,
      partId: req.body.partId,
      quantity: req.body.quantity,
      referenceId: req.body.referenceId,
      reason: req.body.reason,
      returnedBy: userId,
    });
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
});

// ==========================================
// 8. Physical Stock Adjustments (Approval-Gated)
// ==========================================
router.post('/adjustments', requireFeature('inventory.cycle_counts'), requirePermission('inventory', 'edit'), async (req, res, next) => {
  try {
    const { dealershipId, userId } = getTenantContext(req);
    const result = await requestStockAdjustment({
      dealershipId,
      locationId: req.body.locationId,
      partId: req.body.partId,
      countedQty: req.body.countedQty,
      reason: req.body.reason,
      requestedBy: userId,
      notes: req.body.notes,
    });
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
});

// ==========================================
// 9. Alerts, Movements & Valuation Reports
// ==========================================
router.get('/alerts/low-stock', requirePermission('inventory', 'view'), async (req, res, next) => {
  try {
    const { dealershipId } = getTenantContext(req);
    const items = await getLowStockAlerts(dealershipId);
    res.json({ total: items.length, items });
  } catch (err) {
    next(err);
  }
});

router.get('/movements', requirePermission('inventory', 'view'), async (req, res, next) => {
  try {
    const { dealershipId } = getTenantContext(req);
    const items = await getMovementHistory(dealershipId, req.query);
    res.json({ total: items.length, items });
  } catch (err) {
    next(err);
  }
});

router.get('/valuation', requireFeature('inventory.wac_valuation'), requirePermission('inventory', 'view'), async (req, res, next) => {
  try {
    const { dealershipId } = getTenantContext(req);
    const report = await getValuationReport(dealershipId);
    res.json(report);
  } catch (err) {
    next(err);
  }
});

// ==========================================
// 10. Legacy Compatibility Routes
// ==========================================
// GET /api/parts (or /api/inventory)
router.get('/', requirePermission('inventory', 'view'), async (req, res, next) => {
  try {
    const { dealershipId, workshopId } = getTenantContext(req);
    const { rows } = await query(
      `SELECT 
        p.id,
        p.name,
        p.sku,
        p.oem_number,
        p.brand,
        p.category,
        p.unit,
        p.qty_on_hand,
        p.qty_reserved,
        p.reorder_at,
        p.unit_cost,
        p.selling_price,
        s.name as supplier_name
       FROM parts p
       LEFT JOIN suppliers s ON s.id = p.supplier_id
       WHERE (p.dealership_id = $1 OR p.workshop_id = $2 OR p.dealership_id IS NULL) AND p.status = 'active'
       ORDER BY p.name ASC`,
      [dealershipId, workshopId]
    );

    const items = rows.map(r => ({
      id: r.sku,
      dbId: r.id,
      name: r.name,
      sku: r.sku,
      oemNumber: r.oem_number || '',
      brand: r.brand || '',
      category: r.category,
      unit: r.unit,
      stock: Number(r.qty_on_hand),
      reserved: Number(r.qty_reserved),
      reorder: Number(r.reorder_at),
      unitCost: Number(r.unit_cost),
      sellingPrice: Number(r.selling_price),
      supplier: r.supplier_name || 'Direct',
    }));

    res.json({ total: items.length, items });
  } catch (err) {
    next(err);
  }
});

// POST /api/parts/:id/movements
router.post('/:id/movements', requirePermission('inventory', 'edit'), async (req, res, next) => {
  try {
    const { dealershipId, workshopId, userId } = getTenantContext(req);
    const { id } = req.params;
    const { movementType, quantity, notes, reference } = req.body;

    const qty = parseFloat(quantity);
    if (isNaN(qty) || qty === 0) {
      throw new ValidationError('Quantity must be a non-zero number.');
    }

    const result = await withTransaction(async (client) => {
      const { rows: partRows } = await client.query(
        `SELECT id, name, sku, qty_on_hand, unit_cost FROM parts 
         WHERE (dealership_id = $1 OR workshop_id = $2 OR dealership_id IS NULL) AND (sku = $3 OR id::text = $3)
         FOR UPDATE`,
        [dealershipId, workshopId, id]
      );

      if (partRows.length === 0) {
        throw new NotFoundError('Part');
      }

      const part = partRows[0];
      const newQty = parseFloat(part.qty_on_hand) + qty;

      if (newQty < 0) {
        throw new BusinessRuleError(
          `Insufficient stock for ${part.name} (${part.sku}): current stock is ${part.qty_on_hand}, cannot deduct ${Math.abs(qty)}.`
        );
      }

      await client.query(
        `UPDATE parts SET qty_on_hand = $1, updated_at = NOW() WHERE id = $2`,
        [newQty, part.id]
      );

      const { rows: movRows } = await client.query(
        `INSERT INTO stock_movements (
          part_id, workshop_id, dealership_id, movement_type, quantity, unit_cost, notes, recorded_by
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id, created_at`,
        [
          part.id,
          workshopId,
          dealershipId,
          movementType || (qty > 0 ? 'receive' : 'issue'),
          qty,
          part.unit_cost,
          notes || reference || null,
          userId,
        ]
      );

      return {
        movementId: movRows[0].id,
        partSku: part.sku,
        previousStock: Number(part.qty_on_hand),
        newStock: newQty,
      };
    });

    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
});

export default router;
