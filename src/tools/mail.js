import { ImapFlow } from 'imapflow';
import nodemailer from 'nodemailer';
import { simpleParser } from 'mailparser';
import { notifyConfirmation } from '../notify.js';

export function mailTools(config, { fetchFn, confirmations }) {
  const { mail } = config;
  if (!mail.host || !mail.user || !mail.password) return [];
  const auth = { user: mail.user, pass: mail.password };
  const tls = { rejectUnauthorized: !mail.selfSigned }; // Bridge usa un certificado autofirmado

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
          out.push(`De: ${p.from?.text}\nAsunto: ${p.subject}\n${(p.text ?? '').replace(/\s+/g, ' ').slice(0, 400)}`);
        }
        return out.join('\n---\n') || 'No hay correos sin leer.';
      } finally { lock.release(); }
    } finally { await client.logout(); }
  }

  return [
    { name: 'unread_mail', description: 'Lee los últimos correos sin leer', untrusted: true, parameters: { type: 'object', properties: {} }, run: unread },
    {
      name: 'send_mail',
      description: 'Prepara un correo. No se envía hasta que el usuario lo confirme en el móvil.',
      parameters: { type: 'object', properties: { to: { type: 'string' }, subject: { type: 'string' }, body: { type: 'string' } }, required: ['to', 'subject', 'body'] },
      async run({ to, subject, body }) {
        if (!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(to)) return 'Dirección no válida: necesito un único correo completo.';
        const pending = confirmations.create(`Correo a ${to}\n${subject}\n\n${body}`.slice(0, 1500), async () => {
          const transport = nodemailer.createTransport({ host: mail.host, port: mail.smtpPort, secure: false, requireTLS: true, auth, tls });
          await transport.sendMail({ from: mail.user, to, subject, text: body });
        }, { phoneOnly: true });
        const sent = await notifyConfirmation(config, pending, fetchFn).catch(() => false);
        if (!sent) { confirmations.pending = null; return { final: 'No puedo enviar correos sin ntfy y PUBLIC_URL para confirmarlos.' }; }
        return { final: 'He dejado el correo pendiente. Revísalo y confírmalo en el móvil.' };
      },
    },
  ];
}
