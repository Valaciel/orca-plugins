import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_SETTINGS } from '../src/settings.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const pluginRoot = path.resolve(__dirname, '..');
const manifestPath = path.join(pluginRoot, 'orca-plugin.json');

test('orca-plugin.json conforms to Orca manifest v2 rules for doc-stats', () => {
  const raw = fs.readFileSync(manifestPath, 'utf8');
  const manifest = JSON.parse(raw);

  assert.equal(manifest.manifestVersion, 2);
  assert.equal(manifest.execution, 'trusted-worker');
  assert.equal(manifest.pluginApi, 1);
  assert.equal(manifest.id, 'doc-stats');
  assert.equal(manifest.name, 'Document & Code Stats');
  assert.equal(manifest.publisher, undefined, 'deprecated publisher field must be omitted');
  assert.match(manifest.engines?.orca ?? '', /^>=\d+\.\d+\.\d+$/);
  assert.deepEqual(manifest.author, {
    name: 'Valaciel',
    url: 'https://github.com/Valaciel'
  });
  assert.equal(manifest.repository, 'https://github.com/Valaciel/orca-plugins');
  assert.equal(
    manifest.homepage,
    'https://github.com/Valaciel/orca-plugins/tree/main/plugins/doc-stats'
  );
  assert.equal(manifest.license, 'MIT');
  assert.ok(fs.existsSync(path.join(pluginRoot, 'LICENSE')), 'LICENSE file must exist');
  assert.ok(manifest.cover && typeof manifest.cover.path === 'string', 'cover must be defined');
  assert.ok(fs.existsSync(path.join(pluginRoot, manifest.cover.path)), 'cover image must exist');
  assert.ok(Array.isArray(manifest.screenshots) && manifest.screenshots.length >= 1);
  for (const s of manifest.screenshots) {
    assert.ok(
      fs.existsSync(path.join(pluginRoot, s.path)),
      `screenshot image must exist: ${s.path}`
    );
  }

  const mainPath = path.join(pluginRoot, manifest.main);
  assert.ok(fs.existsSync(mainPath), `main entrypoint must exist: ${manifest.main}`);

  assert.ok(Array.isArray(manifest.contributes?.panels));
  assert.equal(manifest.contributes.panels.length, 1);
  const panel = manifest.contributes.panels[0];
  assert.equal(panel.id, 'doc-stats');
  assert.equal(panel.title, 'Document & Code Stats');
  assert.equal(panel.ui, 'components');
  assert.ok(fs.existsSync(path.join(pluginRoot, panel.entry)), 'panel entry must exist');

  assert.deepEqual(manifest.contributes?.commands, [
    {
      id: 'toggle-sidebar',
      title: 'Document & Code Stats: Toggle Right Sidebar',
      action: 'sidebar.right.toggle'
    },
    {
      id: 'reset-settings',
      title: 'Document & Code Stats: Reset Settings to Defaults'
    }
  ]);

  assert.ok(Array.isArray(manifest.contributes?.statusBarItems));
  assert.equal(manifest.contributes.statusBarItems.length, 1);
  const item = manifest.contributes.statusBarItems[0];

  const allowedKeys = new Set(['id', 'text', 'icon', 'tone', 'tooltip', 'command']);
  for (const key of Object.keys(item)) {
    assert.ok(allowedKeys.has(key), `disallowed statusBarItems key: ${key}`);
  }
  assert.equal(item.id, 'doc-stats');
  assert.equal(item.text, undefined, 'omit static text to avoid startup flash');
  assert.equal(item.icon, undefined, 'omit static icon to avoid startup flash');
  assert.equal(item.command, 'toggle-sidebar');
  assert.ok((item.tooltip ?? '').length <= 256);

  const settings = manifest.contributes?.settings;
  assert.ok(Array.isArray(settings) && settings.length > 0 && settings.length <= 64);
  const seenKeys = new Set();
  for (const entry of settings) {
    assert.match(entry.key ?? '', /^[A-Za-z][A-Za-z0-9_.-]{0,63}$/);
    assert.ok(!seenKeys.has(entry.key), `duplicate setting key: ${entry.key}`);
    seenKeys.add(entry.key);
    assert.ok(typeof entry.title === 'string' && entry.title.length >= 1 && entry.title.length <= 120);
    assert.ok(['string', 'number', 'integer', 'boolean'].includes(entry.type));
    assert.ok(entry.key in DEFAULT_SETTINGS, `setting key missing from DEFAULT_SETTINGS: ${entry.key}`);
    assert.equal(entry.default, DEFAULT_SETTINGS[entry.key]);
    if (entry.enum) {
      assert.ok(Array.isArray(entry.enum) && entry.enum.length >= 1 && entry.enum.length <= 64);
      assert.ok(entry.enum.includes(entry.default));
      if (entry.enumLabels) {
        assert.equal(entry.enumLabels.length, entry.enum.length);
      }
    }
  }
  assert.equal(seenKeys.size, Object.keys(DEFAULT_SETTINGS).length);

  assert.deepEqual(manifest.contributes?.events, [{ on: 'workspace.changed' }]);
  assert.deepEqual(manifest.contributes?.hooks, [
    { event: 'editor.save.before', onError: 'pass' }
  ]);
  assert.deepEqual(manifest.capabilities, [
    { kind: 'workspace:read' },
    { kind: 'storage:own' },
    { kind: 'settings:own' }
  ]);
});

test('worker entrypoint exposes default activate and deactivate functions', async () => {
  const mod = await import('../src/main.mjs');
  assert.equal(typeof mod.default, 'function');
  assert.equal(typeof mod.deactivate, 'function');
});

test('panel entrypoint organizes sections, bottom stale notice, and safe filename handling', () => {
  const panelSrc = fs.readFileSync(path.join(pluginRoot, 'src/panel.tsx'), 'utf8');
  assert.match(panelSrc, /export default function DocumentStatsPanel/);
  assert.match(panelSrc, /persist:\s*'storage'/);
  assert.match(panelSrc, /compactFileName/);
  assert.match(panelSrc, /StaleNotice/);
  assert.match(panelSrc, /<Grid columns=\{2\} gap="sm">/);
  assert.match(panelSrc, /<Box direction="row" align="stretch" wrap=\{true\} gap="sm">/);
  assert.match(panelSrc, /minWidth=\{240\}/);
  assert.match(panelSrc, /<Row justify="between" align="center" gap="sm" wrap>/);
  assert.doesNotMatch(panelSrc, /<Text muted size="sm" truncate>/);
  assert.doesNotMatch(panelSrc, /Switch|Select|Tabs/);

  // StaleNotice must render after the RelativeTime footer to avoid Active <-> Inactive DOM shift.
  const relTimeIdx = panelSrc.indexOf('<RelativeTime');
  const staleUsageIdx = panelSrc.indexOf('<StaleNotice snapshot={snapshot} />');
  assert.ok(relTimeIdx !== -1 && staleUsageIdx > relTimeIdx);

  for (const sectionTitle of ['Universal', 'Prose & Reading', 'Code Breakdown', 'Config Structure']) {
    assert.ok(panelSrc.includes(sectionTitle), `panel missing section: ${sectionTitle}`);
  }
  for (const label of [
    'Lines',
    'Chars (spaces)',
    'Chars (no spaces)',
    'Est. Tokens',
    'File Size',
    'Longest Line',
    'Avg. Line Length',
    'Line Endings',
    'Indentation',
    'Words',
    'Paragraphs',
    'Reading Time',
    'Sentences',
    'Avg. Words / Sent.',
    'Speaking Time',
    'Tasks',
    'Links',
    'Images',
    'Code Lines',
    'Comment Lines',
    'Blank Lines',
    'Functions / Classes',
    'Comment Ratio',
    'TODO / FIXME',
    'Imports',
    'Keys',
    'Top-level Keys',
    'Max Depth'
  ]) {
    assert.ok(panelSrc.includes(label), `panel missing metric label: ${label}`);
  }
});

test('orca-catalog.json references valaciel.doc-stats cleanly', () => {
  const catalogPath = path.resolve(pluginRoot, '../..', 'orca-catalog.json');
  const catalog = JSON.parse(fs.readFileSync(catalogPath, 'utf8'));
  assert.equal(catalog.catalogVersion, 2);
  assert.equal(catalog.owner, 'Valaciel');
  assert.ok(Array.isArray(catalog.plugins));
  const entry = catalog.plugins.find((p) => p.id === 'valaciel.doc-stats');
  assert.ok(entry, 'catalog must include valaciel.doc-stats');
  assert.deepEqual(entry.source, {
    kind: 'git',
    url: 'https://github.com/Valaciel/orca-plugins.git',
    ref: 'main',
    path: 'plugins/doc-stats'
  });
});
