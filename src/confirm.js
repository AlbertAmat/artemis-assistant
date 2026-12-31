import { randomUUID, randomBytes, timingSafeEqual } from 'node:crypto';
import { messages } from './i18n.js';

const ACCEPT = ['confirm', 'confirm download', 'confirm the download', 'confirmo', 'confirmo descarga', 'confirmo la descarga', 'confirmo descarrega', 'confirmo la descarrega'];
const REJECT = ['cancel', 'cancel download', 'cancel the download', 'cancela', 'cancelar', 'cancela la descarga', 'cancel·la', 'cancel·lar', 'cancella', 'cancel·la la descarrega'];
const PHRASES = Object.fromEntries([...ACCEPT.map((p) => [p, true]), ...REJECT.map((p) => [p, false])]);
const WAKE = /^(alexa|echo|amazon|computer|ziggy)\s+/;

export const normalize = (t) => t.toLowerCase().normalize('NFD').replace(/\p{M}|[.,!¡?¿]/gu, '').trim().replace(WAKE, '');

export const safeEqual = (a = '', b = '') => {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

/** A single pending action, single use and with an expiry. Code decides it, never the LLM. */
export class Confirmations {
  constructor({ ttlMs = 120000, now = Date.now, language = 'es' } = {}) {
    this.ttlMs = ttlMs;
    this.now = now;
    this.language = language;
    this.pending = null;
  }

  /** phoneOnly: only approved with the phone button (email, deletions...). */
  create(summary, run, { phoneOnly = false } = {}) {
    this.pending = { id: randomUUID(), token: randomBytes(24).toString('hex'), summary, run, phoneOnly, expires: this.now() + this.ttlMs };
    return this.pending;
  }

  current() {
    if (this.pending && this.now() > this.pending.expires) this.pending = null;
    return this.pending;
  }

  async resolve(accept) {
    const say = messages(this.language);
    const p = this.current();
    if (!p) return say.nothingPending;
    this.pending = null;
    if (!accept) return say.cancelled;
    await p.run();
    return say.done(p.summary);
  }

  /** Returns null unless the text is an exact confirmation phrase. */
  async fromText(text) {
    const key = normalize(text);
    if (!Object.hasOwn(PHRASES, key) || !this.current()) return null;
    if (PHRASES[key] && this.current().phoneOnly) return messages(this.language).phoneOnly;
    return this.resolve(PHRASES[key]);
  }

  async fromButton(id, token, accept) {
    const p = this.current();
    if (!p || p.id !== id || !safeEqual(p.token, token)) return null;
    return this.resolve(accept);
  }
}
