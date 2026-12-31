// Walkie-talkie between two speakers: the real voice is relayed, one turn each. The other side's
// microphone only opens after it has played a message, and a silent turn hangs up.
import { messages } from '../i18n.js';
import { normalize } from '../confirm.js';

const HANG_UP = /^(?:adios|cuelga|colgar|corta|cortar|fin|adeu|penja|penjar|talla|hang up|bye|goodbye|end call)$/;
const IDLE_MS = 60000;

export function createIntercom(house, { language, audit, now = Date.now }) {
  const say = messages(language);
  let call = null; // { from, to, until, sent }
  const active = () => {
    if (call && now() > call.until) call = null;
    return call;
  };
  const inCall = (name) => Boolean(active() && (call.from === name || call.to === name));

  return {
    start(from, to) { call = { from, to, until: now() + IDLE_MS, sent: false }; },
    /** The caller has to keep listening to say the first message. */
    waiting: (name) => Boolean(active() && call.from === name && !call.sent),
    hangUp(name) { if (inCall(name)) call = null; },
    /** A turn heard on a speaker. True when it belonged to a call. */
    async relay(name, text, pcm) {
      if (!inCall(name)) return false;
      const other = house.find(call.from === name ? call.to : call.from);
      if (HANG_UP.test(normalize(text ?? ''))) {
        call = null;
        await Promise.all([house.find(name), other].map((r) => r?.satellite.say(say.callEnded)));
        return true;
      }
      call.sent = true;
      call.until = now() + IDLE_MS;
      audit?.add({ source: 'intercom', text: `${name} → ${other.name}` });
      await other.satellite.relay(pcm, say.callFrom(name));
      return true;
    },
  };
}
