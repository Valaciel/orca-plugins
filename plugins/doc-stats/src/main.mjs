import { createStatusBarScheduler, DEFAULT_ITEM_ID } from './scheduler.mjs';
import { DEFAULT_SETTINGS, normalizeSettings } from './settings.js';
import { classifyFile, getDisplayFileName } from './stats.mjs';
import { createTrackedFileWatcher } from './watcher.mjs';

export const STATS_STORAGE_KEY = 'docStats';
export const WORKSPACE_STATS_STORAGE_KEY = 'docStatsByWorkspace';
const MAX_WORKSPACE_SNAPSHOTS = 40;
const RESERVED_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

let activeScheduler = null;
let activeWatcher = null;
let disposables = [];

function getWorkspaceIdentity(context) {
  if (!context || typeof context !== 'object') {
    return null;
  }
  const id = context.workspaceId ?? `${context.displayName ?? ''}\0${context.branch ?? ''}`;
  return typeof id === 'string' && id.length > 0 && !RESERVED_KEYS.has(id) ? id : null;
}

function parseWorkspaceSnapshots(raw) {
  const map = new Map();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return map;
  }
  for (const [key, value] of Object.entries(raw)) {
    if (
      typeof key !== 'string' ||
      key.length === 0 ||
      RESERVED_KEYS.has(key) ||
      !value ||
      typeof value !== 'object' ||
      Array.isArray(value) ||
      !value.hasData ||
      !value.stats ||
      typeof value.stats !== 'object'
    ) {
      continue;
    }
    map.set(key, value);
  }
  while (map.size > MAX_WORKSPACE_SNAPSHOTS) {
    const oldestKey = map.keys().next().value;
    map.delete(oldestKey);
  }
  return map;
}

function serializeWorkspaceSnapshots(map) {
  const out = {};
  for (const [key, value] of map.entries()) {
    if (!RESERVED_KEYS.has(key)) {
      out[key] = value;
    }
  }
  return out;
}

function upsertWorkspaceSnapshot(map, workspaceKey, snapshot) {
  if (
    typeof workspaceKey !== 'string' ||
    workspaceKey.length === 0 ||
    RESERVED_KEYS.has(workspaceKey) ||
    !snapshot ||
    !snapshot.hasData ||
    !snapshot.stats
  ) {
    return false;
  }
  if (map.has(workspaceKey)) {
    map.delete(workspaceKey);
  }
  map.set(workspaceKey, { ...snapshot, workspaceKey });
  while (map.size > MAX_WORKSPACE_SNAPSHOTS) {
    const oldestKey = map.keys().next().value;
    map.delete(oldestKey);
  }
  return true;
}

async function readNormalizedSettings(orca, fallback = DEFAULT_SETTINGS) {
  if (!orca.settings?.get) {
    return fallback;
  }
  try {
    const raw = await orca.settings.get();
    return normalizeSettings(raw);
  } catch {
    return fallback;
  }
}

function createWorkspaceLocalityChecker(orca) {
  const localityCache = new Map();

  return async (workspaceId) => {
    if (!workspaceId) {
      return true;
    }
    if (localityCache.has(workspaceId)) {
      return localityCache.get(workspaceId);
    }
    if (!orca.host?.has?.('workspace.list')) {
      return true;
    }
    try {
      const result = await orca.host.call('workspace.list', {});
      const workspaces = Array.isArray(result?.workspaces) ? result.workspaces : [];
      for (const ws of workspaces) {
        if (!ws || typeof ws.id !== 'string') {
          continue;
        }
        const hostId = typeof ws.hostId === 'string' ? ws.hostId : '';
        const wsPath = typeof ws.path === 'string' ? ws.path.trim() : '';
        const isLocal =
          !hostId.startsWith('ssh:') &&
          !hostId.startsWith('runtime:') &&
          !/^(?:\\\\|\/\/)/.test(wsPath);
        localityCache.set(ws.id, isLocal);
      }
      if (localityCache.has(workspaceId)) {
        return localityCache.get(workspaceId);
      }
    } catch {
      // Allow local fallback when workspace.list fails or is unavailable.
    }
    return true;
  };
}

/**
 * Orca worker entrypoint.
 *
 * @param {import('orca/worker').OrcaWorkerOrcaApi} orca
 */
export default async function activate(orca) {
  await deactivate();

  if (!orca.host.has('statusBar.update')) {
    orca.log('statusBar.update is unavailable in this host environment; plugin remains idle.');
    return;
  }

  let hasInitializedWorkspace = false;
  let activeWorkspaceKey = null;
  let currentSettings = await readNormalizedSettings(orca, DEFAULT_SETTINGS);
  let workspaceSnapshots = new Map();

  const scheduler = createStatusBarScheduler({
    itemId: DEFAULT_ITEM_ID,
    getSettings: () => currentSettings,
    sendUpdate: async (payload, snapshot) => {
      await orca.host.call('statusBar.update', payload);
      if (snapshot !== null && orca.storage?.set) {
        try {
          await orca.storage.set(STATS_STORAGE_KEY, snapshot);
          if (snapshot.hasData && snapshot.stats && snapshot.staleReason !== 'workspace') {
            const wsKey =
              typeof snapshot.workspaceKey === 'string' && snapshot.workspaceKey.length > 0
                ? snapshot.workspaceKey
                : activeWorkspaceKey;
            if (upsertWorkspaceSnapshot(workspaceSnapshots, wsKey, snapshot)) {
              await orca.storage.set(
                WORKSPACE_STATS_STORAGE_KEY,
                serializeWorkspaceSnapshots(workspaceSnapshots)
              );
            }
          }
        } catch (storageError) {
          const message =
            storageError instanceof Error ? storageError.message : String(storageError);
          orca.log(`storage.set failed: ${message}`);
        }
      }
    },
    onError: (error) => {
      const code = error && typeof error === 'object' ? error.code : undefined;
      if (code === 'rate_limited') {
        return;
      }
      const message = error instanceof Error ? error.message : String(error);
      orca.log(`statusBar.update failed: ${message}`);
    }
  });
  activeScheduler = scheduler;

  const watcher = createTrackedFileWatcher({
    enabled: currentSettings.watchTrackedFileOnDisk,
    isWorkspaceLocal: createWorkspaceLocalityChecker(orca),
    onDiskChange: (doc) => {
      scheduler.scheduleUpdate({
        ...doc,
        workspaceKey: activeWorkspaceKey
      });
    },
    onError: (error) => {
      const message = error instanceof Error ? error.message : String(error);
      orca.log(`file watcher failed: ${message}`);
    }
  });
  activeWatcher = watcher;

  if (orca.host?.has?.('workspace.readContext')) {
    try {
      const initialContext = await orca.host.call('workspace.readContext', {});
      const initialKey = getWorkspaceIdentity(initialContext);
      if (initialKey) {
        activeWorkspaceKey = initialKey;
        hasInitializedWorkspace = true;
      }
    } catch {
      // Ignore readContext failures; initial workspace.changed will initialize activeWorkspaceKey.
    }
  }

  let legacySnapshot = null;
  if (orca.storage?.get) {
    try {
      const rawMap = await orca.storage.get(WORKSPACE_STATS_STORAGE_KEY);
      workspaceSnapshots = parseWorkspaceSnapshots(rawMap);
      const existing = await orca.storage.get(STATS_STORAGE_KEY);
      if (existing && typeof existing === 'object' && existing.hasData && existing.stats) {
        legacySnapshot = existing;
      }
    } catch {
      // Ignore storage read errors during startup hydration.
    }
  }

  if (activeWorkspaceKey) {
    const known = workspaceSnapshots.get(activeWorkspaceKey) ?? null;
    if (known) {
      const hydrated = {
        ...known,
        hasData: true,
        isCurrentFile: false,
        staleReason: known.isCurrentFile ? 'session-start' : (known.staleReason ?? 'session-start')
      };
      scheduler.hydrateSnapshot(hydrated);
      if (orca.storage?.set) {
        try {
          await orca.storage.set(STATS_STORAGE_KEY, hydrated);
        } catch {
          // Ignore storage write failure during startup hydration.
        }
      }
    } else if (workspaceSnapshots.size === 0 && legacySnapshot) {
      const migrated = {
        ...legacySnapshot,
        workspaceKey: activeWorkspaceKey,
        isCurrentFile: false,
        staleReason: legacySnapshot.isCurrentFile ? 'session-start' : (legacySnapshot.staleReason ?? 'session-start')
      };
      upsertWorkspaceSnapshot(workspaceSnapshots, activeWorkspaceKey, migrated);
      scheduler.hydrateSnapshot(migrated);
      if (orca.storage?.set) {
        try {
          await orca.storage.set(STATS_STORAGE_KEY, migrated);
          await orca.storage.set(
            WORKSPACE_STATS_STORAGE_KEY,
            serializeWorkspaceSnapshots(workspaceSnapshots)
          );
        } catch {
          // Ignore storage write failure during startup hydration.
        }
      }
    } else if (orca.storage?.set && legacySnapshot) {
      try {
        await orca.storage.set(STATS_STORAGE_KEY, {
          hasData: false,
          isCurrentFile: false,
          staleReason: 'workspace',
          workspaceKey: activeWorkspaceKey,
          lastSavedFileName: null,
          updatedAt: Date.now()
        });
      } catch {
        // Ignore storage write failure during startup hydration.
      }
    }
  } else if (legacySnapshot) {
    scheduler.hydrateSnapshot(legacySnapshot);
    if (legacySnapshot.isCurrentFile && orca.storage?.set) {
      try {
        await orca.storage.set(STATS_STORAGE_KEY, {
          ...legacySnapshot,
          isCurrentFile: false,
          staleReason: 'session-start'
        });
      } catch {
        // Ignore storage write failure during startup hydration.
      }
    }
  }

  // Start status bar hidden without overwriting persisted panel stats.
  scheduler.hideImmediate('startup');

  const nextDisposables = [];

  if (orca.settings?.onDidChange) {
    const settingsSub = orca.settings.onDidChange(async () => {
      const next = await readNormalizedSettings(orca, currentSettings);
      currentSettings = next;
      watcher.setEnabled(next.watchTrackedFileOnDisk);
      scheduler.refreshFromSettings();
    });
    if (settingsSub) {
      nextDisposables.push(settingsSub);
    }
  }

  if (orca.commands?.register) {
    const resetCmdSub = orca.commands.register('reset-settings', async () => {
      if (orca.settings?.set) {
        for (const [key, defaultValue] of Object.entries(DEFAULT_SETTINGS)) {
          if (currentSettings[key] !== defaultValue) {
            await orca.settings.set(key, defaultValue);
          }
        }
      }
      currentSettings = { ...DEFAULT_SETTINGS };
      watcher.setEnabled(currentSettings.watchTrackedFileOnDisk);
      scheduler.refreshFromSettings();
    });
    if (resetCmdSub) {
      nextDisposables.push(resetCmdSub);
    }
  }

  const workspaceSub = orca.events.on('workspace.changed', (payload) => {
    const nextKey = getWorkspaceIdentity(payload?.context);
    if (!hasInitializedWorkspace) {
      hasInitializedWorkspace = true;
      activeWorkspaceKey = nextKey;
      if (nextKey) {
        if (workspaceSnapshots.has(nextKey)) {
          scheduler.switchWorkspace(workspaceSnapshots.get(nextKey), nextKey);
        } else if (workspaceSnapshots.size === 0 && legacySnapshot) {
          upsertWorkspaceSnapshot(workspaceSnapshots, nextKey, legacySnapshot);
        } else if (workspaceSnapshots.size > 0 && legacySnapshot) {
          scheduler.switchWorkspace(null, nextKey);
        }
      }
      return;
    }
    if (nextKey !== activeWorkspaceKey) {
      activeWorkspaceKey = nextKey;
      watcher.stop();
      const restored = nextKey ? (workspaceSnapshots.get(nextKey) ?? null) : null;
      scheduler.switchWorkspace(restored, nextKey);
    }
  });
  nextDisposables.push(workspaceSub);

  // Never await inside editor.save.before so explicit saves return immediately without blocking.
  const saveHookSub = orca.hooks.on('editor.save.before', (event) => {
    if (!event || typeof event !== 'object') {
      return undefined;
    }

    const eventWorkspaceKey =
      activeWorkspaceKey ??
      (typeof event.workspaceId === 'string' &&
      event.workspaceId.length > 0 &&
      !RESERVED_KEYS.has(event.workspaceId)
        ? event.workspaceId
        : null);

    const classification = classifyFile(event.path, event.languageId);
    if (classification.supported) {
      watcher.onBeforeSave({
        workspaceId: event.workspaceId ?? null,
        path: event.path,
        languageId: event.languageId ?? null,
        text: event.text
      });
      scheduler.scheduleUpdate({
        path: event.path,
        languageId: event.languageId,
        workspaceKey: eventWorkspaceKey,
        text: event.text
      });
    } else {
      watcher.stop();
      scheduler.hideImmediate('unsupported-file', getDisplayFileName(event.path));
    }

    return undefined;
  });
  nextDisposables.push(saveHookSub);

  disposables = nextDisposables;
}

export async function deactivate() {
  for (const sub of disposables) {
    try {
      sub?.dispose?.();
    } catch {
      // Ignore disposal errors during worker teardown.
    }
  }
  disposables = [];

  if (activeWatcher) {
    activeWatcher.dispose();
    activeWatcher = null;
  }

  if (activeScheduler) {
    activeScheduler.dispose();
    activeScheduler = null;
  }
}
