// Helpers for the service catalog. A service declares its settings and tools in one place.

/** Same order everywhere: Spanish, Catalan, English. */
export const say3 = (language) => (es, ca, en) => ({ es, ca, en })[language] ?? es;

/** phrases(es, ca, en): regex sources matched against lowercase text without accents. */
export const phrases = (es, ca, en) => ({ es, ca, en });

export const tool = (name, description, spoken, examples, run, extra = {}) => ({
  name, description, phrases: phrases(...spoken), examples: phrases(...examples), run, ...extra,
});

export const service = (id, name, category, about, fields, tools) => ({
  id, name, category, about, prefix: id.toUpperCase(), tools,
  // fields: [suffix, label, example]. All are required except those marked optional.
  fields: fields.map(([suffix, label, example = '', optional = false]) => ({ suffix, label, example, optional })),
});

export const URL_FIELD = (example) => ['URL', 'URL', example];
export const list = (lines, empty) => lines.filter(Boolean).join('\n') || empty;
export const basic = (user, password) => ({ Authorization: `Basic ${Buffer.from(`${user}:${password}`).toString('base64')}` });
export const bearer = (token) => ({ Authorization: `Bearer ${token}` });
export const percent = (value) => `${Math.round(value)} %`;
