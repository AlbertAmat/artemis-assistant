import { request } from '../http.js';
import { notifyConfirmation } from '../notify.js';
import { messages } from '../i18n.js';

export function qbittorrentTools(config, { fetchFn, confirmations, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
  const { qbit } = config;
  if (!qbit.url) return [];
  const say = messages(config.speech?.language);
  const gb = (b) => (b > 0 ? `${(b / 1e9).toFixed(1)} GB` : say.unknownSize);
  let results = []; // the URLs stay here: the LLM only sees an index

  async function login() {
    const res = await request(`${qbit.url}/api/v2/auth/login`, {
      method: 'POST', headers: { Referer: qbit.url },
      body: new URLSearchParams({ username: qbit.user, password: qbit.password }),
    }, fetchFn);
    const cookie = res.headers.get('set-cookie')?.split(';')[0];
    if (!cookie) throw new Error('qBittorrent rejected the sign-in');
    return (path, body) => request(`${qbit.url}/api/v2/${path}`, {
      method: 'POST', headers: { Cookie: cookie, Referer: qbit.url }, body: new URLSearchParams(body),
    }, fetchFn);
  }

  const completed = async () => {
    const call = await login();
    const list = await (await call('torrents/info', { category: 'assistant' })).json();
    return list.filter((t) => t.progress === 1);
  };

  const tools = [
    {
      name: 'search_torrents',
      description: 'Searches torrents by title. Returns numbered results.',
      parameters: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] },
      async run({ query }) {
        const call = await login();
        const { id } = await (await call('search/start', { pattern: query, plugins: 'enabled', category: 'all' })).json();
        let found = [];
        for (let i = 0; i < 10; i++) {
          await sleep(1000);
          const data = await (await call('search/results', { id, limit: 100 })).json();
          found = data.results;
          if (data.status !== 'Running') break;
        }
        await call('search/delete', { id });
        results = found.sort((a, b) => b.nbSeeders - a.nbSeeders).slice(0, 5);
        if (!results.length) return say.noResults;
        return results.map((r, i) => `${i + 1}. ${r.fileName} | ${gb(r.fileSize)} | ${r.nbSeeders} seeds | ${r.siteUrl}`).join('\n');
      },
    },
    {
      name: 'request_download',
      description: 'Asks the user to confirm downloading a search result. It downloads nothing.',
      parameters: { type: 'object', properties: { number: { type: 'integer' } }, required: ['number'] },
      async run({ number }) {
        const r = results[number - 1];
        if (!r) return say.badNumber;
        const summary = `${r.fileName} (${gb(r.fileSize)}, ${r.siteUrl})`;
        const pending = confirmations.create(summary, async () => {
          const call = await login();
          await call('torrents/add', { urls: r.fileUrl, category: 'assistant' });
        });
        const sent = await notifyConfirmation(config, pending, fetchFn).catch(() => false);
        // final: answered to the user without going through the LLM again
        return { final: say.askDownload(summary, sent) };
      },
    },
  ];
  tools.completed = completed;
  return tools;
}
