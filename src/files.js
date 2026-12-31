import { readFileSync, writeFileSync, renameSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export function readSealed(file, vault) {
  if (!file) return {};
  try { return vault.open(readFileSync(file, 'utf8')); }
  catch (err) { if (err.code === 'ENOENT') return {}; throw err; }
}

export function writeSealed(file, vault, value) {
  if (!file) return;
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(`${file}.tmp`, vault.seal(value), { mode: 0o600 });
  renameSync(`${file}.tmp`, file);
}
