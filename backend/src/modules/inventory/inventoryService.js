/**
 * PitPerks Phase 2 — Comprehensive Inventory & Parts Master Service
 * Covers: Parts master, Multi-store locations, GRN receiving, WAC costing,
 * Inter-store transfers, Job dispensing, Counter sales, Returns, and Approved adjustments.
 */

import { query, withTransaction } from '../../shared/db.js';
import { getNextSequence } from '../../shared/sequence.js';
import { calculateWeightedAverageCost } from './valuationService.js';
import { requestApproval } from '../../shared/approvalEngine.js';
import { logAudit } from '../../middleware/audit.js';
import { postSynchronousJournalEntry, toMinorUnits, fromMinorUnits } from '../accounts/ledgerService.js';
import { BusinessRuleError, ForbiddenError, NotFoundError, ValidationError, ConflictError } from '../../shared/errors.js';

/**
 * List all physical inventory warehouse/store locations for a dealership
 */
export async function listLocations(dealershipId) {
  const { rows } = await query(
    `SELECT id, dealership_id, workshop_id, code, name, type, description, is_active, created_at
     FROM inventory_locations
     WHERE dealership_id = $1
     ORDER BY code ASC`,
    [dealershipId]
  );
  return rows;
}

/**
 * Retrieve parts catalog with per-location stock levels and bin locations
 */
export async function listPartsCatalog(dealershipId, { search, category, locationId, lowStockOnly } = {}) {
  let sql = `
    SELECT 
      p.id,
      p.dealership_id,
      p.name,
      p.sku,
      p.oem_number,
      p.brand,
      p.category,
      p.unit,
      p.unit_cost,
      p.selling_price,
      p.qty_on_hand,
      p.qty_reserved,
      p.reorder_at,
      p.status,
      s.name as supplier_name,
      COALESCE(
        json_agg(
          json_build_object(
            'locationId', loc.id,
            'locationCode', loc.code,
            'locationName', loc.name,
            'locationType', loc.type,
            'qtyOnHand', pls.qty_on_hand,
            'qtyReserved', pls.qty_reserved,
            'unitCost', pls.unit_cost,
            'binLocation', pls.bin_location,
            'minReorderLevel', pls.min_reorder_level
          )
        ) FILTER (WHERE loc.id IS NOT NULL), '[]'::json
      ) as locations
    FROM parts p
    LEFT JOIN suppliers s ON s.id = p.supplier_id
    LEFT JOIN part_location_stocks pls ON pls.part_id = p.id
    LEFT JOIN inventory_locations loc ON loc.id = pls.location_id
    WHERE (p.dealership_id = $1 OR p.dealership_id IS NULL) AND p.status = 'active'
  `;
  const params = [dealershipId];

  if (search) {
    params.push(`%${search}%`);
    sql += ` AND (p.name ILIKE $${params.length} OR p.sku ILIKE $${params.length} OR p.oem_number ILIKE $${params.length})`;
  }

  if (category) {
    params.push(category);
    sql += ` AND p.category = $${params.length}`;
  }

  sql += ` GROUP BY p.id, s.name ORDER BY p.name ASC`;

  const { rows } = await query(sql, params);

  let results = rows.map(r => ({
    id: r.id,
    name: r.name,
    sku: r.sku,
    oemNumber: r.oem_number || '',
    brand: r.brand || '',
    category: r.category,
    unit: r.unit,
    unitCost: Number(r.unit_cost),
    sellingPrice: Number(r.selling_price),
    totalStock: Number(r.qty_on_hand),
    reservedStock: Number(r.qty_reserved),
    reorderLevel: Number(r.reorder_at),
    supplier: r.supplier_name || 'Direct',
    locations: r.locations || [],
  }));

  if (locationId) {
    results = results.filter(p => p.locations.some(l => l.locationId === locationId));
  }

  if (lowStockOnly) {
    results = results.filter(p => p.totalStock <= p.reorderLevel);
  }

  return results;
}

/**
 * Create or update a part master record
 */
export async function createOrUpdatePart(dealershipId, partData, userId) {
  const {
    id,
    name,
    sku,
    oemNumber,
    brand,
    category = 'mechanical',
    unit = 'piece',
    unitCost = 0,
    sellingPrice = 0,
    reorderAt = 0,
    supplierId,
    initialLocationId,
    initialQty = 0,
    binLocation,
  } = partData;

  if (!name || !sku) {
    throw new ValidationError('Part name and SKU are mandatory.');
  }

  return withTransaction(async (client) => {
    let partId = id;

    if (partId) {
      // Update
      const { rows } = await client.query(
        `UPDATE parts SET
          name = $1, sku = $2, oem_number = $3, brand = $4, category = $5,
          unit = $6, selling_price = $7, reorder_at = $8, supplier_id = $9, updated_at = NOW()
         WHERE id = $10 AND (dealership_id = $11 OR dealership_id IS NULL)
         RETURNING *`,
        [name, sku, oemNumber, brand, category, unit, sellingPrice, reorderAt, supplierId || null, partId, dealershipId]
      );
      if (rows.length === 0) throw new NotFoundError('Part');
    } else {
      // Insert
      const { rows: existing } = await client.query(
        `SELECT id FROM parts WHERE (dealership_id = $1 OR dealership_id IS NULL) AND sku = $2`,
        [dealershipId, sku]
      );
      if (existing.length > 0) {
        throw new ConflictError(`Part with SKU '${sku}' already exists in this dealership.`);
      }

      // Find first workshop for dealership
      const { rows: wsRows } = await client.query(
        `SELECT id FROM workshops WHERE dealership_id = $1 LIMIT 1`,
        [dealershipId]
      );
      const workshopId = wsRows[0]?.id || '00000000-0000-0000-0000-000000000001';

      const { rows } = await client.query(
        `INSERT INTO parts (
          dealership_id, workshop_id, name, sku, oem_number, brand, category,
          unit, unit_cost, selling_price, qty_on_hand, reorder_at, supplier_id
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
        RETURNING *`,
        [
          dealershipId,
          workshopId,
          name,
          sku,
          oemNumber,
          brand,
          category,
          unit,
          unitCost,
          sellingPrice,
          initialQty,
          reorderAt,
          supplierId || null,
        ]
      );
      partId = rows[0].id;

      // Seed initial location stock if provided
      if (initialLocationId) {
        await client.query(
          `INSERT INTO part_location_stocks (
            dealership_id, part_id, location_id, qty_on_hand, unit_cost, bin_location, min_reorder_level
          ) VALUES ($1, $2, $3, $4, $5, $6, $7)
          ON CONFLICT (part_id, location_id) DO UPDATE SET
            qty_on_hand = EXCLUDED.qty_on_hand,
            unit_cost = EXCLUDED.unit_cost,
            bin_location = EXCLUDED.bin_location`,
          [dealershipId, partId, initialLocationId, initialQty, unitCost, binLocation || 'A-01-B1', reorderAt]
        );
      }
    }

    await logAudit({
      dealershipId,
      departmentCode: 'DEP-PRT',
      userId,
      action: id ? 'PART_UPDATED' : 'PART_CREATED',
      entityType: 'parts',
      entityId: partId,
      details: `${id ? 'Updated' : 'Created'} part master ${name} (${sku})`,
    });

    return { id: partId, sku, name };
  });
}

/**
 * Process Goods Receipt Note (GRN) with Per-Store WAC calculation and duplicate prevention
 */
export async function receiveGoods({
  dealershipId,
  workshopId,
  supplierId,
  locationId,
  deliveryChallan,
  supplierInvoice,
  purchaseOrderId,
  items = [],
  notes,
  receivedBy,
  idempotencyKey,
}) {
  if (!supplierId || !locationId || !deliveryChallan) {
    throw new ValidationError('Supplier, receiving location, and delivery challan number are required.');
  }

  if (!items || items.length === 0) {
    throw new ValidationError('At least one part item must be received in the GRN.');
  }

  // Check duplicate challan
  const { rows: dupRows } = await query(
    `SELECT id, grn_number FROM goods_receipt_notes 
     WHERE dealership_id = $1 AND delivery_challan = $2 AND supplier_id = $3`,
    [dealershipId, deliveryChallan, supplierId]
  );
  if (dupRows.length > 0) {
    throw new ConflictError(
      `Delivery challan '${deliveryChallan}' from this supplier has already been received under GRN ${dupRows[0].grn_number}.`
    );
  }

  return withTransaction(async (client) => {
    // 1. Generate concurrency-safe GRN number
    const grnNumber = await getNextSequence({
      dealershipId,
      departmentCode: 'DEP-PRT',
      documentType: 'grn',
      client,
    });

    // 2. Calculate totals
    let grnTotalAmount = 0;
    for (const item of items) {
      const qty = parseFloat(item.quantity) || 0;
      const cost = parseFloat(item.unitCost) || 0;
      if (qty <= 0 || cost < 0) {
        throw new ValidationError(`Invalid quantity (${qty}) or cost (${cost}) for part.`);
      }
      grnTotalAmount += qty * cost;
    }

    // 3. Insert goods_receipt_notes header
    const { rows: grnRows } = await client.query(
      `INSERT INTO goods_receipt_notes (
        dealership_id, workshop_id, grn_number, purchase_order_id, supplier_id,
        location_id, delivery_challan, supplier_invoice, total_amount, notes, received_by
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
      RETURNING *`,
      [
        dealershipId,
        workshopId || null,
        grnNumber,
        purchaseOrderId || null,
        supplierId,
        locationId,
        deliveryChallan,
        supplierInvoice || null,
        grnTotalAmount,
        notes || null,
        receivedBy,
      ]
    );
    const grn = grnRows[0];

    // 4. Process each received item line
    const receivedLines = [];
    for (const item of items) {
      const qty = parseFloat(item.quantity);
      const unitCost = parseFloat(item.unitCost);
      const lineTotal = Number((qty * unitCost).toFixed(2));
      const partId = item.partId;

      // Lock tenant-wide part record FOR UPDATE to calculate tenant-wide moving WAC
      const { rows: partRows } = await client.query(
        `SELECT id, name, sku, qty_on_hand, unit_cost FROM parts WHERE id = $1 FOR UPDATE`,
        [partId]
      );
      if (partRows.length === 0) throw new NotFoundError('Part');

      const currentTenantQty = parseFloat(partRows[0].qty_on_hand) || 0;
      const currentTenantCost = parseFloat(partRows[0].unit_cost) || 0;

      // Compute new Tenant-Wide Moving WAC across all stores
      const newTenantWac = calculateWeightedAverageCost({
        currentQty: currentTenantQty,
        currentCost: currentTenantCost,
        receivedQty: qty,
        receivedCost: unitCost,
      });

      // Update aggregate parts table with new quantity and new tenant-wide moving WAC
      await client.query(
        `UPDATE parts 
         SET qty_on_hand = qty_on_hand + $1, unit_cost = $2, updated_at = NOW()
         WHERE id = $3`,
        [qty, newTenantWac, partId]
      );

      // Lock current store location stock for update
      const { rows: locStockRows } = await client.query(
        `SELECT id, qty_on_hand, unit_cost, bin_location 
         FROM part_location_stocks
         WHERE part_id = $1 AND location_id = $2
         FOR UPDATE`,
        [partId, locationId]
      );

      let currentStoreQty = 0;
      let binLoc = item.binLocation || null;

      if (locStockRows.length > 0) {
        currentStoreQty = parseFloat(locStockRows[0].qty_on_hand) || 0;
        binLoc = binLoc || locStockRows[0].bin_location;
      }

      const newStoreQty = currentStoreQty + qty;

      // Update part_location_stocks for the receiving store
      await client.query(
        `INSERT INTO part_location_stocks (
          dealership_id, part_id, location_id, qty_on_hand, unit_cost, bin_location
        ) VALUES ($1, $2, $3, $4, $5, $6)
        ON CONFLICT (part_id, location_id) DO UPDATE SET
          qty_on_hand = $4,
          unit_cost = $5,
          bin_location = COALESCE($6, part_location_stocks.bin_location),
          updated_at = NOW()`,
        [dealershipId, partId, locationId, newStoreQty, newTenantWac, binLoc]
      );

      // Synchronize tenant-wide WAC across all other location holdings for this part
      await client.query(
        `UPDATE part_location_stocks 
         SET unit_cost = $1, updated_at = NOW() 
         WHERE part_id = $2 AND dealership_id = $3`,
        [newTenantWac, partId, dealershipId]
      );

      // Insert line
      const { rows: lineRows } = await client.query(
        `INSERT INTO goods_receipt_lines (
          grn_id, part_id, po_line_id, quantity_received, unit_cost, total_cost, bin_location
        ) VALUES ($1, $2, $3, $4, $5, $6, $7)
        RETURNING *`,
        [grn.id, partId, item.poLineId || null, qty, unitCost, lineTotal, binLoc]
      );
      receivedLines.push(lineRows[0]);

      // Record stock movement
      await client.query(
        `INSERT INTO stock_movements (
          workshop_id, dealership_id, part_id, location_id, grn_id, purchase_order_id,
          movement_type, quantity, unit_cost, reference, notes, recorded_by
        ) VALUES ($1, $2, $3, $4, $5, $6, 'receive', $7, $8, $9, $10, $11)`,
        [
          workshopId || null,
          dealershipId,
          partId,
          locationId,
          grn.id,
          purchaseOrderId || null,
          qty,
          unitCost,
          grnNumber,
          `GRN Receipt from ${deliveryChallan}`,
          receivedBy,
        ]
      );

      // If po_line_id present, update purchase_order_lines
      if (item.poLineId) {
        await client.query(
          `UPDATE purchase_order_lines 
           SET qty_received = qty_received + $1 
           WHERE id = $2`,
          [qty, item.poLineId]
        );
      }
    }

    // 5. Update purchase_orders status if linked
    if (purchaseOrderId) {
      const { rows: poLineSummary } = await client.query(
        `SELECT 
          SUM(qty_ordered) as total_ordered,
          SUM(qty_received) as total_received
         FROM purchase_order_lines
         WHERE purchase_order_id = $1`,
        [purchaseOrderId]
      );

      const ordered = parseFloat(poLineSummary[0]?.total_ordered || 0);
      const received = parseFloat(poLineSummary[0]?.total_received || 0);

      const newPoStatus = received >= ordered ? 'received' : 'partially_received';
      await client.query(
        `UPDATE purchase_orders 
         SET status = $1, received_at = CASE WHEN $1 = 'received' THEN NOW() ELSE received_at END, updated_at = NOW()
         WHERE id = $2`,
        [newPoStatus, purchaseOrderId]
      );
    }

    await logAudit({
      dealershipId,
      departmentCode: 'DEP-PRT',
      userId: receivedBy,
      action: 'GRN_POSTED',
      entityType: 'goods_receipt_notes',
      entityId: grn.id,
      details: `Posted GRN ${grnNumber} for Challan ${deliveryChallan} (Total: PKR ${grnTotalAmount.toLocaleString()})`,
    });

    return {
      grnId: grn.id,
      grnNumber,
      totalAmount: grnTotalAmount,
      linesCount: receivedLines.length,
    };
  });
}

/**
 * One-Step Immediate Inter-Store Transfer
 * Transfers parts between locations within the same tenant.
 * Guarantees zero net quantity change for the dealership.
 */
export async function transferStock({
  dealershipId,
  fromLocationId,
  toLocationId,
  partId,
  quantity,
  notes,
  transferredBy,
}) {
  const qty = parseFloat(quantity);
  if (isNaN(qty) || qty <= 0) {
    throw new ValidationError('Transfer quantity must be greater than zero.');
  }

  if (fromLocationId === toLocationId) {
    throw new ValidationError('Source and destination locations cannot be identical.');
  }

  return withTransaction(async (client) => {
    // 1. Lock source store stock
    const { rows: srcRows } = await client.query(
      `SELECT pls.id, pls.qty_on_hand, pls.unit_cost, p.name, p.sku
       FROM part_location_stocks pls
       JOIN parts p ON p.id = pls.part_id
       WHERE pls.part_id = $1 AND pls.location_id = $2 AND pls.dealership_id = $3
       FOR UPDATE`,
      [partId, fromLocationId, dealershipId]
    );

    if (srcRows.length === 0 || parseFloat(srcRows[0].qty_on_hand) < qty) {
      const avail = srcRows.length > 0 ? srcRows[0].qty_on_hand : 0;
      throw new BusinessRuleError(
        `Insufficient stock in source location: available ${avail}, requested transfer ${qty}.`
      );
    }

    const srcStock = srcRows[0];
    const transferUnitCost = parseFloat(srcStock.unit_cost) || 0;

    // 2. Lock destination store stock (insert if row doesn't exist yet)
    let { rows: dstRows } = await client.query(
      `SELECT id, qty_on_hand, unit_cost
       FROM part_location_stocks
       WHERE part_id = $1 AND location_id = $2 AND dealership_id = $3
       FOR UPDATE`,
      [partId, toLocationId, dealershipId]
    );

    let dstQty = 0;
    let dstCost = 0;

    if (dstRows.length > 0) {
      dstQty = parseFloat(dstRows[0].qty_on_hand) || 0;
      dstCost = parseFloat(dstRows[0].unit_cost) || 0;
    } else {
      await client.query(
        `INSERT INTO part_location_stocks (dealership_id, part_id, location_id, qty_on_hand, unit_cost)
         VALUES ($1, $2, $3, 0, $4)
         ON CONFLICT (part_id, location_id) DO NOTHING`,
        [dealershipId, partId, toLocationId, transferUnitCost]
      );
    }

    // 3. Tenant-wide WAC policy: Unit cost remains invariant during inter-store movements within the same tenant
    const newDstWac = transferUnitCost;

    // 4. Generate sequence
    const transferNumber = await getNextSequence({
      dealershipId,
      departmentCode: 'DEP-PRT',
      documentType: 'transfer',
      client,
    });

    // 5. Decrement source location
    const newSrcQty = parseFloat(srcStock.qty_on_hand) - qty;
    await client.query(
      `UPDATE part_location_stocks 
       SET qty_on_hand = $1, updated_at = NOW() 
       WHERE part_id = $2 AND location_id = $3`,
      [newSrcQty, partId, fromLocationId]
    );

    // 6. Increment destination location
    const newDstQty = dstQty + qty;
    await client.query(
      `UPDATE part_location_stocks 
       SET qty_on_hand = $1, unit_cost = $2, updated_at = NOW() 
       WHERE part_id = $3 AND location_id = $4`,
      [newDstQty, newDstWac, partId, toLocationId]
    );

    // 7. Insert stock_transfers record
    const { rows: trfRows } = await client.query(
      `INSERT INTO stock_transfers (
        dealership_id, transfer_number, from_location_id, to_location_id,
        part_id, quantity, unit_cost, transferred_by, notes
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
      RETURNING *`,
      [
        dealershipId,
        transferNumber,
        fromLocationId,
        toLocationId,
        partId,
        qty,
        transferUnitCost,
        transferredBy,
        notes || null,
      ]
    );

    // 8. Record paired stock movements
    await client.query(
      `INSERT INTO stock_movements (
        dealership_id, part_id, location_id, transfer_id, movement_type,
        quantity, unit_cost, reference, notes, recorded_by
      ) VALUES 
        ($1, $2, $3, $4, 'transfer_out', $5, $6, $7, $8, $9),
        ($1, $2, $10, $4, 'transfer_in', $11, $12, $7, $8, $9)`,
      [
        dealershipId,
        partId,
        fromLocationId,
        trfRows[0].id,
        -qty,
        transferUnitCost,
        transferNumber,
        notes || `Transfer to ${toLocationId}`,
        transferredBy,
        toLocationId,
        qty,
        newDstWac,
      ]
    );

    await logAudit({
      dealershipId,
      departmentCode: 'DEP-PRT',
      userId: transferredBy,
      action: 'STOCK_TRANSFERRED',
      entityType: 'stock_transfers',
      entityId: trfRows[0].id,
      details: `Transferred ${qty} of ${srcStock.name} (${transferNumber}) from store ${fromLocationId} to ${toLocationId}`,
    });

    return {
      transferId: trfRows[0].id,
      transferNumber,
      partName: srcStock.name,
      transferredQuantity: qty,
      sourceRemaining: newSrcQty,
      destinationTotal: newDstQty,
      destinationWac: newDstWac,
    };
  });
}

/**
 * Issue parts to a job card / work order
 */
export async function issueToJob({
  dealershipId,
  workshopId,
  workOrderId,
  locationId,
  items = [],
  issuedBy,
  notes,
}) {
  if (!workOrderId || !locationId || items.length === 0) {
    throw new ValidationError('Work order ID, issuing location, and items are required.');
  }

  return withTransaction(async (client) => {
    // Validate work order
    const { rows: woRows } = await client.query(
      `SELECT wo.id, wo.status FROM work_orders wo
       JOIN workshops w ON w.id = wo.workshop_id
       WHERE wo.id = $1 AND (w.dealership_id = $2 OR w.dealership_id IS NULL)
       FOR UPDATE OF wo`,
      [workOrderId, dealershipId]
    );

    if (woRows.length === 0) throw new NotFoundError('Work order');
    const wo = woRows[0];
    if (['completed', 'invoiced', 'cancelled'].includes(wo.status)) {
      throw new BusinessRuleError(`Cannot issue parts to a work order with status '${wo.status}'.`);
    }

    const issueNumber = await getNextSequence({
      dealershipId,
      departmentCode: 'DEP-MEC',
      documentType: 'issue',
      client,
    });

    const issuedLines = [];

    for (const item of items) {
      const qty = parseFloat(item.quantity);
      if (qty <= 0) throw new ValidationError('Issued quantity must be greater than zero.');
      const partId = item.partId;

      // Lock store stock
      const { rows: plsRows } = await client.query(
        `SELECT pls.id, pls.qty_on_hand, pls.unit_cost, p.name, p.sku, p.unit, p.category, p.selling_price
         FROM part_location_stocks pls
         JOIN parts p ON p.id = pls.part_id
         WHERE pls.part_id = $1 AND pls.location_id = $2
         FOR UPDATE`,
        [partId, locationId]
      );

      if (plsRows.length === 0 || parseFloat(plsRows[0].qty_on_hand) < qty) {
        const avail = plsRows.length > 0 ? plsRows[0].qty_on_hand : 0;
        throw new BusinessRuleError(
          `Insufficient stock for ${plsRows[0]?.name || partId}: available ${avail}, requested ${qty}.`
        );
      }

      const pStock = plsRows[0];
      const newQtyOnHand = parseFloat(pStock.qty_on_hand) - qty;

      // Decrement store stock
      await client.query(
        `UPDATE part_location_stocks SET qty_on_hand = $1, updated_at = NOW() WHERE id = $2`,
        [newQtyOnHand, pStock.id]
      );

      // Decrement aggregate parts
      await client.query(
        `UPDATE parts SET qty_on_hand = qty_on_hand - $1, updated_at = NOW() WHERE id = $2`,
        [qty, partId]
      );

      // Record movement
      await client.query(
        `INSERT INTO stock_movements (
          workshop_id, dealership_id, part_id, location_id, work_order_id,
          movement_type, quantity, unit_cost, reference, notes, recorded_by
        ) VALUES ($1, $2, $3, $4, $5, 'job_issue', $6, $7, $8, $9, $10)`,
        [
          workshopId || null,
          dealershipId,
          partId,
          locationId,
          workOrderId,
          -qty,
          pStock.unit_cost,
          issueNumber,
          notes || `Issued to Job Card ${workOrderId.slice(0, 8)}`,
          issuedBy,
        ]
      );

      issuedLines.push({
        partId,
        partName: pStock.name,
        quantity: qty,
        unitCost: Number(pStock.unit_cost),
        sellingPrice: Number(pStock.selling_price),
      });
    }

    await logAudit({
      dealershipId,
      departmentCode: 'DEP-MEC',
      userId: issuedBy,
      action: 'PARTS_ISSUED_TO_JOB',
      entityType: 'work_orders',
      entityId: workOrderId,
      details: `Issued ${issuedLines.length} part(s) under issue ${issueNumber} to Work Order ${workOrderId.slice(0, 8)}`,
    });

    return {
      issueNumber,
      workOrderId,
      issuedLines,
    };
  });
}

/**
 * Process Counter Sales with invoice creation
 */
export async function createCounterSale({
  dealershipId,
  workshopId,
  customerName,
  customerPhone,
  customerId = null,
  allowPriceOverride = false,
  transaction = null,
  locationId,
  items = [],
  soldBy,
  notes,
}) {
  if (!customerName || !workshopId || !locationId || !Array.isArray(items) || !items.length || items.length > 100) {
    throw new ValidationError('Customer name, dispensing location, and items are required.');
  }

  if (new Set(items.map(item => String(item?.partId).toLowerCase())).size !== items.length) {
    throw new ValidationError('Combine repeated parts into one sale line.');
  }
  const create = async (client) => {
    const { rows: locations } = await client.query(
      `SELECT l.id FROM inventory_locations l JOIN workshops w ON w.id = $3 AND w.dealership_id = l.dealership_id
       WHERE l.id = $1 AND l.dealership_id = $2 AND (l.workshop_id IS NULL OR l.workshop_id = $3)
       AND l.is_active AND l.type NOT IN ('quarantine','transit') FOR SHARE OF l`,
      [locationId, dealershipId, workshopId]
    );
    if (!locations.length) throw new NotFoundError('Selling location');
    if (customerId) {
      const { rows } = await client.query(
        'SELECT full_name, phone FROM customers WHERE id = $1 AND workshop_id = $2', [customerId, workshopId]
      );
      if (!rows.length) throw new NotFoundError('Customer');
      ({ full_name: customerName, phone: customerPhone } = rows[0]);
    }
    const saleNumber = await getNextSequence({
      dealershipId,
      departmentCode: 'DEP-PRT',
      documentType: 'counter_sale',
      client,
    });

    let subtotalPaisa = 0n;
    let costPaisa = 0n;
    const saleLinesToInsert = [];
    const overrides = [];

    for (const item of [...items].sort((a, b) => String(a?.partId).localeCompare(String(b?.partId)))) {
      const qty = Number(item?.quantity);
      if (!item?.partId || !/^(?:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i.test(item.partId)
        || !Number.isFinite(qty) || qty <= 0 || qty >= 1e7 || Math.abs(qty * 1000 - Math.round(qty * 1000)) > 0.000001) {
        throw new ValidationError('Each item needs a part and a positive quantity with up to three decimals.');
      }
      const partId = item.partId;

      // Lock store stock
      const { rows: plsRows } = await client.query(
        `SELECT pls.id, pls.qty_on_hand, pls.qty_reserved, pls.unit_cost, p.name, p.sku, p.selling_price, p.category, p.unit
         FROM part_location_stocks pls
         JOIN parts p ON p.id = pls.part_id
         WHERE pls.part_id = $1 AND pls.location_id = $2 AND pls.dealership_id = $3
           AND p.dealership_id = $3 AND p.status = 'active'
         FOR UPDATE OF pls, p`,
        [partId, locationId, dealershipId]
      );

      const avail = plsRows.length ? Number(plsRows[0].qty_on_hand) - Number(plsRows[0].qty_reserved) : 0;
      if (Math.round(avail * 1000) < Math.round(qty * 1000)) {
        throw new BusinessRuleError(
          `Insufficient stock for ${plsRows[0]?.name || partId}: available ${avail}, requested ${qty}.`
        );
      }

      const pStock = plsRows[0];
      const configuredPrice = Number(pStock.selling_price);
      if (transaction && !Number.isInteger(qty) && !['fluids', 'paint'].includes(pStock.category)
        && !/^(l|litre|liter|ml|kg|g|liters|litres)$/i.test(pStock.unit)) {
        throw new ValidationError(`${pStock.name} must be sold in whole units.`);
      }
      if (item.expectedUnitPrice != null && Number(item.expectedUnitPrice) !== configuredPrice) {
        throw new ConflictError(`Price changed for ${pStock.name} (${pStock.sku}). Refresh the order before retrying.`);
      }
      const unitPrice = item.unitPrice == null ? configuredPrice : Number(item.unitPrice);
      if (!Number.isFinite(unitPrice) || unitPrice < 0 || unitPrice >= 1e10 ||
          Math.abs(unitPrice * 100 - Math.round(unitPrice * 100)) > 0.0001) {
        throw new ValidationError('Enter a valid selling price with up to two decimals.');
      }
      if (unitPrice !== configuredPrice) {
        if (!allowPriceOverride) throw new ForbiddenError('Counter-sale price overrides require separate permission.');
        overrides.push({ partId, configuredPrice, unitPrice });
      }
      const unitCost = pStock.unit_cost;
      const quantityMilli = BigInt(Math.round(qty * 1000));
      const linePaisa = (quantityMilli * toMinorUnits(unitPrice) + 500n) / 1000n;
      const lineCostPaisa = (quantityMilli * toMinorUnits(unitCost) + 500n) / 1000n;
      const lineTotal = fromMinorUnits(linePaisa);
      subtotalPaisa += linePaisa;
      costPaisa += lineCostPaisa;

      // Decrement stock
      const newQty = parseFloat(pStock.qty_on_hand) - qty;
      await client.query(
        `UPDATE part_location_stocks SET qty_on_hand = $1, updated_at = NOW() WHERE id = $2`,
        [newQty, pStock.id]
      );
      await client.query(
        `UPDATE parts SET qty_on_hand = qty_on_hand - $1, updated_at = NOW() WHERE id = $2`,
        [qty, partId]
      );

      saleLinesToInsert.push({
        partId,
        description: pStock.name,
        quantity: qty,
        unitPrice,
        unitCost,
        lineTotal,
      });
    }

    // Preserve the existing untaxed counter-sale pricing contract. Tax-inclusive
    // and taxable checkout require a separate pricing/reconciliation review.
    const subtotal = fromMinorUnits(subtotalPaisa);
    const taxAmount = 0;
    const totalAmount = subtotal;
    if (subtotalPaisa <= 0n) throw new ValidationError('Counter sale must have a positive total.');
    toMinorUnits(subtotal);
    toMinorUnits(fromMinorUnits(costPaisa));

    // Insert counter_sales
    const { rows: csRows } = await client.query(
      `INSERT INTO counter_sales (
        dealership_id, workshop_id, sale_number, customer_name, customer_phone,
        location_id, subtotal, tax_amount, total_amount, sold_by, status, notes
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'unpaid', $11)
      RETURNING *`,
      [
        dealershipId,
        workshopId || null,
        saleNumber,
        customerName,
        customerPhone || null,
        locationId,
        subtotal,
        taxAmount,
        totalAmount,
        soldBy,
        notes || null,
      ]
    );
    const counterSale = csRows[0];

    // Insert counter_sale_lines and movements
    for (const line of saleLinesToInsert) {
      await client.query(
        `INSERT INTO counter_sale_lines (
          counter_sale_id, part_id, quantity, unit_price, unit_cost, line_total
        ) VALUES ($1, $2, $3, $4, $5, $6)`,
        [counterSale.id, line.partId, line.quantity, line.unitPrice, line.unitCost, line.lineTotal]
      );

      await client.query(
        `INSERT INTO stock_movements (
          workshop_id, dealership_id, part_id, location_id, counter_sale_id,
          movement_type, quantity, unit_cost, reference, notes, recorded_by
        ) VALUES ($1, $2, $3, $4, $5, 'counter_sale', $6, $7, $8, $9, $10)`,
        [
          workshopId || null,
          dealershipId,
          line.partId,
          locationId,
          counterSale.id,
          -line.quantity,
          line.unitCost,
          saleNumber,
          `Counter Sale to ${customerName}`,
          soldBy,
        ]
      );
    }

    // Link to invoice sequence so cashier can collect payment
    const invoiceNumber = await getNextSequence({
      dealershipId,
      departmentCode: 'DEP-ACC',
      documentType: 'sales_invoice',
      client,
    });

    const { rows: invRows } = await client.query(
      `INSERT INTO invoices (
        workshop_id, reference, customer_id, subtotal,
        tax_amount, total, status, created_by, issued_at
      ) VALUES ($1, $2, $3, $4, $5, $6, 'issued', $7, NOW())
      RETURNING id`,
      [workshopId, invoiceNumber, customerId, subtotal, taxAmount, totalAmount, soldBy]
    );

    await client.query(
      `UPDATE counter_sales SET invoice_id = $1 WHERE id = $2`,
      [invRows[0].id, counterSale.id]
    );

    for (const [index, line] of saleLinesToInsert.entries()) {
      await client.query(
        `INSERT INTO invoice_line_items (invoice_id, item_type, description, quantity, unit_price, line_total, sort_order)
         VALUES ($1,'part',$2,$3,$4,$5,$6)`,
        [invRows[0].id, line.description, line.quantity, line.unitPrice, line.lineTotal, index]
      );
    }

    // Accrual recognition and inventory cost are posted inside the same
    // transaction as the stock movement and invoice. Checkout subsequently
    // clears the receivable, rather than recognizing revenue a second time.
    const { rows: ledgerAccounts } = await client.query(
      `SELECT id, account_code, account_type FROM chart_of_accounts
       WHERE dealership_id=$1 AND account_code=ANY($2::text[]) AND is_active`,
      [dealershipId, ['1050','4020','5020','1070']]
    );
    const accounts = new Map(ledgerAccounts.map(account => [account.account_code, account]));
    const account = (code, type) => {
      const value = accounts.get(code);
      if (value?.account_type !== type) throw new ConflictError('Missing or misconfigured counter-sale GL account '+code);
      return value.id;
    };
    const lines = [
      { accountId: account('1050','asset'), debitAmount: subtotal,
        ...(customerId ? { partyType: 'customer', partyId: customerId } : {}) },
      { accountId: account('4020','revenue'), creditAmount: subtotal },
    ];
    if (costPaisa > 0n) {
      const cost = fromMinorUnits(costPaisa);
      lines.push({ accountId: account('5020','cogs'), debitAmount: cost },
                 { accountId: account('1070','asset'), creditAmount: cost });
    }
    const recognition = await postSynchronousJournalEntry(client, {
      dealershipId, departmentCode:'DEP-PRT', referenceType:'invoice',
      referenceId:invRows[0].id, narration:'Counter sale '+saleNumber,
      user:{id:soldBy}, lines,
    });

    await logAudit({
      client, workshopId, dealershipId,
      metadata: { saleNumber, totalAmount, overrides, journalEntryId:recognition.id, cost:fromMinorUnits(costPaisa) },
      departmentCode: 'DEP-PRT',
      userId: soldBy,
      action: 'COUNTER_SALE_CREATED',
      entityType: 'counter_sales',
      entityId: counterSale.id,
      details: `Created Counter Sale ${saleNumber} for ${customerName} (Total: PKR ${totalAmount.toLocaleString()})`,
    });

    return {
      counterSaleId: counterSale.id,
      saleNumber,
      invoiceNumber,
      invoiceId: invRows[0].id,
      totalAmount: Number(totalAmount),
      journalEntryId: recognition.id,
      status: 'unpaid',
    };
  };
  return transaction ? create(transaction) : withTransaction(create);
}

/**
 * Multi-Channel Stock Returns (Job return, Supplier return, Customer return)
 */
export async function processReturn({
  dealershipId,
  returnType,
  locationId,
  partId,
  quantity,
  referenceId,
  reason,
  returnedBy,
}) {
  const qty = parseFloat(quantity);
  if (isNaN(qty) || qty <= 0) throw new ValidationError('Return quantity must be greater than zero.');
  if (!reason || reason.trim().length < 5) throw new ValidationError('A detailed reason is required for return.');

  const validTypes = ['job_return', 'supplier_return', 'customer_return'];
  if (!validTypes.includes(returnType)) {
    throw new ValidationError(`Invalid return type. Must be one of: ${validTypes.join(', ')}`);
  }

  return withTransaction(async (client) => {
    const returnNumber = await getNextSequence({
      dealershipId,
      departmentCode: 'DEP-PRT',
      documentType: 'return',
      client,
    });

    // Lock store stock
    const { rows: plsRows } = await client.query(
      `SELECT pls.id, pls.qty_on_hand, pls.unit_cost, p.name, p.sku
       FROM part_location_stocks pls
       JOIN parts p ON p.id = pls.part_id
       WHERE pls.part_id = $1 AND pls.location_id = $2
       FOR UPDATE`,
      [partId, locationId]
    );

    let currentQty = plsRows.length > 0 ? parseFloat(plsRows[0].qty_on_hand) : 0;
    let unitCost = plsRows.length > 0 ? parseFloat(plsRows[0].unit_cost) : 0;

    let deltaStock = 0;
    let movType = returnType;

    if (returnType === 'job_return' || returnType === 'customer_return') {
      // Stock goes BACK into the warehouse (+)
      deltaStock = qty;
    } else if (returnType === 'supplier_return') {
      // Stock leaves warehouse to supplier (-)
      if (currentQty < qty) {
        throw new BusinessRuleError(
          `Insufficient stock to return to supplier: available ${currentQty}, requested ${qty}.`
        );
      }
      deltaStock = -qty;
    }

    const newQty = currentQty + deltaStock;

    // Update location stock
    await client.query(
      `INSERT INTO part_location_stocks (dealership_id, part_id, location_id, qty_on_hand, unit_cost)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (part_id, location_id) DO UPDATE SET
         qty_on_hand = $4,
         updated_at = NOW()`,
      [dealershipId, partId, locationId, newQty, unitCost]
    );

    // Update aggregate parts
    await client.query(
      `UPDATE parts SET qty_on_hand = qty_on_hand + $1, updated_at = NOW() WHERE id = $2`,
      [deltaStock, partId]
    );

    // Insert return record
    const { rows: retRows } = await client.query(
      `INSERT INTO part_returns (
        dealership_id, return_number, return_type, location_id, part_id,
        quantity, unit_cost, work_order_id, reason, returned_by
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
      RETURNING *`,
      [
        dealershipId,
        returnNumber,
        returnType,
        locationId,
        partId,
        qty,
        unitCost,
        returnType === 'job_return' ? referenceId : null,
        reason,
        returnedBy,
      ]
    );

    // Record stock movement
    await client.query(
      `INSERT INTO stock_movements (
        dealership_id, part_id, location_id, return_id, movement_type,
        quantity, unit_cost, reference, notes, recorded_by
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [
        dealershipId,
        partId,
        locationId,
        retRows[0].id,
        movType,
        deltaStock,
        unitCost,
        returnNumber,
        `${returnType}: ${reason}`,
        returnedBy,
      ]
    );

    await logAudit({
      dealershipId,
      departmentCode: 'DEP-PRT',
      userId: returnedBy,
      action: 'STOCK_RETURN_POSTED',
      entityType: 'part_returns',
      entityId: retRows[0].id,
      details: `Processed ${returnType} ${returnNumber} of ${qty} units (${reason})`,
    });

    return {
      returnId: retRows[0].id,
      returnNumber,
      returnType,
      deltaStock,
      newStoreStock: newQty,
    };
  });
}

/**
 * Submit Physical Stock Count Adjustment for Manager Approval
 */
export async function requestStockAdjustment({
  dealershipId,
  locationId,
  partId,
  countedQty,
  reason,
  requestedBy,
  notes,
}) {
  const counted = parseFloat(countedQty);
  if (isNaN(counted) || counted < 0) {
    throw new ValidationError('Counted physical quantity must be zero or positive.');
  }

  if (!reason || reason.trim().length < 5) {
    throw new ValidationError('A detailed reason for variance is required.');
  }

  return withTransaction(async (client) => {
    // 1. Fetch system quantity and unit cost
    const { rows: plsRows } = await client.query(
      `SELECT pls.qty_on_hand, pls.unit_cost, p.name, p.sku
       FROM part_location_stocks pls
       JOIN parts p ON p.id = pls.part_id
       WHERE pls.part_id = $1 AND pls.location_id = $2 AND pls.dealership_id = $3`,
      [partId, locationId, dealershipId]
    );

    if (plsRows.length === 0) {
      throw new NotFoundError('Part stock at specified location');
    }

    const systemQty = parseFloat(plsRows[0].qty_on_hand) || 0;
    const unitCost = parseFloat(plsRows[0].unit_cost) || 0;
    const variance = counted - systemQty;
    const varianceValue = Number(Math.abs(variance * unitCost).toFixed(2));

    const adjustmentNumber = await getNextSequence({
      dealershipId,
      departmentCode: 'DEP-PRT',
      documentType: 'adjustment',
      client,
    });

    // 2. Insert stock_adjustments with status 'pending_approval'
    const { rows: adjRows } = await client.query(
      `INSERT INTO stock_adjustments (
        dealership_id, adjustment_number, location_id, part_id,
        system_qty, counted_qty, variance, unit_cost, total_variance_value,
        reason, status, requested_by, notes
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'pending_approval', $11, $12)
      RETURNING *`,
      [
        dealershipId,
        adjustmentNumber,
        locationId,
        partId,
        systemQty,
        counted,
        variance,
        unitCost,
        varianceValue,
        reason,
        requestedBy,
        notes || null,
      ]
    );
    const adjustment = adjRows[0];

    // 3. Submit to central Phase 0 Approval Engine
    const approvalReq = await requestApproval({
      dealershipId,
      departmentCode: 'DEP-PRT',
      approvalCategory: 'stock_adjustment',
      referenceType: 'stock_adjustments',
      referenceId: adjustment.id,
      requestedBy,
      requestedAmount: varianceValue,
      detailsJson: {
        adjustmentNumber,
        partName: plsRows[0].name,
        sku: plsRows[0].sku,
        systemQty,
        countedQty: counted,
        variance,
        unitCost,
        varianceValue,
        reason,
      },
    });

    // 4. Link approval_id
    await client.query(
      `UPDATE stock_adjustments SET approval_id = $1 WHERE id = $2`,
      [approvalReq.id, adjustment.id]
    );

    return {
      adjustmentId: adjustment.id,
      adjustmentNumber,
      approvalId: approvalReq.id,
      systemQty,
      countedQty: counted,
      variance,
      status: 'pending_approval',
    };
  });
}

/**
 * Apply or Reject an approved stock adjustment
 */
export async function applyStockAdjustment({
  adjustmentId,
  decision,
  reason,
  decidedBy,
  dealershipId,
}) {
  return withTransaction(async (client) => {
    const { rows: adjRows } = await client.query(
      `SELECT * FROM stock_adjustments WHERE id = $1 AND dealership_id = $2 FOR UPDATE`,
      [adjustmentId, dealershipId]
    );

    if (adjRows.length === 0) throw new NotFoundError('Stock adjustment');
    const adj = adjRows[0];

    if (adj.status !== 'pending_approval') {
      throw new BusinessRuleError(`Stock adjustment has already been resolved with status '${adj.status}'.`);
    }

    if (decision === 'approved') {
      const counted = parseFloat(adj.counted_qty);
      const variance = parseFloat(adj.variance);
      const unitCost = parseFloat(adj.unit_cost);

      // Lock store stock
      const { rows: plsRows } = await client.query(
        `SELECT id, qty_on_hand FROM part_location_stocks 
         WHERE part_id = $1 AND location_id = $2 
         FOR UPDATE`,
        [adj.part_id, adj.location_id]
      );

      // Update location stock directly to counted physical quantity
      await client.query(
        `UPDATE part_location_stocks 
         SET qty_on_hand = $1, updated_at = NOW() 
         WHERE part_id = $2 AND location_id = $3`,
        [counted, adj.part_id, adj.location_id]
      );

      // Update aggregate parts table
      await client.query(
        `UPDATE parts 
         SET qty_on_hand = qty_on_hand + $1, updated_at = NOW() 
         WHERE id = $2`,
        [variance, adj.part_id]
      );

      // Insert stock movement
      const movType = variance >= 0 ? 'adjustment_gain' : 'adjustment_loss';
      await client.query(
        `INSERT INTO stock_movements (
          dealership_id, part_id, location_id, adjustment_id, movement_type,
          quantity, unit_cost, reference, notes, recorded_by
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
        [
          dealershipId,
          adj.part_id,
          adj.location_id,
          adj.id,
          movType,
          variance,
          unitCost,
          adj.adjustment_number,
          `Stock adjustment: ${reason || adj.reason}`,
          decidedBy,
        ]
      );

      // Update adjustment status
      await client.query(
        `UPDATE stock_adjustments 
         SET status = 'applied', approved_by = $1, decided_at = NOW(), updated_at = NOW()
         WHERE id = $2`,
        [decidedBy, adj.id]
      );
    } else {
      // Rejected
      await client.query(
        `UPDATE stock_adjustments 
         SET status = 'rejected', approved_by = $1, decided_at = NOW(), updated_at = NOW()
         WHERE id = $2`,
        [decidedBy, adj.id]
      );
    }

    await logAudit({
      dealershipId,
      departmentCode: 'DEP-PRT',
      userId: decidedBy,
      action: decision === 'approved' ? 'STOCK_ADJUSTMENT_APPLIED' : 'STOCK_ADJUSTMENT_REJECTED',
      entityType: 'stock_adjustments',
      entityId: adj.id,
      details: `${decision === 'approved' ? 'Applied' : 'Rejected'} stock adjustment ${adj.adjustment_number} (${reason})`,
    });

    return {
      adjustmentId: adj.id,
      adjustmentNumber: adj.adjustment_number,
      status: decision === 'approved' ? 'applied' : 'rejected',
    };
  });
}

/**
 * Low stock alerts
 */
export async function getLowStockAlerts(dealershipId) {
  const { rows } = await query(
    `SELECT 
      p.id as part_id,
      p.sku,
      p.name as part_name,
      p.category,
      p.unit,
      p.qty_on_hand as total_stock,
      p.reorder_at as overall_reorder_level,
      loc.id as location_id,
      loc.code as location_code,
      loc.name as location_name,
      pls.qty_on_hand as location_stock,
      pls.min_reorder_level,
      pls.bin_location,
      pls.unit_cost
    FROM part_location_stocks pls
    JOIN parts p ON p.id = pls.part_id
    JOIN inventory_locations loc ON loc.id = pls.location_id
    WHERE pls.dealership_id = $1 
      AND (pls.qty_on_hand <= pls.min_reorder_level OR p.qty_on_hand <= p.reorder_at)
    ORDER BY (pls.qty_on_hand - pls.min_reorder_level) ASC`,
    [dealershipId]
  );
  return rows;
}

/**
 * Movement history with drill-down to source records
 */
export async function getMovementHistory(dealershipId, { partId, locationId, limit = 50, offset = 0 } = {}) {
  let sql = `
    SELECT 
      sm.id,
      sm.moved_at,
      sm.movement_type,
      sm.quantity,
      sm.unit_cost,
      sm.reference,
      sm.notes,
      p.id as part_id,
      p.name as part_name,
      p.sku,
      p.unit,
      loc.code as location_code,
      loc.name as location_name,
      u.full_name as recorded_by_name,
      sm.grn_id,
      sm.transfer_id,
      sm.work_order_id,
      sm.counter_sale_id,
      sm.adjustment_id,
      sm.return_id
    FROM stock_movements sm
    JOIN parts p ON p.id = sm.part_id
    LEFT JOIN inventory_locations loc ON loc.id = sm.location_id
    LEFT JOIN users u ON u.id = sm.recorded_by
    WHERE sm.dealership_id = $1
  `;
  const params = [dealershipId];

  if (partId) {
    params.push(partId);
    sql += ` AND sm.part_id = $${params.length}`;
  }

  if (locationId) {
    params.push(locationId);
    sql += ` AND sm.location_id = $${params.length}`;
  }

  sql += ` ORDER BY sm.moved_at DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`;
  params.push(limit, offset);

  const { rows } = await query(sql, params);
  return rows;
}

/**
 * Inventory valuation report per store location & category
 */
export async function getValuationReport(dealershipId) {
  const { rows: allLocs } = await query(
    `SELECT id, code, name, type FROM inventory_locations WHERE dealership_id = $1 ORDER BY code ASC`,
    [dealershipId]
  );

  const locationsMap = {};
  for (const loc of allLocs) {
    locationsMap[loc.code] = {
      locationId: loc.id,
      locationCode: loc.code,
      locationName: loc.name,
      locationType: loc.type,
      categories: [],
      totalQuantity: 0,
      totalValuation: 0,
    };
  }

  const { rows } = await query(
    `SELECT 
      loc.id as location_id,
      loc.code as location_code,
      loc.name as location_name,
      loc.type as location_type,
      p.category,
      COUNT(DISTINCT pls.part_id) as total_parts_count,
      SUM(pls.qty_on_hand) as total_quantity,
      SUM(pls.qty_on_hand * pls.unit_cost) as total_valuation
    FROM part_location_stocks pls
    JOIN inventory_locations loc ON loc.id = pls.location_id
    JOIN parts p ON p.id = pls.part_id
    WHERE pls.dealership_id = $1
    GROUP BY loc.id, loc.code, loc.name, loc.type, p.category
    ORDER BY loc.code ASC, p.category ASC`,
    [dealershipId]
  );

  let grandTotalQty = 0;
  let grandTotalValuation = 0;

  for (const r of rows) {
    const qty = parseFloat(r.total_quantity) || 0;
    const val = parseFloat(r.total_valuation) || 0;
    grandTotalQty += qty;
    grandTotalValuation += val;

    if (!locationsMap[r.location_code]) {
      locationsMap[r.location_code] = {
        locationId: r.location_id,
        locationCode: r.location_code,
        locationName: r.location_name,
        locationType: r.location_type,
        categories: [],
        totalQuantity: 0,
        totalValuation: 0,
      };
    }

    locationsMap[r.location_code].categories.push({
      category: r.category,
      partsCount: parseInt(r.total_parts_count, 10),
      quantity: Number(qty.toFixed(3)),
      valuation: Number(val.toFixed(2)),
    });
    locationsMap[r.location_code].totalQuantity += qty;
    locationsMap[r.location_code].totalValuation += val;
  }

  return {
    dealershipId,
    grandTotalQuantity: Number(grandTotalQty.toFixed(3)),
    grandTotalValuation: Number(grandTotalValuation.toFixed(2)),
    locations: Object.values(locationsMap).map(loc => ({
      ...loc,
      totalQuantity: Number(loc.totalQuantity.toFixed(3)),
      totalValuation: Number(loc.totalValuation.toFixed(2)),
    })),
  };
}
