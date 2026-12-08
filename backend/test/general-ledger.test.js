import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { checkConnection, closePool, query, withTransaction } from '../src/shared/db.js';
import { runUp } from '../src/db/migrate.js';
import {
  toMinorUnits,
  fromMinorUnits,
  validateJournalEntry,
  postJournalEntry,
  postSynchronousJournalEntry,
  getJournalEntryById,
  getChartOfAccounts,
  MAX_MONETARY_PAISA,
} from '../src/modules/accounts/ledgerService.js';
import { DEFAULT_WORKSHOP_ID } from '../src/middleware/auth.js';

describe('PitPerks General Ledger Service & Accounting Controls (TASK-1.2.1 & TASK-1.2.2)', () => {
  const DEALERSHIP_ID = DEFAULT_WORKSHOP_ID;
  const DIRECTOR_USER = {
    id: '00000000-0000-0000-0000-000000000010', // Hassan Ahmed
    role: 'owner',
    roleCode: 'director',
  };
  const STAFF_USER = {
    id: '00000000-0000-0000-0000-000000000011', // Ali Raza
    role: 'technician',
    roleCode: 'technician',
  };

  let cashDrawerAccountId = null;
  let laborRevenueAccountId = null;
  let inactiveAccountId = null;
  let closedPeriodId = null;

  before(async () => {
    await checkConnection();
    await runUp();

    // Fetch starter accounts seeded in migration 017
    const { rows: cashRows } = await query(
      `SELECT id FROM chart_of_accounts WHERE dealership_id = $1 AND account_code = '1011'`,
      [DEALERSHIP_ID]
    );
    cashDrawerAccountId = cashRows[0].id;

    const { rows: revRows } = await query(
      `SELECT id FROM chart_of_accounts WHERE dealership_id = $1 AND account_code = '4010'`,
      [DEALERSHIP_ID]
    );
    laborRevenueAccountId = revRows[0].id;

    // Create an inactive account for testing
    const { rows: inactRows } = await query(
      `INSERT INTO chart_of_accounts (dealership_id, account_code, account_name, account_type, is_active)
       VALUES ($1, '9999', 'Obsolete Test Account', 'expense', FALSE)
       ON CONFLICT (dealership_id, account_code) DO UPDATE SET is_active = FALSE
       RETURNING id`,
      [DEALERSHIP_ID]
    );
    inactiveAccountId = inactRows[0].id;

    // Create a closed accounting period for testing closed-period enforcement
    const { rows: periodRows } = await query(
      `INSERT INTO closed_accounting_periods (dealership_id, period_name, start_date, end_date, is_closed)
       VALUES ($1, 'FY2025-Q4-CLOSED', '2025-10-01', '2025-12-31', TRUE)
       ON CONFLICT (dealership_id, period_name) DO UPDATE SET is_closed = TRUE
       RETURNING id`,
      [DEALERSHIP_ID]
    );
    closedPeriodId = periodRows[0].id;
  });

  after(async () => {
    // Clean up test closed period and test inactive account
    if (closedPeriodId) {
      await query(`DELETE FROM closed_accounting_periods WHERE id = $1`, [closedPeriodId]);
    }
    if (inactiveAccountId) {
      await query(`DELETE FROM chart_of_accounts WHERE id = $1`, [inactiveAccountId]);
    }
    await closePool();
  });

  test('1. Exact minor-unit BigInt money handling and bounds validation', () => {
    // Exact parsing
    assert.equal(toMinorUnits('0'), 0n);
    assert.equal(toMinorUnits('0.00'), 0n);
    assert.equal(toMinorUnits('0.07'), 7n);
    assert.equal(toMinorUnits(8500), 850000n);
    assert.equal(toMinorUnits('1250.5'), 125050n);
    assert.equal(toMinorUnits('1250.50'), 125050n);
    assert.equal(toMinorUnits(100000000), MAX_MONETARY_PAISA);

    // Exact string output from BigInt
    assert.equal(fromMinorUnits(7n), '0.07');
    assert.equal(fromMinorUnits(10050n), '100.50');
    assert.equal(fromMinorUnits(0n), '0.00');

    // Strict rejection of >2 decimal places (HTTP 400 INVALID_MONETARY_PRECISION)
    assert.throws(
      () => toMinorUnits('100.005'),
      (err) => err.code === 'INVALID_MONETARY_PRECISION' && err.statusCode === 400
    );
    assert.throws(
      () => toMinorUnits('1.123'),
      (err) => err.code === 'INVALID_MONETARY_PRECISION' && err.statusCode === 400
    );

    // Strict rejection of negative amounts (HTTP 400 INVALID_MONETARY_BOUNDS)
    assert.throws(
      () => toMinorUnits('-50'),
      (err) => err.code === 'INVALID_MONETARY_BOUNDS' && err.statusCode === 400
    );
    assert.throws(
      () => toMinorUnits('-0.01'),
      (err) => err.code === 'INVALID_MONETARY_BOUNDS' && err.statusCode === 400
    );

    // Strict rejection of amounts exceeding bounds (> PKR 100,000,000.00)
    assert.throws(
      () => toMinorUnits('100000000.01'),
      (err) => err.code === 'INVALID_MONETARY_BOUNDS' && err.statusCode === 400
    );

    // Rejection of invalid non-numeric strings
    assert.throws(
      () => toMinorUnits('abc'),
      (err) => err.code === 'INVALID_MONETARY_PRECISION' && err.statusCode === 400
    );
  });

  test('2. Require strictly one positive side per journal line', async () => {
    // Both sides positive -> REJECT
    await assert.rejects(
      async () => {
        await validateJournalEntry({
          dealershipId: DEALERSHIP_ID,
          lines: [
            { accountId: cashDrawerAccountId, debit: 500, credit: 500 },
            { accountId: laborRevenueAccountId, debit: 0, credit: 1000 },
          ],
        });
      },
      (err) => err.code === 'INVALID_JOURNAL_LINE' && err.statusCode === 422
    );

    // Both sides zero -> REJECT
    await assert.rejects(
      async () => {
        await validateJournalEntry({
          dealershipId: DEALERSHIP_ID,
          lines: [
            { accountId: cashDrawerAccountId, debit: 0, credit: 0 },
            { accountId: laborRevenueAccountId, debit: 0, credit: 1000 },
          ],
        });
      },
      (err) => err.code === 'INVALID_JOURNAL_LINE' && err.statusCode === 422
    );
  });

  test('3. Reject unbalanced entries where debits and credits differ', async () => {
    await assert.rejects(
      async () => {
        await validateJournalEntry({
          dealershipId: DEALERSHIP_ID,
          lines: [
            { accountId: cashDrawerAccountId, debit: 1000.0, credit: 0 },
            { accountId: laborRevenueAccountId, debit: 0, credit: 950.0 }, // 50 delta
          ],
        });
      },
      (err) => {
        assert.equal(err.code, 'UNBALANCED_JOURNAL_ENTRY');
        assert.equal(err.statusCode, 422);
        assert.match(err.message, /total debits \(PKR 1000.00\) must equal total credits \(PKR 950.00\)/i);
        return true;
      }
    );
  });

  test('4. Reject inactive or non-existent accounts', async () => {
    // Inactive account
    await assert.rejects(
      async () => {
        await validateJournalEntry({
          dealershipId: DEALERSHIP_ID,
          lines: [
            { accountId: inactiveAccountId, debit: 500, credit: 0 },
            { accountId: laborRevenueAccountId, debit: 0, credit: 500 },
          ],
        });
      },
      (err) => {
        assert.equal(err.code, 'ACCOUNT_NOT_FOUND_OR_INACTIVE');
        assert.equal(err.statusCode, 422);
        assert.match(err.message, /currently inactive/i);
        return true;
      }
    );

    // Random non-existent UUID account
    await assert.rejects(
      async () => {
        await validateJournalEntry({
          dealershipId: DEALERSHIP_ID,
          lines: [
            { accountId: '00000000-0000-0000-0000-000000000999', debit: 500, credit: 0 },
            { accountId: laborRevenueAccountId, debit: 0, credit: 500 },
          ],
        });
      },
      (err) => {
        assert.equal(err.code, 'ACCOUNT_NOT_FOUND_OR_INACTIVE');
        assert.equal(err.statusCode, 422);
        return true;
      }
    );
  });

  test('5. Atomic posting of balanced journal entry with lines and status posted', async () => {
    const entry = await postJournalEntry({
      dealershipId: DEALERSHIP_ID,
      departmentCode: 'DEP-ACC',
      narration: 'Customer cash payment for diagnostic labor service',
      referenceType: 'manual',
      user: DIRECTOR_USER,
      lines: [
        { accountId: cashDrawerAccountId, debit: 3500.0, credit: 0, description: 'Cash collected' },
        { accountId: laborRevenueAccountId, debit: 0, credit: 3500.0, description: 'Labor revenue earned' },
      ],
    });

    assert.ok(entry.id, 'Must return assigned entry UUID');
    assert.match(entry.entry_number, /^PP-JV-\d{4}-\d{4}$/, 'Must generate sequential voucher number');
    assert.equal(entry.status, 'posted', 'Status must be finalized to posted');
    assert.ok(entry.posted_at, 'Must stamp posted_at');
    assert.equal(entry.lines.length, 2, 'Must contain 2 lines');

    // Verify through retrieval
    const fetched = await getJournalEntryById(entry.id, DEALERSHIP_ID);
    assert.equal(fetched.id, entry.id);
    assert.equal(fetched.lines.length, 2);
    assert.equal(parseFloat(fetched.lines[0].debit_amount) + parseFloat(fetched.lines[1].debit_amount), 3500);
    assert.equal(parseFloat(fetched.lines[0].credit_amount) + parseFloat(fetched.lines[1].credit_amount), 3500);
  });

  test('6. Database triggers prevent tampering with posted journal entries and lines', async () => {
    // 1. Post a legitimate entry
    const entry = await postJournalEntry({
      dealershipId: DEALERSHIP_ID,
      departmentCode: 'DEP-ACC',
      narration: 'Immutability test entry',
      user: DIRECTOR_USER,
      lines: [
        { accountId: cashDrawerAccountId, debit: 100.0, credit: 0 },
        { accountId: laborRevenueAccountId, debit: 0, credit: 100.0 },
      ],
    });

    // 2. Direct raw SQL INSERT into journal_lines for posted entry -> TRIGGER REJECTION
    await assert.rejects(
      async () => {
        await query(
          `INSERT INTO journal_lines (entry_id, account_id, debit_amount, credit_amount)
           VALUES ($1, $2, 50.00, 0.00)`,
          [entry.id, cashDrawerAccountId]
        );
      },
      /Financial Compliance Error: Cannot insert new journal lines into an already-posted journal entry/i
    );

    // 3. Direct raw SQL UPDATE of created_by on posted entry -> TRIGGER REJECTION
    await assert.rejects(
      async () => {
        await query(
          `UPDATE journal_entries SET created_by = $1 WHERE id = $2`,
          [STAFF_USER.id, entry.id]
        );
      },
      /Financial Compliance Error: Core audit attributes of posted journal entries cannot be modified/i
    );

    // 4. Direct raw SQL DELETE on posted entry -> TRIGGER REJECTION
    await assert.rejects(
      async () => {
        await query(`DELETE FROM journal_entries WHERE id = $1`, [entry.id]);
      },
      /Financial Compliance Error: Posted journal entries are immutable and cannot be deleted/i
    );
  });

  test('7. Closed accounting period rejects unauthorized staff postings', async () => {
    // Staff user attempts to post in closed period (2025-11-15 falls in FY2025-Q4-CLOSED)
    await assert.rejects(
      async () => {
        await postJournalEntry({
          dealershipId: DEALERSHIP_ID,
          entryDate: '2025-11-15',
          narration: 'Unauthorized closed period entry',
          user: STAFF_USER,
          lines: [
            { accountId: cashDrawerAccountId, debit: 500, credit: 0 },
            { accountId: laborRevenueAccountId, debit: 0, credit: 500 },
          ],
        });
      },
      (err) => {
        assert.equal(err.code, 'ACCOUNTING_PERIOD_CLOSED');
        assert.equal(err.statusCode, 403);
        assert.match(err.message, /FY2025-Q4-CLOSED.*closed/i);
        assert.match(err.message, /Director/i);
        return true;
      }
    );
  });

  test('8. Closed accounting period requires explicit reasoned Director override', async () => {
    // Director attempts to post without allowClosedPeriodOverride
    await assert.rejects(
      async () => {
        await postJournalEntry({
          dealershipId: DEALERSHIP_ID,
          entryDate: '2025-11-15',
          narration: 'Director unreasoned override attempt',
          user: DIRECTOR_USER,
          allowClosedPeriodOverride: false,
          lines: [
            { accountId: cashDrawerAccountId, debit: 500, credit: 0 },
            { accountId: laborRevenueAccountId, debit: 0, credit: 500 },
          ],
        });
      },
      (err) => {
        assert.equal(err.code, 'OVERRIDE_REASON_REQUIRED');
        assert.equal(err.statusCode, 400);
        return true;
      }
    );

    // Director attempts with justification < 15 chars
    await assert.rejects(
      async () => {
        await postJournalEntry({
          dealershipId: DEALERSHIP_ID,
          entryDate: '2025-11-15',
          narration: 'Director short reason override attempt',
          user: DIRECTOR_USER,
          allowClosedPeriodOverride: true,
          overrideReason: 'Too short', // 9 chars
          lines: [
            { accountId: cashDrawerAccountId, debit: 500, credit: 0 },
            { accountId: laborRevenueAccountId, debit: 0, credit: 500 },
          ],
        });
      },
      (err) => {
        assert.equal(err.code, 'OVERRIDE_REASON_REQUIRED');
        assert.equal(err.statusCode, 400);
        assert.match(err.message, /at least 15 characters/i);
        return true;
      }
    );
  });

  test('9. Director closed-period override succeeds and logs atomic audit record in same transaction', async () => {
    const overrideReason = 'Authorized external audit year-end adjusting voucher for 2025';
    const entry = await postJournalEntry({
      dealershipId: DEALERSHIP_ID,
      entryDate: '2025-11-15',
      narration: 'Authorized prior period audit adjustment',
      user: DIRECTOR_USER,
      allowClosedPeriodOverride: true,
      overrideReason,
      lines: [
        { accountId: cashDrawerAccountId, debit: 25000, credit: 0 },
        { accountId: laborRevenueAccountId, debit: 0, credit: 25000 },
      ],
    });

    assert.ok(entry.id);
    assert.equal(entry.status, 'posted');
    assert.equal(entry.overrideApplied, true);

    // Verify that dedicated audit record was created atomically in the audit_log table
    const { rows: auditRows } = await query(
      `SELECT * FROM audit_log
       WHERE action = 'DIRECTOR_CLOSED_PERIOD_OVERRIDE'
         AND entity_id = $1`,
      [entry.id]
    );

    assert.equal(auditRows.length, 1, 'Exactly one audit log record must be created for the override');
    const auditRecord = auditRows[0];
    assert.equal(auditRecord.user_id, DIRECTOR_USER.id);
    assert.equal(auditRecord.dealership_id, DEALERSHIP_ID);

    const metadata = auditRecord.metadata;
    assert.equal(metadata.periodName, 'FY2025-Q4-CLOSED');
    assert.equal(metadata.overrideReason, overrideReason);
    assert.equal(metadata.entryNumber, entry.entry_number);
  });

  test('10. postSynchronousJournalEntry rejects calls without active transactional client', async () => {
    await assert.rejects(
      async () => {
        await postSynchronousJournalEntry(null, {
          dealershipId: DEALERSHIP_ID,
          narration: 'No client test',
          user: DIRECTOR_USER,
          lines: [
            { accountId: cashDrawerAccountId, debit: 100, credit: 0 },
            { accountId: laborRevenueAccountId, debit: 0, credit: 100 },
          ],
        });
      },
      (err) => {
        assert.equal(err.code, 'TRANSACTION_REQUIRED');
        assert.equal(err.statusCode, 500);
        return true;
      }
    );
  });

  test('11. Synchronous posting adapter commits business write and journal together', async () => {
    let testCustomerId = null;
    let testJournalId = null;

    await withTransaction(async (client) => {
      // 1. Operational business write inside transaction
      const { rows: custRows } = await client.query(
        `INSERT INTO customers (workshop_id, full_name, phone)
         VALUES ($1, 'Synchronous Tx Customer', '0300 1119988')
         RETURNING id`,
        [DEALERSHIP_ID]
      );
      testCustomerId = custRows[0].id;

      // 2. Synchronous GL journal posting using SAME client
      const journal = await postSynchronousJournalEntry(client, {
        dealershipId: DEALERSHIP_ID,
        departmentCode: 'DEP-ACC',
        referenceType: 'customer_deposit',
        referenceId: testCustomerId,
        narration: 'Operational deposit advance synchronously posted to GL',
        user: DIRECTOR_USER,
        lines: [
          { accountId: cashDrawerAccountId, debit: 7500.0, credit: 0, description: 'Cash received' },
          { accountId: laborRevenueAccountId, debit: 0, credit: 7500.0, description: 'Customer advance liability/revenue' },
        ],
      });
      testJournalId = journal.id;
    });

    // Verify both records exist and committed cleanly outside transaction
    const { rows: custCheck } = await query('SELECT id, full_name FROM customers WHERE id = $1', [testCustomerId]);
    assert.equal(custCheck.length, 1, 'Customer record must be committed');
    assert.equal(custCheck[0].full_name, 'Synchronous Tx Customer');

    const { rows: journalCheck } = await query(
      'SELECT id, entry_number, status, reference_id FROM journal_entries WHERE id = $1',
      [testJournalId]
    );
    assert.equal(journalCheck.length, 1, 'Journal entry must be committed');
    assert.equal(journalCheck[0].status, 'posted');
    assert.equal(journalCheck[0].reference_id, testCustomerId);

    // Cleanup test customer
    await query('DELETE FROM customers WHERE id = $1', [testCustomerId]);
  });

  test('12. Posting failure rolls back the caller business write', async () => {
    let uncommittedCustomerId = null;

    await assert.rejects(
      async () => {
        await withTransaction(async (client) => {
          // 1. Operational business write
          const { rows: custRows } = await client.query(
            `INSERT INTO customers (workshop_id, full_name, phone)
             VALUES ($1, 'Should Rollback On Posting Fail', '0300 2229988')
             RETURNING id`,
            [DEALERSHIP_ID]
          );
          uncommittedCustomerId = custRows[0].id;

          // 2. Synchronous GL posting FAILS due to unbalanced lines (debits != credits)
          await postSynchronousJournalEntry(client, {
            dealershipId: DEALERSHIP_ID,
            departmentCode: 'DEP-ACC',
            referenceType: 'customer',
            referenceId: uncommittedCustomerId,
            narration: 'Unbalanced posting that will fail',
            user: DIRECTOR_USER,
            lines: [
              { accountId: cashDrawerAccountId, debit: 5000.0, credit: 0 },
              { accountId: laborRevenueAccountId, debit: 0, credit: 4000.0 }, // 1000 delta -> FAILS
            ],
          });
        });
      },
      (err) => err.code === 'UNBALANCED_JOURNAL_ENTRY'
    );

    // Verify business write was rolled back and does not exist
    const { rows: custCheck } = await query('SELECT id FROM customers WHERE id = $1', [uncommittedCustomerId]);
    assert.equal(custCheck.length, 0, 'Customer business write must be completely rolled back');
  });

  test('13. Later caller failure rolls back the journal entry', async () => {
    let generatedVoucherNumber = null;

    await assert.rejects(
      async () => {
        await withTransaction(async (client) => {
          // 1. Operational business write
          const { rows: custRows } = await client.query(
            `INSERT INTO customers (workshop_id, full_name, phone)
             VALUES ($1, 'Will Rollback On Downstream Error', '0300 3339988')
             RETURNING id`,
            [DEALERSHIP_ID]
          );

          // 2. Synchronous journal posting SUCCEEDS within transaction
          const journal = await postSynchronousJournalEntry(client, {
            dealershipId: DEALERSHIP_ID,
            departmentCode: 'DEP-ACC',
            referenceType: 'customer',
            referenceId: custRows[0].id,
            narration: 'Voucher will roll back when downstream throws',
            user: DIRECTOR_USER,
            lines: [
              { accountId: cashDrawerAccountId, debit: 6000.0, credit: 0 },
              { accountId: laborRevenueAccountId, debit: 0, credit: 6000.0 },
            ],
          });
          generatedVoucherNumber = journal.entry_number;

          // 3. Downstream operational logic throws an error
          throw new Error('SIMULATED_DOWNSTREAM_BUSINESS_FAILURE');
        });
      },
      /SIMULATED_DOWNSTREAM_BUSINESS_FAILURE/
    );

    // Verify journal entry was rolled back and does not exist in the database
    const { rows: journalCheck } = await query(
      'SELECT id FROM journal_entries WHERE entry_number = $1',
      [generatedVoucherNumber]
    );
    assert.equal(journalCheck.length, 0, 'Journal entry must be completely rolled back on downstream caller error');
  });
});
