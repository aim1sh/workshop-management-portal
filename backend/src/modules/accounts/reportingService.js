/**
 * Financial Statements & Subsidiary Ledger Reporting Engine (Phase 1 WP-7).
 * Strictly aggregates posted double-entry journal_lines to compute:
 * 1. Balanced Trial Balance
 * 2. Departmental Profit & Loss (Revenue - COGS - Expenses)
 * 3. As-Of Balance Sheet with Current-Period Retained Earnings
 * 4. Customer AR & Vendor AP Subledger Running Statements
 */

import { AppError } from '../../shared/errors.js';
import { query } from '../../shared/db.js';
import { DEFAULT_WORKSHOP_ID } from '../../middleware/auth.js';
import { toMinorUnits, fromMinorUnits, normalizeDate } from './ledgerService.js';

/**
 * Computes Trial Balance from posted journal lines.
 */
export async function getTrialBalance({
  dealershipId = DEFAULT_WORKSHOP_ID,
  startDate = null,
  endDate = null,
} = {}) {
  let dateClause = '';
  const params = [dealershipId];

  if (startDate) {
    params.push(normalizeDate(startDate));
    dateClause += ` AND e.entry_date >= $${params.length}::date`;
  }
  if (endDate) {
    params.push(normalizeDate(endDate));
    dateClause += ` AND e.entry_date <= $${params.length}::date`;
  }

  const sql = `
    SELECT 
      a.id as account_id,
      a.account_code,
      a.account_name,
      a.account_type,
      a.department_code,
      a.is_active,
      COALESCE(SUM(l.debit_amount) FILTER (WHERE e.id IS NOT NULL), 0.00) as total_debit,
      COALESCE(SUM(l.credit_amount) FILTER (WHERE e.id IS NOT NULL), 0.00) as total_credit
    FROM chart_of_accounts a
    LEFT JOIN journal_lines l ON l.account_id = a.id
    LEFT JOIN journal_entries e ON e.id = l.entry_id AND e.status = 'posted' ${dateClause}
    WHERE a.dealership_id = $1
    GROUP BY a.id, a.account_code, a.account_name, a.account_type, a.department_code, a.is_active
    ORDER BY a.account_code ASC
  `;

  const { rows } = await query(sql, params);

  let grandDebitPaisa = 0n;
  let grandCreditPaisa = 0n;

  const accounts = rows.map((r) => {
    const debitPaisa = toMinorUnits(r.total_debit);
    const creditPaisa = toMinorUnits(r.total_credit);

    grandDebitPaisa += debitPaisa;
    grandCreditPaisa += creditPaisa;

    // Normal debit balance: Assets, COGS, Expenses
    // Normal credit balance: Liabilities, Equity, Revenue
    const isDebitNormal = ['asset', 'cogs', 'expense'].includes(r.account_type);
    let netDebitPaisa = 0n;
    let netCreditPaisa = 0n;

    if (isDebitNormal) {
      if (debitPaisa >= creditPaisa) {
        netDebitPaisa = debitPaisa - creditPaisa;
      } else {
        netCreditPaisa = creditPaisa - debitPaisa;
      }
    } else {
      if (creditPaisa >= debitPaisa) {
        netCreditPaisa = creditPaisa - debitPaisa;
      } else {
        netDebitPaisa = debitPaisa - creditPaisa;
      }
    }

    return {
      accountId: r.account_id,
      accountCode: r.account_code,
      accountName: r.account_name,
      accountType: r.account_type,
      departmentCode: r.department_code,
      isActive: r.is_active,
      totalDebit: fromMinorUnits(debitPaisa),
      totalCredit: fromMinorUnits(creditPaisa),
      netDebit: fromMinorUnits(netDebitPaisa),
      netCredit: fromMinorUnits(netCreditPaisa),
    };
  });

  const deltaPaisa = grandDebitPaisa - grandCreditPaisa;

  return {
    dealershipId,
    startDate,
    endDate,
    grandTotalDebit: fromMinorUnits(grandDebitPaisa),
    grandTotalCredit: fromMinorUnits(grandCreditPaisa),
    isBalanced: deltaPaisa === 0n,
    delta: fromMinorUnits(deltaPaisa),
    accounts,
  };
}

/**
 * Computes Departmental Profit & Loss Statement (Revenue - COGS - Expenses).
 */
export async function getProfitAndLoss({
  dealershipId = DEFAULT_WORKSHOP_ID,
  startDate = null,
  endDate = null,
  departmentCode = null,
} = {}) {
  let filterClause = ` AND e.status = 'posted'`;
  const params = [dealershipId];

  if (startDate) {
    params.push(normalizeDate(startDate));
    filterClause += ` AND e.entry_date >= $${params.length}::date`;
  }
  if (endDate) {
    params.push(normalizeDate(endDate));
    filterClause += ` AND e.entry_date <= $${params.length}::date`;
  }
  if (departmentCode) {
    params.push(departmentCode);
    filterClause += ` AND a.department_code = $${params.length}`;
  }

  const sql = `
    SELECT 
      a.account_type,
      a.account_code,
      a.account_name,
      a.department_code,
      COALESCE(SUM(l.debit_amount), 0.00) as debit_amount,
      COALESCE(SUM(l.credit_amount), 0.00) as credit_amount
    FROM chart_of_accounts a
    JOIN journal_lines l ON l.account_id = a.id
    JOIN journal_entries e ON e.id = l.entry_id ${filterClause}
    WHERE a.dealership_id = $1 AND a.account_type IN ('revenue', 'cogs', 'expense')
    GROUP BY a.account_type, a.account_code, a.account_name, a.department_code
    ORDER BY a.account_code ASC
  `;

  const { rows } = await query(sql, params);

  const revenue = [];
  const cogs = [];
  const expenses = [];

  let totalRevenuePaisa = 0n;
  let totalCogsPaisa = 0n;
  let totalExpensePaisa = 0n;

  for (const r of rows) {
    const dPaisa = toMinorUnits(r.debit_amount);
    const cPaisa = toMinorUnits(r.credit_amount);

    if (r.account_type === 'revenue') {
      // Revenue net credit = credit - debit
      const netPaisa = cPaisa - dPaisa;
      totalRevenuePaisa += netPaisa;
      revenue.push({ ...r, amount: fromMinorUnits(netPaisa) });
    } else if (r.account_type === 'cogs') {
      // COGS net debit = debit - credit
      const netPaisa = dPaisa - cPaisa;
      totalCogsPaisa += netPaisa;
      cogs.push({ ...r, amount: fromMinorUnits(netPaisa) });
    } else if (r.account_type === 'expense') {
      // Expense net debit = debit - credit
      const netPaisa = dPaisa - cPaisa;
      totalExpensePaisa += netPaisa;
      expenses.push({ ...r, amount: fromMinorUnits(netPaisa) });
    }
  }

  const grossProfitPaisa = totalRevenuePaisa - totalCogsPaisa;
  const netProfitPaisa = grossProfitPaisa - totalExpensePaisa;

  return {
    dealershipId,
    startDate,
    endDate,
    revenue: {
      items: revenue,
      total: fromMinorUnits(totalRevenuePaisa),
    },
    cogs: {
      items: cogs,
      total: fromMinorUnits(totalCogsPaisa),
    },
    grossProfit: fromMinorUnits(grossProfitPaisa),
    expenses: {
      items: expenses,
      total: fromMinorUnits(totalExpensePaisa),
    },
    netProfit: fromMinorUnits(netProfitPaisa),
  };
}

/**
 * Computes As-Of Balance Sheet with Current-Period Retained Earnings.
 */
export async function getBalanceSheet({
  dealershipId = DEFAULT_WORKSHOP_ID,
  asOfDate = null,
} = {}) {
  const dateStr = normalizeDate(asOfDate || new Date());

  const sql = `
    SELECT 
      a.account_type,
      a.account_code,
      a.account_name,
      a.department_code,
      COALESCE(SUM(l.debit_amount), 0.00) as debit_amount,
      COALESCE(SUM(l.credit_amount), 0.00) as credit_amount
    FROM chart_of_accounts a
    JOIN journal_lines l ON l.account_id = a.id
    JOIN journal_entries e ON e.id = l.entry_id AND e.status = 'posted' AND e.entry_date <= $2::date
    WHERE a.dealership_id = $1
    GROUP BY a.account_type, a.account_code, a.account_name, a.department_code
    ORDER BY a.account_code ASC
  `;

  const { rows } = await query(sql, [dealershipId, dateStr]);

  const assets = [];
  const liabilities = [];
  const equity = [];

  let totalAssetPaisa = 0n;
  let totalLiabilityPaisa = 0n;
  let totalEquityPaisa = 0n;

  // Track P&L accounts to compute current period retained earnings
  let pnlRevenuePaisa = 0n;
  let pnlExpensePaisa = 0n;

  for (const r of rows) {
    const dPaisa = toMinorUnits(r.debit_amount);
    const cPaisa = toMinorUnits(r.credit_amount);

    if (r.account_type === 'asset') {
      const netPaisa = dPaisa - cPaisa;
      totalAssetPaisa += netPaisa;
      assets.push({ ...r, balance: fromMinorUnits(netPaisa) });
    } else if (r.account_type === 'liability') {
      const netPaisa = cPaisa - dPaisa;
      totalLiabilityPaisa += netPaisa;
      liabilities.push({ ...r, balance: fromMinorUnits(netPaisa) });
    } else if (r.account_type === 'equity') {
      const netPaisa = cPaisa - dPaisa;
      totalEquityPaisa += netPaisa;
      equity.push({ ...r, balance: fromMinorUnits(netPaisa) });
    } else if (r.account_type === 'revenue') {
      pnlRevenuePaisa += (cPaisa - dPaisa);
    } else if (r.account_type === 'cogs' || r.account_type === 'expense') {
      pnlExpensePaisa += (dPaisa - cPaisa);
    }
  }

  const currentPeriodProfitPaisa = pnlRevenuePaisa - pnlExpensePaisa;
  const totalLiabilitiesAndEquityPaisa = totalLiabilityPaisa + totalEquityPaisa + currentPeriodProfitPaisa;
  const balanceDeltaPaisa = totalAssetPaisa - totalLiabilitiesAndEquityPaisa;

  return {
    dealershipId,
    asOfDate: dateStr,
    assets: {
      items: assets,
      total: fromMinorUnits(totalAssetPaisa),
    },
    liabilities: {
      items: liabilities,
      total: fromMinorUnits(totalLiabilityPaisa),
    },
    equity: {
      items: equity,
      total: fromMinorUnits(totalEquityPaisa),
      currentPeriodProfit: fromMinorUnits(currentPeriodProfitPaisa),
    },
    totalLiabilitiesAndEquity: fromMinorUnits(totalLiabilitiesAndEquityPaisa),
    isBalanced: balanceDeltaPaisa === 0n,
    delta: fromMinorUnits(balanceDeltaPaisa),
  };
}

/**
 * Retrieves Subledger statement for Customer AR (1050) or Vendor AP (2010).
 */
export async function getSubledgerStatement({
  dealershipId = DEFAULT_WORKSHOP_ID,
  accountCode = '1050', // '1050' Customer AR or '2010' Vendor AP
  partyId = null,
  partyType = null,
  startDate = null,
  endDate = null,
} = {}) {
  let filterClause = ` AND e.status = 'posted'`;
  const params = [dealershipId, accountCode];

  if (startDate) {
    params.push(normalizeDate(startDate));
    filterClause += ` AND e.entry_date >= $${params.length}::date`;
  }
  if (endDate) {
    params.push(normalizeDate(endDate));
    filterClause += ` AND e.entry_date <= $${params.length}::date`;
  }
  if (partyId) {
    params.push(partyId);
    filterClause += ` AND l.party_id = $${params.length}`;
  }
  if (partyType) {
    params.push(partyType);
    filterClause += ` AND l.party_type = $${params.length}`;
  }

  const sql = `
    SELECT 
      e.entry_date,
      e.entry_number,
      e.reference_type,
      e.narration,
      l.id as line_id,
      l.party_type,
      l.party_id,
      l.debit_amount,
      l.credit_amount,
      l.description,
      CASE 
        WHEN l.party_type = 'customer' THEN (SELECT full_name FROM customers WHERE id = l.party_id)
        WHEN l.party_type = 'vendor' THEN (SELECT name FROM suppliers WHERE id = l.party_id)
        ELSE NULL
      END as party_name
    FROM journal_lines l
    JOIN chart_of_accounts a ON a.id = l.account_id
    JOIN journal_entries e ON e.id = l.entry_id ${filterClause}
    WHERE a.dealership_id = $1 AND a.account_code = $2
    ORDER BY e.entry_date ASC, e.posted_at ASC
  `;

  const { rows } = await query(sql, params);

  let runningPaisa = 0n;
  const isDebitNormal = accountCode === '1050'; // AR is debit normal, AP is credit normal

  const statement = rows.map((r) => {
    const dPaisa = toMinorUnits(r.debit_amount);
    const cPaisa = toMinorUnits(r.credit_amount);

    if (isDebitNormal) {
      runningPaisa += (dPaisa - cPaisa);
    } else {
      runningPaisa += (cPaisa - dPaisa);
    }

    return {
      entryDate: r.entry_date,
      entryNumber: r.entry_number,
      referenceType: r.reference_type,
      narration: r.narration,
      partyType: r.party_type,
      partyId: r.party_id,
      partyName: r.party_name,
      description: r.description,
      debit: fromMinorUnits(dPaisa),
      credit: fromMinorUnits(cPaisa),
      runningBalance: fromMinorUnits(runningPaisa),
    };
  });

  return {
    dealershipId,
    accountCode,
    isDebitNormal,
    totalTransactions: statement.length,
    finalRunningBalance: fromMinorUnits(runningPaisa),
    transactions: statement,
  };
}
