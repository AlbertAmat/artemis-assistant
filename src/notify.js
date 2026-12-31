import { request } from './http.js';
import { messages } from './i18n.js';

async function publish({ ntfy }, message, fetchFn) {
  if (!ntfy.url || !ntfy.topic) return false;
  await request(ntfy.url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(ntfy.token && { Authorization: `Bearer ${ntfy.token}` }) },
    body: JSON.stringify({ topic: ntfy.topic, ...message }),
  }, fetchFn);
  return true;
}

export const notify = (config, title, message, fetchFn) => publish(config, { title, message }, fetchFn);

export async function notifyConfirmation(config, pending, fetchFn) {
  if (!config.publicUrl) return false;
  const say = messages(config.speech?.language);
  const button = (label, verb) => ({
    action: 'http', label, method: 'POST', clear: true,
    url: `${config.publicUrl}/confirm/${pending.id}/${verb}`,
    headers: { 'X-Confirm-Token': pending.token },
  });
  return publish(config, {
    title: say.confirmTitle, message: pending.summary,
    actions: [button(say.confirmButton, 'accept'), button(say.cancelButton, 'reject')],
  }, fetchFn);
}
