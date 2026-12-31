import { request } from '../http.js';

export async function isUp(url, fetchFn) {
  try { return (await fetchFn(url, { signal: AbortSignal.timeout(8000) })).ok; }
  catch { return false; }
}

export function vaultisseTools({ vaultisse }, { fetchFn = fetch }) {
  const tools = [];
  const parameters = { type: 'object', properties: {} };
  if (vaultisse.url) tools.push({
    name: 'vaultisse_status', description: 'Comprueba si Vaultisse está funcionando', parameters,
    run: async () => ((await isUp(vaultisse.url, fetchFn)) ? 'Vaultisse funciona.' : 'Vaultisse no responde o da error.'),
  });
  if (vaultisse.statsUrl) tools.push({
    name: 'vaultisse_stats', description: 'Estadísticas de Vaultisse, como el total de usuarios', parameters,
    async run() {
      const res = await request(vaultisse.statsUrl, { headers: { Authorization: `Bearer ${vaultisse.token}` } }, fetchFn);
      return JSON.stringify(await res.json()).slice(0, 1000);
    },
  });
  return tools;
}
