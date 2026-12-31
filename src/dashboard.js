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

export function createDashboard({ config, tools, store, confirmations, alarms, house, people, connections, audit, lists, quiet, now = Date.now }) {
  const run = async (tool, args = {}) => {
    const result = await tool.run(args);
    return result.final ?? result;
  };
  const watched = tools.filter((t) => Object.hasOwn(LIVE, t.name)).map((t) => ({ title: LIVE[t.name], read: cached(() => run(t), 30000, now) }));
  const weatherTool = tools.find((t) => t.name === 'weather');
  const weather = weatherTool ? cached(() => run(weatherTool), 15 * 60000, now) : () => undefined;
  const reach = cached(connections, 60000, now);
  const sync = cached(() => lists.refresh(), 30000, now);
  const text = (value) => (value?.error ? `Error: ${value.error}` : value);

  return {
    state() {
      const pending = confirmations.current();
      const synced = sync();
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
        reminders: store.get('reminders', []).filter((r) => !r.user || r.user === people.current('web')?.id).sort((a, b) => a.at - b.at),
        lists: { list_shopping: store.get('list_shopping', []), list_todo: store.get('list_todo', []), notes: store.get('notes', []) },
        routines: config.routines.filter((r) => r.orders),
        weather: text(weather()),
        listsError: synced?.error ?? '',
        live: watched.map(({ title: name, read }) => ({ title: name, text: text(read()) })).filter((c) => c.text !== undefined),
        connections: Array.isArray(reach()) ? reach() : [],
        activity: audit.list(6),
      };
    },

    /** A click by the signed-in owner. Email and deletions on services stay phone only. */
    async act({ type, id, list }) {
      if (type === 'quiet_on') quiet.enable();
      else if (type === 'quiet_off') quiet.disable();
      else if (type === 'stop') {
        if (!alarms.stop()) house.stopAll();
      } else if (type === 'confirm' || type === 'reject') {
        const pending = confirmations.current();
        if (!pending || pending.id !== id) throw new Error('That is no longer pending');
        if (type === 'confirm' && pending.phoneOnly) throw new Error('That can only be confirmed on your phone');
        await confirmations.resolve(type === 'confirm');
      } else if (type === 'delete' && list === 'reminders') {
        store.set('reminders', store.get('reminders', []).filter((r) => r.id !== id));
      } else if (type === 'delete' && ['list_shopping', 'list_todo'].includes(list)) {
        await lists.remove(list, [id]);
      } else if (type === 'delete' && list === 'notes') {
        store.set(list, store.get(list, []).filter((item) => item !== id));
      } else throw new Error('Unknown action');
    },
  };
}
