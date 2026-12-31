// Dec 31, 2026: polls used the raw DATABASE_URL with its sslmode=require,
// which pg turns into a full certificate check that overrides the ssl
// option. The connection failed and polls fell back to files that a
// redeploy wipes. They now share lib/db's connectionConfig.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { connectionConfig } from '../lib/db.ts';

test('connectionConfig drops sslmode and keeps an encrypted connection', () => {
  const cfg = connectionConfig('postgresql://u:p@db.example.com:25060/defaultdb?sslmode=require');
  assert.ok(!cfg.connectionString.includes('sslmode'));
  assert.deepEqual(cfg.ssl, { rejectUnauthorized: false });
});

test('connectionConfig turns SSL off for localhost', () => {
  const cfg = connectionConfig('postgresql://u:p@localhost:5432/db');
  assert.equal(cfg.ssl, false);
});

test('the polls store builds its pool with connectionConfig', () => {
  const src = readFileSync(new URL('../lib/pollStore.ts', import.meta.url), 'utf8');
  assert.match(src, /import \{ connectionConfig \} from '\.\/db'/);
  assert.match(src, /new mod\.Pool\(connectionConfig\(connectionString\)\)/);
});
