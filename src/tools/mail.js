import { ImapFlow } from 'imapflow';
import nodemailer from 'nodemailer';
import { simpleParser } from 'mailparser';
import { notifyConfirmation } from '../notify.js';
import { messages } from '../i18n.js';

export function mailTools(config, { fetchFn, confirmations }) {
  const { mail } = config;
  if (!mail.host || !mail.user || !mail.password) return [];
  const say = messages(config.speech?.language);
  const auth = { user: mail.user, pass: mail.password };
  const tls = { rejectUnauthorized: !mail.selfSigned }; // Bridge uses a self-signed certificate

  async function unread() {
    const client = new ImapFlow({ host: mail.host, port: mail.imapPort, secure: false, doSTARTTLS: true, auth, tls, logger: false });
    await client.connect();
    try {
      const lock = await client.getMailboxLock('INBOX', { readOnly: true });
      try {
        const ids = (await client.search({ seen: false }, { uid: true })) || [];
        const out = [];
        for (const uid of ids.slice(-5).reverse()) {
          const msg = await client.fetchOne(uid, { source: { maxLength: 100000 } }, { uid: true });
          const p = await simpleParser(msg.source);
          out.push(`${say.mailHeader(p.from?.text, p.subject)}\n${(p.text ?? '').replace(/\s+/g, ' ').slice(0, 400)}`);
        }
        return out.join('\n---\n') || say.noMail;
      } finally { lock.release(); }
    } finally { await client.logout(); }
  }

  return [
    { name: 'unread_mail', description: 'Reads the latest unread emails', untrusted: true, parameters: { type: 'object', properties: {} }, run: unread },
    {
      name: 'send_mail',
      description: 'Drafts an email. It is not sent until the user confirms it on their phone.',
      parameters: { type: 'object', properties: { to: { type: 'string' }, subject: { type: 'string' }, body: { type: 'string' } }, required: ['to', 'subject', 'body'] },
      async run({ to, subject, body }) {
        if (!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(to)) return say.badAddress;
        const pending = confirmations.create(say.mailSummary(to, subject, body).slice(0, 1500), async () => {
          const transport = nodemailer.createTransport({ host: mail.host, port: mail.smtpPort, secure: false, requireTLS: true, auth, tls });
          await transport.sendMail({ from: mail.user, to, subject, text: body });
        }, { phoneOnly: true });
        const sent = await notifyConfirmation(config, pending, fetchFn).catch(() => false);
        if (!sent) { confirmations.pending = null; return { final: say.mailNeedsPhone }; }
        return { final: say.mailPending };
      },
    },
  ];
}
