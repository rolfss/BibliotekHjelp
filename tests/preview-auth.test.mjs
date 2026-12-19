import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { Miniflare } from 'miniflare';
import { previewAuth } from '../scripts/preview-auth.mjs';

test('local mail is opt-in, process-local, and does not trust identity headers', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'bh-preview-auth-'));
  let runtime;
  try {
    const config = previewAuth({ BH_PREVIEW_MAIL: '1', TRUST_SITES_IDENTITY: 'true' }, 3000, directory);
    const normal = previewAuth({}, 3000, directory);
    assert.equal(normal.bindings.AUTH_PEPPER, config.bindings.AUTH_PEPPER);
    assert.equal(normal.fetchMock, undefined);
    assert.equal(config.bindings.TRUST_SITES_IDENTITY, 'false');
    const implementation = await readFile(new URL('../src/auth.js', import.meta.url), 'utf8');
    runtime = new Miniflare({
      ...config, modules: true, d1Databases: ['DB'],
      script: implementation + '\nexport default {fetch:(r,e)=>authRoute(r,e)};',
      compatibilityDate: '2025-05-01'
    });
    const db = await runtime.getD1Database('DB');
    const ddl = await readFile(new URL('../schema/auth.sql', import.meta.url), 'utf8');
    for (const query of ddl.split(';').filter(s => s.trim())) await db.prepare(query).run();
    const email = randomUUID()+'@example.invalid', password = randomUUID();
    const origin = 'http://localhost:3000';
    const call = (action,data) => runtime.dispatchFetch(origin+'/api/auth/'+action, {
      method: 'POST', headers: { Origin: origin, 'content-type':'application/json',
        'oai-authenticated-user-id': 'local', 'oai-authenticated-user-email': email },
      body: JSON.stringify(data)
    });
    const result = await call('register',{email,password});
    assert.equal(result.status,200);
    assert.equal((await result.json()).user, undefined);
    const mailbox = join(directory,'preview-mail');
    const files = await readdir(mailbox);
    assert.equal(files.length,1);
    const file = join(mailbox,files[0]);
    if (process.platform !== 'win32') assert.equal((await stat(file)).mode & 0o077,0);
    const text = await readFile(file,'utf8');
    const url = new URL(text.split('\n').find(line=>line.startsWith(origin)));
    const token = new URLSearchParams(url.hash.slice(1)).get('token');
    const confirmed = await call('verify',{token,password});
    assert.equal(confirmed.status,200);
    assert.equal((await confirmed.json()).user.email,email);
  } finally {
    await runtime?.dispose();
    await rm(directory, { recursive: true, force: true });
  }
});
