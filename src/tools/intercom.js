import { messages } from '../i18n.js';

export function intercomTools({ speech, voice }, { house, intercom }) {
  if (!voice?.echo || !house) return [];
  const say = messages(speech?.language);
  const names = () => house().rooms.map((r) => r.name).join(', ');
  return [{
    name: 'announce',
    description: 'Says a message aloud on the speaker of a room, or on all of them',
    parameters: { type: 'object', required: ['message'], properties: { message: { type: 'string' }, room: { type: 'string', description: 'Empty for the whole house' } } },
    async run({ message, room } = {}) {
      const everywhere = !room || /^(?:tod[oa]s?|toda la casa|tota la casa|tothom|everyone|everybody|the whole house)$/i.test(room.trim());
      const target = everywhere ? null : house().find(room);
      if (!everywhere && !target) return say.noRoom(room, names());
      const rooms = (everywhere ? house().rooms.filter((r) => r.name !== house().origin()) : [target]).filter((r) => r.satellite.status.connected);
      if (!rooms.length) return say.echoOffline;
      await Promise.all(rooms.map((r) => r.satellite.say(String(message).slice(0, 300))));
      return say.announced(rooms.map((r) => r.name).join(', '));
    },
  }, {
    name: 'intercom',
    description: 'Starts a walkie-talkie conversation from this speaker with the speaker of another room',
    parameters: { type: 'object', required: ['room'], properties: { room: { type: 'string' } } },
    async run({ room } = {}) {
      const from = house().origin();
      if (!from) return say.fromASpeaker;
      const target = house().find(room);
      if (!target || target.name === from) return say.noRoom(room, names());
      if (!target.satellite.status.connected) return say.echoOffline;
      intercom().start(from, target.name);
      return { final: say.speakNow };
    },
  }];
}
