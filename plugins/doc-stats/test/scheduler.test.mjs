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

  // Issue #17: saving extensionless README with markdown languageId tracks it,
  // while a named binary with plaintext languageId hides status bar without replacing tracked stats.
  saveHook({
    workspaceId: 'ws-2',
    path: '/repo/README',
    languageId: 'markdown',
    text: '# Overview\n\nOne two three'
  });
  await delay(350);
  assert.equal(calls[calls.length - 1].params.visible, true);
  assert.equal(calls[calls.length - 1].params.text, '5 words');
  assert.equal(storageValues.get(STATS_STORAGE_KEY)?.fileName, 'README');
  assert.equal(storageValues.get(STATS_STORAGE_KEY)?.category, 'prose');
  assert.equal(storageValues.get(STATS_STORAGE_KEY)?.subtype, 'markdown');

  saveHook({
    workspaceId: 'ws-2',
    path: '/repo/logo.png',
    languageId: 'plaintext',
    text: 'PNG'
  });
  await delay(20);
  assert.equal(calls[calls.length - 1].params.visible, false);
  assert.equal(storageValues.get(STATS_STORAGE_KEY)?.staleReason, 'unsupported-file');
  assert.equal(storageValues.get(STATS_STORAGE_KEY)?.fileName, 'README');
  assert.equal(storageValues.get(STATS_STORAGE_KEY)?.lastSavedFileName, 'logo.png');

  await deactivate();
  assert.equal(eventHandlers.size, 0);
  assert.equal(hookHandlers.size, 0);
});

function createDeferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function flushTurn() {
  return new Promise((resolve) => setImmediate(resolve));
}

async function withUnhandledRejectionCapture(run) {
  const unhandled = [];
  const onUnhandled = (reason) => {
    unhandled.push(reason);
  };
  process.on('unhandledRejection', onUnhandled);
  try {
    await run();
    await flushTurn();
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
  return unhandled;
}

test('Issue #19: handles throwing, async-rejecting, and non-function onError without unhandled rejections', async () => {
  const unhandled = await withUnhandledRejectionCapture(async () => {
    const cases = [
      {
        name: 'sync-throw',
        buildHandler: (done) => () => {
          done.resolve();
          throw new Error('sync onError boom');
        }
      },
      {
        name: 'async-reject',
        buildHandler: (done) => async () => {
          try {
            await Promise.resolve();
            throw new Error('async onError boom');
          } finally {
            done.resolve();
          }
        }
      },
      {
        name: 'non-function',
        buildHandler: (done) => {
          done.resolve();
          return 'invalid-handler';
        }
      }
    ];

    for (const tc of cases) {
      let calls = 0;
      const delivered = [];
      const firstDone = createDeferred();
      const secondDone = createDeferred();
      const onErrorDone = createDeferred();
      const scheduler = createStatusBarScheduler({
        debounceMs: 0,
        maxWaitMs: 0,
        sendUpdate: async (payload) => {
          calls++;
          if (calls === 1) {
            firstDone.resolve();
            throw new Error(`host update failed (${tc.name})`);
          }
          delivered.push(payload.text);
          secondDone.resolve();
        },
        onError: tc.buildHandler(onErrorDone)
      });
      try {
        scheduler.scheduleUpdate({ path: `${tc.name}.md`, languageId: 'markdown', text: 'one' });
        await Promise.all([firstDone.promise, onErrorDone.promise]);
        await flushTurn();
        scheduler.scheduleUpdate({ path: `${tc.name}.md`, languageId: 'markdown', text: 'one two' });
        await secondDone.promise;
        assert.equal(calls, 2);
        assert.deepEqual(delivered, ['2 words']);
      } finally {
        scheduler.dispose();
      }
    }
  });

  assert.deepEqual(unhandled, []);
});

test('Issue #19: preserves retryability on sendUpdate failure and avoids in-flight deduplication race', async () => {
  // 1. First sendUpdate rejects -> identical document retries cleanly.
  {
    let attempts = 0;
    const delivered = [];
    const firstDone = createDeferred();
    const secondDone = createDeferred();
    const scheduler = createStatusBarScheduler({
      debounceMs: 0,
      maxWaitMs: 0,
      sendUpdate: async (payload) => {
        attempts++;
        if (attempts === 1) {
          firstDone.resolve();
          throw new Error('transient error');
        }
        delivered.push(payload.text);
        secondDone.resolve();
      }
    });
    try {
      const doc = { path: 'retry.md', languageId: 'markdown', text: 'hello world' };
      scheduler.scheduleUpdate(doc);
      await firstDone.promise;
      await flushTurn();
      scheduler.scheduleUpdate(doc);
      await secondDone.promise;
      assert.equal(attempts, 2);
      assert.deepEqual(delivered, ['2 words']);
    } finally {
      scheduler.dispose();
    }
  }

  // 2. A succeeds -> B fails -> B retried and succeeds.
  {
    let failB = true;
    const delivered = [];
    const stepA = createDeferred();
    const stepBFail = createDeferred();
    const stepBSuccess = createDeferred();
    const scheduler = createStatusBarScheduler({
      debounceMs: 0,
      maxWaitMs: 0,
      sendUpdate: async (payload) => {
        if (payload.text === '2 words' && failB) {
          stepBFail.resolve();
          throw new Error('B failed');
        }
        delivered.push(payload.text);
        if (payload.text === '1 word') {
          stepA.resolve();
        } else {
          stepBSuccess.resolve();
        }
      }
    });
    try {
      const docA = { path: 'a.md', languageId: 'markdown', text: 'one' };
      const docB = { path: 'b.md', languageId: 'markdown', text: 'one two' };
      scheduler.scheduleUpdate(docA);
      await stepA.promise;
      scheduler.scheduleUpdate(docB);
      await stepBFail.promise;
      await flushTurn();
      failB = false;
      scheduler.scheduleUpdate(docB);
      await stepBSuccess.promise;
      assert.deepEqual(delivered, ['1 word', '2 words']);
    } finally {
      scheduler.dispose();
    }
  }

  // 3. B queued while failing A is in-flight -> B drains after A rejects.
  {
    const startedA = createDeferred();
    const gateA = createDeferred();
    const doneB = createDeferred();
    const delivered = [];
    const scheduler = createStatusBarScheduler({
      debounceMs: 0,
      maxWaitMs: 0,
      sendUpdate: async (payload) => {
        if (payload.text === '1 word') {
          startedA.resolve();
          await gateA.promise;
        }
        delivered.push(payload.text);
        doneB.resolve();
      }
    });
    try {
      scheduler.scheduleUpdate({ path: 'a.md', languageId: 'markdown', text: 'one' });
      await startedA.promise;
      scheduler.scheduleUpdate({ path: 'b.md', languageId: 'markdown', text: 'one two' });
      await delay(10);
      gateA.reject(new Error('A failed'));
      await doneB.promise;
      assert.deepEqual(delivered, ['2 words']);
    } finally {
      gateA.resolve();
      scheduler.dispose();
    }
  }

  // 4a & 4b. A succeeds -> B slow in-flight -> A re-enqueued during flight.
  for (const rejectB of [false, true]) {
    const firstA = createDeferred();
    const startedB = createDeferred();
    const gateB = createDeferred();
    const secondA = createDeferred();
    let attempts = 0;
    const delivered = [];
    const scheduler = createStatusBarScheduler({
      debounceMs: 0,
      maxWaitMs: 0,
      sendUpdate: async (payload) => {
        attempts++;
        if (payload.text === '2 words') {
          startedB.resolve();
          await gateB.promise;
        }
        delivered.push(payload.text);
        if (attempts === 1) {
          firstA.resolve();
        } else if (payload.text === '1 word') {
          secondA.resolve();
        }
      }
    });
    try {
      const docA = { path: 'a.md', languageId: 'markdown', text: 'one' };
      const docB = { path: 'b.md', languageId: 'markdown', text: 'one two' };
      scheduler.scheduleUpdate(docA);
      await firstA.promise;
      scheduler.scheduleUpdate(docB);
      await startedB.promise;
      scheduler.scheduleUpdate(docA);
      await delay(10);
      if (rejectB) {
        gateB.reject(new Error('B failed'));
        await delay(10);
        assert.equal(attempts, 2);
        assert.deepEqual(delivered, ['1 word']);
      } else {
        gateB.resolve();
        await secondA.promise;
        assert.deepEqual(delivered, ['1 word', '2 words', '1 word']);
      }
    } finally {
      gateB.resolve();
      scheduler.dispose();
    }
  }
});

test('Issue #19: dispose releases lastValidSnapshot and settles cleanly while in-flight', async () => {
  const unhandled = await withUnhandledRejectionCapture(async () => {
    // 1. Releases snapshot after valid flush.
    {
      const sent = createDeferred();
      const scheduler = createStatusBarScheduler({
        debounceMs: 0,
        maxWaitMs: 0,
        sendUpdate: async () => {
          sent.resolve();
        }
      });
      scheduler.scheduleUpdate({ path: 'doc.md', languageId: 'markdown', text: 'hello' });
      await sent.promise;
      assert.equal(scheduler.getState().hasLastValidSnapshot, true);
      scheduler.dispose();
      const state = scheduler.getState();
      assert.equal(state.disposed, true);
      assert.equal(state.hasLastValidSnapshot, false);
    }

    // 2. Post-dispose resolve and reject of in-flight sendUpdate settle cleanly.
    for (const shouldReject of [false, true]) {
      const entered = createDeferred();
      const gate = createDeferred();
      const scheduler = createStatusBarScheduler({
        debounceMs: 0,
        maxWaitMs: 0,
        sendUpdate: async () => {
          entered.resolve();
          await gate.promise;
        }
      });
      scheduler.scheduleUpdate({ path: 'inflight.md', languageId: 'markdown', text: 'one two' });
      await entered.promise;
      assert.equal(scheduler.getState().inFlight, true);
      assert.equal(scheduler.getState().hasLastValidSnapshot, true);

      scheduler.dispose();
      assert.equal(scheduler.getState().disposed, true);
      assert.equal(scheduler.getState().hasLastValidSnapshot, false);

      if (shouldReject) {
        gate.reject(new Error('post-dispose failure'));
      } else {
        gate.resolve();
      }
      await flushTurn();

      const settled = scheduler.getState();
      assert.equal(settled.disposed, true);
      assert.equal(settled.hasLastValidSnapshot, false);
      assert.equal(settled.inFlight, false);
    }
  });

  assert.deepEqual(unhandled, []);
});

test('Issue #20: createStatusBarScheduler and methods guard null, undefined, array, and malformed inputs', async () => {
  // Instantiation without options or with null/array must succeed cleanly.
  for (const opts of [undefined, null, []]) {
    const scheduler = createStatusBarScheduler(opts);
    try {
      scheduler.hideImmediate('workspace');
      scheduler.scheduleUpdate({ path: 'a.md', languageId: 'markdown', text: 'one' });
      await flushTurn();
      assert.equal(scheduler.getState().disposed, false);
    } finally {
      scheduler.dispose();
    }
  }

  // Malformed debounceMs (NaN/Infinity) falls back to default delay (stays pending synchronously).
  for (const badDebounce of [NaN, Infinity]) {
    const scheduler = createStatusBarScheduler({
      debounceMs: badDebounce,
      maxWaitMs: 500,
      sendUpdate: async () => {}
    });
    try {
      scheduler.scheduleUpdate({ path: 'pending.md', languageId: 'markdown', text: 'hello' });
      assert.equal(scheduler.getState().hasPendingDoc, true);
    } finally {
      scheduler.dispose();
    }
  }

  // Negative maxWaitMs clamps to 0, empty itemId falls back to DEFAULT_ITEM_ID, and malformed docs/snapshots are safe.
  const sent = [];
  const delivered = createDeferred();
  const scheduler = createStatusBarScheduler({
    itemId: '',
    debounceMs: 500,
    maxWaitMs: -5,
    sendUpdate: async (payload, snapshot) => {
      sent.push({ payload, snapshot });
      if (payload.visible) {
        delivered.resolve();
      }
    }
  });
  try {
    scheduler.scheduleUpdate({ path: 'fast.md', languageId: 'markdown', text: 'hello world' });
    await delivered.promise;
    assert.equal(sent[0].payload.id, 'doc-stats');
    assert.equal(sent[0].payload.text, '2 words');

    // Non-object doc / array doc triggers unsupported-file without treating array as 'Untitled'.
    scheduler.scheduleUpdate('bad-doc');
    scheduler.scheduleUpdate([]);
    await flushTurn();
    assert.equal(sent[sent.length - 1].payload.visible, false);
    assert.equal(sent[sent.length - 1].snapshot.lastSavedFileName, 'fast.md');

    // Invalid hydrateSnapshot inputs are ignored; invalid lastSavedFileName does not leak.
    scheduler.hydrateSnapshot({ hasData: true, stats: 'corrupt' });
    scheduler.hydrateSnapshot({ hasData: true, stats: [] });
    scheduler.hydrateSnapshot({
      hasData: true,
      fileName: 'valid.md',
      lastSavedFileName: 123,
      stats: { lines: 1 }
    });
    scheduler.hideImmediate(null, '');
    await flushTurn();
    const lastSnapshot = sent[sent.length - 1].snapshot;
    assert.equal(lastSnapshot.staleReason, 'workspace');
    assert.equal(lastSnapshot.lastSavedFileName, null);
  } finally {
    scheduler.dispose();
  }
});
