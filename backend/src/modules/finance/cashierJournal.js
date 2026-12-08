import { postSynchronousJournalEntry } from '../accounts/ledgerService.js';
import { ConflictError, ForbiddenError, ValidationError } from '../../shared/errors.js';

export const tenderAccounts = {
  cash: '1011',
  card: '1021',
  bank_transfer: '1020',
  cheque: '1022',
  other: '1022',
};

// Preserve the POS API's account identifiers but use the existing Phase 1
// chart for all actual financial postings. External tenders are clearing
// assets, not bank deposits; settlement must be reconciled separately.
const canonicalAccounts = {
  '1010': ['1010', 'asset'],
  '1011': ['1011', 'asset'],
  '1020': ['1020', 'asset'],
  '1021': ['1021', 'asset'],
  '1022': ['1022', 'asset'],
  '1100': ['1050', 'asset'],
  '5090': ['5090', 'cogs'],
};

const sourceTypes = new Set(['payment', 'refund', 'reversal', 'cash_in', 'cash_out', 'closing_variance']);

export async function postCashierJournal(client, ctx, entry) {
  if (!ctx.dealershipId || !ctx.workshopId || !ctx.actorId) {
    throw new ForbiddenError('Active cashier workshop and dealership are required.');
  }
  const debit = canonicalAccounts[entry.debit];
  const credit = canonicalAccounts[entry.credit];
  if (!sourceTypes.has(entry.source) || !entry.sourceId || !entry.sessionId || !debit || !credit || debit[0] === credit[0]) {
    throw new ValidationError('Invalid cashier ledger posting.');
  }
  const { rows: [scope] } = await client.query(
    `SELECT w.dealership_id FROM workshops w
     JOIN workshop_memberships m ON m.workshop_id = w.id AND m.user_id = $3 AND m.is_active
     JOIN users u ON u.id = m.user_id AND u.is_active
     WHERE w.id = $1 AND w.dealership_id = $2`,
    [ctx.workshopId, ctx.dealershipId, ctx.actorId]
  );
  if (!scope) throw new ForbiddenError('Cashier posting is outside the active business membership.');

  const { rows: [session] } = await client.query(
    'SELECT id FROM cashier_sessions WHERE id = $1 AND dealership_id = $2 AND workshop_id = $3',
    [entry.sessionId, ctx.dealershipId, ctx.workshopId]
  );
  if (!session) throw new ForbiddenError('Cashier posting is outside the active dealership session.');

  const { rows: accounts } = await client.query(
    `SELECT id, account_code, account_type FROM chart_of_accounts
     WHERE dealership_id = $1 AND account_code = ANY($2::text[]) AND is_active`,
    [ctx.dealershipId, [debit[0], credit[0]]]
  );
  const byCode = new Map(accounts.map(account => [account.account_code, account]));
  for (const [code, type] of [debit, credit]) {
    if (byCode.get(code)?.account_type !== type) {
      throw new ConflictError('Required active ledger account ' + code + ' is missing or misconfigured.');
    }
  }

  let customerId = null;
  if (entry.invoiceId) {
    const { rows: [invoice] } = await client.query(
      'SELECT customer_id FROM invoices WHERE id = $1 AND workshop_id = $2',
      [entry.invoiceId, ctx.workshopId]
    );
    if (!invoice) throw new ForbiddenError('Invoice is outside the active workshop.');
    customerId = invoice.customer_id;
  }

  // The operation metadata has a unique source key. Both writes must use the
  // caller's same transaction so a duplicate or failed posting rolls back all
  // operational changes and the corresponding general-ledger entry.
  const journal = await postSynchronousJournalEntry(client, {
    dealershipId: ctx.dealershipId,
    departmentCode: 'DEP-ACC',
    entryDate: entry.entryDate,
    referenceType: 'pos_' + entry.source,
    referenceId: entry.sourceId,
    narration: 'POS ' + entry.source + ' (' + entry.sourceId + ')',
    user: { id: ctx.actorId },
    lines: [
      { accountId: byCode.get(debit[0]).id, debitAmount: entry.amount,
        ...(debit[0] === '1050' && customerId ? { partyType: 'customer', partyId: customerId } : {}) },
      { accountId: byCode.get(credit[0]).id, creditAmount: entry.amount,
        ...(credit[0] === '1050' && customerId ? { partyType: 'customer', partyId: customerId } : {}) },
    ],
  });

  const { rows } = await client.query(
    `INSERT INTO finance_cashier_journal
     (workshop_id, session_id, source_type, source_id, invoice_id, debit_account, credit_account, amount, posted_by, journal_entry_id)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`,
    [ctx.workshopId, entry.sessionId, entry.source, entry.sourceId, entry.invoiceId ?? null,
      entry.debit, entry.credit, entry.amount, ctx.actorId, journal.id]
  );
  return rows[0].id;
}
