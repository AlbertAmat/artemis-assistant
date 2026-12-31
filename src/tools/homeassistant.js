import { request } from '../http.js';
import { normalize } from '../confirm.js';

// Cerraduras, alarmas, puertas y persianas quedan fuera a propósito.
const CONTROL = ['light', 'switch', 'fan', 'input_boolean', 'scene'];
const SERVICES = { encender: 'turn_on', apagar: 'turn_off', alternar: 'toggle' };

export function homeAssistantTools({ homeAssistant: ha }, { fetchFn }) {
  if (!ha.url || !ha.token) return [];
  const headers = { Authorization: `Bearer ${ha.token}`, 'Content-Type': 'application/json' };
  async function find(name, domains) {
    const all = await (await request(`${ha.url}/api/states`, { headers }, fetchFn)).json();
    const wanted = normalize(String(name ?? ''));
    if (!wanted) return [];
    const usable = all.filter((e) => !domains || domains.includes(e.entity_id.split('.')[0]))
      .map((e) => ({ ...e, label: e.attributes?.friendly_name ?? e.entity_id }));
    const exact = usable.filter((e) => normalize(e.label) === wanted);
    return exact.length ? exact : usable.filter((e) => normalize(e.label).includes(wanted));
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
      parameters: { type: 'object', properties: { name: { type: 'string' }, action: { type: 'string', enum: Object.keys(SERVICES) } }, required: ['name', 'action'] },
      async run({ name, action }) {
        if (!Object.hasOwn(SERVICES, action)) return 'Acción no válida.';
        const found = await find(name, CONTROL);
        if (!found.length) return { final: `No encuentro "${name}" entre lo que puedo controlar.` };
        if (found.length > 1) return { final: `Hay varios: ${found.slice(0, 5).map((e) => e.label).join(', ')}. ¿Cuál?` };
        const [entity] = found;
        const domain = entity.entity_id.split('.')[0];
        if (domain === 'scene' && action !== 'encender') return { final: 'Las escenas solo se pueden activar.' };
        await request(`${ha.url}/api/services/${domain}/${SERVICES[action]}`, {
          method: 'POST', headers, body: JSON.stringify({ entity_id: entity.entity_id }),
        }, fetchFn);
        return { final: `Hecho: ${action} ${entity.label}.` };
      },
    },
  ];
}
