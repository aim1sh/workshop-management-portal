import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { checkConnection, closePool, query } from '../src/shared/db.js';
import { runUp } from '../src/db/migrate.js';
import { calculateWeightedAverageCost } from '../src/modules/inventory/valuationService.js';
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
  applyStockAdjustment,
  getLowStockAlerts,
  getMovementHistory,
  getValuationReport,
} from '../src/modules/inventory/inventoryService.js';

const TENANT_1_ID = '00000000-0000-0000-0000-000000000001'; // PP-01 Flagship
const TENANT_2_ID = '00000000-0000-0000-0000-000000000002'; // PP-02 Apex
const USER_DIRECTOR_ID = '00000000-0000-0000-0000-000000000010'; // Hassan Ahmed (Owner / Director)
const USER_STOREKEEPER_ID = '00000000-0000-0000-0000-000000000015'; // Bilal Qureshi (Storekeeper)

describe('PitPerks Phase 2 — Comprehensive Inventory & WAC Suite', () => {
  let mainLoc1Id;
  let mecLoc1Id;
  let bnpLoc1Id;
  let mainLoc2Id;
  let testPartId;
  let testSupplierId;

  before(async () => {
    await checkConnection();
    await runUp();

    // Fetch seeded store locations for Tenant 1
    const locs1 = await listLocations(TENANT_1_ID);
    mainLoc1Id = locs1.find((l) => l.code === 'LOC-MAIN')?.id;
    mecLoc1Id = locs1.find((l) => l.code === 'LOC-MEC')?.id;
    bnpLoc1Id = locs1.find((l) => l.code === 'LOC-BNP')?.id;

    // Fetch seeded store locations for Tenant 2
    const locs2 = await listLocations(TENANT_2_ID);
    mainLoc2Id = locs2.find((l) => l.code === 'LOC-MAIN')?.id;

    assert.ok(mainLoc1Id, 'Tenant 1 Main Location must exist');
    assert.ok(mecLoc1Id, 'Tenant 1 Mechanical Location must exist');
    assert.ok(mainLoc2Id, 'Tenant 2 Main Location must exist');

    // Create a clean test supplier for Tenant 1
    const { rows: supRows } = await query(
      `INSERT INTO suppliers (workshop_id, name, contact_name, phone, status)
       VALUES ($1, 'Indus Auto Parts Corp', 'Tariq Javed', '0300-9876543', 'active')
       RETURNING id`,
      ['00000000-0000-0000-0000-000000000001']
    );
    testSupplierId = supRows[0].id;

    // Create a distinct test part for Phase 2 verification
    const testSku = `TST-OIL-${Date.now().toString().slice(-4)}`;
    const createdPart = await createOrUpdatePart(
      TENANT_1_ID,
      {
        name: 'Synthetic Engine Oil 5W-30 (Phase 2 Test)',
        sku: testSku,
        oemNumber: '08880-80845',
        brand: 'Total Quartz',
        category: 'fluids',
        unit: 'liter',
        unitCost: 3000.0,
        sellingPrice: 4200.0,
        reorderAt: 10.0,
        supplierId: testSupplierId,
        initialLocationId: mainLoc1Id,
        initialQty: 10.0, // Initial 10 liters at PKR 3,000
        binLocation: 'A-02-C1',
      },
      USER_DIRECTOR_ID
    );
    testPartId = createdPart.id;
  });

  after(async () => {
    // Cleanup test records
    if (testPartId) {
      await query(`DELETE FROM stock_movements WHERE part_id = $1`, [testPartId]);
      await query(`DELETE FROM goods_receipt_lines WHERE part_id = $1`, [testPartId]);
      await query(`DELETE FROM stock_transfers WHERE part_id = $1`, [testPartId]);
      await query(`DELETE FROM counter_sale_lines WHERE part_id = $1`, [testPartId]);
      await query(`DELETE FROM part_returns WHERE part_id = $1`, [testPartId]);
      await query(`DELETE FROM stock_adjustments WHERE part_id = $1`, [testPartId]);
      await query(`DELETE FROM part_location_stocks WHERE part_id = $1`, [testPartId]);
      await query(`DELETE FROM parts WHERE id = $1`, [testPartId]);
    }
    if (testSupplierId) {
      await query(`DELETE FROM goods_receipt_notes WHERE supplier_id = $1`, [testSupplierId]);
      await query(`DELETE FROM suppliers WHERE id = $1`, [testSupplierId]);
    }
    await closePool();
  });

  test('1. Pure WAC Formula: 10 units @ 3,000 + 20 units @ 3,600 yields exactly PKR 3,400.00', () => {
    const wac = calculateWeightedAverageCost({
      currentQty: 10,
      currentCost: 3000,
      receivedQty: 20,
      receivedCost: 3600,
    });
    assert.equal(wac, 3400.0);
  });

  test('2. Multi-Store Locations exist for both tenants with correct codes and segregation', async () => {
    const locsTenant1 = await listLocations(TENANT_1_ID);
    const locsTenant2 = await listLocations(TENANT_2_ID);

    assert.ok(locsTenant1.length >= 3);
    assert.ok(locsTenant2.length >= 3);

    const codes1 = locsTenant1.map((l) => l.code);
    assert.ok(codes1.includes('LOC-MAIN'));
    assert.ok(codes1.includes('LOC-MEC'));
    assert.ok(codes1.includes('LOC-BNP'));

    // Tenant isolation: locsTenant1 ids must not intersect with locsTenant2 ids
    const idSet1 = new Set(locsTenant1.map((l) => l.id));
    for (const l2 of locsTenant2) {
      assert.equal(idSet1.has(l2.id), false, 'Tenant 1 and 2 locations must be strictly disjoint');
    }
  });

  test('3. Goods Receipt Note (GRN): Inbound shipment updates store WAC, on-hand qty, and aggregate parts', async () => {
    const challanNo = `DC-TEST-${Date.now()}`;
    const grnResult = await receiveGoods({
      dealershipId: TENANT_1_ID,
      workshopId: '00000000-0000-0000-0000-000000000001',
      supplierId: testSupplierId,
      locationId: mainLoc1Id,
      deliveryChallan: challanNo,
      supplierInvoice: `INV-${challanNo}`,
      items: [
        {
          partId: testPartId,
          quantity: 20.0,
          unitCost: 3600.0,
          binLocation: 'A-02-C1',
        },
      ],
      notes: 'Monthly bulk oil delivery',
      receivedBy: USER_STOREKEEPER_ID,
    });

    assert.ok(grnResult.grnNumber.startsWith('PP-GRN-2026-'));
    assert.equal(grnResult.totalAmount, 72000.0);

    // Verify Main store updated to 30 units with exactly PKR 3,400.00 WAC
    const { rows: storeRows } = await query(
      `SELECT qty_on_hand, unit_cost FROM part_location_stocks 
       WHERE part_id = $1 AND location_id = $2`,
      [testPartId, mainLoc1Id]
    );
    assert.equal(Number(storeRows[0].qty_on_hand), 30.0);
    assert.equal(Number(storeRows[0].unit_cost), 3400.0);

    // Verify aggregate parts table updated to 30.000
    const { rows: partRows } = await query(`SELECT qty_on_hand, unit_cost, selling_price FROM parts WHERE id = $1`, [
      testPartId,
    ]);
    assert.equal(Number(partRows[0].qty_on_hand), 30.0);
    // Verify selling price is decoupled and unchanged (PKR 4,200.00)
    assert.equal(Number(partRows[0].selling_price), 4200.0);
  });

  test('4. Idempotency & Duplicate Prevention: Re-submitting the same delivery challan returns Conflict', async () => {
    // Attempting to post the identical delivery challan from the same supplier must fail with ConflictError
    await assert.rejects(
      async () => {
        const { rows } = await query(
          `SELECT delivery_challan FROM goods_receipt_notes WHERE dealership_id = $1 ORDER BY created_at DESC LIMIT 1`,
          [TENANT_1_ID]
        );
        const lastChallan = rows[0].delivery_challan;

        await receiveGoods({
          dealershipId: TENANT_1_ID,
          supplierId: testSupplierId,
          locationId: mainLoc1Id,
          deliveryChallan: lastChallan,
          items: [{ partId: testPartId, quantity: 5, unitCost: 3400 }],
          receivedBy: USER_STOREKEEPER_ID,
        });
      },
      (err) => {
        assert.match(err.message, /already been received/i);
        return true;
      }
    );
  });

  test('5. Inter-Store Transfers: One-step transfer satisfies tenant quantity conservation invariant', async () => {
    // Transfer 10.5 liters from LOC-MAIN to LOC-MEC
    const trfResult = await transferStock({
      dealershipId: TENANT_1_ID,
      fromLocationId: mainLoc1Id,
      toLocationId: mecLoc1Id,
      partId: testPartId,
      quantity: 10.5,
      notes: 'Requisition for mechanical bay dispensing tank',
      transferredBy: USER_STOREKEEPER_ID,
    });

    assert.ok(trfResult.transferNumber.startsWith('PP-TRF-2026-'));
    assert.equal(trfResult.transferredQuantity, 10.5);
    assert.equal(trfResult.sourceRemaining, 19.5);
    assert.equal(trfResult.destinationTotal, 10.5);
    assert.equal(trfResult.destinationWac, 3400.0);

    // INVARIANT CHECK: Sum of stock across all stores must exactly equal tenant parts.qty_on_hand
    const { rows: sumRows } = await query(
      `SELECT SUM(qty_on_hand) as tenant_sum FROM part_location_stocks 
       WHERE part_id = $1 AND dealership_id = $2`,
      [testPartId, TENANT_1_ID]
    );
    const { rows: partRows } = await query(`SELECT qty_on_hand FROM parts WHERE id = $1`, [testPartId]);

    assert.equal(Number(sumRows[0].tenant_sum), 30.0);
    assert.equal(Number(partRows[0].qty_on_hand), 30.0);
  });

  test('6. Overdrawing Transfer: Transferring more than source on-hand stock throws 422 Insufficient Stock', async () => {
    await assert.rejects(
      async () => {
        await transferStock({
          dealershipId: TENANT_1_ID,
          fromLocationId: mainLoc1Id,
          toLocationId: mecLoc1Id,
          partId: testPartId,
          quantity: 999.0, // Exceeds 19.5 on-hand
          transferredBy: USER_STOREKEEPER_ID,
        });
      },
      (err) => {
        assert.match(err.message, /Insufficient stock/i);
        return true;
      }
    );
  });

  test('7. Job Card Dispensing: Issuing parts against active work order decrements store and logs job_issue', async () => {
    // Find an active work order
    const { rows: woRows } = await query(
      `SELECT wo.id FROM work_orders wo
       JOIN workshops w ON w.id = wo.workshop_id
       WHERE w.dealership_id = $1 AND wo.status NOT IN ('completed', 'invoiced', 'cancelled')
       LIMIT 1`,
      [TENANT_1_ID]
    );
    assert.ok(woRows.length > 0, 'Must have at least one active work order');
    const workOrderId = woRows[0].id;

    // Issue 4.5 liters of oil from LOC-MEC to the job
    const issueResult = await issueToJob({
      dealershipId: TENANT_1_ID,
      workshopId: '00000000-0000-0000-0000-000000000001',
      workOrderId,
      locationId: mecLoc1Id,
      items: [{ partId: testPartId, quantity: 4.5 }],
      issuedBy: USER_STOREKEEPER_ID,
      notes: 'Scheduled 10,000km service oil change',
    });

    assert.ok(issueResult.issueNumber.startsWith('PP-ISS-2026-'));
    assert.equal(issueResult.issuedLines[0].quantity, 4.5);

    // Verify LOC-MEC stock decreased from 10.5 to 6.0
    const { rows: mecRows } = await query(
      `SELECT qty_on_hand FROM part_location_stocks WHERE part_id = $1 AND location_id = $2`,
      [testPartId, mecLoc1Id]
    );
    assert.equal(Number(mecRows[0].qty_on_hand), 6.0);
  });

  test('8. Counter Sale: Generates sale record, decrements stock, and generates linked unpaid invoice', async () => {
    // Sell 2 liters over the counter to a retail walk-in customer
    const csResult = await createCounterSale({
      dealershipId: TENANT_1_ID,
      workshopId: '00000000-0000-0000-0000-000000000001',
      customerName: 'Kamran Ali (Walk-in)',
      customerPhone: '0321-5551234',
      locationId: mecLoc1Id,
      items: [{ partId: testPartId, quantity: 2.0, unitPrice: 4200.0 }],
      soldBy: USER_STOREKEEPER_ID,
      notes: 'Customer DIY top-up bottle',
    });

    assert.ok(csResult.saleNumber.startsWith('PP-CS-2026-'));
    assert.ok(csResult.invoiceNumber.startsWith('PP-INV-2026-'));
    assert.equal(csResult.totalAmount, 8400.0);
    assert.equal(csResult.status, 'unpaid');

    // Verify LOC-MEC stock decreased from 6.0 to 4.0
    const { rows: mecRows } = await query(
      `SELECT qty_on_hand FROM part_location_stocks WHERE part_id = $1 AND location_id = $2`,
      [testPartId, mecLoc1Id]
    );
    assert.equal(Number(mecRows[0].qty_on_hand), 4.0);
  });

  test('9. Multi-Channel Returns: Job return restores stock back to store location', async () => {
    // 0.5 liter returned from job back into LOC-MEC
    const retResult = await processReturn({
      dealershipId: TENANT_1_ID,
      returnType: 'job_return',
      locationId: mecLoc1Id,
      partId: testPartId,
      quantity: 0.5,
      reason: 'Only 4.0 liters required for engine sump capacity; 0.5 liter unused',
      returnedBy: USER_STOREKEEPER_ID,
    });

    assert.ok(retResult.returnNumber.startsWith('PP-RET-2026-'));
    assert.equal(retResult.deltaStock, 0.5);
    assert.equal(retResult.newStoreStock, 4.5);
  });

  test('10. Physical Stock Adjustments: Cycle count creates pending approval; manager approval updates stock', async () => {
    // Storekeeper counts 5.0 liters on shelf instead of 4.5 (variance = +0.5 liter)
    const adjReq = await requestStockAdjustment({
      dealershipId: TENANT_1_ID,
      locationId: mecLoc1Id,
      partId: testPartId,
      countedQty: 5.0,
      reason: 'Bi-weekly physical cycle count found extra sealed 0.5L container',
      requestedBy: USER_STOREKEEPER_ID,
    });

    assert.ok(adjReq.adjustmentNumber.startsWith('PP-ADJ-2026-'));
    assert.equal(adjReq.status, 'pending_approval');
    assert.equal(adjReq.variance, 0.5);
    assert.ok(adjReq.approvalId);

    // Manager / Director approves the adjustment
    const applied = await applyStockAdjustment({
      adjustmentId: adjReq.adjustmentId,
      decision: 'approved',
      reason: 'Verified sealed physical container on shelf A-02-C1',
      decidedBy: USER_DIRECTOR_ID,
      dealershipId: TENANT_1_ID,
    });

    assert.equal(applied.status, 'applied');

    // Verify LOC-MEC stock is now exactly 5.000
    const { rows: storeRows } = await query(
      `SELECT qty_on_hand FROM part_location_stocks WHERE part_id = $1 AND location_id = $2`,
      [testPartId, mecLoc1Id]
    );
    assert.equal(Number(storeRows[0].qty_on_hand), 5.0);
  });

  test('11. Valuation & Movement Reports: Correctly aggregates store values and respects tenant isolation', async () => {
    const report1 = await getValuationReport(TENANT_1_ID);
    assert.ok(report1.grandTotalQuantity > 0);
    assert.ok(report1.grandTotalValuation > 0);
    assert.ok(report1.locations.length >= 3);

    // Tenant 2 report must be separate and isolated
    const report2 = await getValuationReport(TENANT_2_ID);
    assert.equal(report2.dealershipId, TENANT_2_ID);

    // Movement history drill-down returns tracked operations
    const movements = await getMovementHistory(TENANT_1_ID, { partId: testPartId });
    assert.ok(movements.length >= 5);
    const movTypes = movements.map((m) => m.movement_type);
    assert.ok(movTypes.includes('receive'));
    assert.ok(movTypes.includes('transfer_out'));
    assert.ok(movTypes.includes('transfer_in'));
    assert.ok(movTypes.includes('job_issue'));
    assert.ok(movTypes.includes('counter_sale'));
    assert.ok(movTypes.includes('job_return'));
    assert.ok(movTypes.includes('adjustment_gain'));
  });
});
