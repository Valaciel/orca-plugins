import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const pluginRoot = path.resolve(__dirname, '..');
const manifestPath = path.join(pluginRoot, 'orca-plugin.json');

test('orca-plugin.json conforms to Orca manifest v2 rules', () => {
  const raw = fs.readFileSync(manifestPath, 'utf8');
  const manifest = JSON.parse(raw);

  assert.equal(manifest.manifestVersion, 2);
  assert.equal(manifest.execution, 'trusted-worker');
  assert.equal(manifest.pluginApi, 1);
  assert.match(manifest.id, /^[a-z0-9]+(?:-[a-z0-9]+)*$/);
  assert.ok(!manifest.id.startsWith('orca-'), 'id must not use reserved orca- prefix');
  assert.equal(manifest.publisher, undefined, 'deprecated publisher field must be omitted');
  assert.match(manifest.engines?.orca ?? '', /^>=\d+\.\d+\.\d+$/);

  const mainPath = path.join(pluginRoot, manifest.main);
  assert.ok(fs.existsSync(mainPath), `main entrypoint must exist: ${manifest.main}`);

  assert.ok(Array.isArray(manifest.contributes?.statusBarItems));
  assert.equal(manifest.contributes.statusBarItems.length, 1);
  const item = manifest.contributes.statusBarItems[0];

  const allowedKeys = new Set(['id', 'text', 'icon', 'tone', 'tooltip', 'command']);
  for (const key of Object.keys(item)) {
    assert.ok(allowedKeys.has(key), `disallowed statusBarItems key: ${key}`);
  }
  assert.equal(item.id, 'md-words');
  assert.equal(item.text, undefined, 'omit static text to avoid startup flash');
  assert.equal(item.icon, undefined, 'omit static icon to avoid startup flash');
  assert.ok((item.tooltip ?? '').length <= 256);

  assert.deepEqual(manifest.contributes?.events, [{ on: 'workspace.changed' }]);
  assert.deepEqual(manifest.contributes?.hooks, [
    { event: 'editor.save.before', onError: 'pass' }
  ]);
  assert.deepEqual(manifest.capabilities, [{ kind: 'workspace:read' }]);
});

test('worker entrypoint exposes default activate and deactivate functions', async () => {
  const mod = await import('../src/main.mjs');
  assert.equal(typeof mod.default, 'function');
  assert.equal(typeof mod.deactivate, 'function');
});
