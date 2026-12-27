const ENCRYPTED_SECRET_PREFIX = 'readex-enc:v1:';

function loadDefaultSafeStorage() {
  try {
    const electron = require('electron');
    return electron?.safeStorage ?? null;
  } catch {
    return null;
  }
}

function isEncryptedSecret(value) {
  return typeof value === 'string' && value.startsWith(ENCRYPTED_SECRET_PREFIX);
}

function encryptSecret(value, safeStorageImpl = loadDefaultSafeStorage()) {
  if (value === null || value === undefined || value === '') {
    return value ?? '';
  }
  if (typeof value !== 'string') {
    return value;
  }
  if (isEncryptedSecret(value)) {
    return value;
  }
  if (safeStorageImpl?.isEncryptionAvailable?.()) {
    try {
      const encrypted = safeStorageImpl.encryptString(value);
      return `${ENCRYPTED_SECRET_PREFIX}${Buffer.from(encrypted).toString('base64')}`;
    } catch {
      return value;
    }
  }
  return value;
}

function decryptSecret(value, safeStorageImpl = loadDefaultSafeStorage()) {
  if (value === null || value === undefined || value === '') {
    return value ?? '';
  }
  if (typeof value !== 'string' || !isEncryptedSecret(value)) {
    return value;
  }
  if (!safeStorageImpl?.isEncryptionAvailable?.()) {
    return '';
  }
  try {
    const payload = value.slice(ENCRYPTED_SECRET_PREFIX.length);
    return safeStorageImpl.decryptString(Buffer.from(payload, 'base64'));
  } catch {
    return '';
  }
}

module.exports = {
  ENCRYPTED_SECRET_PREFIX,
  decryptSecret,
  encryptSecret,
  isEncryptedSecret,
};
