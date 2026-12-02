import { Router } from 'express';
import { query } from '../../shared/db.js';
import storage from '../../shared/storage.js';
import { logAudit } from '../../middleware/audit.js';
import { requireFeature } from '../../middleware/tenantAccess.js';

const router = Router();
router.use(requireFeature('customers.kyc_documents'));

// POST /api/documents/upload
router.post('/upload', async (req, res, next) => {
  try {
    const dealershipId = req.dealershipId || req.membership?.dealership_id || '00000000-0000-0000-0000-000000000001';
    const userId = req.user?.id;
    const { customerId, documentType, fileName, mimeType, fileData } = req.body;

    if (!customerId || !documentType || !fileName || !fileData) {
      return res.status(400).json({
        error: 'Missing required fields: customerId, documentType, fileName, and fileData are required.',
      });
    }

    // Verify customer exists in dealership
    const { rows: customerRows } = await query(
      `SELECT id, full_name, salesperson_id FROM customers WHERE id = $1 AND (dealership_id = $2 OR dealership_id IS NULL)`,
      [customerId, dealershipId]
    );

    if (customerRows.length === 0) {
      return res.status(404).json({ error: 'Customer not found in this dealership.' });
    }

    // Parse base64 file data
    let base64Content = fileData;
    let detectedMime = mimeType;

    // Handle data URL prefix: data:image/png;base64,...
    const matches = fileData.match(/^data:([a-zA-Z0-9]+\/[a-zA-Z0-9-.+]+);base64,(.+)$/);
    if (matches) {
      detectedMime = matches[1];
      base64Content = matches[2];
    }

    const fileBuffer = Buffer.from(base64Content, 'base64');

    // Save to encrypted vault
    const saved = await storage.saveFile({
      buffer: fileBuffer,
      originalName: fileName,
      mimeType: detectedMime || 'application/pdf',
    });

    // Insert database record
    const { rows: docRows } = await query(
      `INSERT INTO customer_documents (
        dealership_id, customer_id, document_type, file_name,
        storage_path, mime_type, file_size_bytes, uploaded_by
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      RETURNING id, customer_id, document_type, file_name, mime_type, file_size_bytes, uploaded_at`,
      [
        dealershipId,
        customerId,
        documentType,
        saved.fileName,
        saved.storagePath,
        saved.mimeType,
        saved.fileSizeBytes,
        userId,
      ]
    );

    const doc = docRows[0];

    // Audit log
    await logAudit({
      userId,
      action: 'DOCUMENT_UPLOADED',
      entity: 'customer_documents',
      entityId: doc.id,
      details: `Uploaded ${documentType} document: ${saved.fileName}`,
      dealershipId,
      departmentCode: req.departmentCode || req.membership?.department_code || null,
      metadata: { customerId, documentType, fileName: saved.fileName, fileSizeBytes: saved.fileSizeBytes },
    });

    res.status(201).json(doc);
  } catch (err) {
    if (err.message && err.message.includes('limit') || err.message.includes('Unsupported')) {
      return res.status(400).json({ error: err.message });
    }
    next(err);
  }
});

// GET /api/documents/:id
router.get('/:id', async (req, res, next) => {
  try {
    const dealershipId = req.dealershipId || req.membership?.dealership_id || '00000000-0000-0000-0000-000000000001';
    const userId = req.user?.id;
    const userRole = req.membership?.role;
    const documentId = req.params.id;

    // Fetch document details along with customer ownership info
    const { rows } = await query(
      `SELECT d.*, c.salesperson_id, c.full_name as customer_name
       FROM customer_documents d
       JOIN customers c ON c.id = d.customer_id
       WHERE d.id = $1 AND d.dealership_id = $2`,
      [documentId, dealershipId]
    );

    if (rows.length === 0) {
      return res.status(404).json({ error: 'Document not found.' });
    }

    const doc = rows[0];

    // TEST-SCN-05: Salesperson Confidentiality Check
    // Can access if:
    // 1. Director / Owner
    // 2. Sales Manager or Accounts Manager
    // 3. User who uploaded the document
    // 4. Assigned salesperson for this customer
    const isDirectorOrOwner = ['owner', 'director'].includes(userRole);
    const isManager = ['sales_manager', 'accounts_manager', 'general_manager'].includes(userRole);
    const isUploader = doc.uploaded_by === userId;
    const isAssignedSalesperson = doc.salesperson_id && doc.salesperson_id === userId;

    const hasAccess = isDirectorOrOwner || isManager || isUploader || isAssignedSalesperson;

    if (!hasAccess) {
      // Audit security denial event
      await logAudit({
        userId,
        action: 'DOCUMENT_ACCESS_DENIED',
        entity: 'customer_documents',
        entityId: doc.id,
        details: `Access denied to document ${doc.file_name} for user ${req.user?.email || userId}`,
        dealershipId,
        departmentCode: req.departmentCode || req.membership?.department_code || null,
        metadata: { attemptedBy: userId, customerId: doc.customer_id, documentId: doc.id },
      });

      return res.status(403).json({
        error: 'Access denied: You do not have permission to view or download this customer document.',
      });
    }

    // Read and decrypt file from storage
    const fileBuffer = await storage.readFile(doc.storage_path);

    // Audit successful download
    await logAudit({
      userId,
      action: 'DOCUMENT_DOWNLOADED',
      entity: 'customer_documents',
      entityId: doc.id,
      details: `Downloaded document ${doc.file_name}`,
      dealershipId,
      departmentCode: req.departmentCode || req.membership?.department_code || null,
      metadata: { downloadedBy: userId, customerId: doc.customer_id, documentId: doc.id },
    });

    // Return format: JSON or Binary stream
    if (req.query.format === 'json' || (req.headers.accept && req.headers.accept.includes('application/json') && !req.query.download)) {
      return res.json({
        id: doc.id,
        customerId: doc.customer_id,
        documentType: doc.document_type,
        fileName: doc.file_name,
        mimeType: doc.mime_type,
        fileSizeBytes: Number(doc.file_size_bytes),
        fileData: fileBuffer.toString('base64'),
        uploadedAt: doc.uploaded_at,
      });
    }

    res.setHeader('Content-Type', doc.mime_type);
    res.setHeader('Content-Disposition', `inline; filename="${doc.file_name}"`);
    res.setHeader('Content-Length', fileBuffer.length);
    res.send(fileBuffer);
  } catch (err) {
    next(err);
  }
});

// GET /api/documents/customer/:customerId
router.get('/customer/:customerId', async (req, res, next) => {
  try {
    const dealershipId = req.dealershipId || req.membership?.dealership_id || '00000000-0000-0000-0000-000000000001';
    const userId = req.user?.id;
    const userRole = req.membership?.role;
    const { customerId } = req.params;

    const { rows: customerRows } = await query(
      `SELECT id, salesperson_id FROM customers WHERE id = $1 AND (dealership_id = $2 OR dealership_id IS NULL)`,
      [customerId, dealershipId]
    );

    if (customerRows.length === 0) {
      return res.status(404).json({ error: 'Customer not found.' });
    }

    const customer = customerRows[0];
    const isDirectorOrOwner = ['owner', 'director'].includes(userRole);
    const isManager = ['sales_manager', 'accounts_manager', 'general_manager'].includes(userRole);
    const isAssigned = customer.salesperson_id === userId;

    let sql = `
      SELECT id, customer_id, document_type, file_name, mime_type, file_size_bytes, uploaded_by, uploaded_at
      FROM customer_documents
      WHERE customer_id = $1 AND dealership_id = $2
    `;
    const params = [customerId, dealershipId];

    if (!isDirectorOrOwner && !isManager && !isAssigned) {
      // Non-assigned staff can only see documents they personally uploaded
      params.push(userId);
      sql += ` AND uploaded_by = $${params.length}`;
    }

    sql += ` ORDER BY uploaded_at DESC`;

    const { rows } = await query(sql, params);
    res.json({ total: rows.length, items: rows });
  } catch (err) {
    next(err);
  }
});

export default router;

