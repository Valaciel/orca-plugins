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
  assert.deepEqual(manifest.author, {
    name: 'Valaciel',
    url: 'https://github.com/Valaciel'
  });
  assert.equal(manifest.repository, 'https://github.com/Valaciel/orca-plugins');
  assert.equal(
    manifest.homepage,
    'https://github.com/Valaciel/orca-plugins/tree/main/plugins/md-word-counter'
  );
  assert.equal(manifest.license, 'MIT');
  assert.ok(fs.existsSync(path.join(pluginRoot, 'LICENSE')), 'LICENSE file must exist');

  const mainPath = path.join(pluginRoot, manifest.main);
  assert.ok(fs.existsSync(mainPath), `main entrypoint must exist: ${manifest.main}`);

  assert.ok(Array.isArray(manifest.contributes?.panels));
  assert.equal(manifest.contributes.panels.length, 1);
  const panel = manifest.contributes.panels[0];
  assert.equal(panel.id, 'word-count');
  assert.equal(panel.ui, 'components');
  assert.ok(fs.existsSync(path.join(pluginRoot, panel.entry)), 'panel entry must exist');

  assert.deepEqual(manifest.contributes?.commands, [
    {
      id: 'toggle-sidebar',
      title: 'Word Count: Toggle Right Sidebar',
      action: 'sidebar.right.toggle'
    }
  ]);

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
  assert.equal(item.command, 'toggle-sidebar');
  assert.ok((item.tooltip ?? '').length <= 256);

  assert.deepEqual(manifest.contributes?.events, [{ on: 'workspace.changed' }]);
  assert.deepEqual(manifest.contributes?.hooks, [
    { event: 'editor.save.before', onError: 'pass' }
  ]);
  assert.deepEqual(manifest.capabilities, [
    { kind: 'workspace:read' },
    { kind: 'storage:own' }
  ]);
});

test('worker entrypoint exposes default activate and deactivate functions', async () => {
  const mod = await import('../src/main.mjs');
  assert.equal(typeof mod.default, 'function');
  assert.equal(typeof mod.deactivate, 'function');
});

test('panel entrypoint contains expected declarative UI exports and metric labels', () => {
  const panelSrc = fs.readFileSync(path.join(pluginRoot, 'src/panel.tsx'), 'utf8');
  assert.match(panelSrc, /export default function WordCountPanel/);
  assert.match(panelSrc, /persist:\s*'storage'/);
  for (const label of [
    'Words',
    'Characters (no spaces)',
    'Characters (with spaces)',
    'Paragraphs',
    'Lines'
  ]) {
    assert.ok(panelSrc.includes(label), `panel missing metric label: ${label}`);
  }
});

test('orca-catalog.json references valaciel.md-word-counter cleanly', () => {
  const catalogPath = path.resolve(pluginRoot, '../..', 'orca-catalog.json');
  const catalog = JSON.parse(fs.readFileSync(catalogPath, 'utf8'));
  assert.equal(catalog.catalogVersion, 2);
  assert.equal(catalog.owner, 'Valaciel');
  assert.ok(Array.isArray(catalog.plugins));
  const entry = catalog.plugins.find((p) => p.id === 'valaciel.md-word-counter');
  assert.ok(entry, 'catalog must include valaciel.md-word-counter');
  assert.deepEqual(entry.source, {
    kind: 'git',
    url: 'https://github.com/Valaciel/orca-plugins.git',
    ref: 'main',
    path: 'plugins/md-word-counter'
  });
});
