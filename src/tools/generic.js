import { request } from '../http.js';
import { notifyConfirmation } from '../notify.js';

const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];
const PARAM = /\{\{(\w+)\}\}/g;
const SECRET = /\{\{secret:(\w+)\}\}/g;

function parseObject(json, label) {
  const value = JSON.parse(json || '{}');
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(`${label}: must be a JSON object`);
  return value;
}

/** Valida GENERIC_APIS. El usuario fija la URL; el modelo solo rellena parámetros. */
export function parseApis(json) {
  const apis = JSON.parse(json || '[]');
  if (!Array.isArray(apis)) throw new Error('GENERIC_APIS: must be a JSON list');
  const names = new Set();
  return apis.map((api) => {
    const { name, description, url, method = 'GET', headers = {}, body, confirm = false } = api ?? {};
    const fail = (why) => { throw new Error(`GENERIC_APIS ${name ?? '(unnamed)'}: ${why}`); };
    if (!/^[a-z0-9_]{1,40}$/.test(name ?? '') || names.has(name)) fail('"name" must be unique: lowercase, numbers or _');
    if (typeof description !== 'string' || !description) fail('missing "description"');
    if (!/^https?:\/\/[^/?#{}\\\s]+([/?#]|$)/.test(url ?? '')) fail('"url" must be http(s) with no parameters in the host');
    if (!METHODS.includes(method)) fail(`"method" must be ${METHODS.join(', ')}`);
    names.add(name);
    const params = [...new Set([...`${url}${JSON.stringify(body ?? '')}`.matchAll(PARAM)].map((m) => m[1]))];
    return { name, description, url, method, headers, body, params, confirm: confirm === true || method !== 'GET' };
  });
}

export const parseSecrets = (json) => parseObject(json, 'GENERIC_SECRETS');

const fill = (value, args) => {
  if (typeof value === 'string') return value.replace(PARAM, (_, key) => args[key]);
  if (Array.isArray(value)) return value.map((v) => fill(v, args));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, fill(v, args)]));
  return value;
};

export function genericTools(config, { fetchFn, confirmations }) {
  const secrets = parseSecrets(config.generic.secrets);
  return parseApis(config.generic.apis).map((api) => ({
    name: `api_${api.name}`,
    description: api.description,
    untrusted: true,
    parameters: { type: 'object', properties: Object.fromEntries(api.params.map((p) => [p, { type: 'string' }])), required: api.params },
    async run(input) {
      const args = Object.fromEntries(api.params.map((p) => [p, String(input[p] ?? '')]));
      if (Object.values(args).some((v) => !v || v === '.' || v === '..')) return 'Faltan parámetros o no son válidos.';
      const url = api.url.replace(PARAM, (_, key) => encodeURIComponent(args[key]));
      const headers = Object.fromEntries(Object.entries(api.headers).map(([k, v]) =>
        [k, String(v).replace(SECRET, (_, key) => (Object.hasOwn(secrets, key) ? secrets[key] : ''))]));
      const body = api.body === undefined ? undefined : JSON.stringify(fill(api.body, args));
      const send = async () => {
        // Sin redirecciones: las cabeceras con claves no deben acabar en otro servidor.
        const res = await request(url, {
          method: api.method, body, redirect: 'error',
          headers: { ...(body && { 'Content-Type': 'application/json' }), ...headers },
        }, fetchFn);
        return (await res.text()).slice(0, 2000) || 'Hecho.';
      };
      if (!api.confirm) return send();

      const phoneOnly = api.method === 'DELETE';
      const pending = confirmations.create(`${api.name}: ${api.method} ${url}${body ? `\n${body}` : ''}`.slice(0, 1500), send, { phoneOnly });
      const sent = await notifyConfirmation(config, pending, fetchFn).catch(() => false);
      if (phoneOnly && !sent) { confirmations.pending = null; return { final: 'Los borrados solo se confirman en el móvil: faltan ntfy y PUBLIC_URL.' }; }
      return { final: phoneOnly ? `Pendiente: ${api.name}. Confírmalo en el móvil.` : `¿Ejecuto ${api.name}${Object.values(args).length ? ` (${Object.values(args).join(', ')})` : ''}? Di "confirmo" o "cancela".` };
    },
  }));
}
