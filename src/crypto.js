import { scryptSync, randomBytes, createCipheriv, createDecipheriv } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

/** AES-256-GCM con clave derivada (scrypt) de la clave maestra. */
export function createVault(masterKey, saltFile) {
  if (!masterKey || masterKey.length < 16) throw new Error('La clave maestra debe tener al menos 16 caracteres');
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
      catch { throw new Error('No se puede descifrar: clave maestra incorrecta o fichero alterado'); }
    },
  };
}
