import { scryptSync, randomBytes, createCipheriv, createDecipheriv } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

/** AES-256-GCM with a key derived (scrypt) from the master key. */
export function createVault(masterKey, saltFile) {
  if (!masterKey || masterKey.length < 16) throw new Error('The master key must be at least 16 characters long');
  let salt;
  try { salt = readFileSync(saltFile); }
  catch (err) {
    if (err.code !== 'ENOENT') throw err;
    salt = randomBytes(16);
    mkdirSync(dirname(saltFile), { recursive: true });
    writeFileSync(saltFile, salt, { mode: 0o600, flag: 'wx' });
  }
  const key = scryptSync(masterKey, salt, 32);
  return {
    seal(value) {
      const iv = randomBytes(12);
      const cipher = createCipheriv('aes-256-gcm', key, iv);
      const data = Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final()]);
      return Buffer.concat([iv, cipher.getAuthTag(), data]).toString('base64');
    },
    open(text) {
      const raw = Buffer.from(text, 'base64');
      const decipher = createDecipheriv('aes-256-gcm', key, raw.subarray(0, 12), { authTagLength: 16 });
      decipher.setAuthTag(raw.subarray(12, 28));
      try { return JSON.parse(Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString()); }
      catch { throw new Error('Cannot decrypt: wrong master key or altered file'); }
    },
  };
}
