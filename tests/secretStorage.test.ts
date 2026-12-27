import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  ENCRYPTED_SECRET_PREFIX,
  decryptSecret,
  encryptSecret,
  isEncryptedSecret,
} = require('../electron/backend/secretStorage.cjs');

function createMockSafeStorage(available = true, failDecrypt = false) {
  return {
    isEncryptionAvailable: () => available,
    encryptString: (plain: string) => Buffer.from(`enc:${plain}`, 'utf8'),
    decryptString: (buf: Buffer) => {
      if (failDecrypt) throw new Error('corrupt ciphertext');
      const raw = buf.toString('utf8');
      if (!raw.startsWith('enc:')) throw new Error('invalid payload');
      return raw.slice(4);
    },
  };
}

test('encryptSecret and decryptSecret round-trip when safeStorage is available', () => {
  const storage = createMockSafeStorage(true);
  const encrypted = encryptSecret('ghp_secret_123', storage);
  assert.equal(isEncryptedSecret(encrypted), true);
  assert.equal(encrypted.startsWith(ENCRYPTED_SECRET_PREFIX), true);
  assert.equal(encrypted.includes('ghp_secret_123'), false);
  // Idempotent on already encrypted values
  assert.equal(encryptSecret(encrypted, storage), encrypted);
  assert.equal(decryptSecret(encrypted, storage), 'ghp_secret_123');
});

test('plaintext legacy values remain readable and fallback cleanly when safeStorage is unavailable or fails', () => {
  const unavailable = createMockSafeStorage(false);
  const available = createMockSafeStorage(true);
  const failing = createMockSafeStorage(true, true);

  assert.equal(encryptSecret('', available), '');
  assert.equal(decryptSecret('', available), '');
  assert.equal(decryptSecret('legacy-plain-token', available), 'legacy-plain-token');
  assert.equal(encryptSecret('plain-when-unavailable', unavailable), 'plain-when-unavailable');

  const encrypted = encryptSecret('secret-value', available);
  assert.equal(decryptSecret(encrypted, unavailable), '');
  assert.equal(decryptSecret(encrypted, failing), '');
});
