import { request } from '../http.js';
import { normalize } from '../confirm.js';
import { messages } from '../i18n.js';

// Locks, alarms, doors and blinds are deliberately left out.
const CONTROL = ['light', 'switch', 'fan', 'input_boolean', 'scene'];
const SERVICES = { on: 'turn_on', off: 'turn_off', toggle: 'toggle' };

const SKIP = new Set(['de', 'del', 'la', 'el', 'las', 'los', 'en', 'd', 'l', 'les', 'els', 'the', 'of']);
const PLURALS = { luces: 'luz', llums: 'llum' };
// "Kitchen lights" -> ["kitchen", "light"]
const words = (text) => normalize(text).replace(/'/g, ' ').split(/\s+/).filter((w) => w && !SKIP.has(w))
  .map((w) => PLURALS[w] ?? (w.length > 3 ? w.replace(/s$/, '') : w));
// "light" entities count as a light in any language even if their name does not say so.
const LIGHT = ['luz', 'llum', 'light', 'lampara', 'lamp'];

export function homeAssistantTools({ homeAssistant: ha, speech }, { fetchFn }) {
  if (!ha.url || !ha.token) return [];
  const say = messages(speech?.language);
  const headers = { Authorization: `Bearer ${ha.token}`, 'Content-Type': 'application/json' };
  async function find(name, domains, every = false) {
    const all = await (await request(`${ha.url}/api/states`, { headers }, fetchFn)).json();
    const wanted = normalize(String(name ?? ''));
    if (!wanted) return [];
    const usable = all.filter((e) => !domains || domains.includes(e.entity_id.split('.')[0]))
      .map((e) => ({ ...e, label: e.attributes?.friendly_name ?? e.entity_id }));
    const tokens = words(wanted);
    const byWords = usable.filter((e) => {
      const label = words(e.label).concat(e.entity_id.startsWith('light.') ? LIGHT : []);
      return tokens.length && tokens.every((t) => label.includes(t));
    });
    if (every) return byWords;
    const exact = usable.filter((e) => normalize(e.label) === wanted);
    if (exact.length) return exact;
    const partial = usable.filter((e) => normalize(e.label).includes(wanted));
    return partial.length ? partial : byWords;
  }

  return [
    {
      name: 'home_status', description: 'State of a device or sensor at home (Home Assistant)', untrusted: true,
      parameters: { type: 'object', properties: { name: { type: 'string' } }, required: ['name'] },
      async run({ name }) {
        const found = await find(name);
        return found.slice(0, 10).map((e) => `${e.label}: ${e.state} ${e.attributes?.unit_of_measurement ?? ''}`.trim()).join('\n') || say.notFound;
      },
    },
    {
      name: 'home_control', description: 'Turns lights, plugs, fans and scenes on, off or toggles them',
      parameters: { type: 'object', properties: { name: { type: 'string' }, action: { type: 'string', enum: Object.keys(SERVICES) }, all: { type: 'boolean', description: 'Only when every match is requested' } }, required: ['name', 'action'] },
      async run({ name, action, all }) {
        if (!Object.hasOwn(SERVICES, action)) return say.invalidAction;
        const found = await find(name, CONTROL, all === true);
        if (!found.length) return { final: say.notControllable(name) };
        if (found.length > 1 && all !== true) return { final: say.which(found.slice(0, 5).map((e) => e.label).join(', ')), ask: 'which' };
        for (const entity of found) {
          const domain = entity.entity_id.split('.')[0];
          if (domain === 'scene' && action !== 'on') return { final: say.scenesOnly };
          await request(`${ha.url}/api/services/${domain}/${SERVICES[action]}`, {
            method: 'POST', headers, body: JSON.stringify({ entity_id: entity.entity_id }),
          }, fetchFn);
        }
        return { final: say.switched(action, found.map((e) => e.label).join(', ')), done: true };
      },
    },
  ];
}
