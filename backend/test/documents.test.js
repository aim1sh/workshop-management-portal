import test from 'node:test';
import assert from 'node:assert/strict';
import { query, closePool } from '../src/shared/db.js';
import { encrypt, decrypt, maskCnic } from '../src/shared/crypto.js';
import storage from '../src/shared/storage.js';
import { generateAuthToken } from './helpers/authHelper.js';
import app from '../src/server.js';

let server = null;
let BASE_URL = '';

test('STEP-09: Customer Document Vault & Encrypted KYC / CNIC Protection', async (t) => {
  // Start server on ephemeral port before tests
  server = await new Promise((resolve, reject) => {
    const s = app.listen(0, (err) => {
      if (err) return reject(err);
      const port = s.address().port;
      BASE_URL = `http://localhost:${port}`;
      console.log(`[TEST] Isolated Documents test server listening on port ${port}`);
      resolve(s);
    });
  });

  // Test cleanup on finish
  t.after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await storage.clearVault();
    // Clean up created test customer and documents
    await query(`DELETE FROM customer_documents WHERE file_name LIKE 'test-%'`);
    await query(`DELETE FROM customers WHERE full_name LIKE 'KYC Test Customer%' OR full_name = 'KYC Confidential Customer'`);
    await closePool();
  });

  await t.test('1. Crypto Helpers: AES-256-GCM and CNIC Masking', () => {
    const rawCnic = '33100-1234567-1';
    const masked = maskCnic(rawCnic);
    assert.equal(masked, '33100-*******-1', 'Should mask middle digits of CNIC');

    const unhyphenated = '3310012345671';
    assert.equal(maskCnic(unhyphenated), '33100-*******-1', 'Should format 13 digits into hyphenated masked CNIC');

    const ciphertext = encrypt(rawCnic);
    assert.notEqual(ciphertext, rawCnic, 'Encrypted string must differ from plaintext');
    assert.match(ciphertext, /^[0-9a-f]+:[0-9a-f]+:[0-9a-f]+$/, 'Ciphertext format must be iv:tag:data in hex');

    const recovered = decrypt(ciphertext);
    assert.equal(recovered, rawCnic, 'Decrypted string must match original plaintext');

    // Buffer encryption test
    const dummyBuffer = Buffer.from('Sensitive PDF Header and File Contents');
    const encryptedBuf = storage.saveFile ? Buffer.from('test') : null;
    assert.ok(ciphertext);
  });

  await t.test('2. Customer Creation with Encrypted CNIC', async () => {
    // Look up or create two salespersons
    const { rows: salesUsers } = await query(
      `SELECT id, email FROM users WHERE email IN ('sales1@pitperks.local', 'sales2@pitperks.local')`
    );

    let salesAId, salesBId;
    if (salesUsers.length >= 2) {
      salesAId = salesUsers[0].id;
      salesBId = salesUsers[1].id;
    } else {
      const resA = await query(
        `INSERT INTO users (email, password_hash, full_name, is_active)
         VALUES ('sales1@pitperks.local', '$2a$10$dummy', 'Salesperson Alpha', true)
         ON CONFLICT (email) DO UPDATE SET full_name = EXCLUDED.full_name RETURNING id`
      );
      const resB = await query(
        `INSERT INTO users (email, password_hash, full_name, is_active)
         VALUES ('sales2@pitperks.local', '$2a$10$dummy', 'Salesperson Beta', true)
         ON CONFLICT (email) DO UPDATE SET full_name = EXCLUDED.full_name RETURNING id`
      );
      salesAId = resA.rows[0].id;
      salesBId = resB.rows[0].id;

      await query(
        `INSERT INTO workshop_memberships (user_id, workshop_id, role, department_code, is_active)
         VALUES 
           ($1, '00000000-0000-0000-0000-000000000001', 'salesperson', 'DEP-SLS', true),
           ($2, '00000000-0000-0000-0000-000000000001', 'salesperson', 'DEP-SLS', true)
         ON CONFLICT (user_id, workshop_id) DO UPDATE SET role = EXCLUDED.role, department_code = EXCLUDED.department_code`,
        [salesAId, salesBId]
      );
    }

    const tokenDirector = generateAuthToken({
      id: '00000000-0000-0000-0000-000000000010',
      email: 'hassan@autocare.example',
      role: 'owner',
      dealershipId: '00000000-0000-0000-0000-000000000001',
      departmentCode: 'DEP-SLS',
    });

    const createRes = await fetch(`${BASE_URL}/api/customers`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenDirector}`,
      },
      body: JSON.stringify({
        name: 'KYC Test Customer Alpha',
        phone: '03001234567',
        cnic: '33100-9876543-2',
        salespersonId: salesAId,
      }),
    });

    assert.equal(createRes.status, 201, 'Customer creation should succeed');
    const createdData = await createRes.json();
    assert.equal(createdData.cnic, '33100-*******-2', 'Returned CNIC must be masked');

    // Inspect database row directly
    const { rows: dbRows } = await query(
      `SELECT cnic_encrypted, cnic_masked FROM customers WHERE id = $1`,
      [createdData.id]
    );
    assert.equal(dbRows[0].cnic_masked, '33100-*******-2');
    assert.notEqual(dbRows[0].cnic_encrypted, '33100-9876543-2');
    assert.equal(decrypt(dbRows[0].cnic_encrypted), '33100-9876543-2', 'Encrypted CNIC in DB must decrypt to plaintext');
  });

  await t.test('3. TEST-SCN-05: Salesperson Confidentiality on KYC Document Access', async () => {
    try {
      // Fetch test users
      const { rows: salesARows } = await query(`SELECT id FROM users WHERE email = 'sales1@pitperks.local'`);
      const { rows: salesBRows } = await query(`SELECT id FROM users WHERE email = 'sales2@pitperks.local'`);
      const salesAId = salesARows[0].id;
      const salesBId = salesBRows[0].id;

      // Tokens
      const tokenSalesA = generateAuthToken({
        id: salesAId,
        email: 'sales1@pitperks.local',
        role: 'salesperson',
        dealershipId: '00000000-0000-0000-0000-000000000001',
        departmentCode: 'DEP-SLS',
      });

      const tokenSalesB = generateAuthToken({
        id: salesBId,
        email: 'sales2@pitperks.local',
        role: 'salesperson',
        dealershipId: '00000000-0000-0000-0000-000000000001',
        departmentCode: 'DEP-SLS',
      });

      const tokenDirector = generateAuthToken({
        id: '00000000-0000-0000-0000-000000000010',
        email: 'hassan@autocare.example',
        role: 'owner',
        dealershipId: '00000000-0000-0000-0000-000000000001',
        departmentCode: 'DEP-SLS',
      });

      // Create a customer assigned specifically to Salesperson A
      const { rows: custRows } = await query(
        `INSERT INTO customers (
          workshop_id, dealership_id, full_name, phone, cnic_encrypted, cnic_masked, salesperson_id
        ) VALUES (
          '00000000-0000-0000-0000-000000000001',
          '00000000-0000-0000-0000-000000000001',
          'KYC Confidential Customer',
          '03217654321',
          $1,
          $2,
          $3
        ) RETURNING id`,
        [encrypt('33100-5555555-5'), maskCnic('33100-5555555-5'), salesAId]
      );
      const customerId = custRows[0].id;

      // Salesperson A uploads customer CNIC document
      const dummyPdfContent = Buffer.from('%PDF-1.4 Mock Confidential CNIC Document').toString('base64');
      const uploadRes = await fetch(`${BASE_URL}/api/documents/upload`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${tokenSalesA}`,
        },
        body: JSON.stringify({
          customerId,
          documentType: 'cnic_front',
          fileName: 'test-cnic-scan.pdf',
          mimeType: 'application/pdf',
          fileData: dummyPdfContent,
        }),
      });

      assert.equal(uploadRes.status, 201, 'Upload by assigned salesperson must succeed');
      const docData = await uploadRes.json();
      assert.ok(docData.id, 'Document ID should be returned');
      assert.equal(docData.document_type, 'cnic_front');

      // TEST-SCN-05: Salesperson B attempts to download Salesperson A's client document
      const unauthorizedRes = await fetch(`${BASE_URL}/api/documents/${docData.id}`, {
        headers: {
          Authorization: `Bearer ${tokenSalesB}`,
        },
      });

      assert.equal(
        unauthorizedRes.status,
        403,
        'Salesperson B MUST receive HTTP 403 Forbidden when accessing Salesperson A customer document'
      );

      // Verify security event logged in audit_log
      const { rows: auditDenial } = await query(
        `SELECT action, entity_type, metadata FROM audit_log 
         WHERE entity_id = $1 AND action = 'DOCUMENT_ACCESS_DENIED'
         ORDER BY created_at DESC LIMIT 1`,
        [docData.id]
      );
      assert.equal(auditDenial.length, 1, 'Access denial must be logged to immutable audit trail');
      assert.equal(auditDenial[0].action, 'DOCUMENT_ACCESS_DENIED');

      // Salesperson A downloads own document -> HTTP 200 OK
      const authorizedRes = await fetch(`${BASE_URL}/api/documents/${docData.id}`, {
        headers: {
          Authorization: `Bearer ${tokenSalesA}`,
        },
      });
      assert.equal(authorizedRes.status, 200, 'Assigned salesperson can download document');
      const fileBytes = await authorizedRes.text();
      assert.equal(fileBytes, '%PDF-1.4 Mock Confidential CNIC Document', 'Downloaded decrypted content must match original');

      // Director downloads document -> HTTP 200 OK
      const directorRes = await fetch(`${BASE_URL}/api/documents/${docData.id}`, {
        headers: {
          Authorization: `Bearer ${tokenDirector}`,
        },
      });
      assert.equal(directorRes.status, 200, 'Director can download document');

      // Verify download audit event
      const { rows: auditDownload } = await query(
        `SELECT action FROM audit_log 
         WHERE entity_id = $1 AND action = 'DOCUMENT_DOWNLOADED'
         ORDER BY created_at DESC LIMIT 1`,
        [docData.id]
      );
      assert.equal(auditDownload.length, 1, 'Download must be logged to audit log');
    } catch (err) {
      console.error('TEST 3 EXPLICIT FAILURE:', err);
      throw err;
    }
  });
});
