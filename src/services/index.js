// Catalog of self-hosted services. To add one, describe it in one of these files: settings,
// web card, tools and spoken phrases all come from that description.
import { NETWORK } from './network.js';
import { MEDIA } from './media.js';
import { SERVER } from './server.js';
import { PERSONAL } from './personal.js';
import { say3 } from './kit.js';
import { LOCALES } from '../i18n.js';

export const SERVICES = [...SERVER, ...NETWORK, ...MEDIA, ...PERSONAL];
export const SERVICE_TOOLS = SERVICES.flatMap((s) => s.tools);
export const SERVICE_FIELDS = SERVICES.flatMap((s) => s.fields.map((f) => `${s.prefix}_${f.suffix}`));

/** Settings of every service from the environment-like values. */
export const serviceConfig = (env) => Object.fromEntries(SERVICES.map((s) =>
  [s.id, Object.fromEntries(s.fields.map((f) => [f.suffix, env[`${s.prefix}_${f.suffix}`]]))]));

const configured = (s, values) => s.fields.every((f) => f.optional || values?.[f.suffix]);

/** What the web needs to draw the cards; never any value. */
export const serviceCards = () => SERVICES.map((s) => ({
  name: s.name, about: s.about, category: s.category,
  fields: s.fields.map((f) => [`${s.prefix}_${f.suffix}`, f.label, f.example]),
  required: s.fields.filter((f) => !f.optional).map((f) => `${s.prefix}_${f.suffix}`),
}));

export function serviceTools(config, { fetchFn, confirmations, now = Date.now }) {
  const language = config.speech?.language ?? 'es';
  // No redirects: keys in headers must not end up on another server.
  const raw = (url, { headers = {}, body, ...options } = {}) => fetchFn(url, {
    redirect: 'error', signal: AbortSignal.timeout(15000), ...options,
    headers: { ...(body && { 'Content-Type': 'application/json' }), ...headers },
    ...(body && { body: JSON.stringify(body) }),
  });
  const send = async (url, options) => {
    const res = await raw(url, options);
    if (!res.ok) throw new Error(`HTTP ${res.status} at ${new URL(url).pathname}`);
    return res;
  };
  const json = async (url, options) => (await send(url, options)).json();

  return SERVICES.filter((s) => configured(s, config.services?.[s.id])).flatMap((s) => s.tools.map((t) => {
    const ctx = { c: config.services[s.id], raw, send, json, confirmations, now, t: say3(language), locale: LOCALES[language], timeZone: config.timezone };
    return {
      name: t.name, description: t.description,
      parameters: t.parameters ?? { type: 'object', properties: {} },
      // Everything read from a service is third-party content.
      untrusted: true,
      run: (args = {}) => t.run(ctx, args),
    };
  }));
}
