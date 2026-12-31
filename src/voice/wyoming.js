import net from 'node:net';

export function encode(type, data, payload) {
  const d = data ? Buffer.from(JSON.stringify(data)) : null;
  const head = { type, version: '1.5.4', ...(d && { data_length: d.length }), ...(payload && { payload_length: payload.length }) };
  return Buffer.concat([Buffer.from(`${JSON.stringify(head)}\n`), d ?? Buffer.alloc(0), payload ?? Buffer.alloc(0)]);
}

/** Returns a function that takes TCP chunks and emits whole events. */
export function decoder(onEvent) {
  let buf = Buffer.alloc(0);
  return (chunk) => {
    buf = Buffer.concat([buf, chunk]);
    for (;;) {
      const nl = buf.indexOf(10);
      if (nl < 0) { if (buf.length > 65536) throw new Error('Wyoming header too long'); return; }
      const head = JSON.parse(buf.subarray(0, nl).toString());
      const dl = head.data_length ?? 0, pl = head.payload_length ?? 0;
      if (!(dl >= 0 && pl >= 0 && dl + pl < 10e6)) throw new Error('invalid Wyoming length');
      if (buf.length < nl + 1 + dl + pl) return;
      const data = { ...head.data, ...(dl && JSON.parse(buf.subarray(nl + 1, nl + 1 + dl).toString())) };
      const payload = buf.subarray(nl + 1 + dl, nl + 1 + dl + pl);
      buf = buf.subarray(nl + 1 + dl + pl);
      onEvent({ type: head.type, data, payload });
    }
  };
}

export function parseAddress(value, port) {
  const u = new URL(`tcp://${value}`);
  return { host: u.hostname, port: Number(u.port || port) };
}

/** One-off request to Whisper or Piper: sends events and reads until done() is true. */
export function exchange(address, port, events, done, timeoutMs = 60000) {
  return new Promise((resolve, reject) => {
    const socket = net.connect(parseAddress(address, port));
    const received = [];
    const fail = (err) => { socket.destroy(); reject(err); };
    const read = decoder((ev) => {
      received.push(ev);
      if (done(ev)) { socket.destroy(); resolve(received); }
    });
    socket.setTimeout(timeoutMs, () => fail(new Error('the voice service timed out')));
    socket.on('connect', () => events.forEach((e) => socket.write(e)));
    socket.on('data', (c) => { try { read(c); } catch (err) { fail(err); } });
    socket.on('error', fail);
    socket.on('close', () => reject(new Error('the voice service closed the connection')));
  });
}
