/**
 * Cashier acceptance seed for local development and isolated QA databases.
 *
 * Run after the baseline and demo-account seeds:
 *   npm run seed
 *   npm run seed:demo
 *   npm run seed:cashier
 *
 * All posted records use stable UUIDs and conflict-safe inserts, so rerunning the
 * seed never creates a second receipt or accounting effect. If Zainab already
 * has an open session, the pending-payment fixture is attached to that session
 * without changing its opening cash or posted drawer activity.
 */
import pg from 'pg';
import { postCashierJournal } from '../../../modules/finance/cashierJournal.js';
import { postSynchronousJournalEntry } from '../../../modules/accounts/ledgerService.js';
import { config } from '../../../config/index.js';

const IDS = {
  dealership: '00000000-0000-0000-0000-000000000001',
  workshop: '00000000-0000-0000-0000-000000000001',
  cashier: '00000000-0000-0000-0000-000000000016',
  approver: '00000000-0000-0000-0000-000000000017',
  customer: '00000000-0000-0000-0000-000000000020',
  register: 'ca500000-0000-4000-8000-000000000001',
  sessionExact: 'ca500000-0000-4000-8000-000000000010',
  sessionVariance: 'ca500000-0000-4000-8000-000000000011',
  sessionOpen: 'ca500000-0000-4000-8000-000000000012',
  invoiceCash: 'ca500000-0000-4000-8000-000000000020',
  invoiceSplit: 'ca500000-0000-4000-8000-000000000021',
  invoicePartial: 'ca500000-0000-4000-8000-000000000022',
  invoicePending: 'ca500000-0000-4000-8000-000000000023',
  invoiceCorrected: 'ca500000-0000-4000-8000-000000000024',
  receiptCash: 'ca500000-0000-4000-8000-000000000030',
  receiptSplit: 'ca500000-0000-4000-8000-000000000031',
  receiptPartial: 'ca500000-0000-4000-8000-000000000032',
  receiptCorrected: 'ca500000-0000-4000-8000-000000000033',
  paymentCash: 'ca500000-0000-4000-8000-000000000040',
  paymentSplitCash: 'ca500000-0000-4000-8000-000000000041',
  paymentSplitCard: 'ca500000-0000-4000-8000-000000000042',
  paymentPartial: 'ca500000-0000-4000-8000-000000000043',
  paymentCorrected: 'ca500000-0000-4000-8000-000000000044',
  pendingPayment: 'ca500000-0000-4000-8000-000000000050',
  requestPending: 'ca500000-0000-4000-8000-000000000060',
  requestRejected: 'ca500000-0000-4000-8000-000000000061',
  requestCompleted: 'ca500000-0000-4000-8000-000000000062',
  requestApprovedCashOut: 'ca500000-0000-4000-8000-000000000063',
  approvalPending: 'ca500000-0000-4000-8000-000000000070',
  approvalRejected: 'ca500000-0000-4000-8000-000000000071',
  approvalCompleted: 'ca500000-0000-4000-8000-000000000072',
  approvalCashOut: 'ca500000-0000-4000-8000-000000000073',
  effectCompleted: 'ca500000-0000-4000-8000-000000000080',
  closingExact: 'ca500000-0000-4000-8000-000000000090',
  closingVariance: 'ca500000-0000-4000-8000-000000000091',
  approvalVariance: 'ca500000-0000-4000-8000-000000000092',
};

function getPool() {
  if (config.isTest && !config.database.dbName.includes('test') && !process.env.ALLOW_UNSAFE_TEST_DB) {
    throw new Error(`[PitPerks Security Error] Refusing to seed non-test database '${config.database.dbName}' in test mode.`);
  }
  return new pg.Pool({ connectionString: config.database.url });
}

const receiptSnapshot = ({ customer, invoice, source = 'service', sourceReference }) => JSON.stringify({
  business: 'AutoCare Workshop',
  currency: 'PKR',
  timezone: 'Asia/Karachi',
  cashier: 'Zainab Bibi',
  register: 'Cashier training register',
  customer,
  invoiceReference: invoice,
  source,
  sourceReference,
  registration: source === 'service' ? 'LEA-2847' : null,
});

const totals = ({ opening, cash, nonCash = 0, refunds = 0, expected, pending = 0 }) => JSON.stringify({
  opening_cash: opening.toFixed(2),
  cash_receipts: cash.toFixed(2),
  non_cash: nonCash.toFixed(2),
  cash_in: '0.00',
  cash_out: '0.00',
  cash_refunds: refunds.toFixed(2),
  expected_cash: expected.toFixed(2),
  pending_count: pending,
});

const ago = ({ days = 0, hours = 0, minutes = 0 }) => new Date(
  Date.now() - (((days * 24 + hours) * 60 + minutes) * 60 * 1000)
);

async function requirePrerequisites(client) {
  const { rows: [row] } = await client.query(
    `SELECT
       to_regclass('public.pos_checkout_receipts') IS NOT NULL AS migrated,
       EXISTS (SELECT 1 FROM workshops WHERE id = $1) AS workshop,
       EXISTS (SELECT 1 FROM users WHERE id = $2) AS cashier,
       EXISTS (SELECT 1 FROM users WHERE id = $3) AS approver,
       EXISTS (SELECT 1 FROM customers WHERE id = $4 AND workshop_id = $1) AS customer`,
    [IDS.workshop, IDS.cashier, IDS.approver, IDS.customer]
  );
  if (!row.migrated) throw new Error('Run the latest database migrations before seed:cashier.');
  if (!row.workshop || !row.cashier || !row.approver || !row.customer) {
    throw new Error('Run npm run seed and npm run seed:demo before seed:cashier.');
  }
}

async function insertInvoices(client) {
  const rows = [
    [IDS.invoiceCash, 'INV-CASH-DEMO-001', 5000, 5000, 'Cash with change demo'],
    [IDS.invoiceSplit, 'INV-CASH-DEMO-002', 12000, 12000, 'Split cash and card demo'],
    [IDS.invoicePartial, 'INV-CASH-DEMO-003', 15000, 5000, 'Partially paid service invoice'],
    [IDS.invoicePending, 'INV-CASH-DEMO-004', 9000, 0, 'External payment awaiting confirmation'],
    [IDS.invoiceCorrected, 'INV-CASH-DEMO-005', 7000, 6000, 'Receipt with a completed partial refund'],
  ];
  for (const [id, reference, total, paid, description] of rows) {
    const inserted = await client.query(
      `INSERT INTO invoices
       (id, workshop_id, customer_id, reference, status, subtotal, total, amount_paid, issued_at, created_by, notes)
       VALUES ($1,$2,$3,$4,'issued',$5,$5,$6,NOW() - INTERVAL '3 days',$7,$8)
       ON CONFLICT (id) DO NOTHING`,
      [id, IDS.workshop, IDS.customer, reference, total, paid, IDS.cashier, 'Synthetic cashier QA fixture']
    );
    if (inserted.rowCount) {
      const { rows } = await client.query("SELECT account_code,id FROM chart_of_accounts WHERE dealership_id=$1 AND account_code IN ('1050','4010') AND is_active", [IDS.dealership]);
      const accounts = new Map(rows.map(row => [row.account_code,row.id]));
      await postSynchronousJournalEntry(client, {
        dealershipId: IDS.dealership, departmentCode: 'DEP-MEC', entryDate: ago({days:3}),
        referenceType: 'invoice', referenceId: id, narration: description, user: {id: IDS.cashier},
        lines: [
          {accountId: accounts.get('1050'), debitAmount: total, partyType:'customer', partyId: IDS.customer},
          {accountId: accounts.get('4010'), creditAmount: total},
        ],
      });
    }
    await client.query(
      `INSERT INTO invoice_line_items
       (id, invoice_id, item_type, description, quantity, unit_price, line_total, sort_order)
       VALUES (md5($1)::uuid,$2,'labor',$3,1,$4,$4,0)
       ON CONFLICT (id) DO NOTHING`,
      [`cashier-line-${id}`, id, description, total]
    );
  }
}

async function insertSessions(client) {
  await client.query(
    `INSERT INTO cash_registers (id, workshop_id, code, name)
     VALUES ($1,$2,'REG-DEMO','Cashier training register')
     ON CONFLICT (workshop_id, code) DO NOTHING`,
    [IDS.register, IDS.workshop]
  );
  const { rows: [register] } = await client.query(
    `SELECT id FROM cash_registers WHERE workshop_id = $1 AND code = 'REG-DEMO'`, [IDS.workshop]
  );
  for (const [id, opening, opened, closed] of [
    [IDS.sessionExact, 2000, "NOW() - INTERVAL '2 days 8 hours'", "NOW() - INTERVAL '2 days'"],
    [IDS.sessionVariance, 1500, "NOW() - INTERVAL '1 day 8 hours'", "NOW() - INTERVAL '1 day'"],
  ]) {
    await client.query(
      `INSERT INTO cashier_sessions
       (id, dealership_id, workshop_id, register_id, register_name, cashier_id, cashier_name, business_name, opening_cash, opened_at, closed_at, session_number,status,expected_cash,actual_cash,discrepancy)
       VALUES ($1,'00000000-0000-0000-0000-000000000001',$2,$3,'Cashier training register',$4,'Zainab Bibi','AutoCare Workshop',$5,${opened},${closed},$6,'closed',$7,$8,$8::numeric-$7::numeric)
       ON CONFLICT (id) DO NOTHING`,
      [id, IDS.workshop, register.id, IDS.cashier, opening, id === IDS.sessionExact ? 'DEMO-EXACT' : 'DEMO-VARIANCE', id === IDS.sessionExact ? 11000 : 7500, id === IDS.sessionExact ? 11000 : 7490]
    );
  }
  const { rows: [open] } = await client.query(
    `SELECT id FROM cashier_sessions WHERE workshop_id = $1 AND cashier_id = $2 AND closed_at IS NULL`,
    [IDS.workshop, IDS.cashier]
  );
  if (open) return { openSessionId: open.id, createdOpenSession: false };
  const { rows: [registerUse] } = await client.query(
    'SELECT 1 FROM cashier_sessions WHERE register_id = $1 AND closed_at IS NULL', [register.id]
  );
  if (registerUse) return { openSessionId: null, createdOpenSession: false };
  await client.query(
    `INSERT INTO cashier_sessions
     (id, dealership_id, workshop_id, register_id, register_name, cashier_id, cashier_name, business_name, opening_cash, opened_at, session_number, expected_cash)
     VALUES ($1,'00000000-0000-0000-0000-000000000001',$2,$3,'Cashier training register',$4,'Zainab Bibi','AutoCare Workshop',2000,NOW() - INTERVAL '2 hours','DEMO-OPEN',2000)
     ON CONFLICT (id) DO NOTHING`,
    [IDS.sessionOpen, IDS.workshop, register.id, IDS.cashier]
  );
  return { openSessionId: IDS.sessionOpen, createdOpenSession: true };
}

async function postFixtureEvent(client, actorId, entry) {
  const prior = await client.query('SELECT 1 FROM finance_cashier_journal WHERE source_type=$1 AND source_id=$2', [entry.source, entry.sourceId]);
  if (!prior.rowCount) await postCashierJournal(client, {workshopId:IDS.workshop, dealershipId:IDS.dealership, actorId}, entry);
}

async function insertReceipt(client, receipt, payments) {
  await client.query(
    `INSERT INTO pos_checkout_receipts
     (id, workshop_id, invoice_id, session_id, cashier_id, receipt_number, amount, remaining_balance, snapshot, issued_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
     ON CONFLICT (id) DO NOTHING`,
    [receipt.id, IDS.workshop, receipt.invoiceId, receipt.sessionId, IDS.cashier, receipt.number,
      receipt.amount, receipt.remaining, receipt.snapshot, receipt.issuedAt]
  );
  for (const payment of payments) {
    await client.query(
      `INSERT INTO payments
       (id, workshop_id, invoice_id, receipt_id, amount, payment_method, reference_num,
        cash_tendered, cash_change, idempotency_key, recorded_by, paid_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
       ON CONFLICT (id) DO NOTHING`,
      [payment.id, IDS.workshop, receipt.invoiceId, receipt.id, payment.amount, payment.method,
        payment.reference ?? null, payment.tendered ?? null, payment.change ?? null,
        `cashier-demo-${payment.id}`, IDS.cashier, receipt.issuedAt]
    );
    const debit = payment.method === 'cash' ? '1011' : payment.method === 'card' ? '1021'
      : payment.method === 'bank_transfer' ? '1020' : '1022';
    await postFixtureEvent(client, IDS.cashier, {source:'payment',sourceId:payment.id,sessionId:receipt.sessionId,invoiceId:receipt.invoiceId,debit,credit:'1100',amount:payment.amount,entryDate:receipt.issuedAt});
  }
}

async function insertReceipts(client) {
  await insertReceipt(client, {
    id: IDS.receiptCash, invoiceId: IDS.invoiceCash, sessionId: IDS.sessionExact,
    number: 'PP-REC-DEMO-0001', amount: 5000, remaining: 0,
    issuedAt: ago({ days: 2, hours: 6 }),
    snapshot: receiptSnapshot({ customer: 'Ahmed Khan', invoice: 'INV-CASH-DEMO-001', sourceReference: 'WO-CASH-DEMO-001' }),
  }, [{ id: IDS.paymentCash, amount: 5000, method: 'cash', tendered: 6000, change: 1000 }]);
  await insertReceipt(client, {
    id: IDS.receiptSplit, invoiceId: IDS.invoiceSplit, sessionId: IDS.sessionExact,
    number: 'PP-REC-DEMO-0002', amount: 12000, remaining: 0,
    issuedAt: ago({ days: 2, hours: 4 }),
    snapshot: receiptSnapshot({ customer: 'Ahmed Khan', invoice: 'INV-CASH-DEMO-002', sourceReference: 'WO-CASH-DEMO-002' }),
  }, [
    { id: IDS.paymentSplitCash, amount: 4000, method: 'cash', tendered: 4000, change: 0 },
    { id: IDS.paymentSplitCard, amount: 8000, method: 'card', reference: 'CARD-DEMO-8842' },
  ]);
  await insertReceipt(client, {
    id: IDS.receiptPartial, invoiceId: IDS.invoicePartial, sessionId: IDS.sessionVariance,
    number: 'PP-REC-DEMO-0003', amount: 5000, remaining: 10000,
    issuedAt: ago({ days: 1, hours: 6 }),
    snapshot: receiptSnapshot({ customer: 'Ahmed Khan', invoice: 'INV-CASH-DEMO-003', sourceReference: 'WO-CASH-DEMO-003' }),
  }, [{ id: IDS.paymentPartial, amount: 5000, method: 'bank_transfer', reference: 'BANK-DEMO-5100' }]);
  await insertReceipt(client, {
    id: IDS.receiptCorrected, invoiceId: IDS.invoiceCorrected, sessionId: IDS.sessionVariance,
    number: 'PP-REC-DEMO-0004', amount: 7000, remaining: 0,
    issuedAt: ago({ days: 1, hours: 4 }),
    snapshot: receiptSnapshot({ customer: 'Walk-in customer', invoice: 'INV-CASH-DEMO-005', source: 'invoice', sourceReference: 'INV-CASH-DEMO-005' }),
  }, [{ id: IDS.paymentCorrected, amount: 7000, method: 'cash', tendered: 7000, change: 0 }]);
}

async function insertApproval(client, row) {
  await client.query(
    `INSERT INTO approval_requests
     (id, dealership_id, department_code, approval_category, reference_type, reference_id,
      requested_by, requested_amount, details_json, status, decided_by, decided_at, decision_reason, created_at, updated_at)
     VALUES ($1,$2,'DEP-ACC',$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$13)
     ON CONFLICT (id) DO NOTHING`,
    [row.id, IDS.dealership, row.category, row.referenceType, row.referenceId, IDS.cashier,
      row.amount, JSON.stringify(row.details), row.status, row.decidedBy ?? null,
      row.decidedAt ?? null, row.reason ?? null, row.createdAt]
  );
}

async function insertRequests(client) {
  const requests = [
    { id: IDS.requestPending, approval: IDS.approvalPending, kind: 'refund', payment: IDS.paymentSplitCard,
      amount: 1000, reference: 'CASE-DEMO-PENDING', reason: 'Customer disputes part of the card charge.', status: 'pending' },
    { id: IDS.requestRejected, approval: IDS.approvalRejected, kind: 'reversal', payment: IDS.paymentPartial,
      amount: 5000, reference: 'CASE-DEMO-REJECTED', reason: 'Requested reversal was not supported by evidence.', status: 'rejected' },
    { id: IDS.requestCompleted, approval: IDS.approvalCompleted, kind: 'refund', payment: IDS.paymentCorrected,
      amount: 1000, reference: 'CASE-DEMO-COMPLETE', reason: 'Customer received a documented partial cash refund.', status: 'approved' },
    { id: IDS.requestApprovedCashOut, approval: IDS.approvalCashOut, kind: 'cash_out', payment: null,
      amount: 500, reference: 'FLOAT-DEMO-APPROVED', reason: 'Approved float transfer awaiting cashier execution.', status: 'approved' },
  ];
  for (const row of requests) {
    const createdAt = row.id === IDS.requestCompleted ? ago({ days: 1, hours: 3 }) : ago({ minutes: 45 });
    await insertApproval(client, {
      id: row.approval, category: row.kind, referenceType: 'cashier_request', referenceId: row.id,
      amount: row.amount, details: { workshopId: IDS.workshop, kind: row.kind, supportingReference: row.reference },
      status: row.status, decidedBy: row.status === 'pending' ? null : IDS.approver,
      decidedAt: row.status === 'pending' ? null : ago({ minutes: 30 }),
      reason: row.status === 'rejected' ? 'The submitted evidence did not support this reversal.'
        : row.status === 'approved' ? 'Supporting evidence and amount were verified.' : null,
      createdAt,
    });
    await client.query(
      `INSERT INTO cashier_requests
       (id, workshop_id, requested_by, kind, payment_id, amount, reason, supporting_reference, approval_id, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
       ON CONFLICT (id) DO NOTHING`,
      [row.id, IDS.workshop, IDS.cashier, row.kind, row.payment, row.amount, row.reason, row.reference, row.approval, createdAt]
    );
  }
  await client.query(
    `INSERT INTO cashier_effects
     (id, workshop_id, session_id, request_id, applied_by, applied_at)
     VALUES ($1,$2,$3,$4,$5,NOW() - INTERVAL '1 day 2 hours')
     ON CONFLICT (request_id) DO NOTHING`,
    [IDS.effectCompleted, IDS.workshop, IDS.sessionVariance, IDS.requestCompleted, IDS.cashier]
  );
  await postFixtureEvent(client, IDS.cashier, {source:'refund',sourceId:IDS.effectCompleted,sessionId:IDS.sessionVariance,invoiceId:IDS.invoiceCorrected,debit:'1100',credit:'1011',amount:1000,entryDate:ago({days:1,hours:2})});
}

async function insertClosings(client) {
  await client.query(
    `INSERT INTO cashier_closings
     (id, session_id, revision, counted_cash, expected_cash, totals, denominations, submitted_by, submitted_at)
     VALUES ($1,$2,1,11000,11000,$3,'{"5000":2,"1000":1}'::jsonb,$4,NOW() - INTERVAL '2 days')
     ON CONFLICT (id) DO NOTHING`,
    [IDS.closingExact, IDS.sessionExact, totals({ opening: 2000, cash: 9000, nonCash: 8000, expected: 11000 }), IDS.cashier]
  );
  await insertApproval(client, {
    id: IDS.approvalVariance, category: 'cash_discrepancy', referenceType: 'cashier_closing',
    referenceId: IDS.closingVariance, amount: 10,
    details: { workshopId: IDS.workshop, sessionId: IDS.sessionVariance, expectedCash: '7500.00', countedCash: '7490.00', variance: '-10.00' },
    status: 'approved', decidedBy: IDS.approver, decidedAt: ago({ hours: 20 }),
    reason: 'The signed count sheet and cash shortage were reviewed.', createdAt: ago({ days: 1 }),
  });
  await client.query(
    `INSERT INTO cashier_closings
     (id, session_id, revision, counted_cash, expected_cash, totals, denominations, reason, submitted_by, submitted_at, approval_id)
     VALUES ($1,$2,1,7490,7500,$3,NULL,'Drawer was short by one ten rupee note.',$4,NOW() - INTERVAL '1 day',$5)
     ON CONFLICT (id) DO NOTHING`,
    [IDS.closingVariance, IDS.sessionVariance, totals({ opening: 1500, cash: 7000, nonCash: 5000, refunds: 1000, expected: 7500 }),
      IDS.cashier, IDS.approvalVariance]
  );
  await postFixtureEvent(client, IDS.approver, {source:'closing_variance',sourceId:IDS.closingVariance,sessionId:IDS.sessionVariance,debit:'5090',credit:'1011',amount:10,entryDate:ago({hours:20})});
}

async function insertPendingPayment(client, openSessionId) {
  if (!openSessionId) return false;
  await client.query(
    `INSERT INTO cashier_pending_payments
     (id, workshop_id, invoice_id, session_id, cashier_id, amount, method, external_reference, status, created_at)
     VALUES ($1,$2,$3,$4,$5,3500,'bank_transfer','BANK-DEMO-PENDING-3500','pending',NOW() - INTERVAL '30 minutes')
     ON CONFLICT (id) DO NOTHING`,
    [IDS.pendingPayment, IDS.workshop, IDS.invoicePending, openSessionId, IDS.cashier]
  );
  return true;
}

export async function seedCashierDemo(externalPool = null) {
  const pool = externalPool || getPool();
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    console.log('[cashier-seed] Seeding synthetic cashier acceptance data...');
    await requirePrerequisites(client);
    const session = await insertSessions(client);
    await insertInvoices(client);
    await insertReceipts(client);
    await insertRequests(client);
    await insertClosings(client);
    const pendingAdded = await insertPendingPayment(client, session.openSessionId);
    await client.query('COMMIT');
    const sessionMessage = session.createdOpenSession
      ? ' Opened Zainab training register with PKR 2,000 and one pending bank transfer.'
      : pendingAdded ? ' Preserved Zainab’s open session and attached one pending bank transfer.'
        : ' No open Zainab session was available for the pending-payment fixture.';
    console.log(`[cashier-seed] Seeded 4 receipts, 5 invoices, 4 requests and 2 closing histories.${sessionMessage}`);
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('[cashier-seed] Error:', error);
    throw error;
  } finally {
    client.release();
    if (!externalPool) await pool.end();
  }
}

if (process.argv[1]?.endsWith('seed_cashier_demo.js')) {
  seedCashierDemo().then(() => process.exit(0)).catch(() => process.exit(1));
}
