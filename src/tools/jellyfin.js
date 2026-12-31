import { request } from '../http.js';
import { messages } from '../i18n.js';

export function jellyfinTools({ jellyfin, speech }, { fetchFn }) {
  if (!jellyfin.url || !jellyfin.apiKey) return [];
  const say = messages(speech?.language);
  return [{
    name: 'jellyfin_refresh',
    description: 'Refreshes the Jellyfin library',
    parameters: { type: 'object', properties: {} },
    async run() {
      await request(`${jellyfin.url}/Library/Refresh`, {
        method: 'POST', headers: { Authorization: `MediaBrowser Token="${jellyfin.apiKey}"` },
      }, fetchFn);
      return say.scanStarted('Jellyfin');
    },
  }];
}
