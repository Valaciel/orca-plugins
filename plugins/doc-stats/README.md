# Document & Code Stats

A Native Orca Plugin (`manifestVersion: 2`, `pluginApi: 1`) for [Stably AI Orca](https://github.com/stablyai/orca) that shows a single configurable metric in the bottom-right status bar paired with a clean, display-only **Document & Code Stats** sidebar panel and native Orca Plugin Settings.

## Features

- **Adaptive Status Bar Indicator**:
  - **Prose / Text files** (`.md`, `.markdown`, `.txt`, `.rst`, `.adoc`, `.tex`, `.org`, plus extensionless/custom-extension files with explicit `markdown` `languageId` and pathless `plaintext` buffers): displays `{n} words` by default with a document icon.
  - **Code & Config files** (`.js`, `.ts`, `.tsx`, `.py`, `.go`, `.rs`, `.json`, `.yaml`, `.toml`, `.sh`, `.css`, `.html`, `Dockerfile`, `Makefile`, `.env*`, plus extensionless/custom-extension files with explicit `json`, `jsonc`, `yaml`, `toml`, `dockerfile`, `makefile`, or `dotenv` `languageId`): displays `{n} lines` by default with a code icon.
  - **Configurable Single-Metric Selector**: In **Settings -> Plugins -> Document & Code Stats**, independently pick which single metric appears in the status bar for Prose/Markdown (`Words`, `Lines`, `Estimated Tokens`, `Reading Time`, `Sentences`, `Characters (spaces)`) and Code/Config (`Lines`, `Code Lines`, `Estimated Tokens`, `Functions / Keys`, `Comment Lines`, `Characters (spaces)`), or hide the status bar item entirely.
  - **Binary & Plaintext Safety**: Guards known binary extensions, trailing-separator directory paths, and `>128`-character filenames using untruncated basename classification, and restricts `'plaintext'` fallback to pathless buffers so named binary/unknown files remain `Unsupported`.
  - Clicking the status bar item toggles Orca's right sidebar.
- **Structured Right-Sidebar Panel (`src/panel.tsx`)**:
  - **Display-Only Surface**: Keeps all toggles and configuration inside Orca's native Plugin Settings so the panel stays uncluttered.
  - **Overview KPIs**: Highlights primary metric (`Words` or `Lines`) alongside `Est. Tokens` (`~chars / charsPerToken`).
  - **Universal Section**: Default ON: `Lines`, `Chars (spaces)`, `Chars (no spaces)`, `Est. Tokens`, `File Size`. Opt-in OFF: `Longest Line`, `Avg. Line Length`, `Line Endings`, `Indentation`.
  - **Prose & Reading Section** *(only for prose files)*: Default ON: `Words`, `Paragraphs`, `Reading Time`, plus Markdown `Headings` and `Code Blocks`. Opt-in OFF: `Sentences`, `Avg. Words / Sent.`, `Speaking Time`, plus Markdown `Tasks` (`done / total`), `Links`, and `Images`.
  - **Code / Structure Section** *(only for code & config files)*: Default ON: `Code Lines`, `Comment Lines`, `Blank Lines`, plus `Functions / Classes` (source code) or `Keys` / `Top-level Keys` (JSON, YAML, TOML, config). Opt-in OFF: `Comment Ratio`, `TODO / FIXME`, `Imports`, and JSON `Max Depth`.
  - **Per-Workspace Isolation & Zero-Shift Stale State**: Snapshots are isolated per workspace (`docStatsByWorkspace`), so switching to a new project shows `Idle` until a file is saved there, while switching back restores that workspace's last-saved stats (marked `Inactive` with the notice anchored at the bottom of the panel so cards never shift vertically).
- **Native Plugin Settings & Bulk Reset**:
  - Exposed under **Settings -> Plugins -> Document & Code Stats** (`contributes.settings`, `settings:own` capability), including individual metric toggles, `Reading speed (WPM)`, `Characters per token`, and `Document & Code Stats: Reset Settings to Defaults` in the Command Palette.
  - Changing settings updates both the panel and status bar immediately from the stored snapshot without re-saving.
- **Opt-In Local Disk Watcher (`watchTrackedFileOnDisk`)**:
  - Event-driven single-file `fs.watch` (zero polling) that auto-refreshes local tracked files on Orca autosaves or external/agent edits, with `750ms` post-save suppression, content-hash deduplication, `5 MiB` file cap, atomic `rename` re-attachment, and automatic skipping of remote `ssh:` / `runtime:` workspaces as well as WSL/UNC paths (`\\wsl.localhost\...`, `\\wsl$\...`, `//...`).
- **Safe Long-Filename Handling & Concurrency Guards**:
  - Middle-ellipsis truncation (`getCompactFileName`, `compactFileName`), single-pass `O(N)` time / `O(1)` live-space scanners (zero full-document `.split()` allocations), CommonMark fenced code-block matching, runtime-portable UTF-8 byte counting, monotonic job versioning, `300ms` debounce + `1000ms` `maxWaitMs`, single-flight IPC serialization, and synchronous non-blocking `editor.save.before`.

## Verification

```sh
node --check src/settings.js src/stats.mjs src/scheduler.mjs src/watcher.mjs src/main.mjs
npm test
```

## Installation & Permissions

- Minimum Orca version: `1.4.248` (`execution: "trusted-worker"`).
- Required capabilities: `workspace:read`, `storage:own`, `settings:own` (updating from pre-`1.3.0` versions prompts once to grant `settings:own`).

## Changelog

See [CHANGELOG.md](CHANGELOG.md) for version-by-version release notes.
