import test from 'node:test';
import assert from 'node:assert/strict';
import { query, closePool } from '../src/shared/db.js';
import { seedDemoAccounts } from '../src/db/seeds/development/seed_demo_accounts.js';
import { generateAuthToken } from './helpers/authHelper.js';
import app from '../src/server.js';

let server = null;
let BASE_URL = '';

test('STEP-10: Multi-Department Approval Workflow & Segregation of Duties', async (t) => {
  // Start server on ephemeral port
  server = await new Promise((resolve, reject) => {
    const s = app.listen(0, (err) => {
      if (err) return reject(err);
      const port = s.address().port;
      BASE_URL = `http://localhost:${port}`;
      console.log(`[TEST] Isolated Approvals test server listening on port ${port}`);
      resolve(s);
    });
  });

  t.after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    // Clean up created approval requests
    await query(`DELETE FROM approval_requests WHERE details_json->>'testMarker' = 'approval-test'`);
    await closePool();
  });

  await seedDemoAccounts();

  // Prepare test users
  const advisorUserId = '00000000-0000-0000-0000-000000000014'; // Hamza Malik (Service Advisor)
  const directorUserId = '00000000-0000-0000-0000-000000000010'; // Hassan Ahmed (Owner/Director)

  const advisorToken = generateAuthToken({
    id: advisorUserId,
    email: 'hamza@autocare.example',
    fullName: 'Hamza Malik',
    role: 'service_advisor',
    dealershipId: '00000000-0000-0000-0000-000000000001',
    departmentCode: 'DEP-MEC',
  });

  const directorToken = generateAuthToken({
    id: directorUserId,
    email: 'hassan@autocare.example',
    fullName: 'Hassan Ahmed',
    role: 'owner',
    dealershipId: '00000000-0000-0000-0000-000000000001',
    departmentCode: 'DEP-MEC',
  });

  let approvalRequestId = null;

  await t.test('1. Staff User Submits Approval Request', async () => {
    const res = await fetch(`${BASE_URL}/api/approvals`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${advisorToken}`,
      },
      body: JSON.stringify({
        category: 'discount',
        referenceType: 'work_order',
        referenceId: '619d5895-171e-485f-bb0e-04c06339e745',
        amount: 15000,
        departmentCode: 'DEP-MEC',
        details: {
          testMarker: 'approval-test',
          customerName: 'VIP Fleet Customer',
          discountPercentage: 15,
        },
      }),
    });

    if (res.status !== 201) {
      console.log('APPROVAL SUBMIT ERROR:', res.status, await res.json());
    }
    assert.equal(res.status, 201, 'Approval request submission should succeed with 201 Created');
    const data = await res.json();
    assert.ok(data.id, 'Created request should have an ID');
    assert.equal(data.status, 'pending');
    assert.equal(data.approval_category, 'discount');
    assert.equal(Number(data.requested_amount), 15000);
    assert.equal(data.requested_by, advisorUserId);

    approvalRequestId = data.id;

    // Verify audit log
    const { rows: auditRows } = await query(
      `SELECT action, entity_type, user_id FROM audit_log 
       WHERE entity_id = $1 AND action = 'APPROVAL_REQUESTED'`,
      [approvalRequestId]
    );
    assert.equal(auditRows.length, 1, 'Approval request must be logged in audit trail');
    assert.equal(auditRows[0].user_id, advisorUserId);
  });

  await t.test('2. Anti-Self-Approval Enforcement (Segregation of Duties)', async () => {
    assert.ok(approvalRequestId, 'Prior test must set approvalRequestId');

    // Attempt 1: Requester attempts to approve own request via API
    const selfApproveRes = await fetch(`${BASE_URL}/api/approvals/${approvalRequestId}/decide`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${advisorToken}`,
      },
      body: JSON.stringify({
        decision: 'approved',
        reason: 'Attempting to self-approve my own discount request',
      }),
    });

    assert.equal(
      selfApproveRes.status,
      403,
      'Requester must be rejected with HTTP 403 Forbidden when attempting to self-approve'
    );
    const selfErr = await selfApproveRes.json();
    const errMsg = selfErr.message || selfErr.error || '';
    assert.match(
      errMsg,
      /Segregation of duties|approval authorization|Permission denied/i,
      'Error message must state authorization or segregation of duties violation'
    );

    // Attempt 2: Direct SQL breach attempt against PostgreSQL constraint
    let dbConstraintBlocked = false;
    try {
      await query(
        `UPDATE approval_requests 
         SET status = 'approved', decided_by = requested_by, decision_reason = 'Direct SQL bypass'
         WHERE id = $1`,
        [approvalRequestId]
      );
    } catch (err) {
      dbConstraintBlocked = true;
      assert.match(err.message, /chk_anti_self_approval/, 'PostgreSQL must throw chk_anti_self_approval error');
    }
    assert.equal(dbConstraintBlocked, true, 'PostgreSQL check constraint MUST abort direct self-approval SQL');
  });

  await t.test('3. Mandatory Decision Explanation (>= 10 characters)', async () => {
    const shortReasonRes = await fetch(`${BASE_URL}/api/approvals/${approvalRequestId}/decide`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${directorToken}`,
      },
      body: JSON.stringify({
        decision: 'approved',
        reason: 'ok fine', // Only 7 chars
      }),
    });

    assert.equal(shortReasonRes.status, 400, 'Decision with reason under 10 chars must return 400 Bad Request');
    const errData = await shortReasonRes.json();
    assert.match(errData.error, /at least 10 characters/i);
  });

  await t.test('4. Authorized Approval Decision by Independent Director', async () => {
    const validReason = 'Approved per customer loyalty agreement and director authorization.';
    const approveRes = await fetch(`${BASE_URL}/api/approvals/${approvalRequestId}/decide`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${directorToken}`,
      },
      body: JSON.stringify({
        decision: 'approved',
        reason: validReason,
      }),
    });

    assert.equal(approveRes.status, 200, 'Director approval must return 200 OK');
    const decided = await approveRes.json();
    assert.equal(decided.status, 'approved');
    assert.equal(decided.decided_by, directorUserId);
    assert.equal(decided.decision_reason, validReason);
    assert.ok(decided.decided_at, 'decided_at timestamp must be recorded');

    // Verify audit log contains approval decision and diff
    const { rows: auditDecision } = await query(
      `SELECT action, user_id, metadata FROM audit_log
       WHERE entity_id = $1 AND action = 'APPROVAL_APPROVED'
       ORDER BY created_at DESC LIMIT 1`,
      [approvalRequestId]
    );
    assert.equal(auditDecision.length, 1, 'Approval decision must be recorded in audit log');
    assert.equal(auditDecision[0].user_id, directorUserId);
    assert.equal(auditDecision[0].metadata?.decision, 'approved');
  });

  await t.test('5. Re-deciding Already Processed Request is Blocked', async () => {
    const duplicateRes = await fetch(`${BASE_URL}/api/approvals/${approvalRequestId}/decide`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${directorToken}`,
      },
      body: JSON.stringify({
        decision: 'rejected',
        reason: 'Attempting to change decision on already approved item.',
      }),
    });

    assert.equal(duplicateRes.status, 400, 'Deciding an already completed approval must return 400 Bad Request');
  });
});

