import { ImapFlow } from 'imapflow';
import nodemailer from 'nodemailer';
import { simpleParser } from 'mailparser';
import { notifyConfirmation } from '../notify.js';
import { messages } from '../i18n.js';

const KEYWORDS = /c[oó]digo|\bcodi\b|\bcode\b|verifica|\botp\b|\bpin\b|2fa|one[- ]time|security|seguridad|seguretat/gi;

/** The 4 to 8 digit code closest to a word like "code" or "verification"; null if there is none. */
export function extractCode(text) {
  const plain = String(text ?? '').replace(/https?:\/\/\S+/g, ' ');
  const words = [...plain.matchAll(KEYWORDS)].map((m) => m.index);
  if (!words.length) return null;
  // "123456", "123 456", "123-456" or "G-123456", not part of a longer number, price or date.
  const found = [...plain.matchAll(/(?<![\d.,/:+])(?:\d{3}[ -]\d{3}|\d{4,8})(?![\d/:]|[.,]\d)/g)].map((m) => {
    const code = m[0].replace(/\D/g, '');
    const distance = Math.min(...words.map((at) => Math.abs(m.index - at)));
    // A year next to "security" is usually a footer, not a code.
    return { code, score: distance + (/^(?:19|20)\d\d$/.test(code) ? 200 : 0) };
  }).filter((c) => c.score < 150).sort((a, b) => a.score - b.score);
  return found[0]?.code ?? null;
}

export function mailTools(config, { fetchFn, confirmations, now = Date.now }) {
  const { mail } = config;
  if (!mail.host || !mail.user || !mail.password) return [];
  const say = messages(config.speech?.language);
  const auth = { user: mail.user, pass: mail.password };
  const tls = { rejectUnauthorized: !mail.selfSigned }; // Bridge uses a self-signed certificate

  /** Runs a read-only task on the inbox. */
  async function inbox(task) {
    const client = new ImapFlow({ host: mail.host, port: mail.imapPort, ...(mail.imapPort === 993 ? { secure: true } : { secure: false, doSTARTTLS: true }), auth, tls, logger: false });
    await client.connect();
    try {
      const lock = await client.getMailboxLock('INBOX', { readOnly: true });
      try { return await task(client); }
      finally { lock.release(); }
    } finally { await client.logout(); }
  }

  const read = async (client, uid) => simpleParser((await client.fetchOne(uid, { source: { maxLength: 100000 } }, { uid: true })).source);

  const unread = () => inbox(async (client) => {
    const ids = (await client.search({ seen: false }, { uid: true })) || [];
    const out = [];
    for (const uid of ids.slice(-5).reverse()) {
      const p = await read(client, uid);
      out.push(`${say.mailHeader(p.from?.text, p.subject)}\n${(p.text ?? '').replace(/\s+/g, ' ').slice(0, 400)}`);
    }
    return out.join('\n---\n') || say.noMail;
  });

  /** Only mail of the last minutes, read or not: it may already be open on the phone. */
  const recentCode = () => inbox(async (client) => {
    const ids = (await client.search({ since: new Date(now() - 86400000) }, { uid: true })) || [];
    for (const uid of ids.slice(-5).reverse()) {
      const p = await read(client, uid);
      if (p.date && now() - p.date > 15 * 60000) continue;
      const code = extractCode(`${p.subject ?? ''}\n${p.text ?? ''}`);
      // Spaced, so it is spoken digit by digit.
      if (code) return { final: say.mailCode(p.from?.value?.[0]?.name || p.from?.value?.[0]?.address || '?', [...code].join(' ')) };
    }
    return { final: say.noMailCode };
  });

  return [
    // Opt-in: whoever can talk to the speaker would hear the codes.
    ...(mail.codes ? [{ name: 'mail_code', description: 'Says the verification code that has just arrived by email', parameters: { type: 'object', properties: {} }, run: recentCode }] : []),
    { name: 'unread_mail', description: 'Reads the latest unread emails', untrusted: true, parameters: { type: 'object', properties: {} }, run: unread },
    {
      name: 'send_mail',
      description: 'Drafts an email. It is not sent until the user confirms it on their phone.',
      parameters: { type: 'object', properties: { to: { type: 'string' }, subject: { type: 'string' }, body: { type: 'string' } }, required: ['to', 'subject', 'body'] },
      async run({ to, subject, body }) {
        if (!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(to)) return say.badAddress;
        const pending = confirmations.create(say.mailSummary(to, subject, body).slice(0, 1500), async () => {
          const transport = nodemailer.createTransport({ host: mail.host.replace(/^imap\./, 'smtp.'), port: mail.smtpPort, ...(mail.smtpPort === 465 ? { secure: true } : { secure: false, requireTLS: true }), auth, tls });
          await transport.sendMail({ from: mail.user, to, subject, text: body });
        }, { phoneOnly: true });
        const sent = await notifyConfirmation(config, pending, fetchFn).catch(() => false);
        if (!sent) { confirmations.pending = null; return { final: say.mailNeedsPhone }; }
        return { final: say.mailPending };
      },
    },
  ];
}
