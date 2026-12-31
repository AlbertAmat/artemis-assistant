import { randomUUID, randomBytes, timingSafeEqual } from 'node:crypto';

const PHRASES = { confirmo: true, 'confirmo descarga': true, 'confirmo la descarga': true, cancela: false, cancelar: false, 'cancela la descarga': false, confirm: true, cancel: false, 'cancel·la': false };
const WAKE = /^(alexa|echo|amazon|computer|ziggy)\s+/;

export const normalize = (t) => t.toLowerCase().normalize('NFD').replace(/\p{M}|[.,!¡?¿]/gu, '').trim().replace(WAKE, '');

export const safeEqual = (a = '', b = '') => {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

/** Una sola acción pendiente, con caducidad y de un solo uso. La decide el código, nunca el LLM. */
export class Confirmations {
  constructor({ ttlMs = 120000, now = Date.now } = {}) {
    this.ttlMs = ttlMs;
    this.now = now;
    this.pending = null;
  }

  /** phoneOnly: solo se aprueba con el botón del móvil (correos, borrados...). */
  create(summary, run, { phoneOnly = false } = {}) {
    this.pending = { id: randomUUID(), token: randomBytes(24).toString('hex'), summary, run, phoneOnly, expires: this.now() + this.ttlMs };
    return this.pending;
  }

  current() {
    if (this.pending && this.now() > this.pending.expires) this.pending = null;
    return this.pending;
  }

  async resolve(accept) {
    const p = this.current();
    if (!p) return 'No hay nada pendiente o ha caducado.';
    this.pending = null;
    if (!accept) return 'Cancelado.';
    await p.run();
    return `Hecho: ${p.summary}`;
  }

  /** Devuelve null si el texto no es una frase exacta de confirmación. */
  async fromText(text) {
    const key = normalize(text);
    if (!Object.hasOwn(PHRASES, key) || !this.current()) return null;
    if (PHRASES[key] && this.current().phoneOnly) return 'Eso solo se puede confirmar en el móvil.';
    return this.resolve(PHRASES[key]);
  }

  async fromButton(id, token, accept) {
    const p = this.current();
    if (!p || p.id !== id || !safeEqual(p.token, token)) return null;
    return this.resolve(accept);
  }
}
