export const STATUS_BAR_TEXT_MAX_LENGTH = 64;
export const STATUS_BAR_TOOLTIP_MAX_LENGTH = 256;

/**
 * Determine whether a file belongs to the Markdown (.md) filter.
 * Strictly matches .md files when a path is known; falls back to languageId only if path is absent.
 *
 * @param {string | null | undefined} filePath
 * @param {string | null | undefined} languageId
 * @returns {boolean}
 */
export function isMarkdownFile(filePath, languageId) {
  if (typeof filePath === 'string' && filePath.trim().length > 0) {
    return filePath.trim().toLowerCase().endsWith('.md');
  }
  return languageId === 'markdown';
}

/**
 * Check whether a Unicode code unit represents whitespace (ASCII or Unicode space/line separators).
 *
 * @param {number} code
 * @returns {boolean}
 */
function isWhitespaceCode(code) {
  if (
    code === 32 || // space
    code === 9 || // \t
    code === 10 || // \n
    code === 13 || // \r
    code === 11 || // \v
    code === 12 || // \f
    code === 160 || // NBSP
    code === 5760 || // Ogham space mark
    code === 8232 || // line separator
    code === 8233 || // paragraph separator
    code === 8239 || // narrow NBSP
    code === 8287 || // medium mathematical space
    code === 12288 || // ideographic space
    code === 65279 // BOM / ZWNBSP
  ) {
    return true;
  }
  return code >= 8192 && code <= 8202; // En quad .. hair space
}

/**
 * Compute full raw MS Word-style document statistics in a single O(N) pass.
 * Counts everything from index 0 to end, including YAML headers and code blocks.
 *
 * @param {string} text
 * @returns {{
 *   words: number,
 *   charactersNoSpaces: number,
 *   charactersWithSpaces: number,
 *   paragraphs: number,
 *   lines: number
 * }}
 */
export function computeDocumentStats(text) {
  if (typeof text !== 'string' || text.length === 0) {
    return {
      words: 0,
      charactersNoSpaces: 0,
      charactersWithSpaces: 0,
      paragraphs: 0,
      lines: 0
    };
  }

  const len = text.length;
  let words = 0;
  let charactersNoSpaces = 0;
  let charactersWithSpaces = 0;
  let lines = 1;
  let paragraphs = 0;

  let inWord = false;
  let inParagraph = false;
  let consecutiveNewlines = 0;

  for (let i = 0; i < len; i++) {
    const code = text.charCodeAt(i);

    // Collapse UTF-16 surrogate pairs so astral characters count as 1 character.
    if (code >= 0xd800 && code <= 0xdbff && i + 1 < len) {
      const next = text.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        i++;
      }
    }

    charactersWithSpaces++;

    const isCr = code === 13;
    const isLf = code === 10;
    const isLineSep = code === 8232 || code === 8233;

    if (isCr || isLf || isLineSep) {
      // Treat CRLF as one logical line break while preserving raw character counts.
      if (isCr && i + 1 < len && text.charCodeAt(i + 1) === 10) {
        charactersWithSpaces++;
        i++;
      }

      if (inWord) {
        inWord = false;
      }
      lines++;
      consecutiveNewlines++;
      if (consecutiveNewlines >= 2 && inParagraph) {
        inParagraph = false;
      }
      continue;
    }

    if (isWhitespaceCode(code)) {
      if (inWord) {
        inWord = false;
      }
      continue;
    }

    charactersNoSpaces++;
    if (!inWord) {
      inWord = true;
      words++;
    }
    if (!inParagraph) {
      inParagraph = true;
      paragraphs++;
    }
    consecutiveNewlines = 0;
  }

  return {
    words,
    charactersNoSpaces,
    charactersWithSpaces,
    paragraphs,
    lines
  };
}

/**
 * Format compact status bar text within Orca's 64-character limit.
 *
 * @param {{ words: number }} stats
 * @returns {string}
 */
export function formatStatusText(stats) {
  const formatted = stats.words.toLocaleString('en-US');
  const label = `${formatted} ${stats.words === 1 ? 'word' : 'words'}`;
  return label.length <= STATUS_BAR_TEXT_MAX_LENGTH
    ? label
    : `${formatted}w`.slice(0, STATUS_BAR_TEXT_MAX_LENGTH);
}

/**
 * Format concise single-line tooltip compatible with Orca's safePluginDisplayText
 * sanitizer and 256-character cap. Full multi-line MS Word metrics render in the panel.
 *
 * @param {{
 *   words: number,
 *   charactersNoSpaces?: number,
 *   charactersWithSpaces?: number,
 *   paragraphs?: number,
 *   lines?: number
 * }} stats
 * @returns {string}
 */
export function formatStatsTooltip(stats) {
  const summary = formatStatusText(stats);
  const full = `${summary} - Click to toggle Word Count sidebar`;
  if (full.length <= STATUS_BAR_TOOLTIP_MAX_LENGTH) {
    return full;
  }
  return summary.slice(0, STATUS_BAR_TOOLTIP_MAX_LENGTH);
}

/**
 * Extract a short display basename for the panel header without leaking full directory paths.
 *
 * @param {string | null | undefined} filePath
 * @returns {string}
 */
export function getDisplayFileName(filePath) {
  if (typeof filePath !== 'string' || filePath.trim().length === 0) {
    return 'Untitled.md';
  }
  const parts = filePath.trim().split(/[\\/]/);
  const base = parts[parts.length - 1] || 'Untitled.md';
  return base.slice(0, 64);
}
