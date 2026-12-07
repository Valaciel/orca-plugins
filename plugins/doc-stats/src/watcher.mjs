import fs from 'node:fs';
import fsp from 'node:fs/promises';

export const MAX_WATCH_FILE_BYTES = 5 * 1024 * 1024;
export const DEFAULT_POST_SAVE_SUPPRESS_MS = 750;
export const DEFAULT_WATCH_DEBOUNCE_MS = 300;

/**
 * Fast O(N) non-cryptographic signature to detect disk content changes without retaining buffers.
 *
 * @param {string} text
 * @returns {string}
 */
export function computeTextSignature(text) {
  const safe = typeof text === 'string' ? text : '';
  let hash = 0x811c9dc5;
  for (let i = 0; i < safe.length; i++) {
    hash ^= safe.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return `${safe.length}:${hash >>> 0}`;
}

const IGNORABLE_WATCH_ERROR_CODES = new Set(['EISDIR', 'ENOTSUP', 'EINVAL', 'EROFS', 'ENOENT']);

function isIgnorableWatchError(error) {
  const code = error && typeof error === 'object' ? error.code : undefined;
  return typeof code === 'string' && IGNORABLE_WATCH_ERROR_CODES.has(code);
}

function isReadableLocalPath(filePath) {
  if (typeof filePath !== 'string') {
    return false;
  }
  const trimmed = filePath.trim();
  if (!trimmed) {
    return false;
  }
  // Reject URI schemes (ssh://, untitled://) and UNC / WSL 9P paths (\\wsl.localhost\, \\wsl$\, //...).
  if (/^[A-Za-z][A-Za-z0-9+.-]*:\/\//.test(trimmed) || /^(?:\\\\|\/\/)/.test(trimmed)) {
    return false;
  }
  return true;
}

/**
 * Single-file event-driven disk watcher for autosaves and external edits on local tracked files.
 * Uses zero polling timers and enforces post-save suppression, content-hash deduplication,
 * atomic-rename re-attachment, file size bounds, and remote workspace skipping.
 *
 * @param {{
 *   enabled?: boolean,
 *   debounceMs?: number,
 *   postSaveSuppressMs?: number,
 *   maxBytes?: number,
 *   now?: () => number,
 *   isWorkspaceLocal?: (workspaceId: string | null | undefined) => Promise<boolean>,
 *   onDiskChange: (doc: { path: string, languageId: string | null, text: string }) => void,
 *   onError?: (error: unknown) => void,
 *   fsApi?: { watch: typeof fs.watch, stat: typeof fsp.stat, readFile: typeof fsp.readFile }
 * }} options
 */
export function createTrackedFileWatcher(options) {
  const safeOpts = options && typeof options === 'object' ? options : {};
  let enabled = Boolean(safeOpts.enabled);
  const debounceMs =
    typeof safeOpts.debounceMs === 'number' && Number.isFinite(safeOpts.debounceMs) && safeOpts.debounceMs >= 0
      ? safeOpts.debounceMs
      : DEFAULT_WATCH_DEBOUNCE_MS;
  const postSaveSuppressMs =
    typeof safeOpts.postSaveSuppressMs === 'number' &&
    Number.isFinite(safeOpts.postSaveSuppressMs) &&
    safeOpts.postSaveSuppressMs >= 0
      ? safeOpts.postSaveSuppressMs
      : DEFAULT_POST_SAVE_SUPPRESS_MS;
  const maxBytes =
    typeof safeOpts.maxBytes === 'number' && Number.isFinite(safeOpts.maxBytes) && safeOpts.maxBytes > 0
      ? safeOpts.maxBytes
      : MAX_WATCH_FILE_BYTES;
  const now = typeof safeOpts.now === 'function' ? safeOpts.now : () => Date.now();
  const isWorkspaceLocal =
    typeof safeOpts.isWorkspaceLocal === 'function' ? safeOpts.isWorkspaceLocal : async () => true;
  const onDiskChange = typeof safeOpts.onDiskChange === 'function' ? safeOpts.onDiskChange : () => {};
  const onError = typeof safeOpts.onError === 'function' ? safeOpts.onError : () => {};
  const fsApi = safeOpts.fsApi ?? {
    watch: fs.watch.bind(fs),
    stat: fsp.stat.bind(fsp),
    readFile: fsp.readFile.bind(fsp)
  };

  let disposed = false;
  let attachToken = 0;
  let activeWatcher = null;
  let watchedPath = null;
  let debounceTimer = null;
  let pendingEventType = null;
  let suppressUntil = 0;
  let lastDoc = null;
  let lastSignature = null;

  function clearDebounceTimer() {
    if (debounceTimer !== null) {
      clearTimeout(debounceTimer);
      debounceTimer = null;
    }
    pendingEventType = null;
  }

  function closeActiveWatcher() {
    clearDebounceTimer();
    watchedPath = null;
    if (activeWatcher) {
      try {
        activeWatcher.close?.();
      } catch {
        // Ignore watcher teardown errors.
      }
      activeWatcher = null;
    }
  }

  async function readAndNotifyIfChanged(token, docPath, languageId, shouldReattach) {
    if (disposed || !enabled || token !== attachToken) {
      return;
    }
    try {
      const stats = await fsApi.stat(docPath);
      if (disposed || !enabled || token !== attachToken) {
        return;
      }
      if (!stats || (typeof stats.isFile === 'function' && !stats.isFile())) {
        closeActiveWatcher();
        return;
      }
      if (typeof stats.size === 'number' && stats.size > maxBytes) {
        return;
      }

      const text = await fsApi.readFile(docPath, 'utf8');
      if (disposed || !enabled || token !== attachToken) {
        return;
      }

      if (shouldReattach) {
        attachNativeWatcher(token, docPath, languageId, true);
      }

      const nextSig = computeTextSignature(text);
      if (nextSig === lastSignature) {
        return;
      }
      lastSignature = nextSig;
      onDiskChange({
        path: docPath,
        languageId: languageId ?? null,
        text
      });
    } catch (error) {
      if (isIgnorableWatchError(error)) {
        closeActiveWatcher();
        return;
      }
      onError(error);
    }
  }

  function attachNativeWatcher(token, docPath, languageId, forceReattach = false) {
    if (disposed || !enabled || token !== attachToken) {
      return;
    }
    if (!forceReattach && activeWatcher && watchedPath === docPath) {
      return;
    }
    closeActiveWatcher();
    try {
      const watcher = fsApi.watch(docPath, { persistent: false }, (eventType) => {
        if (disposed || !enabled || token !== attachToken) {
          return;
        }
        if (now() < suppressUntil) {
          return;
        }
        if (eventType === 'rename') {
          pendingEventType = 'rename';
        } else if (pendingEventType === null) {
          pendingEventType = eventType || 'change';
        }
        if (debounceTimer !== null) {
          clearTimeout(debounceTimer);
        }
        debounceTimer = setTimeout(() => {
          const triggerType = pendingEventType;
          debounceTimer = null;
          pendingEventType = null;
          void readAndNotifyIfChanged(token, docPath, languageId, triggerType === 'rename');
        }, debounceMs);
      });
      watcher?.on?.('error', () => {
        if (token === attachToken) {
          closeActiveWatcher();
        }
      });
      activeWatcher = watcher;
      watchedPath = docPath;
    } catch (error) {
      closeActiveWatcher();
      if (!isIgnorableWatchError(error)) {
        onError(error);
      }
    }
  }

  async function ensureAttached(doc) {
    const token = ++attachToken;
    if (disposed || !enabled || !doc || !isReadableLocalPath(doc.path)) {
      closeActiveWatcher();
      return;
    }
    const trimmedPath = doc.path.trim();
    try {
      const local = await isWorkspaceLocal(doc.workspaceId);
      if (disposed || !enabled || token !== attachToken || !local) {
        if (!local) {
          closeActiveWatcher();
        }
        return;
      }
      const stats = await fsApi.stat(trimmedPath);
      if (disposed || !enabled || token !== attachToken) {
        return;
      }
      if (!stats || (typeof stats.isFile === 'function' && !stats.isFile())) {
        closeActiveWatcher();
        return;
      }
      if (typeof stats.size === 'number' && stats.size > maxBytes) {
        closeActiveWatcher();
        return;
      }
      attachNativeWatcher(token, trimmedPath, doc.languageId ?? null);
    } catch {
      if (token === attachToken) {
        closeActiveWatcher();
      }
    }
  }

  function onBeforeSave(doc) {
    if (disposed || !doc || typeof doc !== 'object') {
      return;
    }
    const text = typeof doc.text === 'string' ? doc.text : '';
    lastSignature = computeTextSignature(text);
    suppressUntil = now() + postSaveSuppressMs;

    if (!isReadableLocalPath(doc.path)) {
      lastDoc = null;
      attachToken++;
      closeActiveWatcher();
      return;
    }

    const nextDoc = {
      workspaceId: doc.workspaceId ?? null,
      path: doc.path.trim(),
      languageId: doc.languageId ?? null
    };
    const sameFile =
      lastDoc && lastDoc.path === nextDoc.path && lastDoc.workspaceId === nextDoc.workspaceId;
    lastDoc = nextDoc;

    if (!enabled) {
      return;
    }
    if (!sameFile || !activeWatcher || watchedPath !== nextDoc.path) {
      void ensureAttached(nextDoc);
    }
  }

  function setEnabled(nextEnabled) {
    const normalized = Boolean(nextEnabled);
    if (normalized === enabled || disposed) {
      return;
    }
    enabled = normalized;
    if (!enabled) {
      attachToken++;
      closeActiveWatcher();
      return;
    }
    if (lastDoc) {
      void ensureAttached(lastDoc);
    }
  }

  function stop() {
    attachToken++;
    lastDoc = null;
    lastSignature = null;
    suppressUntil = 0;
    closeActiveWatcher();
  }

  function dispose() {
    disposed = true;
    stop();
  }

  return {
    onBeforeSave,
    setEnabled,
    stop,
    dispose,
    getState() {
      return {
        disposed,
        enabled,
        isWatching: activeWatcher !== null,
        watchedPath
      };
    }
  };
}
