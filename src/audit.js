import { appendFileSync, readFileSync, renameSync, statSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

/** Registro de acciones: una entrada cifrada por línea. Rota a los 5 MB (guarda un fichero anterior). */
export function createAudit(file, vault, { maxBytes = 5e6 } = {}) {
  const memory = [];
  const lines = (path) => {
    try { return readFileSync(path, 'utf8').split('\n').filter(Boolean); }
    catch (err) { if (err.code === 'ENOENT') return []; throw err; }
  };
  return {
    add(entry) {
      const record = { at: new Date().toISOString(), ...entry };
      if (!file) return memory.push(record);
      try {
        mkdirSync(dirname(file), { recursive: true });
        try { if (statSync(file).size > maxBytes) renameSync(file, `${file}.1`); }
        catch (err) { if (err.code !== 'ENOENT') throw err; }
        appendFileSync(file, `${vault.seal(record)}\n`, { mode: 0o600 });
      } catch (err) { console.error(`registro: ${err.message}`); }
    },
    list(limit = 200) {
      if (!file) return memory.slice(-limit).reverse();
      return [...lines(`${file}.1`), ...lines(file)].slice(-limit).reverse().map((line) => {
        try { return vault.open(line); }
        catch { return { at: '', source: 'system', text: '(damaged or altered entry)' }; }
      });
    },
  };
}
