import {
  classifyFile,
  computeDocumentStats,
  formatStatsTooltip,
  formatStatusText,
  getDisplayFileName
} from './stats.mjs';
import { DEFAULT_SETTINGS, normalizeSettings } from './settings.js';

export const DEFAULT_ITEM_ID = 'doc-stats';
export const DEFAULT_DEBOUNCE_MS = 300;
export const DEFAULT_MAX_WAIT_MS = 1000;
const MAX_TIMEOUT_MS = 2147483647;

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

/**
 * Serialize statusBar.update and panel storage IPC writes with monotonic job versioning,
 * trailing debounce, a maximum throttle ceiling, and non-destructive stale state handling.
 *
 * @param {{
 *   itemId?: string,
 *   debounceMs?: number,
 *   maxWaitMs?: number,
 *   getSettings?: () => Record<string, unknown>,
 *   sendUpdate: (
 *     payload: Record<string, unknown>,
 *     snapshot: Record<string, unknown> | null
 *   ) => Promise<void>,
 *   onError?: (error: unknown) => void
 * }} options
 */
export function createStatusBarScheduler(options = {}) {
  const safeOptions = isPlainObject(options) ? options : {};
  const itemId =
    typeof safeOptions.itemId === 'string' && safeOptions.itemId.length > 0
      ? safeOptions.itemId
      : DEFAULT_ITEM_ID;
  const debounceMs =
    typeof safeOptions.debounceMs === 'number' && Number.isFinite(safeOptions.debounceMs)
      ? Math.min(safeOptions.debounceMs, MAX_TIMEOUT_MS)
      : DEFAULT_DEBOUNCE_MS;
  const maxWaitMs =
    typeof safeOptions.maxWaitMs === 'number' && Number.isFinite(safeOptions.maxWaitMs)
      ? Math.max(0, Math.min(safeOptions.maxWaitMs, MAX_TIMEOUT_MS))
      : DEFAULT_MAX_WAIT_MS;
  const getSettings =
    typeof safeOptions.getSettings === 'function'
      ? () => normalizeSettings(safeOptions.getSettings())
      : () => DEFAULT_SETTINGS;
  const sendUpdate =
    typeof safeOptions.sendUpdate === 'function' ? safeOptions.sendUpdate : async () => {};
  const onError = typeof safeOptions.onError === 'function' ? safeOptions.onError : () => {};

  let disposed = false;
  let currentJobId = 0;

  let debounceTimer = null;
  let maxWaitTimer = null;
  let pendingDoc = null;

  let lastValidSnapshot = null;

  let inFlight = false;
  let queuedEntry = null;
  let queuedSignature = null;
  let lastSentSignature = null;

  function clearScheduledTimers() {
    if (debounceTimer !== null) {
      clearTimeout(debounceTimer);
      debounceTimer = null;
    }
    if (maxWaitTimer !== null) {
      clearTimeout(maxWaitTimer);
      maxWaitTimer = null;
    }
  }

  function entrySignature(payload, snapshot) {
    return JSON.stringify({
      payload,
      snapshot: snapshot
        ? {
            hasData: Boolean(snapshot.hasData),
            workspaceKey: snapshot.workspaceKey ?? null,
            isCurrentFile: snapshot.isCurrentFile,
            staleReason: snapshot.staleReason ?? null,
            lastSavedFileName: snapshot.lastSavedFileName ?? null,
            fileName: snapshot.fileName ?? null,
            category: snapshot.category ?? null,
            subtype: snapshot.subtype ?? null,
            languageLabel: snapshot.languageLabel ?? null,
            stats: snapshot.stats ?? null
          }
        : null
    });
  }

  function safeOnError(error) {
    try {
      const result = onError(error);
      if (result && typeof result.then === 'function') {
        void Promise.resolve(result).catch(() => {});
      }
    } catch {
      // Prevent caller onError failures from causing unhandled rejections.
    }
  }

  async function drainQueue() {
    if (inFlight || disposed) {
      return;
    }
    inFlight = true;
    try {
      while (!disposed && queuedEntry !== null) {
        const nextEntry = queuedEntry;
        const nextSignature = queuedSignature;
        queuedEntry = null;
        queuedSignature = null;

        if (nextSignature === lastSentSignature) {
          continue;
        }

        try {
          await sendUpdate(nextEntry.payload, nextEntry.snapshot);
          if (!disposed) {
            lastSentSignature = nextSignature;
          }
        } catch (error) {
          safeOnError(error);
        }
      }
    } finally {
      inFlight = false;
    }
  }

  function enqueueEntry(payload, snapshot) {
    if (disposed) {
      return;
    }
    const sig = entrySignature(payload, snapshot);
    if (!inFlight && sig === lastSentSignature && queuedEntry === null) {
      return;
    }
    if (sig === queuedSignature) {
      return;
    }
    queuedEntry = { payload, snapshot };
    queuedSignature = sig;
    void drainQueue().catch(safeOnError);
  }

  function buildStaleSnapshot(staleReason, lastSavedFileName) {
    if (!lastValidSnapshot) {
      return {
        hasData: false,
        isCurrentFile: false,
        staleReason: staleReason ?? 'no-file',
        lastSavedFileName: lastSavedFileName ?? null,
        updatedAt: Date.now()
      };
    }
    const fallbackFileName =
      typeof lastValidSnapshot.lastSavedFileName === 'string' &&
      lastValidSnapshot.lastSavedFileName.length > 0
        ? lastValidSnapshot.lastSavedFileName
        : null;
    return {
      ...lastValidSnapshot,
      hasData: true,
      isCurrentFile: false,
      staleReason: staleReason ?? 'no-file',
      lastSavedFileName: lastSavedFileName ?? fallbackFileName
    };
  }

  function buildStatusPayload(snapshot, settings) {
    if (!settings.statusBarEnabled) {
      return {
        id: itemId,
        visible: false
      };
    }
    return {
      id: itemId,
      icon: snapshot.category === 'prose' ? 'file-text' : 'code',
      text: formatStatusText(snapshot.stats, snapshot.category, settings),
      tooltip: formatStatsTooltip(snapshot.stats, snapshot.category, snapshot.languageLabel, settings),
      tone: 'neutral',
      visible: true
    };
  }

  function flushPending(expectedJobId) {
    clearScheduledTimers();
    const doc = pendingDoc;
    pendingDoc = null;

    if (disposed || !doc || expectedJobId !== currentJobId) {
      return;
    }

    const classification = classifyFile(doc.path, doc.languageId);
    if (!classification.supported || !classification.category) {
      hideImmediate('unsupported-file', getDisplayFileName(doc.path));
      return;
    }

    const stats = computeDocumentStats(doc.text, classification);
    if (disposed || expectedJobId !== currentJobId) {
      return;
    }

    const fileName = getDisplayFileName(doc.path);
    const snapshot = {
      hasData: true,
      isCurrentFile: true,
      staleReason: null,
      workspaceKey: doc.workspaceKey ?? null,
      lastSavedFileName: fileName,
      fileName,
      category: classification.category,
      subtype: classification.subtype,
      languageLabel: classification.label,
      stats,
      updatedAt: Date.now()
    };
    lastValidSnapshot = snapshot;

    const payload = buildStatusPayload(snapshot, getSettings());
    enqueueEntry(payload, snapshot);
  }

  /**
   * Re-evaluate status bar display from the latest snapshot after Plugin Settings change.
   */
  function refreshFromSettings() {
    if (disposed) {
      return;
    }
    const settings = getSettings();
    if (!settings.statusBarEnabled) {
      enqueueEntry({ id: itemId, visible: false }, null);
      return;
    }
    if (!lastValidSnapshot || !lastValidSnapshot.isCurrentFile || !lastValidSnapshot.stats) {
      return;
    }
    enqueueEntry(buildStatusPayload(lastValidSnapshot, settings), null);
  }

  /**
   * Hide the status bar item without wiping previously recorded stats in the panel.
   *
   * @param {'unsupported-file' | 'workspace' | 'startup'} [staleReason]
   * @param {string | null} [otherFileName]
   */
  function hideImmediate(staleReason = 'workspace', otherFileName = null) {
    if (disposed) {
      return;
    }
    const safeReason =
      typeof staleReason === 'string' && staleReason.length > 0 ? staleReason : 'workspace';
    const safeFileName =
      typeof otherFileName === 'string' && otherFileName.length > 0 ? otherFileName : null;
    currentJobId++;
    pendingDoc = null;
    clearScheduledTimers();

    const snapshot =
      safeReason === 'startup' ? null : buildStaleSnapshot(safeReason, safeFileName);

    enqueueEntry(
      {
        id: itemId,
        visible: false
      },
      snapshot
    );
  }

  /**
   * Switch to another workspace: restore its last-saved snapshot (as Inactive) or clear to Idle.
   *
   * @param {unknown} [restoredSnapshot]
   * @param {string | null} [nextWorkspaceKey]
   */
  function switchWorkspace(restoredSnapshot = null, nextWorkspaceKey = null) {
    if (disposed) {
      return;
    }
    currentJobId++;
    pendingDoc = null;
    clearScheduledTimers();

    const safeWorkspaceKey =
      typeof nextWorkspaceKey === 'string' && nextWorkspaceKey.length > 0 ? nextWorkspaceKey : null;

    if (
      isPlainObject(restoredSnapshot) &&
      restoredSnapshot.hasData &&
      isPlainObject(restoredSnapshot.stats)
    ) {
      const restored = {
        ...restoredSnapshot,
        hasData: true,
        isCurrentFile: false,
        staleReason: 'workspace',
        workspaceKey: safeWorkspaceKey ?? restoredSnapshot.workspaceKey ?? null
      };
      lastValidSnapshot = restored;
      enqueueEntry({ id: itemId, visible: false }, restored);
      return;
    }

    lastValidSnapshot = null;
    enqueueEntry(
      {
        id: itemId,
        visible: false
      },
      {
        hasData: false,
        isCurrentFile: false,
        staleReason: 'workspace',
        workspaceKey: safeWorkspaceKey,
        lastSavedFileName: null,
        updatedAt: Date.now()
      }
    );
  }

  /**
   * Seed lastValidSnapshot from persisted storage on startup so reloading never wipes panel stats.
   *
   * @param {unknown} stored
   */
  function hydrateSnapshot(stored) {
    if (disposed || !isPlainObject(stored) || !stored.hasData || !isPlainObject(stored.stats)) {
      return;
    }
    lastValidSnapshot = {
      ...stored,
      isCurrentFile: false
    };
  }

  function scheduleUpdate(doc) {
    if (disposed) {
      return;
    }

    const validDoc = isPlainObject(doc) ? doc : null;
    const classification = validDoc
      ? classifyFile(validDoc.path, validDoc.languageId)
      : { supported: false };
    if (!validDoc || !classification.supported) {
      hideImmediate('unsupported-file', validDoc ? getDisplayFileName(validDoc.path) : null);
      return;
    }

    const jobId = ++currentJobId;
    pendingDoc = {
      path: validDoc.path ?? null,
      languageId: validDoc.languageId ?? null,
      workspaceKey:
        typeof validDoc.workspaceKey === 'string' && validDoc.workspaceKey.length > 0
          ? validDoc.workspaceKey
          : null,
      text: typeof validDoc.text === 'string' ? validDoc.text : ''
    };

    if (debounceTimer !== null) {
      clearTimeout(debounceTimer);
    }

    if (debounceMs <= 0) {
      flushPending(jobId);
      return;
    }

    debounceTimer = setTimeout(() => {
      flushPending(jobId);
    }, debounceMs);

    if (maxWaitTimer === null) {
      maxWaitTimer = setTimeout(() => {
        flushPending(currentJobId);
      }, maxWaitMs);
    }
  }

  function dispose() {
    disposed = true;
    currentJobId++;
    pendingDoc = null;
    queuedEntry = null;
    queuedSignature = null;
    lastValidSnapshot = null;
    lastSentSignature = null;
    clearScheduledTimers();
  }

  return {
    scheduleUpdate,
    hideImmediate,
    switchWorkspace,
    hydrateSnapshot,
    refreshFromSettings,
    dispose,
    getState() {
      return {
        disposed,
        currentJobId,
        inFlight,
        hasPendingDoc: pendingDoc !== null,
        hasQueuedPayload: queuedEntry !== null,
        hasLastValidSnapshot: lastValidSnapshot !== null
      };
    }
  };
}
