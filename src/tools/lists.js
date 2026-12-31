// Shopping list, to-do list and notes. Removing anything is confirmed.
import { messages } from '../i18n.js';
import { createLists, flat } from '../lists.js';

const LISTS = ['shopping', 'todo'];
const listParameter = { type: 'string', enum: LISTS };

export function listTools(config, { store, confirmations, fetchFn, lists = createLists(config, { store, fetchFn }) }) {
  const say = messages(config.speech?.language);
  const notes = () => store.get('notes', []);
  const key = (list) => `list_${LISTS.includes(list) ? list : 'shopping'}`;
  // A list shared through Nextcloud may hold text written by somebody else.
  const untrusted = lists.synced('list_shopping') || lists.synced('list_todo');

  /** Asks before removing exactly what was found now. */
  const remove = (apply, summary, question) => {
    confirmations.create(summary, apply);
    return { final: question };
  };

  return [{
    name: 'list_add',
    description: 'Adds something to the shopping or to-do list',
    parameters: { type: 'object', properties: { list: listParameter, item: { type: 'string' } }, required: ['item'] },
    async run({ list, item }) {
      const value = String(item ?? '').replace(/\s+/g, ' ').trim().slice(0, 200);
      if (!value) return say.missingName;
      await lists.add(key(list), value);
      return say.listAdded(value, say.lists[key(list)]);
    },
  }, {
    name: 'list_show',
    description: 'Reads the shopping or to-do list',
    untrusted,
    parameters: { type: 'object', properties: { list: listParameter } },
    async run({ list } = {}) {
      const all = await lists.items(key(list));
      return all.length ? say.listHas(say.lists[key(list)], all.join(', ')) : say.listEmpty(say.lists[key(list)]);
    },
  }, {
    name: 'list_remove',
    description: 'Removes something from a list, or everything when no item is given. Asks for confirmation.',
    parameters: { type: 'object', properties: { list: listParameter, item: { type: 'string' } } },
    async run({ list, item } = {}) {
      const name = say.lists[key(list)];
      const all = await lists.items(key(list));
      const gone = item ? all.filter((i) => flat(i).includes(flat(item))) : all;
      if (!gone.length) return { final: item ? say.notFound : say.listEmpty(name) };
      const what = item ? gone.join(', ') : say.everything;
      return remove(() => lists.remove(key(list), gone), say.removeSummary(what, name), say.askRemove(what, name));
    },
  }, {
    name: 'note_add',
    description: 'Saves a note to remember something',
    parameters: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] },
    async run({ text }) {
      const value = String(text ?? '').trim().slice(0, 500);
      if (!value) return say.missingName;
      store.set('notes', [...notes(), value].slice(-200));
      return say.noted(value);
    },
  }, {
    name: 'note_search',
    description: 'Reads saved notes, optionally only those about something',
    parameters: { type: 'object', properties: { query: { type: 'string' } } },
    async run({ query } = {}) {
      const words = flat(query).split(/\s+/).filter((w) => w.length > 2);
      const hits = notes().filter((n) => words.every((w) => flat(n).includes(w)));
      return hits.slice(-5).reverse().join('\n') || say.noNotes;
    },
  }, {
    name: 'note_delete',
    description: 'Deletes notes, all of them or those about something. Asks for confirmation.',
    parameters: { type: 'object', properties: { query: { type: 'string' } } },
    async run({ query } = {}) {
      const gone = notes().filter((n) => flat(n).includes(flat(query)));
      if (!gone.length) return { final: say.noNotes };
      return remove(async () => store.set('notes', notes().filter((n) => !gone.includes(n))), say.deleteNotesSummary(gone.length), say.askDeleteNotes(gone.length));
    },
  }];
}
