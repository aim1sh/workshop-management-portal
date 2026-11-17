import crypto from 'node:crypto';

// 32-byte AES-256 key derived safely from environment secret
const MASTER_SECRET = process.env.ENCRYPTION_KEY || 'pitperks-default-master-encryption-key-32b!';
const KEY = crypto.createHash('sha256').update(MASTER_SECRET).digest();

/**
 * Encrypt a plaintext string using AES-256-GCM
 * @param {string} text - Plaintext string to encrypt
 * @returns {string} ivHex:authTagHex:ciphertextHex
 */
export function encrypt(text) {
  if (text === null || text === undefined || text === '') {
    return text;
  }
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', KEY, iv);
  const encrypted = Buffer.concat([cipher.update(String(text), 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return `${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
}

/**
 * Decrypt an AES-256-GCM encrypted string
 * @param {string} encryptedString - ivHex:authTagHex:ciphertextHex
 * @returns {string} Decrypted plaintext string
 */
export function decrypt(encryptedString) {
  if (!encryptedString || typeof encryptedString !== 'string') {
    return encryptedString;
  }
  const parts = encryptedString.split(':');
  if (parts.length !== 3) {
    throw new Error('Invalid encrypted string format. Expected iv:authTag:ciphertext');
  }

  const [ivHex, tagHex, dataHex] = parts;
  const iv = Buffer.from(ivHex, 'hex');
  const authTag = Buffer.from(tagHex, 'hex');
  const decipher = crypto.createDecipheriv('aes-256-gcm', KEY, iv);
  decipher.setAuthTag(authTag);

  const decrypted = Buffer.concat([decipher.update(Buffer.from(dataHex, 'hex')), decipher.final()]);
  return decrypted.toString('utf8');
}

/**
 * Encrypt a raw file buffer using AES-256-GCM
 * @param {Buffer} buffer 
 * @returns {{ iv: string, authTag: string, data: Buffer }}
 */
export function encryptBuffer(buffer) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', KEY, iv);
  const encrypted = Buffer.concat([cipher.update(buffer), cipher.final()]);
  const authTag = cipher.getAuthTag();

  // Combine [12 bytes IV][16 bytes AuthTag][Encrypted data]
  return Buffer.concat([iv, authTag, encrypted]);
}

/**
 * Decrypt a raw AES-256-GCM encrypted file buffer
 * @param {Buffer} encryptedBuffer 
 * @returns {Buffer}
 */
export function decryptBuffer(encryptedBuffer) {
  if (encryptedBuffer.length < 28) {
    throw new Error('Corrupted encrypted buffer: too short');
  }
  const iv = encryptedBuffer.subarray(0, 12);
  const authTag = encryptedBuffer.subarray(12, 28);
  const data = encryptedBuffer.subarray(28);

  const decipher = crypto.createDecipheriv('aes-256-gcm', KEY, iv);
  decipher.setAuthTag(authTag);
  return Buffer.concat([decipher.update(data), decipher.final()]);
}

/**
 * Mask a CNIC number for secure public / employee display
 * Example: 33100-1234567-1 -> 33100-*******-1
 * @param {string} rawCnic 
 * @returns {string} Masked CNIC
 */
export function maskCnic(rawCnic) {
  if (!rawCnic || typeof rawCnic !== 'string') {
    return '';
  }
  const digits = rawCnic.replace(/\D/g, '');
  if (digits.length === 13) {
    return `${digits.slice(0, 5)}-*******-${digits.slice(-1)}`;
  }
  if (rawCnic.length >= 8) {
    return `${rawCnic.slice(0, 4)}*******${rawCnic.slice(-2)}`;
  }
  return '*******';
}

export default {
  encrypt,
  decrypt,
  encryptBuffer,
  decryptBuffer,
  maskCnic,
};

