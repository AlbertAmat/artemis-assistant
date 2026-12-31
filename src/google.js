// Google Calendar and Tasks with the owner's own OAuth client ("Desktop app").
import { createOauth } from './oauth.js';
import { messages } from './i18n.js';

export const REDIRECT_URI = 'http://127.0.0.1:8787/google';
const SCOPES = 'https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/tasks';
const CALENDAR = 'https://www.googleapis.com/calendar/v3/calendars/primary/events';
const TASKS = 'https://tasks.googleapis.com/tasks/v1/lists/@default/tasks';

export function createGoogle(config, { store, fetchFn = fetch, pending }) {
  const say = messages(config.speech?.language);
  const account = createOauth({
    name: 'Google', clientId: config.google?.clientId, secret: config.google?.clientSecret, redirectUri: REDIRECT_URI, scope: SCOPES,
    authorizeAt: 'https://accounts.google.com/o/oauth2/v2/auth', tokenAt: 'https://oauth2.googleapis.com/token',
    extra: { access_type: 'offline', prompt: 'consent' }, connectText: say.googleConnect,
  }, { store, fetchFn, pending });

  async function api(method, url, body) {
    const res = await fetchFn(url, {
      method, redirect: 'error', signal: AbortSignal.timeout(15000),
      headers: { Authorization: `Bearer ${await account.accessToken()}`, ...(body && { 'Content-Type': 'application/json' }) },
      ...(body && { body: JSON.stringify(body) }),
    });
    if (!res.ok) throw new Error(`Google HTTP ${res.status}`);
    return res.json();
  }

  return {
    ...account,
    async events(from, to) {
      const query = new URLSearchParams({ timeMin: from.toISOString(), timeMax: to.toISOString(), singleEvents: 'true', orderBy: 'startTime', maxResults: '50' });
      const { items = [] } = await api('GET', `${CALENDAR}?${query}`);
      return items.map((e) => ({ title: e.summary ?? '', start: e.start?.dateTime ?? null, day: e.start?.date ?? null }));
    },
    createEvent: (title, from, to) => api('POST', CALENDAR, { summary: title, start: { dateTime: from.toISOString() }, end: { dateTime: to.toISOString() } }),
    /** The pending ones of the default task list. */
    async tasks() {
      const out = [];
      let page = '';
      do {
        const data = await api('GET', `${TASKS}?${new URLSearchParams({ showCompleted: 'false', maxResults: '100', ...(page && { pageToken: page }) })}`);
        out.push(...(data.items ?? []).filter((t) => t.title?.trim() && t.status !== 'completed').map((t) => ({ id: t.id, summary: t.title.trim() })));
        page = data.nextPageToken;
      } while (page && out.length < 500);
      return out;
    },
    addTask: (title) => api('POST', TASKS, { title }),
    /** Ticked, never erased. */
    completeTask: (id) => api('PATCH', `${TASKS}/${encodeURIComponent(id)}`, { status: 'completed' }),
  };
}
