# Changelog

All notable changes to **Document & Code Stats** (`valaciel.doc-stats`) are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.3.2] - 2026-12-07

### Added
- Per-workspace snapshot isolation via `docStatsByWorkspace` (40-workspace LRU cache with prototype-pollution key filtering), keeping each project's `lastSaved` snapshot independent.
- Startup `workspace.readContext` hydration and `workspace.changed` workspace-key fallback so switching projects immediately displays `Idle` for projects with no saved file yet, while restoring each previously visited workspace's own last-saved stats upon returning.

## [1.3.1] - 2026-12-07

### Fixed
- Automatically skipped WSL UNC paths (`\\wsl.localhost\...`, `\\wsl$\...`) and network/POSIX UNC paths (`//...`) in `watchTrackedFileOnDisk` (`isReadableLocalPath` and `createWorkspaceLocalityChecker`) because Windows Node `fs.watch` triggers `EISDIR` on 9P/UNC file paths.
- Quietly suppressed expected non-fatal filesystem watcher errors (`EISDIR`, `ENOTSUP`, `EINVAL`, `EROFS`, `ENOENT`) so unsupported virtual or transient paths fail cleanly without noisy error logs.

## [1.3.0] - 2026-12-07

### Added
- Native Orca Plugin Settings (`36` entries in `orca-plugin.json`, `settings:own` capability, `src/settings.js`) exposed under **Settings -> Plugins -> Document & Code Stats**, including single-metric per-category status bar selectors (`Universal`, `Prose`, `Code`, `Markdown`), reading speed (`WPM`), characters per token, and individual panel metric toggles.
- Bulk `Document & Code Stats: Reset Settings to Defaults` command in the Command Palette (`reset-settings`).
- Opt-in local single-file watcher (`src/watcher.mjs`, disabled by default via `watchTrackedFileOnDisk`) that auto-refreshes local tracked files on Orca autosaves or external edits with `750ms` post-save suppression, SHA-256 content-hash deduplication, `5 MiB` file cap, atomic rename re-attachment, and skipping of remote `ssh:` / `runtime:` workspaces.
- Display-only Option A inline cards panel layout (`src/panel.tsx`) with bottom-anchored `StaleNotice` so switching away from a workspace does not shift metric cards vertically.
- Single-pass `O(N)` time / `O(1)` live-space opt-in streaming metrics in `src/stats.mjs`.

## [1.2.8] - 2026-12-04

### Fixed
- Preserved untruncated basenames for file classification before middle-ellipsis truncation, treated pathless documents as `plaintext`, checked binary extensions before `.env.*` suffixes, rejected trailing-slash directory paths, and added unambiguous `languageId` fallback.

## [1.2.7] - 2026-12-04

### Changed
- Replaced full-document `.split()` allocations with zero-allocation `O(1)`-space single-pass streaming scanners and hoisted `<= 2 MB` JSON key counting.

## [1.2.6] - 2026-12-04

### Fixed
- Added strict `maxLength` bounds, Unicode line separator (`\u2028`, `\u2029`) handling, CommonMark fenced code-block matching, runtime-portable UTF-8 byte counting, and null/malformed input guards.

## [1.2.5] - 2026-12-04

### Fixed
- Hardened the scheduler (`safeOnError`, retryability preservation, `!inFlight` deduplication race fix, and `dispose()` cleanup).

## [1.2.4] - 2026-12-01

### Changed
- Improved sidebar panel layout with adaptive `Box` dual-column alignment and equal card heights.

## [1.2.2] - 2026-11-30

### Fixed
- Restored `<Grid columns={2} gap="sm">` KPI card grid and shortened Universal metric labels for compact panels.

## [1.2.1] - 2026-11-30

### Fixed
- Adjusted narrow/compact card wrapping and wide grid spacing in `src/panel.tsx`.

## [1.2.0] - 2026-11-30

### Added
- Initial `valaciel.doc-stats` release (`Document & Code Stats`, evolved from `md-word-counter` `1.0.22`): added prose, code, and structured config classification, token estimates, bottom-right status bar readout, structured sidebar panel, stale-state preservation, and plugin catalog assets.
