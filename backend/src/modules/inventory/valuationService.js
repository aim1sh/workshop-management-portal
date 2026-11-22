/**
 * PitPerks Phase 2 — Inventory Valuation Service
 * Implementation of Moving Weighted Average Costing (WAC) per Tenant and SKU.
 * Policy: Tenant-Wide Moving Weighted Average Cost (WAC per Tenant & SKU).
 */

/**
 * Calculates new Tenant-Wide Moving Weighted Average Cost (WAC) when receiving parts at any location.
 *
 * Formula:
 * WAC_new = ((TenantQty_current * TenantCost_current) + (Qty_received * Cost_received)) / (TenantQty_current + Qty_received)
 *
 * @param {Object} params
 * @param {number|string} params.currentQty - Current on-hand quantity at the store
 * @param {number|string} params.currentCost - Current unit cost at the store
 * @param {number|string} params.receivedQty - Inbound quantity being received
 * @param {number|string} params.receivedCost - Inbound purchase unit cost
 * @returns {number} The new weighted average unit cost rounded to 2 decimal places
 */
export function calculateWeightedAverageCost({
  currentQty,
  currentCost,
  receivedQty,
  receivedCost,
}) {
  const cQty = parseFloat(currentQty) || 0;
  const cCost = parseFloat(currentCost) || 0;
  const rQty = parseFloat(receivedQty) || 0;
  const rCost = parseFloat(receivedCost) || 0;

  if (rQty <= 0) {
    return Number(cCost.toFixed(2));
  }

  // If currently zero stock or negative (edge cases), the new cost is the received cost
  if (cQty <= 0) {
    return Number(rCost.toFixed(2));
  }

  const currentTotalValuation = cQty * cCost;
  const inboundTotalValuation = rQty * rCost;
  const totalCombinedQty = cQty + rQty;

  if (totalCombinedQty <= 0) {
    return Number(rCost.toFixed(2));
  }

  const rawWac = (currentTotalValuation + inboundTotalValuation) / totalCombinedQty;
  return Number(rawWac.toFixed(2));
}

/**
 * Calculates line totals and total valuation for an array of items.
 * @param {Array<{quantity: number, unitCost: number}>} items
 * @returns {{totalUnits: number, totalValuation: number}}
 */
export function calculateBatchValuation(items = []) {
  let totalUnits = 0;
  let totalValuation = 0;

  for (const item of items) {
    const qty = parseFloat(item.quantity || item.qty_on_hand || 0);
    const cost = parseFloat(item.unitCost || item.unit_cost || 0);
    totalUnits += qty;
    totalValuation += qty * cost;
  }

  return {
    totalUnits: Number(totalUnits.toFixed(3)),
    totalValuation: Number(totalValuation.toFixed(2)),
  };
}
