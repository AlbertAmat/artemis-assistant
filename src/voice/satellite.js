import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { encode, exchange, parseAddress } from './wyoming.js';
import { createVad } from './vad.js';
import { messages } from '../i18n.js';

const MIC = { rate: 16000, width: 2, channels: 1 };

export function wav(pcm, { rate, width, channels }) {
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVEfmt ', 8);
  h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(channels, 22); h.writeUInt32LE(rate, 24);
  h.writeUInt32LE(rate * width * channels, 28); h.writeUInt16LE(width * channels, 32); h.writeUInt16LE(width * 8, 34);
  h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}

const startBridge = () => spawn('python', [fileURLToPath(new URL('./bridge.py', import.meta.url))], {
  stdio: ['pipe', 'pipe', 'inherit'], env: { PATH: process.env.PATH, HOME: '/tmp' }, // without the master key
});

/**
 * voice: addresses; hooks: handle(text), publish(wav) -> URL, button(type), followUp() -> bool.
 */
export function createSatellite(voice, key, hooks, { log = console, start = startBridge } = {}) {
  let child, retry, stopped = false, turn = null, generation = 0, changed = 0;
  const status = { connected: false, wakeWords: [], active: [], error: '' };
  const send = (message) => child?.stdin.writable && child.stdin.write(`${JSON.stringify(message)}\n`);
  const event = (type, data) => send({ cmd: 'event', type: `VOICE_ASSISTANT_${type}`, data });

  async function transcribe(audio) {
    const events = [encode('transcribe', { language: voice.language ?? 'es' }), encode('audio-start', MIC)];
    for (let i = 0; i < audio.length; i += 2048) events.push(encode('audio-chunk', MIC, audio.subarray(i, i + 2048)));
    events.push(encode('audio-stop'));
    const out = await exchange(voice.whisper, 10300, events, (e) => e.type === 'transcript');
    return out.at(-1).data.text?.trim() ?? '';
  }

  /** Synthesizes with Piper and returns the URL the speaker will download. */
  async function speech(text, { alarm = false } = {}) {
    const out = await exchange(voice.piper, 10200, [encode('synthesize', { text })], (e) => e.type === 'audio-stop');
    const chunks = out.filter((e) => e.type === 'audio-chunk');
    if (!chunks.length) throw new Error('Piper returned no audio');
    const format = { width: 2, channels: 1, rate: 22050, ...chunks[0].data };
    const voiced = chunks.map((c) => c.payload);
    if (alarm && format.width === 2 && format.channels === 1) voiced.unshift(beeps(format.rate));
    return hooks.publish(wav(Buffer.concat(voiced), format));
  }

  /** Two short beeps in front of the voice, so an alarm sounds like one. */
  function beeps(rate) {
    const samples = Buffer.alloc(Math.round(rate * 0.8) * 2);
    for (let i = 0; i < samples.length / 2; i++) {
      const t = i / rate;
      if (t % 0.25 < 0.15 && t < 0.5) samples.writeInt16LE(Math.round(12000 * Math.sin(2 * Math.PI * 880 * t)), i * 2);
    }
    return samples;
  }

  function fail(code, message = code) {
    event('ERROR', { code, message });
    event('RUN_END');
  }

  async function finish(audio, run) {
    const current = () => run === generation; // cancelled or replaced by another request
    event('STT_VAD_END');
    try {
      const text = await transcribe(audio);
      if (!current()) return;
      // In a walkie-talkie call the voice goes to the other speaker instead.
      if (await hooks.relay?.(text, audio)) {
        event('STT_END', { text });
        event('INTENT_END', { conversation_id: 'assistant', continue_conversation: '0' });
        return event('RUN_END');
      }
      if (!text) return fail('stt-no-text-recognized');
      event('STT_END', { text });
      const answer = await hooks.handle(text);
      if (!current()) return;
      const url = await speech(answer);
      if (!current()) return;
      event('INTENT_END', { conversation_id: 'assistant', continue_conversation: hooks.followUp(answer) ? '1' : '0' });
      event('TTS_START', { text: answer });
      event('TTS_END', { url });
      event('RUN_END');
    } catch (err) {
      log.error(`voice: ${err.message}`);
      hooks.error(err);
      if (current()) fail('assistant', 'error');
    }
  }

  function onMessage(m) {
    if (m.ev === 'connected') Object.assign(status, { connected: true, wakeWords: m.wake_words, active: m.active, canCall: m.can_call, error: '' });
    if (m.ev === 'connected' && api.wanted && m.wake_words.some((w) => w.id === api.wanted)) {
      send({ cmd: 'wake_word', id: api.wanted });
      status.active = [api.wanted];
    }
    if (m.ev === 'disconnected') { status.connected = false; status.playing = false; turn = null; generation++; }
    if (m.ev === 'error') { status.error = m.message; log.error(m.message); }
    if (m.ev === 'button') hooks.button(m.type);
    if (m.ev === 'media') status.playing = m.playing;
    if (m.ev === 'volume') {
      // `before` is the level as it was before the latest run of button presses.
      if (status.volume !== undefined && Date.now() - changed > 5000) status.before = status.volume;
      changed = Date.now();
      status.volume = m.level;
    }
    if (m.ev === 'start') {
      generation++;
      turn = { chunks: [], vad: createVad({ threshold: voice.threshold }) };
      event('RUN_START');
      event('STT_START');
    }
    if (m.ev === 'stop' && m.abort) { turn = null; generation++; }
    if (m.ev !== 'audio' || !turn) return;
    const pcm = Buffer.from(m.data, 'base64');
    turn.chunks.push(pcm);
    const state = turn.vad(pcm);
    if (state === 'listening') return;
    const audio = Buffer.concat(turn.chunks);
    turn = null;
    if (state === 'done') finish(audio, generation);
    else {
      hooks.silent?.();
      fail('stt-no-text-recognized');
    }
  }

  function launch() {
    child = start();
    const { host, port } = parseAddress(voice.echo, 6053);
    child.stdin.on('error', () => {});
    send({ host, port, key });
    createInterface({ input: child.stdout }).on('line', (line) => {
      try { onMessage(JSON.parse(line)); } catch (err) { log.error(`voice: ${err.message}`); }
    });
    child.on('error', (err) => log.error(`voice: ${err.message}`));
    child.on('close', () => {
      status.connected = false;
      if (!stopped) retry = setTimeout(launch, 5000);
    });
  }

  if (voice.echo && voice.whisper && voice.piper) launch();
  const api = {
    status,
    async say(text, options) {
      if (!status.connected) return;
      try { send({ cmd: 'announce', url: await speech(text, options), text }); }
      catch (err) { log.error(`voice: ${err.message}`); }
    },
    /** Plays somebody's voice after a spoken introduction, then listens for the answer. */
    async relay(pcm, intro) {
      if (!status.connected) return;
      send({ cmd: 'announce', pre: await speech(intro), url: hooks.publish(wav(pcm, MIC)), text: intro, listen: true });
    },
    /** Stores the SIP account on the speaker (empty user = sign out). */
    sip({ server, username, password, transport }) {
      if (!status.connected || !status.canCall) throw new Error('The speaker is not connected');
      send({ cmd: 'sip', account: { server: server ?? '', username: username ?? '', password: password ?? '', auth_id: '', outbound_proxy: '', transport: transport ?? '' } });
    },
    dial(number, line) {
      if (!status.connected || !status.canCall) throw new Error(messages(voice.language).echoOffline);
      // *1 / *2 pick the phone on your own PBX (see README).
      send({ cmd: 'dial', number: ({ mine: '*1', server: '*2' }[line] ?? '') + number.replace(/^(\+|00)34/, '').replace(/^\+/, '00') });
    },
    /** Radio or songs, one after another. */
    player: {
      play(urls, title = '') {
        if (!status.connected) throw new Error(messages(voice.language).echoOffline);
        status.playing = true;
        status.title = title;
        send({ cmd: 'play', urls });
      },
      stop() { status.playing = false; send({ cmd: 'stop_media' }); },
      volume: (change) => send({ cmd: 'volume', ...change }),
    },
    setWakeWord: (id) => send({ cmd: 'wake_word', id }),
    stop() { stopped = true; clearTimeout(retry); child?.stdin.end(); child?.kill(); },
  };
  return api;
}
