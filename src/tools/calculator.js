// Arithmetic and unit conversion without eval.
import { messages, LOCALES } from '../i18n.js';

const WORDS = [
  [/(\d),(\d)/g, '$1.$2'],
  [/(?:por ciento|per cent|percent)/g, '%'],
  [/(\d+(?:\.\d+)?)\s*%\s*(?:de|of|d')\s*/g, '$1/100*'],
  [/\b(?:multiplicado por|multiplicat per|multiplied by|por|veces|per|times|x)\b|×/g, '*'],
  [/\b(?:dividido (?:por|entre)|dividit (?:per|entre)|divided by|entre)\b|÷/g, '/'],
  [/\b(?:mas|mes|plus)\b/g, '+'],
  [/\b(?:menos|menys|minus)\b/g, '-'],
];

/** Evaluates + - * / with the usual precedence; null if it is anything else. */
export function evaluate(expression) {
  let text = String(expression).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  for (const [from, to] of WORDS) text = text.replace(from, to);
  text = text.replace(/\s+/g, '');
  if (!/^-?\d+(\.\d+)?([-+*/]-?\d+(\.\d+)?)*$/.test(text)) return null;
  const tokens = text.match(/(?<![\d.])-?\d+(?:\.\d+)?|[-+*/]/g);
  const sum = [Number(tokens[0])];
  for (let i = 1; i < tokens.length; i += 2) {
    const [op, value] = [tokens[i], Number(tokens[i + 1])];
    if (op === '*') sum.push(sum.pop() * value);
    else if (op === '/') sum.push(sum.pop() / value);
    else sum.push(op === '-' ? -value : value);
  }
  const result = sum.reduce((a, b) => a + b, 0);
  return Number.isFinite(result) ? result : null;
}

// unit: [kind, size in the base unit, names in the three languages]
const UNITS = {
  km: ['length', 1000, /^(?:km|kilometros?|quilometres?|kilometers?|kilometres?)$/],
  mi: ['length', 1609.344, /^(?:millas?|milles?|miles?)$/],
  m: ['length', 1, /^(?:m|metros?|metres?|meters?)$/],
  ft: ['length', 0.3048, /^(?:pies?|peus?|feet|foot)$/],
  cm: ['length', 0.01, /^(?:cm|centimetros?|centimetres?|centimeters?)$/],
  in: ['length', 0.0254, /^(?:pulgadas?|polzades|polzada|inches|inch)$/],
  kg: ['mass', 1, /^(?:kg|kilos?|quilos?|kilogramos?|kilograms?|quilograms?)$/],
  lb: ['mass', 0.45359237, /^(?:libras?|lliures?|pounds?)$/],
  g: ['mass', 0.001, /^(?:g|gramos?|grams?)$/],
  oz: ['mass', 0.028349523, /^(?:onzas?|unces|unca|ounces?)$/],
  l: ['volume', 1, /^(?:l|litros?|litres?|liters?)$/],
  gal: ['volume', 3.785411784, /^(?:galon(?:es)?|galons?|gallons?)$/],
  c: ['temperature', 1, /^(?:(?:grados |graus |degrees )?(?:c|celsius|centigrados|centigrads))$/],
  f: ['temperature', 1, /^(?:(?:grados |graus |degrees )?(?:f|fahrenheit))$/],
};
const unit = (word) => Object.keys(UNITS).find((id) => UNITS[id][2].test(String(word ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim()));

export function convert(value, from, to) {
  const [a, b] = [unit(from), unit(to)];
  if (!a || !b || UNITS[a][0] !== UNITS[b][0]) return null;
  if (UNITS[a][0] === 'temperature') return a === b ? value : a === 'c' ? value * 9 / 5 + 32 : (value - 32) * 5 / 9;
  return value * UNITS[a][1] / UNITS[b][1];
}

export function calculatorTools({ speech }) {
  const language = speech?.language ?? 'es';
  const say = messages(language);
  const round = (n) => n.toLocaleString(LOCALES[language], { maximumFractionDigits: 2 });
  return [{
    name: 'calculate',
    description: 'Arithmetic ("15% of 80", "12 * 8")',
    parameters: { type: 'object', properties: { expression: { type: 'string' } }, required: ['expression'] },
    async run({ expression }) {
      const result = evaluate(expression);
      return result === null ? say.cannotCalculate : say.result(round(result));
    },
  }, {
    name: 'convert_units',
    description: 'Converts length, weight, volume or temperature',
    parameters: { type: 'object', properties: { value: { type: 'number' }, from: { type: 'string' }, to: { type: 'string' } }, required: ['value', 'from', 'to'] },
    async run({ value, from, to }) {
      const result = convert(Number(value), from, to);
      return result === null ? say.cannotCalculate : say.converted(round(Number(value)), from, round(result), to);
    },
  }];
}
