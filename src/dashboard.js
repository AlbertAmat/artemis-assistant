import { userStore } from './users.js';
// What the web dashboard shows: the assistant's own state plus read-only summaries of the services.

/** Read-only tools worth watching, when they are configured. */
const LIVE = {
  media_queue: 'Sonarr and Radarr', plex_playing: 'Plex', lidarr_queue: 'Lidarr', sabnzbd_queue: 'SABnzbd', transmission_status: 'Transmission',
  navidrome_playing: 'Navidrome', server_status: 'Unraid', ups_status: 'UPS', portainer_containers: 'Containers', glances_load: 'Server load',
  uptime_status: 'Uptime Kuma', healthchecks_status: 'Cron jobs', prometheus_alerts: 'Prometheus', grafana_alerts: 'Grafana', syncthing_status: 'Syncthing',
};

/** Keeps the last value and renews it in the background, so the page never waits for a slow service. */
function cached(load, ttlMs, now) {
  let value, at = -Infinity, running;
  return () => {
    if (now() - at > ttlMs && !running) {
      running = Promise.resolve().then(load).then((v) => { value = v; }, (err) => { value = { error: err.message }; })
        .finally(() => { at = now(); running = null; });
    }
    return value;
  };
}

export function createDashboard({ config, can = () => true, tools, store, confirmations, alarms, house, people, connections, audit, listsFor, quiet, now = Date.now }) {
  const run = async (tool, args = {}) => {
    const result = await tool.run(args);
    return result.final ?? result;
  };
  const watched = tools.filter((t) => Object.hasOwn(LIVE, t.name)).map((t) => ({ tool: t.name, title: LIVE[t.name], read: cached(() => run(t), 30000, now) }));
  const weatherTool = tools.find((t) => t.name === 'weather');
  const weather = weatherTool ? cached(() => run(weatherTool), 15 * 60000, now) : () => undefined;
  const reach = cached(connections, 60000, now);
  const syncs = new Map();
  const sync = (viewer) => {
    if (!syncs.has(viewer)) syncs.set(viewer, cached(() => listsFor(viewer).refresh(), 30000, now));
    return syncs.get(viewer)();
  };
  const own = (viewer) => (viewer ? userStore(store, viewer) : store);
  /** Each one sees what is shared and what is theirs. */
  const reminders = (viewer) => store.get('reminders', []).filter((r) => !r.user || r.user === viewer);
  const pendingFor = (viewer) => {
    const pending = confirmations.current();
    return pending && (!pending.user || pending.user === viewer) ? pending : null;
  };
  const seen = (viewer, admin) => (e) => (e.user ? e.user === viewer : admin || ['voice', 'intercom', 'alert'].includes(e.source));
  const text = (value) => (value?.error ? `Error: ${value.error}` : value);

  return {
    visible: seen,
    state({ userId: viewer, admin = true } = {}) {
      const pending = pendingFor(viewer);
      const synced = sync(viewer);
      const mine = own(viewer);
      const speakers = house.rooms.map(({ id, name, satellite: { status } }) => ({
        name, user: people.current(id)?.name, connected: status.connected, playing: Boolean(status.playing), title: status.playing ? status.title : '', error: status.error,
      }));
      return {
        now: now(),
        mode: config.mode,
        quiet: { active: quiet.active(), until: quiet.until() },
        speakers: config.voice.echo ? speakers : [],
        ringing: alarms.ringingText(),
        pending: pending && { id: pending.id, summary: pending.summary, phoneOnly: pending.phoneOnly, expires: pending.expires },
        reminders: [...reminders(viewer)].sort((a, b) => a.at - b.at),
        lists: { list_shopping: store.get('list_shopping', []), list_todo: mine.get('list_todo', []), notes: mine.get('notes', []) },
        routines: config.routines.filter((r) => r.orders),
        weather: text(weather()),
        listsError: synced?.error ?? '',
        live: watched.filter((w) => can(viewer, w.tool)).map(({ title: name, read }) => ({ title: name, text: text(read()) })).filter((c) => c.text !== undefined),
        connections: admin && Array.isArray(reach()) ? reach() : [],
        activity: audit.list(200).filter(seen(viewer, admin)).slice(0, 6),
      };
    },

    /** A click by the signed-in owner. Email and deletions on services stay phone only. */
    async act({ type, id, list }, { userId: viewer } = {}) {
      if (type === 'quiet_on') quiet.enable();
      else if (type === 'quiet_off') quiet.disable();
      else if (type === 'stop') {
        if (!alarms.stop()) house.stopAll();
      } else if (type === 'confirm' || type === 'reject') {
        const pending = pendingFor(viewer);
        if (!pending || pending.id !== id) throw new Error('That is no longer pending');
        if (type === 'confirm' && pending.phoneOnly) throw new Error('That can only be confirmed on your phone');
        await confirmations.resolve(type === 'confirm');
      } else if (type === 'delete' && list === 'reminders') {
        if (!reminders(viewer).some((r) => r.id === id)) throw new Error('Unknown action');
        store.set('reminders', store.get('reminders', []).filter((r) => r.id !== id));
      } else if (type === 'delete' && ['list_shopping', 'list_todo'].includes(list)) {
        await listsFor(viewer).remove(list, [id]);
      } else if (type === 'delete' && list === 'notes') {
        own(viewer).set(list, own(viewer).get(list, []).filter((item) => item !== id));
      } else throw new Error('Unknown action');
    },
  };
}
