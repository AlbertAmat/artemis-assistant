import net from 'node:net';
import { request } from '../http.js';
import { parseAddress } from '../voice/wyoming.js';
import { messages, LOCALES } from '../i18n.js';

const QUERY = `{ array { state capacity { kilobytes { free total } } disks { name status temp } }
  docker { containers { names state } } }`;

/** apcupsd NIS protocol (port 3551). */
export function apcStatus(address) {
  return new Promise((resolve, reject) => {
    const socket = net.connect(parseAddress(address, 3551));
    let buf = Buffer.alloc(0);
    const values = {};
    socket.setTimeout(5000, () => socket.destroy(new Error('the UPS does not respond')));
    socket.on('connect', () => socket.write(Buffer.from('\x00\x06status', 'latin1')));
    socket.on('data', (c) => {
      buf = Buffer.concat([buf, c]);
      while (buf.length >= 2) {
        const len = buf.readUInt16BE(0);
        if (!len) { socket.end(); return resolve(values); }
        if (buf.length < 2 + len) break;
        const [key, ...rest] = buf.subarray(2, 2 + len).toString().split(':');
        values[key.trim()] = rest.join(':').trim();
        buf = buf.subarray(2 + len);
      }
    });
    socket.on('error', reject);
    socket.on('close', () => reject(new Error('the UPS closed the connection')));
  });
}

export function systemTools({ unraid, ups, speech }, { fetchFn, store }) {
  const say = messages(speech?.language);
  const locale = LOCALES[speech?.language ?? 'es'];
  const none = { type: 'object', properties: {} };
  const tools = [{
    name: 'backup_status',
    description: 'When the last backup finished',
    parameters: none,
    async run() {
      const beats = Object.entries(store.get('beats', {}));
      return beats.map(([name, at]) => `${name}: ${new Date(at).toLocaleString(locale)}`).join('\n') || say.noBackups;
    },
  }];
  if (unraid.url && unraid.apiKey) tools.push({
    name: 'server_status',
    description: 'Unraid status: array, space, disks and containers',
    parameters: none,
    async run() {
      const res = await request(`${unraid.url}/graphql`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'x-api-key': unraid.apiKey }, body: JSON.stringify({ query: QUERY }),
      }, fetchFn);
      const { data, errors } = await res.json();
      if (errors) throw new Error(errors[0].message);
      const { array, docker } = data;
      const stopped = docker.containers.filter((c) => c.state !== 'RUNNING').map((c) => c.names[0]);
      return [say.serverState(array.state), say.serverFree((array.capacity.kilobytes.free / 1e9).toFixed(1)),
        ...array.disks.map((d) => `${d.name}: ${d.status}, ${d.temp ?? '?'} °C`),
        say.stoppedContainers(stopped.join(', '))].join('\n');
    },
  });
  if (ups.address) tools.push({
    name: 'ups_status',
    description: 'UPS status: battery and runtime',
    parameters: none,
    async run() {
      const v = await apcStatus(ups.address);
      return say.upsStatus(v);
    },
  });
  return tools;
}
