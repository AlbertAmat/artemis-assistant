import { request } from '../http.js';

const STATES = ['caído', 'funciona', 'pendiente', 'en mantenimiento'];

/** Lee /metrics de Uptime Kuma con una clave API (usuario vacío). */
export async function monitors({ url, apiKey }, fetchFn) {
  const auth = `Basic ${Buffer.from(`:${apiKey}`).toString('base64')}`;
  const text = await (await request(`${url}/metrics`, { headers: { Authorization: auth } }, fetchFn)).text();
  return [...text.matchAll(/^monitor_status\{(.*)\}\s+(\d)\s*$/gm)].map(([, labels, value]) => ({
    name: labels.match(/monitor_name="((?:\\.|[^"\\])*)"/)?.[1] ?? '?', state: Number(value),
  }));
}

export function uptimeKumaTools({ uptimeKuma }, { fetchFn }) {
  if (!uptimeKuma.url || !uptimeKuma.apiKey) return [];
  return [{
    name: 'uptime_status', description: 'Estado de los servicios vigilados por Uptime Kuma', untrusted: true,
    parameters: { type: 'object', properties: {} },
    async run() {
      const all = await monitors(uptimeKuma, fetchFn);
      if (!all.length) return 'Uptime Kuma no tiene monitores.';
      const other = all.filter((m) => m.state !== 1);
      return `${all.length - other.length} de ${all.length} funcionan.\n${other.map((m) => `${m.name}: ${STATES[m.state] ?? m.state}`).join('\n')}`.trim();
    },
  }];
}
