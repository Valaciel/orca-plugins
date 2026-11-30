import { createStatusBarScheduler, DEFAULT_ITEM_ID } from './scheduler.mjs';
import { classifyFile, getDisplayFileName } from './stats.mjs';

export const STATS_STORAGE_KEY = 'docStats';

let activeScheduler = null;
let disposables = [];

function getWorkspaceIdentity(context) {
  if (!context || typeof context !== 'object') {
    return null;
  }
  return context.workspaceId ?? `${context.displayName ?? ''}\0${context.branch ?? ''}`;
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

  const scheduler = createStatusBarScheduler({
    itemId: DEFAULT_ITEM_ID,
    sendUpdate: async (payload, snapshot) => {
      await orca.host.call('statusBar.update', payload);
      if (snapshot !== null && orca.storage?.set) {
        try {
          await orca.storage.set(STATS_STORAGE_KEY, snapshot);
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

  // Hydrate previously persisted snapshot (if any) and mark inactive until a new save arrives.
  if (orca.storage?.get) {
    try {
      const existing = await orca.storage.get(STATS_STORAGE_KEY);
      if (existing && typeof existing === 'object' && existing.hasData && existing.stats) {
        scheduler.hydrateSnapshot(existing);
        if (existing.isCurrentFile) {
          await orca.storage.set(STATS_STORAGE_KEY, {
            ...existing,
            isCurrentFile: false,
            staleReason: 'session-start'
          });
        }
      }
    } catch {
      // Ignore storage read errors during startup hydration.
    }
  }

  // Start status bar hidden without overwriting persisted panel stats.
  scheduler.hideImmediate('startup');

  const workspaceSub = orca.events.on('workspace.changed', (payload) => {
    const nextKey = getWorkspaceIdentity(payload?.context);
    if (!hasInitializedWorkspace) {
      hasInitializedWorkspace = true;
      activeWorkspaceKey = nextKey;
      return;
    }
    if (nextKey !== activeWorkspaceKey) {
      activeWorkspaceKey = nextKey;
      scheduler.hideImmediate('workspace');
    }
  });

  // Never await inside editor.save.before so explicit saves return immediately without blocking.
  const saveHookSub = orca.hooks.on('editor.save.before', (event) => {
    if (!event || typeof event !== 'object') {
      return undefined;
    }

    const classification = classifyFile(event.path, event.languageId);
    if (classification.supported) {
      scheduler.scheduleUpdate({
        path: event.path,
        languageId: event.languageId,
        text: event.text
      });
    } else {
      scheduler.hideImmediate('unsupported-file', getDisplayFileName(event.path));
    }

    return undefined;
  });

  disposables = [workspaceSub, saveHookSub];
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

  if (activeScheduler) {
    activeScheduler.dispose();
    activeScheduler = null;
  }
}
