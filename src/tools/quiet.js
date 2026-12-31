import { messages, LOCALES } from '../i18n.js';

export function quietTools(config, { quiet }) {
  if (!quiet) return [];
  const language = config.speech?.language ?? 'es';
  const say = messages(language);
  const time = (at) => new Date(at).toLocaleTimeString(LOCALES[language], { timeZone: config.timezone, hour: '2-digit', minute: '2-digit' });
  return [{
    name: 'do_not_disturb',
    description: 'Do not disturb mode: silences notices (alarms and timers still ring)',
    parameters: {
      type: 'object', required: ['action'],
      properties: { action: { type: 'string', enum: ['on', 'off', 'status'] }, minutes: { type: 'integer' }, until: { type: 'string', description: 'HH:MM' } },
    },
    async run({ action, minutes, until } = {}) {
      if (action === 'on') {
        const found = String(until ?? '').match(/^(\d{1,2}):(\d\d)$/);
        const at = found && Number(found[1]) < 24 && Number(found[2]) < 60 ? Number(found[1]) * 60 + Number(found[2]) : undefined;
        return say.quietOn(time(quiet.enable({ minutes, at })));
      }
      if (action === 'off') { quiet.disable(); return say.quietOff; }
      return quiet.active() ? say.quietOn(time(quiet.until())) : say.quietOff;
    },
  }];
}
