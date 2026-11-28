// Node-only preview configuration. This file is never part of the hosted Worker.
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createFetchMock } from 'miniflare';

export function previewAuth(env, port, directory = '.wrangler') {
  const secrets = join(directory, 'preview-auth');
  mkdirSync(secrets, { recursive: true, mode: 0o700 });
  let pepper = env.AUTH_PEPPER;
  if (!pepper) {
    const file = join(secrets, 'pepper');
    try { writeFileSync(file, randomBytes(32).toString('hex'), { flag: 'wx', mode: 0o600 }); }
    catch (error) { if (error.code !== 'EEXIST') throw error; }
    pepper = readFileSync(file, 'utf8').trim();
  }
  const bindings = { AUTH_PEPPER: pepper, TRUST_SITES_IDENTITY: 'false' };
  for (const key of ['BOOTSTRAP_EMAIL','BOOTSTRAP_PASSWORD','BOOTSTRAP_LIBRARIES','PUBLIC_ORIGIN','AUTH_PUBLIC_ORIGIN','MAIL_FROM','RESEND_API_KEY','OPENAI_API_KEY','OPENAI_MODEL']) {
    if (env[key]) bindings[key] = env[key];
  }
  if (env.BH_PREVIEW_MAIL !== '1') return { bindings };

  // These messages stay in a private local folder. Even if real Resend credentials
  // are exported, the mock intercepts every request to its email endpoint.
  const mailbox = join(directory, 'preview-mail');
  mkdirSync(mailbox, { recursive: true, mode: 0o700 });
  const local = new URL(env.BH_PREVIEW_ORIGIN || 'http://localhost:' + port);
  if (!['http:', 'https:'].includes(local.protocol) || !['localhost', '127.0.0.1', '[::1]'].includes(local.hostname)) {
    throw new Error('Lokal testpost krever en adresse på localhost eller 127.0.0.1.');
  }
  const mailOrigin = 'https://mail-preview.invalid';
  Object.assign(bindings, {
    RESEND_API_KEY: randomBytes(32).toString('hex'),
    MAIL_FROM: 'bibliotekhjelp@example.invalid', AUTH_PUBLIC_ORIGIN: mailOrigin
  });
  const transport = createFetchMock();
  transport.enableNetConnect();
  transport.get('https://api.resend.com').intercept({ path: '/emails', method: 'POST' })
    .reply(202, async request => {
      const mail = await new Response(request.body).json();
      const id = randomUUID();
      const message = mail.subject + '\n\n' + mail.text.replaceAll(mailOrigin + '/', local.origin + '/');
      writeFileSync(join(mailbox, Date.now() + '-' + id + '.txt'), message, { mode: 0o600, flag: 'wx' });
      return { id };
    }).persist();
  return { bindings, fetchMock: transport };
}
