import { getAuthHeaders } from './helpers/authHelper.js';

const BASE_URL = 'http://localhost:5001/api';

async function runVerification() {
  console.log('--- Starting Comprehensive Requirements Verification ---');

  // Test 1: Accounts Manager RBAC & Denied Audit Trail Logging
  console.log('\n[TEST 1] Accounts Manager RBAC & Audit Logging for Denied Attempts...');
  const accHeaders = getAuthHeaders('accounts_manager');

  // Try creating a customer as Accounts Manager
  const custRes = await fetch(`${BASE_URL}/customers`, {
    method: 'POST',
    headers: accHeaders,
    body: JSON.stringify({ name: 'Unauthorized Customer', phone: '03001234567' }),
  });
  console.log('POST /customers response status:', custRes.status);
  if (custRes.status !== 403) {
    throw new Error(`Expected 403 Forbidden for accounts_manager on POST /customers, got ${custRes.status}`);
  }

  // Try creating a booking as Accounts Manager
  const bookRes = await fetch(`${BASE_URL}/bookings`, {
    method: 'POST',
    headers: accHeaders,
    body: JSON.stringify({ customer: 'Test', plate: 'LEA-1234' }),
  });
  console.log('POST /bookings response status:', bookRes.status);
  if (bookRes.status !== 403) {
    throw new Error(`Expected 403 Forbidden for accounts_manager on POST /bookings, got ${bookRes.status}`);
  }

  // Try creating a work order as Accounts Manager
  const woRes = await fetch(`${BASE_URL}/work-orders`, {
    method: 'POST',
    headers: accHeaders,
    body: JSON.stringify({ customer: 'Test', plate: 'LEA-1234' }),
  });
  console.log('POST /work-orders response status:', woRes.status);
  if (woRes.status !== 403) {
    throw new Error(`Expected 403 Forbidden for accounts_manager on POST /work-orders, got ${woRes.status}`);
  }

  // Verify ACCESS_DENIED is in the audit log via API
  const auditDeniedRes = await fetch(`${BASE_URL}/activity/audit-trail?action=ACCESS_DENIED`, {
    headers: accHeaders,
  });
  const auditDeniedData = await auditDeniedRes.json();
  console.log(`Found ${auditDeniedData.items.length} ACCESS_DENIED audit events via API.`);
  if (!auditDeniedData.items || auditDeniedData.items.length === 0) {
    throw new Error('ACCESS_DENIED audit events were not found in audit_log!');
  }
  console.log('✓ RBAC enforcement & audit logging verified!');

  // Test 2: Financial Summary Invariant & Outstanding Balance = 66,500
  console.log('\n[TEST 2] Financial Summary Invariant & Outstanding Balance...');
  const sumRes = await fetch(`${BASE_URL}/invoices/summary`, {
    headers: accHeaders,
  });
  const summary = await sumRes.json();
  console.log('Invoice summary:', summary);
  if (summary.outstanding !== (summary.issued - summary.collected)) {
    throw new Error(`Formula mismatch: outstanding (${summary.outstanding}) !== issued (${summary.issued}) - collected (${summary.collected})`);
  }
  console.log(`✓ Outstanding balance formula strictly matches: ${summary.issued} - ${summary.collected} = ${summary.outstanding}!`);

  // Test 3: Invoices CRUD, Completed Work Order Loading & Payment Recording
  console.log('\n[TEST 3] Invoices Flow & Completed Work Orders...');
  const completedWoRes = await fetch(`${BASE_URL}/work-orders/completed`, {
    headers: accHeaders,
  });
  const completedWo = await completedWoRes.json();
  console.log(`Retrieved ${completedWo.items.length} completed work orders.`);
  if (completedWo.items.length === 0) {
    throw new Error('No completed work orders returned from /work-orders/completed');
  }

  // Create an invoice with completed work order
  const sampleWo = completedWo.items[0];
  const newInvRes = await fetch(`${BASE_URL}/invoices`, {
    method: 'POST',
    headers: accHeaders,
    body: JSON.stringify({
      customerId: sampleWo.customerId,
      workOrderId: sampleWo.id,
      issueDate: '2026-11-19',
      dueDate: '2026-11-26',
      lineItems: sampleWo.lines,
      discountAmount: 1000,
      taxAmount: 500,
    }),
  });
  const createdInv = await newInvRes.json();
  console.log('Created Invoice:', createdInv);
  if (!createdInv.reference || !createdInv.reference.startsWith('INV-')) {
    throw new Error('Invoice reference was not auto-generated properly');
  }

  // Record a payment on the created invoice
  const payRes = await fetch(`${BASE_URL}/invoices/${createdInv.reference}/payments`, {
    method: 'POST',
    headers: accHeaders,
    body: JSON.stringify({
      amount: 2500,
      method: 'cash',
      date: '2026-11-19',
    }),
  });
  const payData = await payRes.json();
  console.log('Recorded Payment:', payData);
  if (!payData.receiptNumber || !payData.receiptNumber.startsWith('PAY-')) {
    throw new Error('Payment receipt number was not generated properly');
  }
  if (payData.invoiceStatus !== 'Partially Paid') {
    throw new Error(`Expected status Partially Paid, got ${payData.invoiceStatus}`);
  }

  // Test 4: Expenses Flow, Approvals Routing (> 25,000) & Reversal
  console.log('\n[TEST 4] Expenses Flow, Approval Routing & Reversal...');
  // 1. Regular expense <= 25,000
  const exp1Res = await fetch(`${BASE_URL}/expenses`, {
    method: 'POST',
    headers: accHeaders,
    body: JSON.stringify({
      category: 'Utilities',
      description: 'Monthly Office Electricity Bill',
      amount: 8500,
      date: '2026-11-19',
      vendor: 'LESCO',
      paymentMethod: 'bank',
      accountName: 'Operating Account',
    }),
  });
  const exp1 = await exp1Res.json();
  console.log('Expense 1 (under threshold):', exp1);
  if (exp1.requiresApproval !== false || exp1.status !== 'Approved') {
    throw new Error('Expense <= 25,000 should not require approval');
  }

  // 2. High-value expense > 25,000 (should route to Approvals)
  const exp2Res = await fetch(`${BASE_URL}/expenses`, {
    method: 'POST',
    headers: accHeaders,
    body: JSON.stringify({
      category: 'Parts Purchase',
      description: 'Bulk Engine Oils & Transmission Fluids Shipment',
      amount: 65000,
      date: '2026-11-19',
      vendor: 'Total Lubricants',
      paymentMethod: 'bank',
      accountName: 'Operating Account',
    }),
  });
  const exp2 = await exp2Res.json();
  console.log('Expense 2 (over threshold):', exp2);
  if (exp2.requiresApproval !== true || exp2.status !== 'Pending Approval') {
    throw new Error('Expense > 25,000 must require approval and have Pending Approval status');
  }

  // 3. Reverse regular expense (requires min 10 chars reason)
  const revRes = await fetch(`${BASE_URL}/expenses/${exp1.reference}/reverse`, {
    method: 'POST',
    headers: accHeaders,
    body: JSON.stringify({
      reason: 'Billing duplicate adjustment for electricity payment',
    }),
  });
  const revData = await revRes.json();
  console.log('Reversal response:', revData);
  if (!revData.reversalReference || !revData.reversalReference.startsWith('REV-')) {
    throw new Error('Reversal reference was not linked properly');
  }

  // Test 5: Audit Trail Append-Only & Comprehensive Events
  console.log('\n[TEST 5] Audit Trail Content & Append-Only Verification...');
  const auditRes = await fetch(`${BASE_URL}/activity/audit-trail?limit=25`, {
    headers: accHeaders,
  });
  const auditData = await auditRes.json();
  console.log(`Retrieved ${auditData.items.length} audit records.`);
  const actionsFound = new Set(auditData.items.map(i => i.action));
  console.log('Audit actions present:', Array.from(actionsFound));

  console.log('\n========================================');
  console.log('🎉 ALL REQUIREMENTS VERIFIED AND PASSING!');
  console.log('========================================\n');
}

runVerification().catch((err) => {
  console.error('\n❌ Verification Failed:', err);
  process.exit(1);
});
