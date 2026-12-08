/**
 * Double-Entry General Ledger Service for PitPerks DMS.
 * Enforces exact minor-unit integer arithmetic (BigInt paisa), balanced entry invariants,
 * single-side line checks, closed accounting period controls, and audited Director overrides.
 */

import { AppError } from '../../shared/errors.js';
import { query, withTransaction } from '../../shared/db.js';
import { getNextSequence } from '../../shared/sequence.js';
import { DEFAULT_WORKSHOP_ID } from '../../middleware/auth.js';

// Maximum single transaction monetary bound: PKR 100,000,000.00 (10^10 paisa)
export const MAX_MONETARY_PAISA = 10_000_000_000n;

/**
 * Normalizes input date to YYYY-MM-DD string.
 */
export function normalizeDate(d) {
  if (!d) {
    return new Date().toISOString().slice(0, 10);
  }
  if (d instanceof Date) {
    return d.toISOString().slice(0, 10);
  }
  const str = String(d).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) {
    return str.slice(0, 10);
  }
  const parsed = new Date(str);
  if (isNaN(parsed.getTime())) {
    throw new AppError('INVALID_DATE_FORMAT', `Invalid date format: '${str}'`, 400);
  }
  return parsed.toISOString().slice(0, 10);
}

/**
 * Converts a string or numeric value to exact integer minor units (paisa / cents) using BigInt.
 * Strictly validates decimal precision (max 2 decimal places) and numeric bounds.
 *
 * @param {string|number|BigInt} val
 * @returns {BigInt} paisa (integer minor units)
 */
export function toMinorUnits(val) {
  if (val === undefined || val === null || val === '') {
    return 0n;
  }
  if (typeof val === 'bigint') {
    if (val < 0n) {
      throw new AppError('INVALID_MONETARY_BOUNDS', 'Monetary amounts cannot be negative', 400);
    }
    if (val > MAX_MONETARY_PAISA) {
      throw new AppError('INVALID_MONETARY_BOUNDS', 'Monetary amount exceeds single transaction bound of PKR 100,000,000.00', 400);
    }
    return val;
  }

  const str = String(val).trim();

  // Reject negative numbers or negative signs
  if (str.startsWith('-')) {
    throw new AppError('INVALID_MONETARY_BOUNDS', 'Monetary amounts cannot be negative', 400);
  }

  // Check valid non-negative numeric pattern
  if (!/^\d+(\.\d+)?$/.test(str)) {
    throw new AppError('INVALID_MONETARY_PRECISION', `Invalid monetary format: '${str}'`, 400);
  }

  // Check decimal places (must be at most 2)
  const [whole, frac = ''] = str.split('.');
  if (frac.length > 2) {
    throw new AppError(
      'INVALID_MONETARY_PRECISION',
      `Invalid monetary precision: maximum 2 decimal places allowed, received '${str}'`,
      400
    );
  }

  const paisa = BigInt(whole) * 100n + BigInt(frac.padEnd(2, '0'));

  if (paisa > MAX_MONETARY_PAISA) {
    throw new AppError(
      'INVALID_MONETARY_BOUNDS',
      'Monetary amount exceeds single transaction bound of PKR 100,000,000.00',
      400
    );
  }

  return paisa;
}

/**
 * Converts minor units (paisa) to standard decimal string with 2 decimal places.
 *
 * @param {BigInt} paisa
 * @returns {string} e.g. "1250.50"
 */
export function fromMinorUnits(paisa) {
  const isNeg = paisa < 0n;
  const abs = isNeg ? -paisa : paisa;
  const whole = abs / 100n;
  const frac = (abs % 100n).toString().padStart(2, '0');
  return `${isNeg ? '-' : ''}${whole}.${frac}`;
}

/**
 * Validates a journal entry's lines, double-entry balance, account eligibility,
 * and closed accounting periods.
 *
 * @param {Object} params
 * @returns {Promise<Object>} validation context
 */
export async function validateJournalEntry({
  lines,
  entryDate = null,
  dealershipId = DEFAULT_WORKSHOP_ID,
  user = null,
  allowClosedPeriodOverride = false,
  overrideReason = null,
  client = null,
}) {
  if (!Array.isArray(lines) || lines.length < 2) {
    throw new AppError('INVALID_JOURNAL_ENTRY', 'Journal entry must contain at least two journal lines', 422);
  }

  const dateStr = normalizeDate(entryDate);
  const db = client || { query };

  let totalDebitPaisa = 0n;
  let totalCreditPaisa = 0n;
  const parsedLines = [];
  const accountIdSet = new Set();

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line.accountId) {
      throw new AppError('INVALID_JOURNAL_LINE', `Journal line at index ${i} is missing accountId`, 422);
    }

    accountIdSet.add(line.accountId);

    const debitPaisa = toMinorUnits(line.debitAmount ?? line.debit ?? 0);
    const creditPaisa = toMinorUnits(line.creditAmount ?? line.credit ?? 0);

    const isDebitPositive = debitPaisa > 0n;
    const isCreditPositive = creditPaisa > 0n;

    // Invariant: Exactly one side positive per line
    if ((isDebitPositive && isCreditPositive) || (!isDebitPositive && !isCreditPositive)) {
      throw new AppError(
        'INVALID_JOURNAL_LINE',
        `Journal line at index ${i} must have exactly one positive side (debit > 0 or credit > 0, not both or neither)`,
        422
      );
    }

    if (line.partyType && !['customer', 'vendor', 'employee'].includes(line.partyType)) {
      throw new AppError('INVALID_JOURNAL_LINE', `Invalid partyType '${line.partyType}' at index ${i}`, 422);
    }

    totalDebitPaisa += debitPaisa;
    totalCreditPaisa += creditPaisa;

    parsedLines.push({
      accountId: line.accountId,
      partyType: line.partyType || null,
      partyId: line.partyId || null,
      debitPaisa,
      creditPaisa,
      debitAmount: fromMinorUnits(debitPaisa),
      creditAmount: fromMinorUnits(creditPaisa),
      description: line.description || null,
    });
  }

  // Invariant: Total Debits must exactly equal Total Credits (zero delta)
  if (totalDebitPaisa !== totalCreditPaisa) {
    throw new AppError(
      'UNBALANCED_JOURNAL_ENTRY',
      `Unbalanced journal entry: total debits (PKR ${fromMinorUnits(totalDebitPaisa)}) must equal total credits (PKR ${fromMinorUnits(totalCreditPaisa)})`,
      422
    );
  }

  // Validate referenced accounts exist for this dealership and are active
  const accountIds = Array.from(accountIdSet);
  const { rows: accounts } = await db.query(
    `SELECT id, account_code, account_name, account_type, department_code, is_active, dealership_id
     FROM chart_of_accounts
     WHERE id = ANY($1::uuid[]) AND dealership_id = $2`,
    [accountIds, dealershipId]
  );

  const accountMap = new Map(accounts.map((a) => [a.id, a]));
  for (const accId of accountIds) {
    const acc = accountMap.get(accId);
    if (!acc) {
      throw new AppError(
        'ACCOUNT_NOT_FOUND_OR_INACTIVE',
        `Account ID '${accId}' does not exist for dealership '${dealershipId}'`,
        422
      );
    }
    if (!acc.is_active) {
      throw new AppError(
        'ACCOUNT_NOT_FOUND_OR_INACTIVE',
        `Account '${acc.account_code} - ${acc.account_name}' is currently inactive and cannot accept postings`,
        422
      );
    }
  }

  // Validate closed accounting periods
  const { rows: closedPeriods } = await db.query(
    `SELECT id, period_name, start_date, end_date
     FROM closed_accounting_periods
     WHERE dealership_id = $1
       AND is_closed = TRUE
       AND start_date <= $2::date
       AND end_date >= $2::date
     LIMIT 1`,
    [dealershipId, dateStr]
  );

  let overrideApplied = false;
  let closedPeriod = null;

  if (closedPeriods.length > 0) {
    closedPeriod = closedPeriods[0];
    const role = (user?.role || user?.roleCode || '').toLowerCase();
    const isDirector = ['director', 'owner'].includes(role);

    if (!isDirector) {
      throw new AppError(
        'ACCOUNTING_PERIOD_CLOSED',
        `Accounting period '${closedPeriod.period_name}' covering date ${dateStr} is closed. Only a Managing Director can authorize postings to closed periods.`,
        403
      );
    }

    if (
      allowClosedPeriodOverride !== true ||
      typeof overrideReason !== 'string' ||
      overrideReason.trim().length < 15
    ) {
      throw new AppError(
        'OVERRIDE_REASON_REQUIRED',
        'A mandatory justification of at least 15 characters is required for Director closed-period override',
        400
      );
    }

    overrideApplied = true;
  }

  return {
    valid: true,
    parsedLines,
    totalDebitPaisa,
    totalCreditPaisa,
    dateStr,
    accountMap,
    closedPeriod,
    overrideApplied,
  };
}

/**
 * Atomically creates and posts a general ledger journal entry with its lines.
 * If posting into a closed accounting period via Director override, the audit log
 * record is inserted within the same database transaction.
 *
 * @param {Object} params
 * @returns {Promise<Object>} posted journal entry with lines
 */
export async function postJournalEntry(params) {
  const {
    dealershipId = DEFAULT_WORKSHOP_ID,
    departmentCode = 'DEP-ACC',
    entryNumber = null,
    entryDate = null,
    referenceType = 'manual',
    referenceId = null,
    narration,
    lines,
    user,
    allowClosedPeriodOverride = false,
    overrideReason = null,
    ipAddress = null,
    client: externalClient = null,
  } = params;

  const executePosting = async (client) => {
    if (!narration || typeof narration !== 'string' || narration.trim().length === 0) {
      throw new AppError('INVALID_JOURNAL_ENTRY', 'Journal entry narration is required', 422);
    }
    if (!user || !user.id) {
      throw new AppError('UNAUTHENTICATED', 'Posting user context is required', 401);
    }

    // 1. Validate lines, arithmetic balance, accounts, and closed periods
    const validation = await validateJournalEntry({
      lines,
      entryDate,
      dealershipId,
      user,
      allowClosedPeriodOverride,
      overrideReason,
      client,
    });

    const { parsedLines, dateStr, closedPeriod, overrideApplied } = validation;
    const fiscalYear = new Date(dateStr).getFullYear();

    // 2. Generate or use provided entry number
    let finalEntryNumber = entryNumber;
    if (!finalEntryNumber) {
      finalEntryNumber = await getNextSequence({
        dealershipId,
        departmentCode,
        documentType: 'journal_voucher',
        fiscalYear,
        client,
      });
    }

    // 3. Controlled Creation: Insert entry header with status = 'draft'
    const { rows: entryRows } = await client.query(
      `INSERT INTO journal_entries (
         dealership_id, entry_number, entry_date, department_code,
         reference_type, reference_id, narration, created_by, status
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'draft')
       RETURNING id, dealership_id, entry_number, entry_date, department_code,
                 reference_type, reference_id, narration, created_by, status`,
      [
        dealershipId,
        finalEntryNumber,
        dateStr,
        departmentCode,
        referenceType,
        referenceId,
        narration.trim(),
        user.id,
      ]
    );
    const entry = entryRows[0];

    // 4. Insert lines into journal_lines
    const insertedLines = [];
    for (const line of parsedLines) {
      const { rows: lineRows } = await client.query(
        `INSERT INTO journal_lines (
           entry_id, account_id, party_type, party_id, debit_amount, credit_amount, description
         ) VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING id, entry_id, account_id, party_type, party_id, debit_amount, credit_amount, description`,
        [
          entry.id,
          line.accountId,
          line.partyType,
          line.partyId,
          line.debitAmount,
          line.creditAmount,
          line.description,
        ]
      );
      insertedLines.push({
        ...lineRows[0],
        accountCode: validation.accountMap.get(line.accountId)?.account_code,
        accountName: validation.accountMap.get(line.accountId)?.account_name,
        accountType: validation.accountMap.get(line.accountId)?.account_type,
      });
    }

    // 5. Finalize entry: Transition status to 'posted' and stamp posted_at
    // This immediately triggers PostgreSQL immutability triggers sealing the record permanently.
    const { rows: postedRows } = await client.query(
      `UPDATE journal_entries
       SET status = 'posted', posted_at = NOW()
       WHERE id = $1
       RETURNING id, dealership_id, entry_number, entry_date, department_code,
                 reference_type, reference_id, narration, created_by, posted_at, status`,
      [entry.id]
    );
    const finalizedEntry = postedRows[0];

    // 6. If closed-period override was authorized by Director, write security audit record atomically
    if (overrideApplied && closedPeriod) {
      await client.query(
        `INSERT INTO audit_log (
           workshop_id, dealership_id, department_code, user_id,
           action, entity_type, entity_id, before_state, after_state, metadata, ip_address
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
        [
          dealershipId,
          dealershipId,
          departmentCode,
          user.id,
          'DIRECTOR_CLOSED_PERIOD_OVERRIDE',
          'journal_entries',
          finalizedEntry.id,
          null,
          JSON.stringify({
            entryNumber: finalizedEntry.entry_number,
            entryDate: finalizedEntry.entry_date,
            status: finalizedEntry.status,
          }),
          JSON.stringify({
            periodId: closedPeriod.id,
            periodName: closedPeriod.period_name,
            startDate: closedPeriod.start_date,
            endDate: closedPeriod.end_date,
            overrideReason: overrideReason.trim(),
            entryNumber: finalizedEntry.entry_number,
            entryDate: dateStr,
          }),
          ipAddress,
        ]
      );
    }

    return {
      ...finalizedEntry,
      lines: insertedLines,
      overrideApplied,
    };
  };

  if (externalClient) {
    return executePosting(externalClient);
  }
  return withTransaction(executePosting);
}

/**
 * Synchronous Real-Time GL Posting Adapter (TASK-1.2.2 / DEC-02).
 * Enforces that general ledger journal posting executes strictly within the caller's
 * active database transaction (client). Guarantees zero skew between operational business
 * writes (receipt issuance, expense settlements, shift variance write-offs) and the GL.
 *
 * If the journal posting fails, the entire transaction rolls back, undoing the business write.
 * If any downstream caller logic fails, the journal entry rolls back with the transaction.
 *
 * @param {import('pg').PoolClient} client - Required active transactional database client
 * @param {Object} params - Journal posting parameters (lines, narration, referenceType, etc.)
 * @returns {Promise<Object>} Finalized journal entry with lines and posted status
 */
export async function postSynchronousJournalEntry(client, params) {
  if (!client || typeof client.query !== 'function') {
    throw new AppError(
      'TRANSACTION_REQUIRED',
      'Synchronous GL posting requires an active transactional database client to guarantee zero skew with operational records',
      500
    );
  }

  return postJournalEntry({
    ...params,
    client,
  });
}

/**
 * Retrieves a single posted journal entry with lines by ID and dealership scoping.
 */
export async function getJournalEntryById(id, dealershipId = DEFAULT_WORKSHOP_ID) {
  const { rows } = await query(
    `SELECT e.*, u.full_name as created_by_name, u.email as created_by_email
     FROM journal_entries e
     JOIN users u ON u.id = e.created_by
     WHERE e.id = $1 AND e.dealership_id = $2`,
    [id, dealershipId]
  );
  if (rows.length === 0) {
    throw new AppError('NOT_FOUND', `Journal entry '${id}' not found`, 404);
  }

  const entry = rows[0];
  const { rows: lines } = await query(
    `SELECT l.*, a.account_code, a.account_name, a.account_type
     FROM journal_lines l
     JOIN chart_of_accounts a ON a.id = l.account_id
     WHERE l.entry_id = $1
     ORDER BY l.debit_amount DESC, l.credit_amount DESC`,
    [id]
  );

  return {
    ...entry,
    lines,
  };
}

/**
 * Retrieves the Chart of Accounts for a dealership with optional filtering.
 */
export async function getChartOfAccounts(dealershipId = DEFAULT_WORKSHOP_ID, options = {}) {
  const opts = typeof options === 'boolean' ? { includeInactive: options } : (options || {});
  const { search, type, category, includeInactive = false } = opts;

  let sql = `
    SELECT id, dealership_id, account_code, account_name, account_type, department_code, is_active, created_at
    FROM chart_of_accounts
    WHERE dealership_id = $1
  `;
  const params = [dealershipId];

  if (!includeInactive) {
    sql += ` AND is_active = TRUE`;
  }
  const filterType = type || category;
  if (filterType && filterType !== 'all') {
    params.push(filterType.toLowerCase());
    sql += ` AND account_type = $${params.length}`;
  }
  if (search && String(search).trim()) {
    params.push(`%${String(search).trim()}%`);
    sql += ` AND (account_code ILIKE $${params.length} OR account_name ILIKE $${params.length})`;
  }
  sql += ` ORDER BY account_code ASC`;

  const { rows } = await query(sql, params);
  return rows;
}

/**
 * Lists journal entries with header information and lines.
 */
export async function listJournalEntries({
  dealershipId = DEFAULT_WORKSHOP_ID,
  departmentCode,
  startDate,
  endDate,
  referenceType,
  search,
  limit = 50,
  offset = 0,
} = {}) {
  let sql = `
    SELECT e.id, e.dealership_id, e.entry_number, e.entry_date, e.department_code,
           e.reference_type, e.reference_id, e.narration, e.created_by, e.posted_at, e.status,
           u.full_name as created_by_name,
           (SELECT COALESCE(SUM(l.debit_amount), 0) FROM journal_lines l WHERE l.entry_id = e.id) as total_amount
    FROM journal_entries e
    LEFT JOIN users u ON u.id = e.created_by
    WHERE e.dealership_id = $1
  `;
  const params = [dealershipId];

  if (departmentCode) {
    params.push(departmentCode);
    sql += ` AND e.department_code = $${params.length}`;
  }
  if (startDate) {
    params.push(normalizeDate(startDate));
    sql += ` AND e.entry_date >= $${params.length}::date`;
  }
  if (endDate) {
    params.push(normalizeDate(endDate));
    sql += ` AND e.entry_date <= $${params.length}::date`;
  }
  if (referenceType) {
    params.push(referenceType);
    sql += ` AND e.reference_type = $${params.length}`;
  }
  if (search && String(search).trim()) {
    params.push(`%${String(search).trim()}%`);
    sql += ` AND (e.entry_number ILIKE $${params.length} OR e.narration ILIKE $${params.length})`;
  }

  sql += ` ORDER BY e.entry_date DESC, e.posted_at DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`;
  params.push(Number(limit) || 50, Number(offset) || 0);

  const { rows: entries } = await query(sql, params);

  // Fetch lines for these entries
  if (entries.length > 0) {
    const entryIds = entries.map((e) => e.id);
    const { rows: lines } = await query(
      `SELECT l.*, a.account_code, a.account_name, a.account_type
       FROM journal_lines l
       JOIN chart_of_accounts a ON a.id = l.account_id
       WHERE l.entry_id = ANY($1::uuid[])
       ORDER BY l.entry_id, l.debit_amount DESC, l.credit_amount DESC`,
      [entryIds]
    );

    const lineMap = new Map();
    for (const line of lines) {
      if (!lineMap.has(line.entry_id)) {
        lineMap.set(line.entry_id, []);
      }
      lineMap.get(line.entry_id).push(line);
    }

    for (const e of entries) {
      e.lines = lineMap.get(e.id) || [];
    }
  }

  return entries;
}

/**
 * Retrieves configured organization tax rules.
 */
export async function getTaxRules(dealershipId = DEFAULT_WORKSHOP_ID) {
  const { rows } = await query(
    `SELECT id, dealership_id, department_code, tax_name, tax_rate_percent, is_active, created_at
     FROM organization_tax_rules
     WHERE dealership_id = $1
     ORDER BY department_code ASC, tax_name ASC`,
    [dealershipId]
  );
  return rows;
}

/**
 * Updates an organization tax rule (rate or active status).
 */
export async function updateTaxRule(id, dealershipId = DEFAULT_WORKSHOP_ID, { tax_rate_percent, is_active }) {
  const updates = [];
  const params = [id, dealershipId];

  if (tax_rate_percent !== undefined) {
    const rate = Number(tax_rate_percent);
    if (isNaN(rate) || rate < 0 || rate > 100) {
      throw new AppError('INVALID_TAX_RATE', 'Tax rate percent must be a number between 0 and 100', 400);
    }
    params.push(rate);
    updates.push(`tax_rate_percent = $${params.length}`);
  }

  if (is_active !== undefined) {
    params.push(Boolean(is_active));
    updates.push(`is_active = $${params.length}`);
  }

  if (updates.length === 0) {
    throw new AppError('NO_UPDATES', 'No valid tax rule fields provided for update', 400);
  }

  const { rows } = await query(
    `UPDATE organization_tax_rules
     SET ${updates.join(', ')}
     WHERE id = $1 AND dealership_id = $2
     RETURNING id, dealership_id, department_code, tax_name, tax_rate_percent, is_active, created_at`,
    params
  );

  if (rows.length === 0) {
    throw new AppError('NOT_FOUND', `Tax rule '${id}' not found for dealership '${dealershipId}'`, 404);
  }

  return rows[0];
}

/**
 * Calculates tax on a given taxable amount based on active organization tax rules.
 * Uses exact minor-unit BigInt arithmetic.
 */
export async function calculateTax({
  dealershipId = DEFAULT_WORKSHOP_ID,
  departmentCode = 'DEP-MEC',
  taxableAmount = '0.00',
  client = null,
} = {}) {
  const db = client || { query };
  const taxablePaisa = toMinorUnits(taxableAmount);

  const { rows } = await db.query(
    `SELECT id, tax_name, tax_rate_percent
     FROM organization_tax_rules
     WHERE dealership_id = $1 AND department_code = $2 AND is_active = TRUE
     LIMIT 1`,
    [dealershipId, departmentCode]
  );

  if (rows.length === 0) {
    return {
      taxRatePercent: 0,
      taxPaisa: 0n,
      taxAmount: '0.00',
      totalPaisa: taxablePaisa,
      totalAmount: fromMinorUnits(taxablePaisa),
      taxName: null,
      appliedRuleId: null,
    };
  }

  const rule = rows[0];
  const rateNum = Number(rule.tax_rate_percent);
  // Rate as integer basis points (e.g., 16.00% = 1600 basis points)
  const rateBasisPoints = BigInt(Math.round(rateNum * 100));
  // tax = (taxablePaisa * rateBasisPoints + 5000n) / 10000n (half-up rounding)
  const taxPaisa = (taxablePaisa * rateBasisPoints + 5000n) / 10000n;
  const totalPaisa = taxablePaisa + taxPaisa;

  return {
    taxRatePercent: rateNum,
    taxPaisa,
    taxAmount: fromMinorUnits(taxPaisa),
    totalPaisa,
    totalAmount: fromMinorUnits(totalPaisa),
    taxName: rule.tax_name,
    appliedRuleId: rule.id,
  };
}

/**
 * Retrieves accounting periods.
 */
export async function getAccountingPeriods(dealershipId = DEFAULT_WORKSHOP_ID) {
  const { rows } = await query(
    `SELECT p.*, u.full_name as closed_by_name
     FROM closed_accounting_periods p
     LEFT JOIN users u ON u.id = p.closed_by
     WHERE p.dealership_id = $1
     ORDER BY p.start_date DESC`,
    [dealershipId]
  );
  return rows;
}

/**
 * Closes an accounting period.
 */
export async function closeAccountingPeriod({
  dealershipId = DEFAULT_WORKSHOP_ID,
  periodId,
  user,
}) {
  if (!user || !user.id) {
    throw new AppError('UNAUTHENTICATED', 'User context is required to close period', 401);
  }

  const { rows } = await query(
    `UPDATE closed_accounting_periods
     SET is_closed = TRUE, closed_by = $1, closed_at = NOW()
     WHERE id = $2 AND dealership_id = $3
     RETURNING *`,
    [user.id, periodId, dealershipId]
  );

  if (rows.length === 0) {
    throw new AppError('NOT_FOUND', `Accounting period '${periodId}' not found`, 404);
  }

  return rows[0];
}

/**
 * Creates a new accounting period.
 */
export async function createAccountingPeriod({
  dealershipId = DEFAULT_WORKSHOP_ID,
  periodName,
  startDate,
  endDate,
}) {
  if (!periodName || !startDate || !endDate) {
    throw new AppError('INVALID_INPUT', 'Period name, start date, and end date are required', 400);
  }

  const { rows } = await query(
    `INSERT INTO closed_accounting_periods (dealership_id, period_name, start_date, end_date, is_closed)
     VALUES ($1, $2, $3::date, $4::date, FALSE)
     RETURNING *`,
    [dealershipId, periodName.trim(), normalizeDate(startDate), normalizeDate(endDate)]
  );

  return rows[0];
}
