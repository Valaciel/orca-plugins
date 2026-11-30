import {
  computeDocumentStats,
  formatStatsTooltip,
  formatStatusText,
  isMarkdownFile
} from './stats.mjs';

export const DEFAULT_ITEM_ID = 'md-words';
export const DEFAULT_DEBOUNCE_MS = 300;
export const DEFAULT_MAX_WAIT_MS = 1000;

/**
 * Serialize statusBar.update IPC writes with monotonic job versioning,
 * trailing debounce, and a maximum throttle ceiling to eliminate race conditions and UI lag.
 *
 * @param {{
 *   itemId?: string,
 *   debounceMs?: number,
 *   maxWaitMs?: number,
 *   sendUpdate: (payload: Record<string, unknown>) => Promise<void>,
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
  let queuedPayload = null;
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

  function payloadSignature(payload) {
    return JSON.stringify(payload);
  }

  async function drainQueue() {
    if (inFlight || disposed) {
      return;
    }
    inFlight = true;
    try {
      while (!disposed && queuedPayload !== null) {
        const nextPayload = queuedPayload;
        const nextSignature = queuedSignature;
        queuedPayload = null;
        queuedSignature = null;

        if (nextSignature === lastSentSignature) {
          continue;
        }

        try {
          await sendUpdate(nextPayload);
          if (!disposed) {
            lastSentSignature = nextSignature;
          }
        } catch (error) {
          onError(error);
          // Re-allow retry on subsequent updates if an earlier IPC write failed.
          if (!disposed && lastSentSignature === nextSignature) {
            lastSentSignature = null;
          }
        }
      }
    } finally {
      inFlight = false;
    }
  }

  function enqueuePayload(payload) {
    if (disposed) {
      return;
    }
    const sig = payloadSignature(payload);
    if (sig === lastSentSignature && queuedPayload === null) {
      return;
    }
    if (sig === queuedSignature) {
      return;
    }
    queuedPayload = payload;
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

    enqueuePayload({
      id: itemId,
      icon: 'file-text',
      text: formatStatusText(stats),
      tooltip: formatStatsTooltip(stats),
      tone: 'neutral',
      visible: true
    });
  }

  function hideImmediate() {
    if (disposed) {
      return;
    }
    currentJobId++;
    pendingDoc = null;
    clearScheduledTimers();
    enqueuePayload({
      id: itemId,
      visible: false
    });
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

    // Ensure sustained input flushes no later than maxWaitMs without resetting on every keystroke.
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
    queuedPayload = null;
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
        hasQueuedPayload: queuedPayload !== null
      };
    }
  };
}
