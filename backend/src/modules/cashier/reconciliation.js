import { getNextSequence } from '../../shared/sequence.js';
import { query, withTransaction } from '../../shared/db.js';
import { requestApproval } from '../../shared/approvalEngine.js';
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from '../../shared/errors.js';
import { postCashierJournal, tenderAccounts } from '../finance/cashierJournal.js';
import {
  auditCashier, cents, correctionKinds, dbCents, getInvoice, lockSession, money, once,
  requiredText, sessionTotals, updateInvoiceBalance,
} from './cashierData.js';

export async function openSession(ctx, payload) {
  const opening = money(cents(payload.openingCash, 'Opening cash', true));
  return withTransaction((client) => once(client, ctx, payload.key, { action: 'open', registerId: payload.registerId, opening }, async () => {
    const { rows: [register] } = await client.query(
      `SELECT r.id, r.name, w.name AS business_name, u.full_name AS cashier_name
       FROM cash_registers r JOIN workshops w ON w.id = r.workshop_id JOIN users u ON u.id = $3
       WHERE r.workshop_id = $1 AND r.id = $2 AND r.active AND w.dealership_id = $4
       AND EXISTS (SELECT 1 FROM workshop_memberships m WHERE m.workshop_id=w.id AND m.user_id=u.id AND m.is_active) FOR UPDATE OF r`,
      [ctx.workshopId, payload.registerId, ctx.actorId, ctx.dealershipId]
    );
    if (!register) throw new NotFoundError('Active register');
    const { rows } = await client.query(
      `SELECT register_id FROM cashier_sessions WHERE status = 'open' AND ((workshop_id = $1 AND register_id = $2) OR cashier_id = $3)`,
      [ctx.workshopId, register.id, ctx.actorId]
    );
    if (rows.length) throw new ConflictError('You already have an open session, or this register is in use.');
    const sessionNumber = await getNextSequence({
      dealershipId: ctx.dealershipId, departmentCode: 'DEP-ACC', documentType: 'cashier_session', client,
    });
    const { rows: [session] } = await client.query(
      `INSERT INTO cashier_sessions (dealership_id, workshop_id, session_number, register_id, register_name,
         cashier_id, cashier_name, business_name, opening_cash, expected_cash, status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$9,'open') RETURNING *`,
      [ctx.dealershipId, ctx.workshopId, sessionNumber, register.id, register.name, ctx.actorId, register.cashier_name, register.business_name, opening]
    );
    await auditCashier(client, ctx, 'CASHIER_SESSION_OPENED', 'cashier_session', session.id, {
      registerId: register.id, openingCash: opening,
    });
    return session;
  }));
}

const denominationsInPkr = [1, 2, 5, 10, 20, 50, 75, 100, 500, 1000, 5000];

function getCount(payload, currency) {
  if (payload.denominations == null) return { counted: cents(payload.countedCash, 'Counted cash', true), denominations: null };
  if (currency !== 'PKR' || Array.isArray(payload.denominations) || typeof payload.denominations !== 'object') {
    throw new ValidationError('Use a counted total for this currency.');
  }
  const entries = Object.entries(payload.denominations);
  if (!entries.length) throw new ValidationError('Enter at least one denomination count.');
  const counted = entries.reduce((total, [face, count]) => {
    if (!denominationsInPkr.some((value) => String(value) === face) || !Number.isInteger(count) || count < 0 || count > 1000000) {
      throw new ValidationError('Enter supported denominations and whole, nonnegative counts.');
    }
    return total + Number(face) * count * 100;
  }, 0);
  if (payload.countedCash != null && cents(payload.countedCash, 'Counted cash', true) !== counted) {
    throw new ValidationError('The counted cash and denomination totals differ.');
  }
  cents(money(counted), 'Counted cash', true);
  return { counted, denominations: payload.denominations };
}

export async function getSession(ctx, sessionId, review = false, db = { query }) {
  const { rows: [session] } = await db.query(
    `SELECT s.* FROM cashier_sessions s WHERE s.workshop_id = $1
     AND (${sessionId ? 's.id = $2' : 's.cashier_id = $2 AND s.closed_at IS NULL'})
     AND ($3 OR s.cashier_id = $4)`,
    [ctx.workshopId, sessionId || ctx.actorId, review, ctx.actorId]
  );
  if (!session) {
    if (sessionId) throw new NotFoundError('Cash session');
    return null;
  }
  const { rows: closings } = await db.query(
    `SELECT c.*, a.status AS approval_status, a.decision_reason, a.decided_at, u.full_name AS decided_by_name
     FROM cashier_closings c LEFT JOIN approval_requests a ON a.id = c.approval_id AND a.dealership_id = $2
     LEFT JOIN users u ON u.id = a.decided_by WHERE c.session_id = $1 ORDER BY c.revision DESC`,
    [session.id, ctx.dealershipId]
  );
  return { ...session, totals: closings[0]?.totals ?? await sessionTotals(db, ctx, session), closings };
}

export async function closeSession(ctx, id, payload) {
  return withTransaction((client) => once(client, ctx, payload.key, { ...payload, action: 'close', id }, async () => {
    const { rows: [session] } = await client.query(
      `SELECT s.*, w.currency_code FROM cashier_sessions s JOIN workshops w ON w.id = s.workshop_id
       WHERE s.workshop_id = $1 AND s.id = $2 AND s.cashier_id = $3 FOR UPDATE OF s`, [ctx.workshopId, id, ctx.actorId]
    );
    if (!session) throw new NotFoundError('Cash session');
    const { rows: [previous] } = await client.query(
      `SELECT c.revision, c.totals, a.status FROM cashier_closings c
       LEFT JOIN approval_requests a ON a.id = c.approval_id
       WHERE c.session_id = $1 ORDER BY c.revision DESC LIMIT 1`, [id]
    );
    if ((session.status !== 'open' || session.closed_at) && previous?.status !== 'rejected') throw new ConflictError('This session is already closed.');
    const totals = previous?.totals ?? await sessionTotals(client, ctx, session);
    if (totals.pending_count) throw new ConflictError('Resolve pending external payments before closing this session.');
    const expected = dbCents(totals.expected_cash);
    if (cents(payload.expectedCash, 'Expected cash', true) !== expected) {
      throw new ConflictError('Drawer totals changed. Review the updated closing summary and recount before retrying.');
    }
    const { counted, denominations } = getCount(payload, session.currency_code);
    const variance = counted - expected;
    const reason = variance || previous ? requiredText(payload.reason, 'Closing explanation', 10, 500) : null;
    const { rows: [closing] } = await client.query(
      `INSERT INTO cashier_closings (session_id, revision, counted_cash, expected_cash, totals, denominations, reason, submitted_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
      [id, (previous?.revision ?? 0) + 1, money(counted), totals.expected_cash, totals, denominations, reason, ctx.actorId]
    );
    if (variance || previous) {
      const approval = await requestApproval({
        ...ctx, client, departmentCode: 'DEP-ACC', approvalCategory: 'cash_discrepancy',
        referenceType: 'cashier_closing', referenceId: closing.id, requestedBy: ctx.actorId,
        requestedAmount: money(Math.abs(variance)),
        detailsJson: { workshopId: ctx.workshopId, sessionId: id, expectedCash: totals.expected_cash, countedCash: money(counted),
          variance: money(variance), reason },
      });
      await client.query('UPDATE cashier_closings SET approval_id = $1 WHERE id = $2', [approval.id, closing.id]);
    }
    await client.query(
      `UPDATE cashier_sessions SET closed_at=COALESCE(closed_at,NOW()), expected_cash=$2, actual_cash=$3,
       discrepancy=$4, discrepancy_reason=$5, denomination_breakdown=$6, status=$7 WHERE id=$1`,
      [id, totals.expected_cash, money(counted), money(variance), reason,
        denominations ? JSON.stringify(denominations) : null, variance || previous ? 'pending_approval' : 'closed']
    );
    await auditCashier(client, ctx, previous ? 'CASHIER_CLOSING_RECOUNTED' : 'CASHIER_SESSION_CLOSED', 'cashier_session', id, {
      closingId: closing.id, countedCash: money(counted), expectedCash: totals.expected_cash, variance: money(variance), reason,
    });
    return getSession(ctx, id, false, client);
  }));
}

async function originalPayment(client, ctx, paymentId) {
  const { rows: [payment] } = await client.query(
    'SELECT p.* FROM payments p JOIN finance_cashier_journal j ON j.source_id=p.id AND j.workshop_id=p.workshop_id AND j.source_type=\'payment\' WHERE p.workshop_id = $1 AND p.id = $2 AND p.receipt_id IS NOT NULL FOR UPDATE OF p', [ctx.workshopId, paymentId]
  );
  if (!payment) throw new NotFoundError('Original payment');
  const {rowCount:settled}=await client.query('SELECT 1 FROM pos_bank_settlements WHERE payment_id=$1',[payment.id]);
  if(settled)throw new ConflictError('Settled external tender requires a reviewed bank refund workflow.');
  const invoice = await getInvoice(client, ctx, payment.invoice_id, true);
  return { payment, invoice };
}

async function checkCorrection(client, ctx, payment, invoice, kind, amount, excludedRequest = null) {
  const { rows: [totals] } = await client.query(
    `SELECT coalesce(sum(r.amount), 0) AS committed
     FROM cashier_requests r JOIN approval_requests a ON a.id = r.approval_id
     WHERE r.workshop_id = $1 AND r.payment_id = $2 AND a.status <> 'rejected' AND r.id IS DISTINCT FROM $3`,
    [ctx.workshopId, payment.id, excludedRequest]
  );
  const original = dbCents(payment.amount);
  const remaining = original - dbCents(totals.committed);
  if (kind === 'reversal' && (amount !== original || remaining !== original)) {
    throw new ConflictError('A reversal must undo an untouched original tender in full. Use a refund for a partial correction.');
  }
  if (amount > remaining || amount > dbCents(invoice.amount_paid)) {
    throw new ConflictError('The amount exceeds what remains refundable on this tender and invoice.');
  }
}

export async function requestCorrection(ctx, payload) {
  const kind = payload.kind;
  if (!correctionKinds.includes(kind)) throw new ValidationError('Choose a correction type.');
  const refund = kind === 'refund' || kind === 'reversal';
  const amount = cents(payload.amount, 'Amount');
  const reason = requiredText(payload.reason, 'Reason', 10, 500);
  const reference = requiredText(payload.reference, 'Supporting reference', 1, 100);
  if (refund !== Boolean(payload.paymentId)) throw new ValidationError('Select an original tender for a refund or reversal.');
  return withTransaction((client) => once(client, ctx, payload.key, { action: 'request', kind, amount, reason, reference, paymentId: payload.paymentId }, async () => {
    let original = null;
    if (refund) {
      original = await originalPayment(client, ctx, payload.paymentId);
      await checkCorrection(client, ctx, original.payment, original.invoice, kind, amount);
    }
    const { rows: [request] } = await client.query(
      `INSERT INTO cashier_requests (workshop_id, requested_by, kind, payment_id, amount, reason, supporting_reference)
       VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
      [ctx.workshopId, ctx.actorId, kind, payload.paymentId ?? null, money(amount), reason, reference]
    );
    const approval = await requestApproval({
      ...ctx, client, departmentCode: 'DEP-ACC', approvalCategory: kind, referenceType: 'cashier_request',
      referenceId: request.id, requestedBy: ctx.actorId, requestedAmount: money(amount),
      detailsJson: { workshopId: ctx.workshopId, kind, reason, supportingReference: reference,
        invoiceReference: original?.invoice.reference, method: original?.payment.payment_method },
    });
    await client.query('UPDATE cashier_requests SET approval_id = $1 WHERE id = $2', [approval.id, request.id]);
    return { id: request.id, approvalId: approval.id, status: 'pending' };
  }));
}

export async function executeCorrection(ctx, id, payload, review = false) {
  return withTransaction((client) => once(client, ctx, payload.key, { ...payload, action: 'execute', id }, async () => {
    const { rows: [request] } = await client.query(
      `SELECT r.*, a.status FROM cashier_requests r JOIN approval_requests a ON a.id = r.approval_id
       WHERE r.workshop_id = $1 AND r.id = $2 AND ($3 OR r.requested_by = $4) FOR UPDATE OF r`,
      [ctx.workshopId, id, review, ctx.actorId]
    );
    if (!request) throw new NotFoundError('Correction request');
    const { rows: [alreadyApplied] } = await client.query(
      'SELECT id FROM cashier_effects WHERE workshop_id = $1 AND request_id = $2', [ctx.workshopId, id]
    );
    if (alreadyApplied) return { status: 'completed', id: alreadyApplied.id };
    if (request.status !== 'approved') throw new ConflictError('This request needs approval before it can be recorded.');

    const session = await lockSession(client, ctx, payload.sessionId);
    if (session.cashier_id !== ctx.actorId) throw new ForbiddenError('Use your own open cash session.');
    const amount = dbCents(request.amount);
    let debit = request.kind === 'cash_in' ? '1011' : '1010';
    let credit = request.kind === 'cash_in' ? '1010' : '1011';
    let invoiceId = null;
    let executionReference = null;
    if (request.payment_id) {
      const { payment, invoice } = await originalPayment(client, ctx, request.payment_id);
      await checkCorrection(client, ctx, payment, invoice, request.kind, amount, id);
      invoiceId = invoice.id;
      debit = '1100';
      credit = tenderAccounts[payment.payment_method];
      executionReference = payment.payment_method === 'cash' ? null
        : requiredText(payload.executionReference, 'External refund or reversal reference', 1, 100);
      await updateInvoiceBalance(client, ctx, invoice, -amount);
    }
    if (credit === '1011') {
      const totals = await sessionTotals(client, ctx, session);
      if (amount > dbCents(totals.expected_cash)) throw new ConflictError('There is insufficient cash in this drawer for the payout.');
    }

    if (executionReference) {
      const key = JSON.stringify(['cashier-external-correction', ctx.workshopId, credit, executionReference.toLowerCase()]);
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [key]);
      const { rowCount } = await client.query(
        `SELECT 1 FROM cashier_effects e JOIN finance_cashier_journal j ON j.source_id = e.id AND j.workshop_id = e.workshop_id
         WHERE e.workshop_id = $1 AND j.credit_account = $2 AND lower(e.execution_reference) = lower($3)`,
        [ctx.workshopId, credit, executionReference]
      );
      if (rowCount) throw new ConflictError('This external correction reference is already recorded.');
    }
    const { rows: [effect] } = await client.query(
      `INSERT INTO cashier_effects (workshop_id, session_id, request_id, applied_by, execution_reference)
       VALUES ($1,$2,$3,$4,$5) RETURNING id`, [ctx.workshopId, session.id, id, ctx.actorId, executionReference]
    );
    await postCashierJournal(client, ctx, {
      sessionId: session.id, source: request.kind, sourceId: effect.id, invoiceId, debit, credit, amount: request.amount,
    });
    await auditCashier(client, ctx, `CASHIER_${request.kind.toUpperCase()}_COMPLETED`, 'cashier_effect', effect.id, {
      requestId: id, approvalId: request.approval_id, paymentId: request.payment_id, invoiceId, amount: request.amount,
    });
    return { status: 'completed', id: effect.id };
  }));
}

export async function applyCashierApproval(client, ctx, approval) {
  if (approval.reference_type !== 'cashier_closing') return;
  const { rows: [closing] } = await client.query(
    `SELECT c.* FROM cashier_closings c JOIN cashier_sessions s ON s.id = c.session_id
     WHERE s.workshop_id = $1 AND c.id = $2 AND c.approval_id = $3 FOR UPDATE OF s`,
    [ctx.workshopId, approval.reference_id, approval.id]
  );
  if (!closing) throw new NotFoundError('Closing summary');
  if (approval.dealership_id !== ctx.dealershipId || approval.decided_by !== ctx.actorId || approval.requested_by === ctx.actorId) {
    throw new ForbiddenError('Closing approval actor or dealership mismatch.');
  }
  const variance = dbCents(closing.variance);
  if (approval.status !== 'approved') return;
  let journalEntryId = null;
  if (variance !== 0) {
    const metadataId = await postCashierJournal(client, ctx, {
      sessionId: closing.session_id, source: 'closing_variance', sourceId: closing.id,
      debit: variance > 0 ? '1011' : '5090', credit: variance > 0 ? '5090' : '1011',
      amount: money(Math.abs(variance)),
    });
    const { rows: [metadata] } = await client.query('SELECT journal_entry_id FROM finance_cashier_journal WHERE id=$1', [metadataId]);
    journalEntryId = metadata.journal_entry_id;
  }
  const { rowCount } = await client.query(
    `UPDATE cashier_sessions SET status='closed', reconciled_by=$2, reconciled_at=NOW(), variance_journal_entry_id=$3
     WHERE id=$1 AND dealership_id=$4 AND status='pending_approval'`,
    [closing.session_id, ctx.actorId, journalEntryId, ctx.dealershipId]
  );
  if (rowCount !== 1) throw new ConflictError('Shift is not awaiting approval.');
}
