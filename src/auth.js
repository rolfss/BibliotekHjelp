// Email/password identity for a public Site. All permissions and sessions live in D1.
const encoder = new TextEncoder();
const SESSION = '__Host-bh_session';
const SESSION_LIFE = 8 * 3600;
const KDF_COST = 100000;
const TOO_MANY = 'Du har forsøkt flere ganger. Vent litt før du prøver igjen.';
const INVALID_LINK = 'Lenken er brukt eller utløpt. Be om en ny lenke.';
const EMAIL_MESSAGE = 'Hvis adressen kan brukes, får du en e-post med neste steg.';

const now = () => Math.floor(Date.now() / 1000);
const hex = bytes => Array.from(new Uint8Array(bytes), value => value.toString(16).padStart(2, '0')).join('');
const fromHex = value => Uint8Array.from(value.match(/../g), part => parseInt(part, 16));
const random = length => hex(crypto.getRandomValues(new Uint8Array(length)));
const digest = async value => hex(await crypto.subtle.digest('SHA-256', encoder.encode(value)));
const sql = (env, query, ...args) => env.DB.prepare(query).bind(...args);

function json(data, status = 200, headers = {}) {
  return Response.json(data, {
    status,
    headers: { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', ...headers }
  });
}
function reject(status, message) { throw json({ error: message }, status); }
function emailAddress(value) {
  const email = typeof value === 'string' ? value.trim().toLowerCase() : '';
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(email)) reject(400, 'Skriv inn en gyldig e-postadresse.');
  return email;
}
function passwordInput(value) {
  if (typeof value !== 'string' || value.length > 256 || !value) reject(400, 'Skriv inn passordet ditt.');
  return value;
}
function newPassword(value, env) {
  passwordInput(value);
  if (Array.from(value).length < 12) reject(400, 'Velg et passord med minst 12 tegn.');
  if (value === env.BOOTSTRAP_PASSWORD) reject(400, 'Velg et annet passord enn oppstartspassordet.');
  return value;
}
function librarySlug(value) {
  if (typeof value !== 'string' || !/^[a-z0-9][a-z0-9-]{0,63}$/.test(value)) reject(400, 'Velg bibliotek.');
  return value;
}
function platformEmail(request, env) {
  if (env.TRUST_SITES_IDENTITY !== 'true' || !request.headers.get('oai-authenticated-user-id')) return null;
  const value = request.headers.get('oai-authenticated-user-email');
  if (!value) return null;
  try { return emailAddress(value); } catch { return null; }
}
function mailOrigin(env) { return env.AUTH_PUBLIC_ORIGIN || env.PUBLIC_ORIGIN || ''; }
function mailEnabled(env) {
  return Boolean(env.RESEND_API_KEY && env.MAIL_FROM && /^https:\/\/[a-z0-9.-]+(?::\d+)?\/?$/i.test(mailOrigin(env)));
}
function setupLibraries(env) {
  return [...new Set(String(env.BOOTSTRAP_LIBRARIES || '').split(',').map(s => s.trim()).filter(Boolean).map(librarySlug))];
}
function setupEnabled(env) {
  return Boolean(env.BOOTSTRAP_EMAIL && env.BOOTSTRAP_PASSWORD && env.AUTH_PEPPER?.length >= 32 && setupLibraries(env).length);
}

export function assertSameOrigin(request) {
  if (['GET','HEAD','OPTIONS'].includes(request.method)) return;
  if (request.headers.get('Origin') !== new URL(request.url).origin ||
      request.headers.get('Sec-Fetch-Site') === 'cross-site') {
    reject(403, 'Åpne BibliotekHjelp i en egen fane og prøv igjen.');
  }
}

export async function rateLimit(request, env, bucket, max, periodSeconds, subject) {
  const time = now();
  const day = Math.floor(time / 86400);
  const start = Math.floor(time / periodSeconds) * periodSeconds;
  let row = await sql(env, 'SELECT salt FROM auth_rate_salts WHERE day=?', day).first();
  if (!row) {
    await env.DB.batch([
      sql(env, 'DELETE FROM auth_rate_salts WHERE day < ?', day - 1),
      sql(env, 'DELETE FROM auth_limits WHERE expires <= ?', time),
      sql(env, 'DELETE FROM auth_sessions WHERE expires <= ?', time),
      sql(env, 'DELETE FROM auth_challenges WHERE expires <= ?', time),
      sql(env, 'INSERT OR IGNORE INTO auth_rate_salts(day,salt) VALUES (?,?)', day, random(32))
    ]);
    row = await sql(env, 'SELECT salt FROM auth_rate_salts WHERE day=?', day).first();
  }
  const address = subject ?? request.headers.get('CF-Connecting-IP') ?? 'shared';
  const key = await digest(JSON.stringify([row.salt, bucket, start, address]));
  const count = await sql(env, `INSERT INTO auth_limits(bucket_key,hits,expires) VALUES (?,1,?)
    ON CONFLICT(bucket_key) DO UPDATE SET hits=hits+1 WHERE hits<=? RETURNING hits`,
    key, start + periodSeconds, max).first();
  if (!count || count.hits > max) throw json({ error: TOO_MANY }, 429, { 'Retry-After': String(start + periodSeconds - time) });
}

async function body(request) {
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type') || '')) reject(415, 'Send skjemaet fra BibliotekHjelp.');
  if (Number(request.headers.get('content-length')) > 8192 || !request.body) reject(400, 'Skjemaet er ugyldig.');
  const reader = request.body.getReader(), chunks = [];
  let length = 0;
  while (true) {
    const part = await reader.read();
    if (part.done) break;
    length += part.value.length;
    if (length > 8192) { await reader.cancel(); reject(413, 'Skjemaet er for stort.'); }
    chunks.push(part.value);
  }
  try {
    const value = JSON.parse(await new Blob(chunks).text());
    if (value && typeof value === 'object' && !Array.isArray(value)) return value;
  } catch {}
  reject(400, 'Skjemaet er ugyldig.');
}
async function passwordHash(value, env, salt = random(16)) {
  if (!env.AUTH_PEPPER || env.AUTH_PEPPER.length < 32) reject(503, 'Innlogging er ikke ferdig konfigurert.');
  // The separate server-held key protects hashes if the database alone is exposed.
  const key = await crypto.subtle.importKey('raw', encoder.encode(env.AUTH_PEPPER), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const secret = await crypto.subtle.sign('HMAC', key, encoder.encode(value));
  const material = await crypto.subtle.importKey('raw', secret, 'PBKDF2', false, ['deriveBits']);
  const derived = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-512', salt: fromHex(salt), iterations: KDF_COST }, material, 256);
  return ['p1', salt, hex(derived)].join('$');
}
function equal(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let different = 0;
  for (let i = 0; i < a.length; ++i) different |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return different === 0;
}
async function matches(value, stored, env) {
  const salt = stored?.split('$')[1] || '00000000000000000000000000000000';
  return equal(await passwordHash(value, env, salt), stored);
}
async function sessionKey(request) {
  const pair = (request.headers.get('cookie') || '').split(';').map(v => v.trim()).find(v => v.startsWith(SESSION + '='));
  const raw = pair?.slice(SESSION.length + 1);
  return raw && /^[a-f0-9]{64}$/.test(raw) ? await digest(raw) : null;
}
async function sessionAccount(request, env) {
  const hash = await sessionKey(request);
  if (!hash) return null;
  return sql(env, `SELECT a.* FROM auth_sessions s JOIN auth_accounts a ON a.id=s.account_id
    AND a.credential_version=s.credential_version WHERE s.token_hash=? AND s.expires>?`, hash, now()).first();
}
async function displayUser(account, env) {
  const rows = await sql(env, 'SELECT library FROM auth_memberships WHERE account_id=? ORDER BY library', account.id).all();
  const owner = await sql(env, 'SELECT 1 AS yes FROM auth_bootstrap WHERE account_id=?', account.id).first();
  return { id: account.id, email: account.email, mustChange: Boolean(account.must_change), owner: Boolean(owner), libraries: rows.results.map(row => row.library) };
}
function cookie(token, lifetime) {
  return SESSION + '=' + token + '; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=' + lifetime;
}
async function loggedIn(account, env) {
  const token = random(32);
  const added = await sql(env, `INSERT INTO auth_sessions(token_hash,account_id,credential_version,expires)
    SELECT ?,id,credential_version,? FROM auth_accounts WHERE id=? AND credential_version=?`,
    await digest(token), now() + SESSION_LIFE, account.id, account.credential_version).run();
  if (!added.meta.changes) reject(409, 'Passordet ble endret. Logg inn på nytt.');
  return json({ ok: true, user: await displayUser(account, env) }, 200, { 'Set-Cookie': cookie(token, SESSION_LIFE) });
}
async function activeUser(request, env) {
  assertSameOrigin(request);
  const account = await sessionAccount(request, env);
  if (!account) reject(401, 'Logg inn for å fortsette.');
  if (account.must_change) reject(403, 'Bytt oppstartspassord før du fortsetter.');
  return displayUser(account, env);
}
export async function requireAdmin(request, env, library) {
  const user = await activeUser(request, env);
  if (!user.libraries.includes(librarySlug(library))) reject(403, 'Du har ikke tilgang til dette biblioteket.');
  return user;
}
export async function requireOwner(request, env) {
  const user = await activeUser(request, env);
  if (!user.owner) reject(403, 'Bare plattformansvarlig kan opprette et nytt bibliotek.');
  return user;
}
const accountByEmail = (env, email) => sql(env, 'SELECT * FROM auth_accounts WHERE email=?', email).first();
const getBootstrap = env => sql(env, 'SELECT account_id FROM auth_bootstrap WHERE singleton=1').first();
function needMail(env) {
  if (!mailEnabled(env)) reject(503, env.TRUST_SITES_IDENTITY === 'true' ?
    'Bekreft e-postadressen ved å logge inn med ChatGPT først. Bruk deretter samme adresse her.' :
    'E-posttjenesten er ikke satt opp. Kontakt den som drifter BibliotekHjelp.');
}
async function sendChallenge(env, purpose, email, registrationHash, version) {
  needMail(env);
  const token = random(32), hash = await digest(token);
  const url = new URL('/admin', mailOrigin(env));
  url.searchParams.set('flow', purpose);
  url.hash = new URLSearchParams({ token, email }).toString();
  await sql(env, `INSERT INTO auth_challenges(token_hash,purpose,email,registration_hash,credential_version,expires)
    VALUES (?,?,?,?,?,?)`, hash, purpose, email, registrationHash ?? null, version ?? null, now() + 1800).run();
  const titles = { verify: 'Bekreft e-postadressen din', reset: 'Velg nytt passord', bootstrap: 'Aktiver første administrator' };
  try {
    const result = await fetch('https://api.resend.com/emails', {
      method: 'POST', headers: { Authorization: 'Bearer ' + env.RESEND_API_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: env.MAIL_FROM, to: [email], subject: titles[purpose] + ' – BibliotekHjelp',
        text: titles[purpose] + ' i BibliotekHjelp. Åpne lenken innen 30 minutter:\n\n' + url.href + '\n\nHvis du ikke ba om dette, kan du se bort fra meldingen.' }),
      redirect: 'manual', signal: AbortSignal.timeout(8000)
    });
    if (!result.ok) throw new Error('delivery');
  } catch {
    await sql(env, 'DELETE FROM auth_challenges WHERE token_hash=?', hash).run();
    reject(503, 'E-posten kunne ikke sendes. Prøv igjen senere.');
  }
}
async function challenge(env, purpose, token) {
  if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) reject(400, INVALID_LINK);
  const row = await sql(env, 'SELECT * FROM auth_challenges WHERE token_hash=? AND purpose=? AND expires>?', await digest(token), purpose, now()).first();
  if (!row) reject(400, INVALID_LINK);
  return row;
}
async function register(request, env, input) {
  const email = emailAddress(input.email), password = newPassword(input.password, env);
  const verified = platformEmail(request, env) === email;
  if (!verified) needMail(env);
  await rateLimit(request, env, 'registration-email', 4, 1800, email);
  const hash = await passwordHash(password, env);
  if (verified) {
    const result = await sql(env, 'INSERT OR IGNORE INTO auth_accounts(id,email,password_hash) VALUES (?,?,?)', crypto.randomUUID(), email, hash).run();
    if (!result.meta.changes) reject(409, 'Denne adressen er allerede registrert. Logg inn eller velg glemt passord.');
    return loggedIn(await accountByEmail(env, email), env);
  }
  if (!await accountByEmail(env, email)) await sendChallenge(env, 'verify', email, hash);
  return json({ ok: true, message: EMAIL_MESSAGE });
}
async function verify(env, input) {
  const token = await challenge(env, 'verify', input.token);
  if (!await matches(passwordInput(input.password), token.registration_hash, env)) reject(400, 'Skriv inn samme passord som ved registrering.');
  const [created] = await env.DB.batch([
    sql(env, `INSERT OR IGNORE INTO auth_accounts(id,email,password_hash)
      SELECT ?,email,registration_hash FROM auth_challenges WHERE token_hash=? AND purpose='verify' AND expires>?`, crypto.randomUUID(), token.token_hash, now()),
    sql(env, 'DELETE FROM auth_challenges WHERE token_hash=?', token.token_hash)
  ]);
  if (!created.meta.changes) reject(409, 'Adressen er allerede registrert eller lenken er brukt. Prøv å logge inn.');
  return loggedIn(await accountByEmail(env, token.email), env);
}
async function login(request, env, input) {
  const email = emailAddress(input.email), password = passwordInput(input.password);
  await rateLimit(request, env, 'login-email', 15, 900, email);
  const account = await accountByEmail(env, email);
  if (!await matches(password, account?.password_hash, env)) reject(401, 'E-postadressen eller passordet er feil.');
  return loggedIn(account, env);
}
async function forgot(request, env, input) {
  const email = emailAddress(input.email);
  if (platformEmail(request, env) === email) return json({ ok: true, platformVerified: true, message: 'Du kan velge et nytt passord.' });
  needMail(env);
  await rateLimit(request, env, 'recovery-email', 4, 1800, email);
  const account = await accountByEmail(env, email);
  if (account) await sendChallenge(env, 'reset', email, null, account.credential_version);
  return json({ ok: true, message: EMAIL_MESSAGE });
}
async function replacePassword(env, account, password, token) {
  if (await matches(password, account.password_hash, env)) reject(400, 'Velg et nytt passord som er forskjellig fra det gamle.');
  const hash = await passwordHash(password, env);
  const clauses = token ? ' AND EXISTS (SELECT 1 FROM auth_challenges WHERE token_hash=? AND expires>?)' : '';
  const params = token ? [token.token_hash, now()] : [];
  const [update] = await env.DB.batch([
    sql(env, 'UPDATE auth_accounts SET password_hash=?,must_change=0,credential_version=credential_version+1 WHERE id=? AND credential_version=?' + clauses,
      hash, account.id, account.credential_version, ...params),
    sql(env, 'DELETE FROM auth_sessions WHERE account_id=? AND credential_version < (SELECT credential_version FROM auth_accounts WHERE id=?)', account.id, account.id),
    sql(env, "DELETE FROM auth_challenges WHERE email=? AND purpose='reset' AND credential_version < (SELECT credential_version FROM auth_accounts WHERE id=?)", account.email, account.id)
  ]);
  if (!update.meta.changes) reject(409, 'Passordet er allerede endret eller lenken er brukt.');
  return json({ ok: true, message: 'Passordet er endret. Logg inn med det nye passordet.' }, 200, { 'Set-Cookie': cookie('', 0) });
}
async function reset(request, env, input) {
  const password = newPassword(input.password, env);
  const token = input.token ? await challenge(env, 'reset', input.token) : null;
  const email = token?.email || emailAddress(input.email);
  if (!token && platformEmail(request, env) !== email) reject(403, 'Bekreft e-postadressen før du velger nytt passord.');
  const account = await accountByEmail(env, email);
  if (!account || (token && token.credential_version !== account.credential_version)) reject(400, INVALID_LINK);
  return replacePassword(env, account, password, token);
}
async function bootstrap(request, env, input) {
  if (!setupEnabled(env) || await getBootstrap(env)) reject(403, 'Engangsoppsettet er lukket.');
  const email = emailAddress(input.email), pw = passwordInput(input.password);
  if (email !== emailAddress(env.BOOTSTRAP_EMAIL) || !equal(await digest(pw), await digest(env.BOOTSTRAP_PASSWORD))) {
    reject(403, 'E-postadressen eller oppstartspassordet er feil.');
  }
  const token = input.token ? await challenge(env, 'bootstrap', input.token) : null;
  if (token && email !== token.email) reject(403, INVALID_LINK);
  if (platformEmail(request, env) !== email && !token) {
    await rateLimit(request, env, 'setup-email', 4, 1800, email);
    await sendChallenge(env, 'bootstrap', email);
    return json({ ok: true, message: EMAIL_MESSAGE });
  }
  const hash = await passwordHash(pw, env);
  // The singleton write is intentionally strict. D1 rolls back this entire batch if a second activation races it.
  const statements = [
    sql(env, `INSERT INTO auth_accounts(id,email,password_hash,must_change) VALUES (?,?,?,1)
      ON CONFLICT(email) DO UPDATE SET password_hash=excluded.password_hash,must_change=1,credential_version=credential_version+1`, crypto.randomUUID(), email, hash),
    sql(env, 'INSERT INTO auth_bootstrap(singleton,account_id) VALUES (1,(SELECT id FROM auth_accounts WHERE email=?))', email),
    ...setupLibraries(env).map(lib => sql(env, 'INSERT OR IGNORE INTO auth_memberships(account_id,library) SELECT id,? FROM auth_accounts WHERE email=?', lib, email)),
    sql(env, 'DELETE FROM auth_sessions WHERE account_id=(SELECT id FROM auth_accounts WHERE email=?)', email),
    sql(env, 'DELETE FROM auth_challenges WHERE email=?', email)
  ];
  try { await env.DB.batch(statements); }
  catch (error) {
    if (await getBootstrap(env)) reject(409, 'Engangsoppsettet er allerede fullført.');
    throw error;
  }
  return loggedIn(await accountByEmail(env, email), env);
}
async function change(request, env, input) {
  const account = await sessionAccount(request, env);
  if (!account) reject(401, 'Logg inn for å endre passord.');
  if (!await matches(passwordInput(input.currentPassword), account.password_hash, env)) reject(403, 'Nåværende passord er feil.');
  return replacePassword(env, account, newPassword(input.password, env));
}
async function membership(request, env, action, input) {
  const lib = librarySlug(input.library);
  const admin = await requireAdmin(request, env, lib);
  const account = await accountByEmail(env, emailAddress(input.email));
  if (!account) reject(404, 'Be personen registrere og bekrefte e-postadressen først.');
  if (action === 'grant') {
    await sql(env, 'INSERT OR IGNORE INTO auth_memberships(account_id,library) VALUES (?,?)', account.id, lib).run();
  } else {
    if (admin.id === account.id) reject(400, 'En annen administrator må fjerne din tilgang.');
    const owner = await getBootstrap(env);
    if (owner?.account_id === account.id) reject(403, 'Plattformansvarligens tilgang er beskyttet.');
    await sql(env, 'DELETE FROM auth_memberships WHERE account_id=? AND library=? AND (SELECT COUNT(*) FROM auth_memberships WHERE library=?)>1', account.id, lib, lib).run();
  }
  return json({ ok: true, message: action === 'grant' ? 'Tilgangen er gitt.' : 'Tilgangen er fjernet.' });
}

export async function authRoute(request, env, path = new URL(request.url).pathname) {
  try {
    const action = path.replace(/^\/api\/auth\/?/, '').replace(/\/$/, '');
    if (request.method === 'GET' && action === 'me') {
      const account = await sessionAccount(request, env);
      return json({ user: account ? await displayUser(account, env) : null, platformEmail: platformEmail(request, env),
        platformEnabled: env.TRUST_SITES_IDENTITY === 'true', mailEnabled: mailEnabled(env), bootstrapAvailable: setupEnabled(env) && !await getBootstrap(env) });
    }
    if (request.method === 'GET' && action === 'members') {
      const lib = librarySlug(new URL(request.url).searchParams.get('library'));
      await requireAdmin(request, env, lib);
      const entries = await sql(env, 'SELECT a.email FROM auth_memberships m JOIN auth_accounts a ON a.id=m.account_id WHERE library=? ORDER BY email', lib).all();
      return json({ members: entries.results });
    }
    const actions = ['register','verify','login','forgot','reset','change','logout','bootstrap','grant','revoke'];
    if (!actions.includes(action)) reject(404, 'Fant ikke handlingen.');
    if (request.method !== 'POST') reject(405, 'Bruk skjemaet for å fortsette.');
    assertSameOrigin(request);
    const input = await body(request);
    await rateLimit(request, env, 'auth-' + action, action === 'login' ? 25 : 18, 900);
    switch (action) {
      case 'register': return await register(request, env, input);
      case 'verify': return await verify(env, input);
      case 'login': return await login(request, env, input);
      case 'forgot': return await forgot(request, env, input);
      case 'reset': return await reset(request, env, input);
      case 'change': return await change(request, env, input);
      case 'bootstrap': return await bootstrap(request, env, input);
      case 'grant': case 'revoke': return await membership(request, env, action, input);
      case 'logout': {
        const token = await sessionKey(request);
        if (token) await sql(env, 'DELETE FROM auth_sessions WHERE token_hash=?', token).run();
        return json({ ok: true }, 200, { 'Set-Cookie': cookie('', 0) });
      }
    }
  } catch (error) {
    if (error instanceof Response) return error;
    throw error;
  }
}
