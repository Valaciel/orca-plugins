import test from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import { createStatusBarScheduler } from '../src/scheduler.mjs';
import activate, { deactivate, STATS_STORAGE_KEY } from '../src/main.mjs';

test('coalesces rapid updates within debounce window without stuttering', async () => {
  const sent = [];
  const scheduler = createStatusBarScheduler({
    debounceMs: 40,
    maxWaitMs: 200,
    sendUpdate: async (payload, snapshot) => {
      sent.push({ payload, snapshot });
    }
  });

  for (let i = 1; i <= 25; i++) {
    scheduler.scheduleUpdate({
      path: 'notes.md',
      languageId: 'markdown',
      text: 'word '.repeat(i)
    });
  }

  assert.equal(sent.length, 0);
  await delay(80);

  assert.equal(sent.length, 1);
  assert.equal(sent[0].payload.visible, true);
  assert.equal(sent[0].payload.text, '25 words');
  assert.equal(sent[0].snapshot.isCurrentFile, true);
  assert.equal(sent[0].snapshot.stats.prose.words, 25);

  scheduler.dispose();
});

test('enforces maxWaitMs ceiling during sustained continuous updates', async () => {
  const sent = [];
  const scheduler = createStatusBarScheduler({
    debounceMs: 80,
    maxWaitMs: 60,
    sendUpdate: async (payload, snapshot) => {
      sent.push({ payload, snapshot });
    }
  });

  for (let i = 1; i <= 5; i++) {
    scheduler.scheduleUpdate({
      path: 'stream.py',
      languageId: 'python',
      text: 'x = 1\n'.repeat(i)
    });
    await delay(25);
  }

  await delay(100);
  assert.ok(sent.length >= 2, `expected >= 2 updates under maxWait ceiling, got ${sent.length}`);
  assert.equal(sent[sent.length - 1].payload.text, '6 lines');
  assert.equal(sent[sent.length - 1].payload.icon, 'code');

  scheduler.dispose();
});

test('prevents out-of-order IPC race conditions when slow updates collide with hideImmediate', async () => {
  const sent = [];
  let releaseFirstCall;
  let callIndex = 0;

  const scheduler = createStatusBarScheduler({
    debounceMs: 10,
    maxWaitMs: 50,
    sendUpdate: async (payload, snapshot) => {
      const idx = ++callIndex;
      if (idx === 1) {
        await new Promise((resolve) => {
          releaseFirstCall = resolve;
        });
      }
      sent.push({ payload, snapshot });
    }
  });

  scheduler.scheduleUpdate({
    path: 'draft.md',
    languageId: 'markdown',
    text: 'one two three'
  });

  await delay(25);
  assert.equal(typeof releaseFirstCall, 'function', 'first update should be in-flight');

  // While first IPC is in-flight, user saves an unsupported file and then a valid file.
  scheduler.hideImmediate('unsupported-file', 'logo.png');
  scheduler.scheduleUpdate({
    path: 'final.txt',
    languageId: 'plaintext',
    text: 'alpha beta'
  });

  await delay(25);
  releaseFirstCall();
  await delay(20);

  assert.equal(sent[sent.length - 1].payload.visible, true);
  assert.equal(sent[sent.length - 1].payload.text, '2 words');

  // Saving unsupported file later hides status bar while preserving last valid snapshot.
  scheduler.scheduleUpdate({
    path: 'binary.png',
    languageId: undefined,
    text: ''
  });

  await delay(25);
  const last = sent[sent.length - 1];
  assert.equal(last.payload.visible, false);
  assert.equal(last.snapshot.hasData, true);
  assert.equal(last.snapshot.isCurrentFile, false);
  assert.equal(last.snapshot.staleReason, 'unsupported-file');
  assert.equal(last.snapshot.fileName, 'final.txt');
  assert.equal(last.snapshot.lastSavedFileName, 'binary.png');
  assert.equal(last.snapshot.stats.prose.words, 2);

  scheduler.dispose();
});

test('deduplicates identical consecutive updates', async () => {
  const sent = [];
  const scheduler = createStatusBarScheduler({
    debounceMs: 0,
    sendUpdate: async (payload, snapshot) => {
      sent.push({ payload, snapshot });
    }
  });

  scheduler.scheduleUpdate({ path: 'a.md', languageId: 'markdown', text: 'hello world' });
  await delay(10);
  scheduler.scheduleUpdate({ path: 'a.md', languageId: 'markdown', text: 'hello world' });
  await delay(10);

  assert.equal(sent.length, 1);
  scheduler.dispose();
});

test('activate preserves storage on startup, handles prose + code saves, and preserves stale stats', async () => {
  const calls = [];
  const storageValues = new Map([
    [
      STATS_STORAGE_KEY,
      {
        hasData: true,
        isCurrentFile: true,
        staleReason: null,
        lastSavedFileName: 'prev.md',
        fileName: 'prev.md',
        category: 'prose',
        subtype: 'markdown',
        languageLabel: 'Markdown',
        stats: {
          lines: 1,
          charactersWithSpaces: 5,
          charactersNoSpaces: 5,
          estimatedTokens: 2,
          bytes: 5,
          prose: { words: 1, paragraphs: 1, readingTimeMinutes: 1, headings: 0, codeBlocks: 0 },
          code: null
        },
        updatedAt: 1000
      }
    ]
  ]);
  const eventHandlers = new Map();
  const hookHandlers = new Map();

  const mockOrca = {
    log: () => {},
    host: {
      has: (name) => name === 'statusBar.update',
      call: async (name, params) => {
        calls.push({ name, params });
        return { ok: true };
      }
    },
    storage: {
      get: async (key) => storageValues.get(key) ?? null,
      set: async (key, value) => {
        storageValues.set(key, value);
      }
    },
    events: {
      on: (event, handler) => {
        eventHandlers.set(event, handler);
        if (event === 'workspace.changed') {
          queueMicrotask(() =>
            handler({ context: { workspaceId: 'ws-1', branch: 'main', displayName: 'Repo', terminals: [] } })
          );
        }
        return { dispose: () => eventHandlers.delete(event) };
      }
    },
    hooks: {
      on: (hook, handler) => {
        hookHandlers.set(hook, handler);
        return { dispose: () => hookHandlers.delete(hook) };
      }
    }
  };

  await activate(mockOrca);

  // Startup preserves hydrated snapshot while marking it inactive.
  assert.equal(storageValues.get(STATS_STORAGE_KEY)?.hasData, true);
  assert.equal(storageValues.get(STATS_STORAGE_KEY)?.isCurrentFile, false);
  assert.equal(storageValues.get(STATS_STORAGE_KEY)?.fileName, 'prev.md');

  const saveHook = hookHandlers.get('editor.save.before');
  assert.equal(typeof saveHook, 'function');

  // Hook must return undefined synchronously so file saves never block.
  const hookResult = saveHook({
    workspaceId: 'ws-1',
    path: '/repo/docs/README.md',
    languageId: 'markdown',
    text: '# Title\n\nFirst second third'
  });
  assert.equal(hookResult, undefined);

  await delay(350);
  assert.equal(calls[calls.length - 1].params.visible, true);
  assert.equal(calls[calls.length - 1].params.text, '5 words');
  assert.equal(calls[calls.length - 1].params.icon, 'file-text');
  assert.equal(storageValues.get(STATS_STORAGE_KEY)?.isCurrentFile, true);
  assert.equal(storageValues.get(STATS_STORAGE_KEY)?.fileName, 'README.md');

  // Saving a coding file shows line count in status bar and code breakdown in storage.
  saveHook({
    workspaceId: 'ws-1',
    path: '/repo/src/worker.py',
    languageId: 'python',
    text: '# comment\ndef hello():\n    return 1'
  });
  await delay(350);
  assert.equal(calls[calls.length - 1].params.visible, true);
  assert.equal(calls[calls.length - 1].params.text, '3 lines');
  assert.equal(calls[calls.length - 1].params.icon, 'code');
  assert.equal(storageValues.get(STATS_STORAGE_KEY)?.category, 'code');
  assert.equal(storageValues.get(STATS_STORAGE_KEY)?.stats?.code?.definitions, 1);

  // Saving an unsupported binary file hides status bar, but keeps worker.py stats with stale notice.
  saveHook({
    workspaceId: 'ws-1',
    path: '/repo/assets/banner.png',
    languageId: undefined,
    text: ''
  });
  await delay(20);
  assert.equal(calls[calls.length - 1].params.visible, false);
  const afterUnsupported = storageValues.get(STATS_STORAGE_KEY);
  assert.equal(afterUnsupported?.hasData, true);
  assert.equal(afterUnsupported?.isCurrentFile, false);
  assert.equal(afterUnsupported?.staleReason, 'unsupported-file');
  assert.equal(afterUnsupported?.fileName, 'worker.py');
  assert.equal(afterUnsupported?.lastSavedFileName, 'banner.png');

  // Switching workspace hides status bar and updates staleReason while keeping stats intact.
  const wsHandler = eventHandlers.get('workspace.changed');
  wsHandler({
    context: {
      workspaceId: 'ws-2',
      branch: 'feature',
      displayName: 'Other',
      terminals: []
    }
  });
  await delay(20);
  assert.equal(calls[calls.length - 1].params.visible, false);
  assert.equal(storageValues.get(STATS_STORAGE_KEY)?.hasData, true);
  assert.equal(storageValues.get(STATS_STORAGE_KEY)?.isCurrentFile, false);
  assert.equal(storageValues.get(STATS_STORAGE_KEY)?.staleReason, 'workspace');

  await deactivate();
  assert.equal(eventHandlers.size, 0);
  assert.equal(hookHandlers.size, 0);
});
