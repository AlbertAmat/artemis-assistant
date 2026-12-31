import { request } from '../http.js';

export function jellyfinTools({ jellyfin }, { fetchFn }) {
  if (!jellyfin.url || !jellyfin.apiKey) return [];
  return [{
    name: 'jellyfin_refresh',
    description: 'Actualiza la biblioteca de Jellyfin',
    parameters: { type: 'object', properties: {} },
    async run() {
      await request(`${jellyfin.url}/Library/Refresh`, {
        method: 'POST', headers: { Authorization: `MediaBrowser Token="${jellyfin.apiKey}"` },
      }, fetchFn);
      return 'Escaneo de la biblioteca iniciado.';
    },
  }];
}
