# Document & Code Stats

A Native Orca Plugin (`manifestVersion: 2`, `pluginApi: 1`) for [Stably AI Orca](https://github.com/stablyai/orca) that shows prose word counts (`{n} words`) and code/config line counts (`{n} lines`) in the bottom-right status bar, paired with an organized **Document & Code Stats** sidebar panel.

## Features

- **Adaptive Status Bar Indicator**:
  - **Prose / Text files** (`.md`, `.markdown`, `.txt`, `.rst`, `.adoc`, `.tex`, `.org`, plus extensionless/custom-extension files with explicit `markdown` `languageId` and pathless `plaintext` buffers): displays `{n} words` with a document icon.
  - **Code & Config files** (`.js`, `.ts`, `.tsx`, `.py`, `.go`, `.rs`, `.json`, `.yaml`, `.toml`, `.sh`, `.css`, `.html`, `Dockerfile`, `Makefile`, `.env*`, plus extensionless/custom-extension files with explicit `json`, `jsonc`, `yaml`, `toml`, `dockerfile`, `makefile`, or `dotenv` `languageId`): displays `{n} lines` with a code icon.
  - **Binary & Plaintext Safety**: Guards known binary extensions, trailing-separator directory paths, and `>128`-character filenames using untruncated basename classification, and restricts `'plaintext'` fallback to pathless buffers so named binary/unknown files remain `Unsupported`.
  - Clicking the status bar item toggles Orca's right sidebar.
- **Structured Right-Sidebar Panel (`src/panel.tsx`)**:
  - **Overview KPIs**: Highlights primary metric (`Words` or `Lines`) alongside `Est. Tokens` (`~chars / 4`).
  - **Universal Section**: `Lines`, `Characters (with spaces)`, `Characters (no spaces)`, `Estimated Tokens`, and `File Size`.
  - **Prose & Reading Section** *(only for prose files)*: `Words`, `Paragraphs`, `Reading Time`, plus Markdown `Headings` and `Code Blocks`.
  - **Code / Structure Section** *(only for code & config files)*: `Code Lines`, `Comment Lines`, `Blank Lines`, plus `Functions / Classes` (source code) or `Keys` / `Top-level Keys` (JSON, YAML, TOML, config).
- **Non-Destructive Stale State**: Saving an unsupported file or switching workspaces hides the status bar item while preserving the last tracked file's statistics in the panel with an explicit status notice instead of wiping the view.
- **Safe Long-Filename Handling**: Uses middle-ellipsis truncation preserving the file extension (`getCompactFileName` and `compactFileName`) with strict `maxLength` bounds clamping (`0`, negative, small, and `NaN` limits) and native CSS `truncate` on text lines, keeping badges strictly to short labels (`Idle`, `Active`, `Inactive`, and language badges such as `Markdown`, `TypeScript`, `JSON`).
- **Concurrency, Portability & Defensive Guards**: Single-pass `O(N)` time / `O(1)` live-space streaming line scanners (zero full-document `split()` array allocations, zero-allocation Markdown scanner, bounded `O(N)` block-comment scanning, and hoisted bounded JSON parsing) with Unicode line-separator parity (`\u2028`, `\u2029`), CommonMark fenced code-block matching, runtime-portable UTF-8 byte counting (`Buffer`, `TextEncoder`, and pure-JS fallback), monotonic job versioning (`currentJobId`), 300ms trailing debounce + 1000ms `maxWaitMs` throttle ceiling, single-flight IPC serialization with in-flight deduplication protection, guarded `onError` callback execution, defensive null/malformed input guards across `stats`, `scheduler`, and `panel`, full queue/snapshot cleanup on `dispose()`, and synchronous non-blocking `editor.save.before`.

## Verification

```sh
node --check src/stats.mjs src/scheduler.mjs src/main.mjs
npm test
```
