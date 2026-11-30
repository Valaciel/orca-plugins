import test from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import { createStatusBarScheduler } from '../src/scheduler.mjs';
import activate, { deactivate } from '../src/main.mjs';

test('coalesces rapid updates within debounce window without stuttering', async () => {
  const sent = [];
  const scheduler = createStatusBarScheduler({
    debounceMs: 40,
    maxWaitMs: 200,
    sendUpdate: async (payload) => {
      sent.push(payload);
    }
  });

  for (let i = 1; i <= 25; i++) {
    scheduler.scheduleUpdate({
      path: 'notes.md',
      languageId: 'markdown',
      text: 'word '.repeat(i)
    });
  }

  // Should not have flushed immediately during burst.
  assert.equal(sent.length, 0);

  await delay(80);

  assert.equal(sent.length, 1);
  assert.equal(sent[0].visible, true);
  assert.equal(sent[0].text, '25 words');

  scheduler.dispose();
});

test('enforces maxWaitMs ceiling during sustained continuous updates', async () => {
  const sent = [];
  const scheduler = createStatusBarScheduler({
    debounceMs: 80,
    maxWaitMs: 60,
    sendUpdate: async (payload) => {
      sent.push(payload);
    }
  });

  // Trigger continuous updates every 20ms for 100ms so debounce keeps resetting,
  // verifying maxWaitMs still guarantees timely updates without starvation.
  for (let i = 1; i <= 5; i++) {
    scheduler.scheduleUpdate({
      path: 'stream.md',
      languageId: 'markdown',
      text: 'token '.repeat(i)
    });
    await delay(25);
  }

  await delay(100);
  assert.ok(sent.length >= 2, `expected >= 2 updates under maxWait ceiling, got ${sent.length}`);
  assert.equal(sent[sent.length - 1].text, '5 words');

  scheduler.dispose();
});

test('prevents out-of-order IPC race conditions when slow updates collide with hideImmediate', async () => {
  const sent = [];
  let releaseFirstCall;
  let callIndex = 0;

  const scheduler = createStatusBarScheduler({
    debounceMs: 10,
    maxWaitMs: 50,
    sendUpdate: async (payload) => {
      const idx = ++callIndex;
      if (idx === 1) {
        await new Promise((resolve) => {
          releaseFirstCall = resolve;
        });
      }
      sent.push(payload);
    }
  });

  scheduler.scheduleUpdate({
    path: 'draft.md',
    languageId: 'markdown',
    text: 'one two three'
  });

  await delay(25);
  assert.equal(typeof releaseFirstCall, 'function', 'first update should be in-flight');

  // While first IPC is still in-flight, user switches to JS file and back to a new MD file.
  scheduler.hideImmediate();
  scheduler.scheduleUpdate({
    path: 'final.md',
    languageId: 'markdown',
    text: 'alpha beta'
  });

  await delay(25);
  // Release stalled first IPC; single-flight queue must serialize final state cleanly after it.
  releaseFirstCall();
  await delay(20);

  assert.equal(sent[sent.length - 1].visible, true);
  assert.equal(sent[sent.length - 1].text, '2 words');

  // Now hide while another update is queued and confirm final state is strictly hidden.
  scheduler.scheduleUpdate({
    path: 'another.md',
    languageId: 'markdown',
    text: 'one two three four'
  });
  scheduler.hideImmediate();

  await delay(25);
  assert.equal(sent[sent.length - 1].visible, false);

  scheduler.dispose();
});

test('deduplicates identical consecutive updates', async () => {
  const sent = [];
  const scheduler = createStatusBarScheduler({
    debounceMs: 0,
    sendUpdate: async (payload) => {
      sent.push(payload);
    }
  });

  scheduler.scheduleUpdate({ path: 'a.md', languageId: 'markdown', text: 'hello world' });
  await delay(10);
  scheduler.scheduleUpdate({ path: 'a.md', languageId: 'markdown', text: 'hello world' });
  await delay(10);

  assert.equal(sent.length, 1);
  scheduler.dispose();
});

test('activate handles workspace events, synchronous save hook, storage sync, and cleanup cleanly', async () => {
  const calls = [];
  const storageValues = new Map();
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
      set: async (key, value) => {
        storageValues.set(key, value);
      }
    },
    events: {
      on: (event, handler) => {
        eventHandlers.set(event, handler);
        if (event === 'workspace.changed') {
          // Simulate Orca's asynchronous initial replay on subscribe.
          queueMicrotask(() => handler({ context: { workspaceId: 'ws-1', branch: 'main', displayName: 'Repo', terminals: [] } }));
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

  const saveHook = hookHandlers.get('editor.save.before');
  assert.equal(typeof saveHook, 'function');

  // Hook must return undefined synchronously so file saves never block.
  const hookResult = saveHook({
    workspaceId: 'ws-1',
    path: '/repo/docs/README.md',
    languageId: 'markdown',
    text: 'First second third\n\nFourth'
  });
  assert.equal(hookResult, undefined);

  // Initial workspace replay happens asynchronously; it must NOT erase the save above.
  await delay(350);
  assert.equal(calls[calls.length - 1].params.visible, true);
  assert.equal(calls[calls.length - 1].params.text, '4 words');
  assert.deepEqual(storageValues.get('mdStats')?.fileName, 'README.md');
  assert.deepEqual(storageValues.get('mdStats')?.stats, {
    words: 4,
    charactersNoSpaces: 22,
    charactersWithSpaces: 26,
    paragraphs: 2,
    lines: 3
  });

  // Terminal change within SAME workspace must keep the count visible.
  const wsHandler = eventHandlers.get('workspace.changed');
  wsHandler({
    context: {
      workspaceId: 'ws-1',
      branch: 'main',
      displayName: 'Repo',
      terminals: [{ id: 'term-1', title: 'bash' }]
    }
  });
  await delay(20);
  assert.equal(calls[calls.length - 1].params.visible, true);

  // Switching to a DIFFERENT workspace must immediately hide the counter and clear panel stats.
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
  assert.equal(storageValues.get('mdStats')?.visible, false);

  // Saving a non-markdown file hides immediately; saving .md shows again.
  saveHook({ workspaceId: 'ws-2', path: 'doc.md', languageId: 'markdown', text: 'One' });
  await delay(350);
  assert.equal(calls[calls.length - 1].params.text, '1 word');
  assert.equal(storageValues.get('mdStats')?.visible, true);

  saveHook({ workspaceId: 'ws-2', path: 'index.ts', languageId: 'typescript', text: 'const x = 1;' });
  await delay(20);
  assert.equal(calls[calls.length - 1].params.visible, false);
  assert.equal(storageValues.get('mdStats')?.visible, false);

  await deactivate();
  assert.equal(eventHandlers.size, 0);
  assert.equal(hookHandlers.size, 0);
});
