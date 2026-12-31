/** Idiomas y voces de Piper que se pueden elegir en la web. La primera voz es la de por defecto. */
export const LANGUAGES = {
  es: { name: 'español', voices: ['es_ES-davefx-medium', 'es_ES-sharvard-medium', 'es_ES-carlfm-medium', 'es_MX-claude-high', 'es_MX-ald-medium', 'es_AR-daniela-high'] },
  ca: { name: 'catalán', voices: ['ca_ES-upc_ona-medium'] },
  en: { name: 'inglés', voices: ['en_US-lessac-medium', 'en_US-amy-medium', 'en_GB-alan-medium'] },
};
export const VOICES = Object.values(LANGUAGES).flatMap((l) => l.voices);

/** Una voz de otro idioma no sirve: se usa la de por defecto del elegido. */
export function speech(language, voice) {
  const code = Object.hasOwn(LANGUAGES, language) ? language : 'es';
  const { voices } = LANGUAGES[code];
  return { language: code, voice: voices.includes(voice) ? voice : voices[0] };
}
