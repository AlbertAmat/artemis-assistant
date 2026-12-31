import { request } from '../http.js';
import { messages } from '../i18n.js';

export async function isUp(url, fetchFn) {
  try { return (await fetchFn(url, { signal: AbortSignal.timeout(8000) })).ok; }
  catch { return false; }
}

export function vaultisseTools({ vaultisse, speech }, { fetchFn = fetch }) {
  const say = messages(speech?.language);
  const tools = [];
  const parameters = { type: 'object', properties: {} };
  if (vaultisse.url) tools.push({
    name: 'vaultisse_status', description: 'Checks whether Vaultisse is working', parameters,
    run: async () => ((await isUp(vaultisse.url, fetchFn)) ? say.serviceUp('Vaultisse') : say.serviceFailing('Vaultisse')),
  });
  if (vaultisse.statsUrl) tools.push({
    name: 'vaultisse_stats', description: 'Vaultisse statistics, such as the number of users', parameters,
    async run() {
      const res = await request(vaultisse.statsUrl, { headers: { Authorization: `Bearer ${vaultisse.token}` } }, fetchFn);
      return JSON.stringify(await res.json()).slice(0, 1000);
    },
  });
  return tools;
}
