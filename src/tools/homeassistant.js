import { request } from '../http.js';
import { normalize } from '../confirm.js';

// Cerraduras, alarmas, puertas y persianas quedan fuera a propósito.
const CONTROL = ['light', 'switch', 'fan', 'input_boolean', 'scene'];
const SERVICES = { encender: 'turn_on', apagar: 'turn_off', alternar: 'toggle' };

const SKIP = new Set(['de', 'del', 'la', 'el', 'las', 'los', 'en', 'd', 'the']);
// "Luces del salón" -> ["luz", "salon"]
const words = (text) => normalize(text).replace(/'/g, ' ').split(/\s+/).filter((w) => w && !SKIP.has(w))
  .map((w) => (w === 'luces' ? 'luz' : w.length > 3 ? w.replace(/s$/, '') : w));

export function homeAssistantTools({ homeAssistant: ha }, { fetchFn }) {
  if (!ha.url || !ha.token) return [];
  const headers = { Authorization: `Bearer ${ha.token}`, 'Content-Type': 'application/json' };
  async function find(name, domains, every = false) {
    const all = await (await request(`${ha.url}/api/states`, { headers }, fetchFn)).json();
    const wanted = normalize(String(name ?? ''));
    if (!wanted) return [];
    const usable = all.filter((e) => !domains || domains.includes(e.entity_id.split('.')[0]))
      .map((e) => ({ ...e, label: e.attributes?.friendly_name ?? e.entity_id }));
    const tokens = words(wanted);
    // Las entidades "light" cuentan como "luz" aunque no lo diga su nombre.
    const byWords = usable.filter((e) => {
      const label = words(e.label).concat(e.entity_id.startsWith('light.') ? ['luz'] : []);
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
      name: 'home_status', description: 'Estado de un dispositivo o sensor de casa (Home Assistant)', untrusted: true,
      parameters: { type: 'object', properties: { name: { type: 'string' } }, required: ['name'] },
      async run({ name }) {
        const found = await find(name);
        return found.slice(0, 10).map((e) => `${e.label}: ${e.state} ${e.attributes?.unit_of_measurement ?? ''}`.trim()).join('\n') || 'No encontrado.';
      },
    },
    {
      name: 'home_control', description: 'Enciende, apaga o alterna luces, enchufes, ventiladores y escenas',
      parameters: { type: 'object', properties: { name: { type: 'string' }, action: { type: 'string', enum: Object.keys(SERVICES) }, all: { type: 'boolean', description: 'Solo si piden todas las que coincidan' } }, required: ['name', 'action'] },
      async run({ name, action, all }) {
        if (!Object.hasOwn(SERVICES, action)) return 'Acción no válida.';
        const found = await find(name, CONTROL, all === true);
        if (!found.length) return { final: `No encuentro "${name}" entre lo que puedo controlar.` };
        if (found.length > 1 && all !== true) return { final: `Hay varios: ${found.slice(0, 5).map((e) => e.label).join(', ')}. ¿Cuál?` };
        for (const entity of found) {
          const domain = entity.entity_id.split('.')[0];
          if (domain === 'scene' && action !== 'encender') return { final: 'Las escenas solo se pueden activar.' };
          await request(`${ha.url}/api/services/${domain}/${SERVICES[action]}`, {
            method: 'POST', headers, body: JSON.stringify({ entity_id: entity.entity_id }),
          }, fetchFn);
        }
        return { final: `Hecho: ${action} ${found.map((e) => e.label).join(', ')}.` };
      },
    },
  ];
}
