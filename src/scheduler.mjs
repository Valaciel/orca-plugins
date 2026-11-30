import {
  computeDocumentStats,
  formatStatsTooltip,
  formatStatusText,
  getDisplayFileName,
  isMarkdownFile
} from './stats.mjs';

export const DEFAULT_ITEM_ID = 'md-words';
export const DEFAULT_DEBOUNCE_MS = 300;
export const DEFAULT_MAX_WAIT_MS = 1000;

/**
 * Serialize statusBar.update and panel storage IPC writes with monotonic job versioning,
 * trailing debounce, and a maximum throttle ceiling to eliminate race conditions and UI lag.
 *
 * @param {{
 *   itemId?: string,
 *   debounceMs?: number,
 *   maxWaitMs?: number,
 *   sendUpdate: (
 *     payload: Record<string, unknown>,
 *     snapshot: {
 *       visible: boolean,
 *       fileName?: string,
 *       stats?: {
 *         words: number,
 *         charactersNoSpaces: number,
 *         charactersWithSpaces: number,
 *         paragraphs: number,
 *         lines: number
 *       },
 *       updatedAt: number
 *     }
 *   ) => Promise<void>,
 *   onError?: (error: unknown) => void
 * }} options
 */
export function createStatusBarScheduler(options) {
  const itemId = options.itemId ?? DEFAULT_ITEM_ID;
  const debounceMs = options.debounceMs ?? DEFAULT_DEBOUNCE_MS;
  const maxWaitMs = options.maxWaitMs ?? DEFAULT_MAX_WAIT_MS;
  const sendUpdate = options.sendUpdate;
  const onError = options.onError ?? (() => {});

  let disposed = false;
  let currentJobId = 0;

  let debounceTimer = null;
  let maxWaitTimer = null;
  let pendingDoc = null;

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
      visible: snapshot.visible,
      fileName: snapshot.fileName ?? null,
      stats: snapshot.stats ?? null
    });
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
          onError(error);
          if (!disposed && lastSentSignature === nextSignature) {
            lastSentSignature = null;
          }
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
    if (sig === lastSentSignature && queuedEntry === null) {
      return;
    }
    if (sig === queuedSignature) {
      return;
    }
    queuedEntry = { payload, snapshot };
    queuedSignature = sig;
    void drainQueue();
  }

  function flushPending(expectedJobId) {
    clearScheduledTimers();
    const doc = pendingDoc;
    pendingDoc = null;

    if (disposed || !doc || expectedJobId !== currentJobId) {
      return;
    }

    if (!isMarkdownFile(doc.path, doc.languageId)) {
      hideImmediate();
      return;
    }

    const stats = computeDocumentStats(doc.text);
    // Double-check job identity after computing stats in case a newer event arrived.
    if (disposed || expectedJobId !== currentJobId) {
      return;
    }

    const payload = {
      id: itemId,
      icon: 'file-text',
      text: formatStatusText(stats),
      tooltip: formatStatsTooltip(stats),
      tone: 'neutral',
      visible: true
    };
    const snapshot = {
      visible: true,
      fileName: getDisplayFileName(doc.path),
      stats,
      updatedAt: Date.now()
    };
    enqueueEntry(payload, snapshot);
  }

  function hideImmediate() {
    if (disposed) {
      return;
    }
    currentJobId++;
    pendingDoc = null;
    clearScheduledTimers();
    enqueueEntry(
      {
        id: itemId,
        visible: false
      },
      {
        visible: false,
        updatedAt: Date.now()
      }
    );
  }

  function scheduleUpdate(doc) {
    if (disposed) {
      return;
    }

    if (!doc || !isMarkdownFile(doc.path, doc.languageId)) {
      hideImmediate();
      return;
    }

    const jobId = ++currentJobId;
    pendingDoc = {
      path: doc.path ?? null,
      languageId: doc.languageId ?? null,
      text: typeof doc.text === 'string' ? doc.text : ''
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
    clearScheduledTimers();
  }

  return {
    scheduleUpdate,
    hideImmediate,
    dispose,
    getState() {
      return {
        disposed,
        currentJobId,
        inFlight,
        hasPendingDoc: pendingDoc !== null,
        hasQueuedPayload: queuedEntry !== null
      };
    }
  };
}
