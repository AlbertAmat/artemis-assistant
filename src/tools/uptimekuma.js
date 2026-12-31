import { request } from '../http.js';
import { messages } from '../i18n.js';

/** Reads Uptime Kuma's /metrics with an API key (empty user). */
export async function monitors({ url, apiKey }, fetchFn) {
  const auth = `Basic ${Buffer.from(`:${apiKey}`).toString('base64')}`;
  const text = await (await request(`${url}/metrics`, { headers: { Authorization: auth } }, fetchFn)).text();
  return [...text.matchAll(/^monitor_status\{(.*)\}\s+(\d)\s*$/gm)].map(([, labels, value]) => ({
    name: labels.match(/monitor_name="((?:\\.|[^"\\])*)"/)?.[1] ?? '?', state: Number(value),
  }));
}

export function uptimeKumaTools({ uptimeKuma, speech }, { fetchFn }) {
  if (!uptimeKuma.url || !uptimeKuma.apiKey) return [];
  const say = messages(speech?.language);
  return [{
    name: 'uptime_status', description: 'Status of the services monitored by Uptime Kuma', untrusted: true,
    parameters: { type: 'object', properties: {} },
    async run() {
      const all = await monitors(uptimeKuma, fetchFn);
      if (!all.length) return say.noMonitors;
      const other = all.filter((m) => m.state !== 1);
      return `${say.uptimeSummary(all.length - other.length, all.length)}\n${other.map((m) => `${m.name}: ${say.uptimeStates[m.state] ?? m.state}`).join('\n')}`.trim();
    },
  }];
}
