/** Languages and Piper voices that can be chosen on the web. The first voice is the default. */
export const LANGUAGES = {
  es: { name: 'Spanish', voices: ['es_ES-davefx-medium', 'es_ES-sharvard-medium', 'es_ES-carlfm-medium', 'es_MX-claude-high', 'es_MX-ald-medium', 'es_AR-daniela-high'] },
  ca: { name: 'Catalan', voices: ['ca_ES-upc_ona-medium'] },
  en: { name: 'English', voices: ['en_US-lessac-medium', 'en_US-amy-medium', 'en_GB-alan-medium'] },
};
export const VOICES = Object.values(LANGUAGES).flatMap((l) => l.voices);

/** A voice from another language is useless: the default of the chosen one is used. */
export function speech(language, voice) {
  const code = Object.hasOwn(LANGUAGES, language) ? language : 'es';
  const { voices } = LANGUAGES[code];
  return { language: code, voice: voices.includes(voice) ? voice : voices[0] };
}
