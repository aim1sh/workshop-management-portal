export const tenderAccounts = {
  cash: '1011',
  card: '1021',
  bank_transfer: '1020',
  cheque: '1022',
  other: '1022',
};

export async function postCashierJournal(client, ctx, entry) {
  const { rows } = await client.query(
    `INSERT INTO finance_cashier_journal
     (workshop_id, session_id, source_type, source_id, invoice_id, debit_account, credit_account, amount, posted_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
    [ctx.workshopId, entry.sessionId, entry.source, entry.sourceId, entry.invoiceId ?? null,
      entry.debit, entry.credit, entry.amount, ctx.actorId]
  );
  return rows[0].id;
}
