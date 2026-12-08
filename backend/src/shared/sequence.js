import { query, withTransaction } from './db.js';
import { DEFAULT_WORKSHOP_ID } from '../middleware/auth.js';

const DEFAULT_PREFIXES = {
  job_card: 'PP-MEC',
  sales_booking: 'PP-SLS',
  money_receipt: 'PP-REC',
  sales_invoice: 'PP-INV',
  purchase_order: 'PP-PO',
  gate_pass: 'PP-GP',
  journal_voucher: 'PP-JV',
  cashier_session: 'PP-SESS',
  cashier_payout: 'PP-PAY',
  grn: 'PP-GRN',
  transfer: 'PP-TRF',
  issue: 'PP-ISS',
  counter_sale: 'PP-CS',
  adjustment: 'PP-ADJ',
  return: 'PP-RET',
};

/**
 * Concurrency-safe atomic reference generator using PostgreSQL FOR UPDATE row locking.
 * Locks each counter until the caller commits or rolls back.
 * Format: {prefix}-{year}-{0001}
 */
export async function getNextSequence({
  dealershipId = DEFAULT_WORKSHOP_ID,
  departmentCode = 'DEP-MEC',
  documentType = 'job_card',
  fiscalYear = new Date().getFullYear(),
  client = null,
}) {
  // Voucher numbers are unique per dealership, even when the entries belong to different departments.
  const sequenceDepartmentCode = documentType === 'journal_voucher' ? 'DEP-ACC' : departmentCode;
  const runner = async (dbClient) => {
    // 1. Lock existing sequence row or insert if not yet initialized
    let { rows } = await dbClient.query(
      `SELECT id, last_number, prefix 
       FROM document_sequences
       WHERE dealership_id = $1 AND department_code = $2 AND document_type = $3 AND fiscal_year = $4
       FOR UPDATE`,
      [dealershipId, sequenceDepartmentCode, documentType, fiscalYear]
    );

    if (rows.length === 0) {
      const defaultPrefix = DEFAULT_PREFIXES[documentType] || `PP-${departmentCode.replace('DEP-', '')}`;
      await dbClient.query(
        `INSERT INTO document_sequences (dealership_id, department_code, document_type, fiscal_year, last_number, prefix)
         VALUES ($1, $2, $3, $4, 0, $5)
         ON CONFLICT (dealership_id, department_code, document_type, fiscal_year) DO NOTHING`,
        [dealershipId, sequenceDepartmentCode, documentType, fiscalYear, defaultPrefix]
      );

      const reselect = await dbClient.query(
        `SELECT id, last_number, prefix 
         FROM document_sequences
         WHERE dealership_id = $1 AND department_code = $2 AND document_type = $3 AND fiscal_year = $4
         FOR UPDATE`,
        [dealershipId, sequenceDepartmentCode, documentType, fiscalYear]
      );
      rows = reselect.rows;
    }

    const seq = rows[0];
    let lastNumber = seq.last_number || 0;
    if (documentType === 'journal_voucher') {
      // The shared counter may start below vouchers issued from older departmental counters.
      const numberPrefix = `${seq.prefix}-${fiscalYear}-`;
      const { rows: [existing] } = await dbClient.query(
        `SELECT COALESCE(MAX(SUBSTRING(entry_number FROM LENGTH($2) + 1)::numeric), 0) AS last_number
         FROM journal_entries
         WHERE dealership_id = $1 AND LEFT(entry_number, LENGTH($2)) = $2
           AND SUBSTRING(entry_number FROM LENGTH($2) + 1) ~ '^[0-9]+$'`,
        [dealershipId, numberPrefix]
      );
      lastNumber = Math.max(lastNumber, Number(existing.last_number));
    }
    const nextNumber = lastNumber + 1;

    await dbClient.query(
      `UPDATE document_sequences 
       SET last_number = $1, updated_at = NOW() 
       WHERE id = $2`,
      [nextNumber, seq.id]
    );

    const formattedNumber = String(nextNumber).padStart(4, '0');
    return `${seq.prefix}-${fiscalYear}-${formattedNumber}`;
  };

  if (client) {
    return runner(client);
  }
  return withTransaction(runner);
}

