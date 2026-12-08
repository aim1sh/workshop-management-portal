import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { runUp } from '../src/db/migrate.js';
import { seed } from '../src/db/seeds/development/seed.js';
import { seedDemoAccounts } from '../src/db/seeds/development/seed_demo_accounts.js';
import { seedCashierDemo } from '../src/db/seeds/development/seed_cashier_demo.js';
import { closePool, query } from '../src/shared/db.js';

before(async () => {
  await runUp();
  await seed();
  await seedDemoAccounts();
});

after(closePool);

test('cashier acceptance seed is complete and idempotent', async () => {
  await seedCashierDemo();
  await seedCashierDemo();

  const { rows: [counts] } = await query(
    `SELECT
       (SELECT count(*)::int FROM pos_checkout_receipts WHERE receipt_number LIKE 'PP-REC-DEMO-%') AS receipts,
       (SELECT count(*)::int FROM payments WHERE idempotency_key LIKE 'cashier-demo-%') AS tenders,
       (SELECT count(*)::int FROM cashier_requests WHERE id::text LIKE 'ca500000-0000-4000-8000-00000000006%') AS requests,
       (SELECT count(*)::int FROM cashier_closings WHERE id::text LIKE 'ca500000-0000-4000-8000-00000000009%') AS closings`
  );
  assert.deepEqual(counts, { receipts: 4, tenders: 5, requests: 4, closings: 2 });

  const { rows: [cash] } = await query(
    `SELECT r.amount AS applied, p.cash_tendered AS tendered, p.cash_change AS change
     FROM pos_checkout_receipts r JOIN payments p ON p.receipt_id = r.id
     WHERE r.receipt_number = 'PP-REC-DEMO-0001'`
  );
  assert.deepEqual(cash, { applied: '5000.00', tendered: '6000.00', change: '1000.00' });

  const { rows: [journal] } = await query(
    `SELECT count(*)::int AS entries
     FROM finance_cashier_journal j
     WHERE j.source_id IN (
       SELECT p.id FROM payments p WHERE p.idempotency_key LIKE 'cashier-demo-%'
       UNION ALL SELECT id FROM cashier_effects WHERE request_id = 'ca500000-0000-4000-8000-000000000062'
       UNION ALL SELECT id FROM cashier_closings WHERE id = 'ca500000-0000-4000-8000-000000000091'
     )`
  );
  assert.equal(journal.entries, 7);
});
