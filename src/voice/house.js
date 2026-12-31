// Several speakers behind the interface of one. An order acts on the speaker that heard it;
// notices with no speaker of their own sound on all of them.
import { AsyncLocalStorage } from 'node:async_hooks';

export const roomKey = (name) => String(name ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim()
  .replace(/^(?:el |la |l'|the )/, '');

/** rooms: [{ id, name, satellite }], at least one. */
export function createHouse(rooms) {
  const context = new AsyncLocalStorage();
  const find = (name) => rooms.find((r) => r.name && roomKey(r.name) === roomKey(name));
  const origin = () => find(context.getStore());
  /** The speaker an order acts on. */
  const current = () => (origin() ?? rooms.find((r) => r.satellite.status.connected) ?? rooms[0]).satellite;
  return {
    rooms,
    find,
    /** Runs something as asked from that speaker. */
    run: (name, fn) => context.run(name, fn),
    origin: () => origin()?.name,
    get status() { return current().status; },
    /** To the named speaker; else to the one being talked to; else everywhere. */
    async say(text, { speaker, ...options } = {}) {
      const room = find(speaker) ?? origin();
      const targets = room?.satellite.status.connected ? [room] : rooms;
      await Promise.all(targets.map((r) => r.satellite.say(text, options)));
    },
    player: {
      play: (urls, title) => current().player.play(urls, title),
      stop: () => current().player.stop(),
      volume: (change) => current().player.volume(change),
    },
    stopAll() {
      const playing = rooms.filter((r) => r.satellite.status.playing);
      for (const r of playing) r.satellite.player.stop();
      return playing.length > 0;
    },
    sip: (account) => current().sip(account),
    dial: (number, line) => current().dial(number, line),
    close: () => rooms.forEach((r) => r.satellite.stop()),
  };
}
