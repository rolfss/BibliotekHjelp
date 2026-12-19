import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

test('public/app.js parses cleanly and includes quick guide matching, clear, and print controls', async () => {
  const source = await readFile(new URL('../public/app.js', import.meta.url), 'utf8');
  assert.doesNotThrow(() => new vm.Script(source, { filename: 'public/app.js' }));
  assert.match(source, /function quickGuideMatches/);
  assert.match(source, /Skriv ut veiledning/);
  assert.match(source, /Tøm søkefeltet/);
});
