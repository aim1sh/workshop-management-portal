import { query, withTransaction } from '../../shared/db.js';
import { postSynchronousJournalEntry, toMinorUnits, fromMinorUnits } from '../accounts/ledgerService.js';
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from '../../shared/errors.js';
import { logAudit } from '../../middleware/audit.js';

async function assertReviewer(db,ctx) {
  const { rows } = await db.query(
    `SELECT 1 FROM workshops w JOIN workshop_memberships m ON m.workshop_id=w.id
       JOIN users u ON u.id=m.user_id AND u.is_active
       LEFT JOIN roles r ON r.id=m.role_id AND r.dealership_id=w.dealership_id
       WHERE w.id=$1 AND w.dealership_id=$2 AND m.user_id=$3 AND m.is_active
       AND (m.role IN ('owner','director') OR r.code IN ('owner','director')
         OR EXISTS (SELECT 1 FROM role_permissions p WHERE p.role_id=r.id AND p.resource='accounts' AND p.can_approve))`,
    [ctx.workshopId,ctx.dealershipId,ctx.actorId]);
  if (!rows.length) throw new ForbiddenError('Active accounts approval permission required.');
}

export async function listUnsettledPosPayments(ctx) {
  await assertReviewer({query},ctx);
  const {rows}=await query(
    `SELECT p.id, p.amount,p.payment_method,p.reference_num,p.paid_at,r.receipt_number
     FROM payments p JOIN pos_checkout_receipts r ON r.id=p.receipt_id AND r.workshop_id=p.workshop_id
     JOIN finance_cashier_journal j ON j.source_id=p.id AND j.source_type='payment' AND j.workshop_id=p.workshop_id
     LEFT JOIN pos_bank_settlements s ON s.payment_id=p.id
     WHERE p.workshop_id=$1 AND p.payment_method IN ('card','bank_transfer','cheque','other')
       AND s.id IS NULL
       AND NOT EXISTS (SELECT 1 FROM cashier_requests q JOIN approval_requests a ON a.id=q.approval_id
          WHERE q.payment_id=p.id AND a.status<>'rejected')
     ORDER BY p.paid_at DESC LIMIT 100`,[ctx.workshopId]);
  return rows;
}

export async function settlePosPayment(ctx,input) {
  const reference=typeof input.statementReference==='string'?input.statementReference.trim():'';
  const date=String(input.settlementDate||'');
  if (!reference || reference.length>100 || !/^\d{4}-\d{2}-\d{2}$/.test(date)
    || !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0,10)!==date
    || !input.paymentId || !input.bankAccountId) throw new ValidationError('Payment, bank, statement reference and valid date are required.');
  const amount=fromMinorUnits(toMinorUnits(input.amount));
  return withTransaction(async client=>{
    await assertReviewer(client,ctx);
    const {rows:[payment]}=await client.query(
      `SELECT p.*,j.debit_account,j.posted_by AS journal_actor
       FROM payments p JOIN pos_checkout_receipts r ON r.id=p.receipt_id AND r.workshop_id=p.workshop_id
       JOIN finance_cashier_journal j ON j.source_id=p.id AND j.source_type='payment' AND j.workshop_id=p.workshop_id
       WHERE p.id=$1 AND p.workshop_id=$2 FOR UPDATE OF p`,[input.paymentId,ctx.workshopId]);
    if (!payment) throw new NotFoundError('POS tender');
    if (payment.recorded_by===ctx.actorId || payment.journal_actor===ctx.actorId) throw new ForbiddenError('Independent statement verification is required.');
    if (!['1020','1021','1022'].includes(payment.debit_account) || payment.payment_method==='cash')
      throw new ConflictError('Only external clearing tenders can settle to bank.');
    const {rows:[prior]}=await client.query('SELECT *, settlement_date::text AS settlement_day FROM pos_bank_settlements WHERE payment_id=$1',[payment.id]);
    if(prior){
      if(prior.bank_account_id===input.bankAccountId && prior.statement_reference===reference && prior.amount===amount && prior.settlement_day===date) return prior;
      throw new ConflictError('Payment already settled; use a reviewed correction.');
    }
    if(amount!==payment.amount || date < new Date(payment.paid_at).toISOString().slice(0,10))
      throw new ConflictError('Only exact full settlement on or after payment date is supported.');
    const {rowCount:corrections}=await client.query(
      `SELECT 1 FROM cashier_requests q JOIN approval_requests a ON a.id=q.approval_id
       WHERE q.payment_id=$1 AND a.status<>'rejected'`,[payment.id]);
    if(corrections)throw new ConflictError('Payment has a correction requiring manual reconciliation.');
    const {rows:[bank]}=await client.query(
      `SELECT b.id,b.gl_account_id,a.account_code FROM bank_accounts b JOIN chart_of_accounts a ON a.id=b.gl_account_id
       WHERE b.id=$1 AND b.dealership_id=$2 AND a.dealership_id=$2 AND b.is_active AND a.is_active AND a.account_type='asset'
       AND a.account_code NOT IN ('1010','1011','1020','1021','1022','1050','1052','1060','1070') FOR UPDATE OF b`,
      [input.bankAccountId,ctx.dealershipId]);
    if(!bank)throw new ValidationError('Choose an active bank account in this dealership.');
    const {rows:[clearing]}=await client.query(
      `SELECT id FROM chart_of_accounts WHERE dealership_id=$1 AND account_code=$2 AND account_type='asset' AND is_active`,
      [ctx.dealershipId,payment.debit_account]);
    if(!clearing)throw new ConflictError('Missing clearing account.');
    const journal=await postSynchronousJournalEntry(client,{
      dealershipId:ctx.dealershipId,departmentCode:'DEP-ACC',entryDate:date,referenceType:'pos_bank_settlement',
      referenceId:payment.id,narration:'POS settlement '+reference,user:{id:ctx.actorId},
      lines:[{accountId:bank.gl_account_id,debitAmount:amount},{accountId:clearing.id,creditAmount:amount}]
    });
    const {rows:[tx]}=await client.query(
      `INSERT INTO bank_transactions(dealership_id,bank_account_id,transaction_date,instrument_type,instrument_reference,source_type,source_id,debit_amount,credit_amount,journal_entry_id,reconciled,reconciled_at,reconciled_by)
       VALUES($1,$2,$3,$4,$5,'pos_bank_settlement',$6,$7,0,$8,TRUE,NOW(),$9) RETURNING id`,
      [ctx.dealershipId,bank.id,date,payment.payment_method,reference,payment.id,amount,journal.id,ctx.actorId]);
    const {rows:[settlement]}=await client.query(
      `INSERT INTO pos_bank_settlements(dealership_id,payment_id,bank_account_id,statement_reference,settlement_date,amount,journal_entry_id,bank_transaction_id,verified_by)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
      [ctx.dealershipId,payment.id,bank.id,reference,date,amount,journal.id,tx.id,ctx.actorId]);
    await logAudit({...ctx,client,departmentCode:'DEP-ACC',action:'POS_BANK_SETTLED',entityType:'pos_bank_settlement',entityId:settlement.id,metadata:{paymentId:payment.id,amount,reference}});
    return settlement;
  });
}
