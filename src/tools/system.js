import net from 'node:net';
import { request } from '../http.js';
import { parseAddress } from '../voice/wyoming.js';

const QUERY = `{ array { state capacity { kilobytes { free total } } disks { name status temp } }
  docker { containers { names state } } }`;

/** Protocolo NIS de apcupsd (puerto 3551). */
export function apcStatus(address) {
  return new Promise((resolve, reject) => {
    const socket = net.connect(parseAddress(address, 3551));
    let buf = Buffer.alloc(0);
    const values = {};
    socket.setTimeout(5000, () => socket.destroy(new Error('el SAI no responde')));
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
    socket.on('close', () => reject(new Error('el SAI cerró la conexión')));
  });
}

export function systemTools({ unraid, ups }, { fetchFn, store }) {
  const none = { type: 'object', properties: {} };
  const tools = [{
    name: 'backup_status',
    description: 'Cuándo terminó la última copia de seguridad',
    parameters: none,
    async run() {
      const beats = Object.entries(store.get('beats', {}));
      return beats.map(([name, at]) => `${name}: ${new Date(at).toLocaleString('es-ES')}`).join('\n') || 'No ha llegado ningún aviso de copia.';
    },
  }];
  if (unraid.url && unraid.apiKey) tools.push({
    name: 'server_status',
    description: 'Estado del Unraid: array, espacio, discos y contenedores',
    parameters: none,
    async run() {
      const res = await request(`${unraid.url}/graphql`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'x-api-key': unraid.apiKey }, body: JSON.stringify({ query: QUERY }),
      }, fetchFn);
      const { data, errors } = await res.json();
      if (errors) throw new Error(errors[0].message);
      const { array, docker } = data;
      const stopped = docker.containers.filter((c) => c.state !== 'RUNNING').map((c) => c.names[0]);
      return [`Array: ${array.state}`, `Libre: ${(array.capacity.kilobytes.free / 1e9).toFixed(1)} TB`,
        ...array.disks.map((d) => `${d.name}: ${d.status}, ${d.temp ?? '?'} °C`),
        `Contenedores parados: ${stopped.join(', ') || 'ninguno'}`].join('\n');
    },
  });
  if (ups.address) tools.push({
    name: 'ups_status',
    description: 'Estado del SAI: batería y autonomía',
    parameters: none,
    async run() {
      const v = await apcStatus(ups.address);
      return `Estado ${v.STATUS}, batería ${v.BCHARGE}, autonomía ${v.TIMELEFT}, carga ${v.LOADPCT}`;
    },
  });
  return tools;
}
