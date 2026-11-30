# Orca Markdown Word Counter

A Native Orca Plugin (`manifestVersion: 2`, `pluginApi: 1`) for [Stably AI Orca](https://github.com/stablyai/orca) that displays the word count of `.md` files in the bottom-right status bar and renders a multi-line MS Word statistics panel in the right sidebar.

## Features

- **Bottom-Right Status Bar Placement**: Contributes a clickable `statusBarItems` entry (`md-words`) rendered in Orca's bottom-right status strip immediately to the left of Keep PC Awake, Resource Usage, and Ports. Clicking it toggles the right sidebar.
- **Multi-Line Word Count Panel (`src/panel.tsx`)**: Renders each MS Word statistic on its own aligned row inside Orca's right sidebar (`Word Count` tab), synced through Orca's `storage:own` atom store:
  - `Words`
  - `Characters (no spaces)`
  - `Characters (with spaces)`
  - `Paragraphs`
  - `Lines`
- **Concise Hover Tooltip**: Shows a single-line summary (`1,250 words - Click to toggle Word Count sidebar`) compatible with Orca's `safePluginDisplayText` tooltip sanitizer.
- **Markdown-Only Visibility**: Appears only for `.md` files and immediately hides when saving non-Markdown files or switching workspaces. Starts hidden so non-Markdown sessions never flash an empty label.
- **Comprehensive Raw Counting**: Counts every character, word, paragraph, and line in the entire file buffer from index `0` to end, including YAML headers and code blocks.
- **Concurrency & Anti-Lag Design**:
  - Single-pass `O(N)` Unicode-aware scanner (handles CRLF/LF, Unicode whitespace, and UTF-16 surrogate pairs).
  - Monotonic job versioning (`currentJobId`) plus a single-flight coalescing IPC queue prevents out-of-order status bar and storage updates.
  - 300ms trailing debounce paired with a 1000ms maximum throttle ceiling prevents UI stutter during rapid saves.
  - Synchronous non-blocking `editor.save.before` hook return (`undefined`) so file saves are never delayed.

## Scope & Orca Host API Note

Under Orca Host API `1.10` (`pluginApi: 1`), plugin workers receive built-in editor buffer content via the `editor.save.before` hook (explicit saves) and workspace focus changes via `workspace.changed`. Real-time keystroke or tab-switch events from Orca's built-in editor are not yet exposed to plugins by the Orca host API; the counter therefore updates on `.md` file save and hides on non-`.md` save or workspace switch.

## Installation (Development Folder)

1. Open **Orca** (`>= 1.4.248`).
2. Go to **Settings -> Plugins** and click **Turn on plugins**.
3. Click **Development folders...** and select this `Orca/` directory.
4. Review and approve the `trusted-worker` profile along with `workspace:read` and `storage:own` capabilities.

Or load from the terminal using the Orca CLI:

```sh
orca plugin validate ./Orca
orca plugin dev load ./Orca
```

## Verification

Run syntax checks and the built-in Node test suite (`node >= 20`):

```sh
node --check Orca/src/stats.mjs Orca/src/scheduler.mjs Orca/src/main.mjs
npm --prefix Orca test
```
