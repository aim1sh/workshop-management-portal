import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';
import { encryptBuffer, decryptBuffer } from './crypto.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Vault directory inside backend/storage/vault/
const VAULT_DIR = path.resolve(__dirname, '../../storage/vault');

// Ensure vault directory exists
if (!fs.existsSync(VAULT_DIR)) {
  fs.mkdirSync(VAULT_DIR, { recursive: true });
}

export const ALLOWED_MIME_TYPES = [
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/jpg',
];

export const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB

/**
 * Save an uploaded file buffer into the encrypted vault
 * @param {Object} params
 * @param {Buffer} params.buffer - File buffer
 * @param {string} params.originalName - User's original file name
 * @param {string} params.mimeType - MIME type of the file
 * @returns {Promise<{ storagePath: string, fileName: string, fileSizeBytes: number, mimeType: string }>}
 */
export async function saveFile({ buffer, originalName, mimeType }) {
  if (!buffer || !Buffer.isBuffer(buffer)) {
    throw new Error('Invalid file content: Buffer required');
  }

  if (buffer.length > MAX_FILE_SIZE_BYTES) {
    throw new Error(`File size exceeds 10MB limit. Received ${Math.round(buffer.length / 1024 / 1024)}MB`);
  }

  const normalizedMime = mimeType ? mimeType.toLowerCase().trim() : '';
  if (!ALLOWED_MIME_TYPES.includes(normalizedMime)) {
    throw new Error(`Unsupported file type: ${mimeType}. Allowed: PDF, PNG, JPEG`);
  }

  const safeName = path.basename(originalName || 'document')
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .slice(0, 100);

  const fileId = crypto.randomUUID();
  const storageName = `${fileId}.enc`;
  const storagePath = path.join(VAULT_DIR, storageName);

  // Encrypt file contents before writing to disk
  const encryptedBuffer = encryptBuffer(buffer);
  await fs.promises.writeFile(storagePath, encryptedBuffer);

  return {
    fileId,
    storagePath,
    fileName: safeName,
    fileSizeBytes: buffer.length,
    mimeType: normalizedMime,
  };
}

/**
 * Read and decrypt a file from the vault
 * @param {string} storagePath - Absolute or relative path to the vault file
 * @returns {Promise<Buffer>} Plaintext file buffer
 */
export async function readFile(storagePath) {
  const resolvedPath = path.isAbsolute(storagePath) 
    ? storagePath 
    : path.join(VAULT_DIR, path.basename(storagePath));

  if (!fs.existsSync(resolvedPath)) {
    throw new Error('Requested vault file does not exist on disk');
  }

  const encrypted = await fs.promises.readFile(resolvedPath);
  return decryptBuffer(encrypted);
}

/**
 * Delete a file from disk
 * @param {string} storagePath
 */
export async function deleteFile(storagePath) {
  try {
    const resolvedPath = path.isAbsolute(storagePath) 
      ? storagePath 
      : path.join(VAULT_DIR, path.basename(storagePath));
    if (fs.existsSync(resolvedPath)) {
      await fs.promises.unlink(resolvedPath);
    }
  } catch (err) {
    console.error(`Failed to delete vault file ${storagePath}:`, err.message);
  }
}

/**
 * Clean up all files in the vault (test teardown helper)
 */
export async function clearVault() {
  if (fs.existsSync(VAULT_DIR)) {
    const files = await fs.promises.readdir(VAULT_DIR);
    for (const file of files) {
      if (file.endsWith('.enc')) {
        await fs.promises.unlink(path.join(VAULT_DIR, file));
      }
    }
  }
}

export default {
  ALLOWED_MIME_TYPES,
  MAX_FILE_SIZE_BYTES,
  saveFile,
  readFile,
  deleteFile,
  clearVault,
};

