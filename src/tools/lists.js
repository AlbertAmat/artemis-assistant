// Shopping list, to-do list and notes, kept in the encrypted state. Removing anything is confirmed.
import { messages } from '../i18n.js';

const flat = (s) => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
const LISTS = ['shopping', 'todo'];
const listParameter = { type: 'string', enum: LISTS };

export function listTools({ speech }, { store, confirmations }) {
  const say = messages(speech?.language);
  const items = (key) => store.get(key, []);
  const key = (list) => `list_${LISTS.includes(list) ? list : 'shopping'}`;

  /** Asks before removing exactly what was found now. */
  const remove = (stored, gone, summary, question) => {
    confirmations.create(summary, async () => store.set(stored, items(stored).filter((i) => !gone.includes(i))));
    return { final: question };
  };

  return [{
    name: 'list_add',
    description: 'Adds something to the shopping or to-do list',
    parameters: { type: 'object', properties: { list: listParameter, item: { type: 'string' } }, required: ['item'] },
    async run({ list, item }) {
      const value = String(item ?? '').trim().slice(0, 200);
      if (!value) return say.missingName;
      if (!items(key(list)).some((i) => flat(i) === flat(value))) store.set(key(list), [...items(key(list)), value]);
      return say.listAdded(value, say.lists[key(list)]);
    },
  }, {
    name: 'list_show',
    description: 'Reads the shopping or to-do list',
    parameters: { type: 'object', properties: { list: listParameter } },
    async run({ list } = {}) {
      const all = items(key(list));
      return all.length ? say.listHas(say.lists[key(list)], all.join(', ')) : say.listEmpty(say.lists[key(list)]);
    },
  }, {
    name: 'list_remove',
    description: 'Removes something from a list, or everything when no item is given. Asks for confirmation.',
    parameters: { type: 'object', properties: { list: listParameter, item: { type: 'string' } } },
    async run({ list, item } = {}) {
      const name = say.lists[key(list)];
      const all = items(key(list));
      const gone = item ? all.filter((i) => flat(i).includes(flat(item))) : all;
      if (!gone.length) return { final: item ? say.notFound : say.listEmpty(name) };
      const what = item ? gone.join(', ') : say.everything;
      return remove(key(list), gone, say.removeSummary(what, name), say.askRemove(what, name));
    },
  }, {
    name: 'note_add',
    description: 'Saves a note to remember something',
    parameters: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] },
    async run({ text }) {
      const value = String(text ?? '').trim().slice(0, 500);
      if (!value) return say.missingName;
      store.set('notes', [...items('notes'), value].slice(-200));
      return say.noted(value);
    },
  }, {
    name: 'note_search',
    description: 'Reads saved notes, optionally only those about something',
    parameters: { type: 'object', properties: { query: { type: 'string' } } },
    async run({ query } = {}) {
      const words = flat(query).split(/\s+/).filter((w) => w.length > 2);
      const hits = items('notes').filter((n) => words.every((w) => flat(n).includes(w)));
      return hits.slice(-5).reverse().join('\n') || say.noNotes;
    },
  }, {
    name: 'note_delete',
    description: 'Deletes notes, all of them or those about something. Asks for confirmation.',
    parameters: { type: 'object', properties: { query: { type: 'string' } } },
    async run({ query } = {}) {
      const gone = items('notes').filter((n) => flat(n).includes(flat(query)));
      if (!gone.length) return { final: say.noNotes };
      return remove('notes', gone, say.deleteNotesSummary(gone.length), say.askDeleteNotes(gone.length));
    },
  }];
}
