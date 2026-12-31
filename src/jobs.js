import { notify } from './notify.js';
import { request } from './http.js';
import { isUp } from './tools/vaultisse.js';
import { plexRefresh } from './tools/plex.js';
import { monitors } from './tools/uptimekuma.js';

/** Tareas periódicas: avisos, descargas terminadas y vigilancia de Vaultisse. */
export function createJobs({ config, store, qbit, say, audit, fetchFn, now = Date.now, log = console }) {
  let running = false, failures = 0;
  const tell = async (text) => {
    audit?.add({ source: 'aviso', text });
    await Promise.allSettled([say(text), notify(config, 'Asistente', text, fetchFn)]);
  };

  const jobs = [
    async function reminders() {
      const all = store.get('reminders', []);
      const due = all.filter((r) => r.at <= now());
      if (!due.length) return;
      store.set('reminders', all.filter((r) => r.at > now()));
      for (const r of due) await tell(`Aviso: ${r.text}`);
    },
    async function downloads() {
      if (!qbit) return;
      const known = store.get('downloaded', []);
      const fresh = (await qbit()).filter((t) => !known.includes(t.hash));
      if (!fresh.length) return;
      if (config.jellyfin.url) {
        await request(`${config.jellyfin.url}/Library/Refresh`, {
          method: 'POST', headers: { Authorization: `MediaBrowser Token="${config.jellyfin.apiKey}"` },
        }, fetchFn);
      }
      if (config.plex.url && config.plex.token) await plexRefresh(config.plex, fetchFn);
      store.set('downloaded', [...known, ...fresh.map((t) => t.hash)].slice(-500));
      for (const t of fresh) await tell(`Descarga terminada: ${t.name}`);
    },
    async function uptimeKuma() {
      const kuma = config.uptimeKuma;
      if (!kuma.url || !kuma.apiKey) return;
      const all = await monitors(kuma, fetchFn);
      const before = store.get('kumaDown', []);
      // Pendiente o en mantenimiento no cambia nada: solo caída y recuperación.
      const down = [...new Set(all.filter((m) => m.state === 0 || (m.state !== 1 && before.includes(m.name))).map((m) => m.name))];
      if (down.join('\n') === before.join('\n')) return;
      store.set('kumaDown', down);
      for (const name of down.filter((n) => !before.includes(n))) await tell(`${name} está caído.`);
      for (const name of before.filter((n) => all.some((m) => m.name === n && m.state === 1))) await tell(`${name} vuelve a funcionar.`);
    },
    async function vaultisse() {
      if (!config.vaultisse.url) return;
      if (await isUp(config.vaultisse.url, fetchFn)) {
        if (failures >= 3) await tell('Vaultisse vuelve a funcionar.');
        failures = 0;
      } else if (++failures === 3) await tell('Vaultisse está caído.');
    },
  ];

  return async function tick() {
    if (running) return;
    running = true;
    for (const job of jobs) await job().catch((err) => log.error(`${job.name}: ${err.message}`));
    running = false;
  };
}
