// Run against workerd and D1. Every password, email recipient and token is temporary.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { Miniflare } from 'miniflare';

const password = () => randomBytes(24).toString('base64url');
const address = () => randomUUID() + '@example.invalid';
const owner = address(), staff = address();
const initial = password(), selected = password(), staffPass = password();
const origin = 'https://test.invalid';
let runtime, db, options;

before(async () => {
  const source = await readFile(new URL('../src/auth.js', import.meta.url), 'utf8');
  options = {
    modules: true, compatibilityDate: '2025-05-01', d1Databases: ['DB'],
    bindings: { AUTH_PEPPER: password() + password(), TRUST_SITES_IDENTITY: 'true',
      BOOTSTRAP_EMAIL: owner, BOOTSTRAP_LIBRARIES: 'asker,drammen', BOOTSTRAP_PASSWORD: initial },
    script: source + `
      export default { async fetch(request,env) {
        const path = new URL(request.url).pathname;
        if(path.startsWith('/probe/')) {
          try { const u=await requireAdmin(request,env,path.slice(7)); return Response.json({id:u.id}); }
          catch(e) { if(e instanceof Response) return e; throw e; }
        }
        return authRoute(request,env,path);
      } };`
  };
  runtime = new Miniflare(options);
  db = await runtime.getD1Database('DB');
  const ddl = await readFile(new URL('../schema/auth.sql', import.meta.url), 'utf8');
  for (const statement of ddl.split(';').filter(s => s.trim())) await db.prepare(statement).run();
});
after(async () => { await runtime?.dispose(); });

async function request(path, input, { cookie, identity, originHeader = origin } = {}) {
  const headers = new Headers({ 'Content-Type': 'application/json', Origin: originHeader });
  if (cookie) headers.set('Cookie', cookie);
  if (identity) {
    headers.set('oai-authenticated-user-id', 'test-platform-user');
    headers.set('oai-authenticated-user-email', identity);
  }
  const method = input == null ? 'GET' : 'POST';
  return runtime.dispatchFetch(origin + path, { method, headers, body: input == null ? undefined : JSON.stringify(input) });
}
const auth = (name, input, headers) => request('/api/auth/' + name, input, headers);
const getCookie = response => response.headers.get('set-cookie')?.split(';')[0];
async function status(response, expected) {
  assert.equal(response.status, expected, JSON.stringify(await response.clone().json()));
  return response;
}

test('staff identity, one-time activation, access changes, rotation and recovery', async () => {
  const me = await (await auth('me')).json();
  assert.deepEqual([me.user, me.mailEnabled, me.bootstrapAvailable],[null,false,true]);
  await status(await request('/probe/asker'), 401);
  await status(await auth('bootstrap', { email: owner, password: initial }), 503);
  await status(await auth('bootstrap', { email: staff, password: initial }, { identity: staff }), 403);
  const activated = await status(await auth('bootstrap', { email: owner, password: initial }, { identity: owner }), 200);
  const oldSession = getCookie(activated);
  assert.ok(oldSession);
  assert.equal((await activated.json()).user.mustChange, true);
  assert.match(activated.headers.get('set-cookie'), /HttpOnly/);
  assert.match(activated.headers.get('set-cookie'), /Secure/);
  await status(await request('/probe/asker', null, { cookie: oldSession }), 403);
  await status(await auth('bootstrap', { email: owner, password: initial }, { identity: owner }), 403);
  await status(await auth('change', { currentPassword: initial, password: selected }, { cookie: oldSession, originHeader: 'https://other.invalid' }), 403);
  await status(await auth('change', { currentPassword: initial, password: selected }, { cookie: oldSession }), 200);
  assert.equal((await (await auth('me', null, { cookie: oldSession })).json()).user, null);
  await status(await auth('login', { email: owner, password: initial }), 401);
  const ownerSession = getCookie(await status(await auth('login', { email: owner, password: selected }), 200));
  await status(await request('/probe/asker', null, { cookie: ownerSession }), 200);
  await status(await request('/probe/baerum', null, { cookie: ownerSession }), 403);
  await status(await auth('register', { email: staff, password: staffPass }), 503);
  const registered = await status(await auth('register', { email: staff, password: staffPass }, { identity: staff }), 200);
  const staffSession = getCookie(registered);
  assert.deepEqual((await registered.json()).user.libraries, []);
  await status(await request('/probe/asker', null, { cookie: staffSession }), 403);
  await status(await auth('grant', { email: staff, library: 'asker' }, { cookie: ownerSession }), 200);
  await status(await request('/probe/asker', null, { cookie: staffSession }), 200);
  await status(await request('/probe/drammen', null, { cookie: staffSession }), 403);
  await status(await auth('revoke', { email: staff, library: 'asker' }, { cookie: ownerSession }), 200);
  await status(await request('/probe/asker', null, { cookie: staffSession }), 403);
  const next = password();
  await status(await auth('reset', { email: staff, password: next }, { identity: owner }), 403);
  await status(await auth('reset', { email: staff, password: next }, { identity: staff }), 200);
  assert.equal((await (await auth('me', null, { cookie: staffSession })).json()).user, null);
  await status(await auth('login', { email: staff, password: staffPass }), 401);
  const login = await status(await auth('login', { email: staff, password: next }), 200);
  const session = getCookie(login);
  await status(await auth('logout', {}, { cookie: session }), 200);
  assert.equal((await (await auth('me', null, { cookie: session })).json()).user, null);
  const hashes = await db.prepare('SELECT password_hash FROM auth_accounts').all();
  for (const row of hashes.results) assert.match(row.password_hash, /^p1\$[0-9a-f]{32}\$[0-9a-f]{64}$/);
});

test('mailed verification and password recovery require valid single-use links', async () => {
  const messages = [];
  await runtime.setOptions({
    ...options,
    bindings: { ...options.bindings, TRUST_SITES_IDENTITY: 'false', RESEND_API_KEY: password(),
      MAIL_FROM: 'test@example.invalid', AUTH_PUBLIC_ORIGIN: origin },
    outboundService: async request => {
      assert.equal(request.url, 'https://api.resend.com/emails');
      messages.push(await request.json());
      return Response.json({ id: randomUUID() });
    }
  });
  const recipient = address(), chosen = password();
  function tokenFromLast() {
    const send = messages.at(-1);
    assert.deepEqual(send.to, [recipient]);
    const url = new URL(send.text.split('\n').find(s => s.startsWith('https://')));
    assert.equal(url.origin + url.pathname, origin + '/admin');
    assert.equal(url.searchParams.has('token'), false);
    return new URLSearchParams(url.hash.slice(1)).get('token');
  }
  await status(await auth('register', { email: recipient, password: chosen }), 200);
  const verification = tokenFromLast();
  await status(await auth('login', { email: recipient, password: chosen }), 401);
  await status(await auth('verify', { token: verification, password: password() }), 400);
  const confirmed = await status(await auth('verify', { token: verification, password: chosen }), 200);
  assert.deepEqual((await confirmed.json()).user.libraries, []);
  await status(await auth('verify', { token: verification, password: chosen }), 400);
  await status(await auth('forgot', { email: recipient }), 200);
  const resetToken = tokenFromLast(), updated = password();
  await status(await auth('reset', { token: resetToken, password: updated }), 200);
  await status(await auth('reset', { token: resetToken, password: password() }), 400);
  await status(await auth('login', { email: recipient, password: updated }), 200);
});
