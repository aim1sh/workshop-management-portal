import { fromMinorUnits, toMinorUnits } from '../accounts/ledgerService.js';

// Shared drawer calculation for the two checkout interfaces. A legacy receipt
// and a POS tender are distinct sources, so each is included exactly once.
export async function getDrawerTotals(db, session) {
  const { rows: [totals] } = await db.query(
    `WITH legacy AS (
      SELECT COALESCE(SUM(amount) FILTER (WHERE payment_method = 'cash'),0) AS cash,
             COALESCE(SUM(amount) FILTER (WHERE payment_method <> 'cash'),0) AS non_cash,
             count(*) AS receipt_count
      FROM cashier_receipts WHERE dealership_id = $1 AND session_id = $2 AND status = 'issued'
    ), pos AS (
      SELECT COALESCE(SUM(p.amount) FILTER (WHERE p.payment_method = 'cash'),0) AS cash,
             COALESCE(SUM(p.amount) FILTER (WHERE p.payment_method <> 'cash'),0) AS non_cash,
             count(DISTINCT r.id) AS receipt_count
      FROM pos_checkout_receipts r JOIN payments p ON p.receipt_id = r.id AND p.workshop_id = r.workshop_id
      JOIN workshops w ON w.id = r.workshop_id AND w.dealership_id = $1
      WHERE r.session_id = $2
    ), payouts AS (
      SELECT COALESCE(SUM(amount),0) AS total, count(*) AS payout_count
      FROM cashier_payouts WHERE dealership_id = $1 AND session_id = $2
    ), effects AS (
      SELECT COALESCE(SUM(r.amount) FILTER (WHERE r.kind = 'cash_in'),0) AS cash_in,
             COALESCE(SUM(r.amount) FILTER (WHERE r.kind = 'cash_out'),0) AS cash_out,
             COALESCE(SUM(r.amount) FILTER (WHERE r.kind IN ('refund','reversal') AND p.payment_method = 'cash'),0) AS cash_refunds,
             COALESCE(SUM(r.amount) FILTER (WHERE r.kind IN ('refund','reversal') AND p.payment_method <> 'cash'),0) AS non_cash_refunds
      FROM cashier_effects e JOIN cashier_requests r ON r.id = e.request_id AND r.workshop_id = e.workshop_id
      JOIN workshops w ON w.id = e.workshop_id AND w.dealership_id = $1
      LEFT JOIN payments p ON p.id = r.payment_id AND p.workshop_id = e.workshop_id
      WHERE e.session_id = $2
    )
    SELECT (legacy.cash + pos.cash)::numeric(20,2) AS cash_receipts,
           (legacy.non_cash + pos.non_cash)::numeric(20,2) AS non_cash,
           (legacy.receipt_count + pos.receipt_count)::int AS receipt_count,
           payouts.total::numeric(20,2) AS legacy_payouts, payouts.payout_count::int,
           effects.*,
           (SELECT count(*)::int FROM cashier_pending_payments pp JOIN workshops w ON w.id = pp.workshop_id
             WHERE w.dealership_id = $1 AND pp.session_id = $2 AND pp.status = 'pending') AS pending_count
    FROM legacy, pos, payouts, effects`,
    [session.dealership_id, session.id]
  );
  // All individual amounts are exact decimals returned by PostgreSQL.
  const minor = key => toMinorUnits(totals[key]);
  const expected = toMinorUnits(session.opening_cash) + minor('cash_receipts') + minor('cash_in')
    - minor('legacy_payouts') - minor('cash_out') - minor('cash_refunds');
  return { ...totals, opening_cash: session.opening_cash, expected_cash: fromMinorUnits(expected) };
}
