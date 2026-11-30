export const STATUS_BAR_TEXT_MAX_LENGTH = 64;
export const STATUS_BAR_TOOLTIP_MAX_LENGTH = 256;
export const MAX_DISPLAY_FILE_NAME_LENGTH = 128;

const PROSE_EXTENSIONS = new Map([
  ['.md', { subtype: 'markdown', label: 'Markdown' }],
  ['.markdown', { subtype: 'markdown', label: 'Markdown' }],
  ['.txt', { subtype: 'text', label: 'Text' }],
  ['.rst', { subtype: 'text', label: 'reStructuredText' }],
  ['.adoc', { subtype: 'text', label: 'AsciiDoc' }],
  ['.tex', { subtype: 'text', label: 'LaTeX' }],
  ['.org', { subtype: 'text', label: 'Org' }]
]);

const CODE_EXTENSIONS = new Map([
  ['.js', { commentStyle: 'c', label: 'JavaScript' }],
  ['.jsx', { commentStyle: 'c', label: 'JSX' }],
  ['.mjs', { commentStyle: 'c', label: 'JavaScript' }],
  ['.cjs', { commentStyle: 'c', label: 'JavaScript' }],
  ['.ts', { commentStyle: 'c', label: 'TypeScript' }],
  ['.tsx', { commentStyle: 'c', label: 'TSX' }],
  ['.mts', { commentStyle: 'c', label: 'TypeScript' }],
  ['.cts', { commentStyle: 'c', label: 'TypeScript' }],
  ['.go', { commentStyle: 'c', label: 'Go' }],
  ['.rs', { commentStyle: 'c', label: 'Rust' }],
  ['.java', { commentStyle: 'c', label: 'Java' }],
  ['.kt', { commentStyle: 'c', label: 'Kotlin' }],
  ['.kts', { commentStyle: 'c', label: 'Kotlin' }],
  ['.cs', { commentStyle: 'c', label: 'C#' }],
  ['.c', { commentStyle: 'c', label: 'C' }],
  ['.h', { commentStyle: 'c', label: 'C Header' }],
  ['.cpp', { commentStyle: 'c', label: 'C++' }],
  ['.hpp', { commentStyle: 'c', label: 'C++ Header' }],
  ['.cc', { commentStyle: 'c', label: 'C++' }],
  ['.hh', { commentStyle: 'c', label: 'C++ Header' }],
  ['.swift', { commentStyle: 'c', label: 'Swift' }],
  ['.scala', { commentStyle: 'c', label: 'Scala' }],
  ['.dart', { commentStyle: 'c', label: 'Dart' }],
  ['.php', { commentStyle: 'c', label: 'PHP' }],
  ['.css', { commentStyle: 'c', label: 'CSS' }],
  ['.scss', { commentStyle: 'c', label: 'SCSS' }],
  ['.less', { commentStyle: 'c', label: 'Less' }],
  ['.py', { commentStyle: 'python', label: 'Python' }],
  ['.pyw', { commentStyle: 'python', label: 'Python' }],
  ['.rb', { commentStyle: 'hash', label: 'Ruby' }],
  ['.sh', { commentStyle: 'hash', label: 'Shell' }],
  ['.bash', { commentStyle: 'hash', label: 'Bash' }],
  ['.zsh', { commentStyle: 'hash', label: 'Zsh' }],
  ['.fish', { commentStyle: 'hash', label: 'Fish' }],
  ['.ps1', { commentStyle: 'hash', label: 'PowerShell' }],
  ['.r', { commentStyle: 'hash', label: 'R' }],
  ['.pl', { commentStyle: 'hash', label: 'Perl' }],
  ['.pm', { commentStyle: 'hash', label: 'Perl' }],
  ['.sql', { commentStyle: 'sql', label: 'SQL' }],
  ['.lua', { commentStyle: 'lua', label: 'Lua' }],
  ['.html', { commentStyle: 'html', label: 'HTML' }],
  ['.htm', { commentStyle: 'html', label: 'HTML' }],
  ['.xml', { commentStyle: 'html', label: 'XML' }],
  ['.svg', { commentStyle: 'html', label: 'SVG' }],
  ['.vue', { commentStyle: 'html', label: 'Vue' }],
  ['.svelte', { commentStyle: 'html', label: 'Svelte' }]
]);

const CONFIG_EXTENSIONS = new Map([
  ['.json', { subtype: 'json', commentStyle: 'none', label: 'JSON' }],
  ['.jsonc', { subtype: 'json', commentStyle: 'c', label: 'JSONC' }],
  ['.json5', { subtype: 'json', commentStyle: 'c', label: 'JSON5' }],
  ['.yaml', { subtype: 'yaml', commentStyle: 'hash', label: 'YAML' }],
  ['.yml', { subtype: 'yaml', commentStyle: 'hash', label: 'YAML' }],
  ['.toml', { subtype: 'toml', commentStyle: 'hash', label: 'TOML' }],
  ['.ini', { subtype: 'ini', commentStyle: 'ini', label: 'INI' }],
  ['.env', { subtype: 'env', commentStyle: 'hash', label: 'Env' }],
  ['.conf', { subtype: 'ini', commentStyle: 'hash', label: 'Config' }],
  ['.cfg', { subtype: 'ini', commentStyle: 'hash', label: 'Config' }],
  ['.properties', { subtype: 'ini', commentStyle: 'hash', label: 'Properties' }]
]);

const SPECIAL_BASENAMES = new Map([
  ['dockerfile', { category: 'code', subtype: 'source', commentStyle: 'hash', label: 'Dockerfile' }],
  ['makefile', { category: 'code', subtype: 'source', commentStyle: 'hash', label: 'Makefile' }],
  ['.env', { category: 'config', subtype: 'env', commentStyle: 'hash', label: 'Env' }]
]);

const DEFINITION_PATTERNS = [
  /^(?:export\s+(?:default\s+)?)?(?:async\s+)?function\b/,
  /^(?:export\s+(?:default\s+)?)?(?:abstract\s+)?class\b/,
  /^(?:export\s+)?(?:interface|type|enum)\s+[A-Za-z_]/,
  /^(?:export\s+)?(?:const|let|var)\s+[A-Za-z_$][A-Za-z0-9_$]*\s*=\s*(?:async\s*)?(?:\([^)]*\)|[A-Za-z_$][A-Za-z0-9_$]*)\s*=>/,
  /^(?:async\s+)?def\s+[A-Za-z_]/,
  /^(?:pub(?:\([^)]*\))?\s+)?(?:async\s+)?fn\s+[A-Za-z_]/,
  /^(?:pub(?:\([^)]*\))?\s+)?(?:struct|enum|trait|impl)\b/,
  /^func\s+(?:\([^)]+\)\s*)?[A-Za-z_]/,
  /^(?:public|private|protected|internal)?\s*(?:static\s+)?(?:final\s+)?(?:async\s+)?(?:class|interface|enum|record|struct)\s+[A-Za-z_]/,
  /^(?:local\s+)?function\s+[A-Za-z_]/,
  /^[A-Za-z_][A-Za-z0-9_]*\s*\(\)\s*\{/
];

const CONFIG_KEY_PATTERN = /^(?:-\s+)?(?:"[^"]+"|'[^']+'|[A-Za-z0-9_.-]+)\s*[:=]/;
const MARKDOWN_HEADING_PATTERN = /^#{1,6}(?:\s|$)/;
const MARKDOWN_FENCE_PATTERN = /^(`{3,}|~{3,})/;

/**
 * Extract basename cleanly without exposing directory paths.
 *
 * @param {string | null | undefined} filePath
 * @returns {string}
 */
export function getDisplayFileName(filePath) {
  if (typeof filePath !== 'string' || filePath.trim().length === 0) {
    return 'Untitled';
  }
  const parts = filePath.trim().split(/[\\/]/);
  const base = parts[parts.length - 1] || 'Untitled';
  return base.slice(0, MAX_DISPLAY_FILE_NAME_LENGTH);
}

/**
 * Middle-truncate long filenames while preserving the extension so narrow badges/headers never break.
 *
 * @param {string} fileName
 * @param {number} [maxLength]
 * @returns {string}
 */
export function getCompactFileName(fileName, maxLength = 36) {
  if (typeof fileName !== 'string' || fileName.length === 0) {
    return 'Untitled';
  }
  if (fileName.length <= maxLength) {
    return fileName;
  }
  const dotIdx = fileName.lastIndexOf('.');
  const ext = dotIdx > 0 && fileName.length - dotIdx <= 12 ? fileName.slice(dotIdx) : '';
  const available = Math.max(8, maxLength - ext.length - 3);
  const headLen = Math.ceil(available * 0.65);
  const tailLen = Math.max(0, available - headLen);
  const stem = ext ? fileName.slice(0, dotIdx) : fileName;
  const tail = tailLen > 0 ? stem.slice(-tailLen) : '';
  return `${stem.slice(0, headLen)}...${tail}${ext}`;
}

/**
 * Classify a document into prose, code, config, or unsupported.
 *
 * @param {string | null | undefined} filePath
 * @param {string | null | undefined} languageId
 * @returns {{
 *   supported: boolean,
 *   category: 'prose' | 'code' | 'config' | null,
 *   subtype: string | null,
 *   commentStyle: 'c' | 'python' | 'hash' | 'sql' | 'lua' | 'html' | 'ini' | 'none',
 *   label: string
 * }}
 */
export function classifyFile(filePath, languageId) {
  const trimmedPath = typeof filePath === 'string' ? filePath.trim() : '';
  const name = trimmedPath.length > 0 ? getDisplayFileName(trimmedPath).toLowerCase() : '';
  if (name) {
    if (SPECIAL_BASENAMES.has(name)) {
      return { supported: true, ...SPECIAL_BASENAMES.get(name) };
    }
    if (name.startsWith('.env.')) {
      return {
        supported: true,
        category: 'config',
        subtype: 'env',
        commentStyle: 'hash',
        label: 'Env'
      };
    }
    const dotIdx = name.lastIndexOf('.');
    const ext = dotIdx >= 0 ? name.slice(dotIdx) : '';

    if (PROSE_EXTENSIONS.has(ext)) {
      const info = PROSE_EXTENSIONS.get(ext);
      return {
        supported: true,
        category: 'prose',
        subtype: info.subtype,
        commentStyle: 'none',
        label: info.label
      };
    }
    if (CODE_EXTENSIONS.has(ext)) {
      const info = CODE_EXTENSIONS.get(ext);
      return {
        supported: true,
        category: 'code',
        subtype: 'source',
        commentStyle: info.commentStyle,
        label: info.label
      };
    }
    if (CONFIG_EXTENSIONS.has(ext)) {
      const info = CONFIG_EXTENSIONS.get(ext);
      return {
        supported: true,
        category: 'config',
        subtype: info.subtype,
        commentStyle: info.commentStyle,
        label: info.label
      };
    }
    return {
      supported: false,
      category: null,
      subtype: null,
      commentStyle: 'none',
      label: 'Unsupported'
    };
  }

  if (languageId === 'markdown') {
    return {
      supported: true,
      category: 'prose',
      subtype: 'markdown',
      commentStyle: 'none',
      label: 'Markdown'
    };
  }
  if (languageId === 'plaintext') {
    return {
      supported: true,
      category: 'prose',
      subtype: 'text',
      commentStyle: 'none',
      label: 'Text'
    };
  }
  if (languageId === 'json' || languageId === 'jsonc') {
    return {
      supported: true,
      category: 'config',
      subtype: 'json',
      commentStyle: languageId === 'jsonc' ? 'c' : 'none',
      label: languageId.toUpperCase()
    };
  }

  return {
    supported: false,
    category: null,
    subtype: null,
    commentStyle: 'none',
    label: 'Unsupported'
  };
}

function isWhitespaceCode(code) {
  if (
    code === 32 ||
    code === 9 ||
    code === 10 ||
    code === 13 ||
    code === 11 ||
    code === 12 ||
    code === 160 ||
    code === 5760 ||
    code === 8232 ||
    code === 8233 ||
    code === 8239 ||
    code === 8287 ||
    code === 12288 ||
    code === 65279
  ) {
    return true;
  }
  return code >= 8192 && code <= 8202;
}

/**
 * Compute universal raw counts in a single O(N) pass.
 *
 * @param {string} text
 * @param {boolean} includeProseCounts
 */
function scanRawText(text, includeProseCounts) {
  if (typeof text !== 'string' || text.length === 0) {
    return {
      lines: 0,
      charactersWithSpaces: 0,
      charactersNoSpaces: 0,
      words: 0,
      paragraphs: 0
    };
  }

  const len = text.length;
  let lines = 1;
  let charactersWithSpaces = 0;
  let charactersNoSpaces = 0;
  let words = 0;
  let paragraphs = 0;

  let inWord = false;
  let inParagraph = false;
  let consecutiveNewlines = 0;

  for (let i = 0; i < len; i++) {
    const code = text.charCodeAt(i);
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
    if (includeProseCounts) {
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
  }

  return {
    lines,
    charactersWithSpaces,
    charactersNoSpaces,
    words,
    paragraphs
  };
}

function scanMarkdownExtras(text) {
  if (!text) {
    return { headings: 0, codeBlocks: 0 };
  }
  const lines = text.split(/\r\n|\r|\n/);
  let headings = 0;
  let codeBlocks = 0;
  let activeFence = null;

  for (const rawLine of lines) {
    const trimmed = rawLine.trimStart();
    const fenceMatch = MARKDOWN_FENCE_PATTERN.exec(trimmed);
    if (fenceMatch) {
      const marker = fenceMatch[1];
      if (!activeFence) {
        activeFence = marker[0];
        codeBlocks++;
      } else if (activeFence === marker[0]) {
        activeFence = null;
      }
      continue;
    }
    if (!activeFence && MARKDOWN_HEADING_PATTERN.test(trimmed)) {
      headings++;
    }
  }

  return { headings, codeBlocks };
}

function countJsonKeysBounded(text) {
  if (text.length > 2 * 1024 * 1024) {
    return null;
  }
  try {
    const parsed = JSON.parse(text);
    if (typeof parsed !== 'object' || parsed === null) {
      return { keys: 0, topLevelKeys: 0 };
    }
    const topLevelKeys = Array.isArray(parsed) ? 0 : Object.keys(parsed).length;
    let keys = 0;
    const stack = [parsed];
    while (stack.length > 0) {
      const curr = stack.pop();
      if (Array.isArray(curr)) {
        for (let i = 0; i < curr.length; i++) {
          const item = curr[i];
          if (typeof item === 'object' && item !== null) {
            stack.push(item);
          }
        }
      } else if (typeof curr === 'object' && curr !== null) {
        const objKeys = Object.keys(curr);
        keys += objKeys.length;
        for (const k of objKeys) {
          const val = curr[k];
          if (typeof val === 'object' && val !== null) {
            stack.push(val);
          }
        }
      }
    }
    return { keys, topLevelKeys };
  } catch {
    return null;
  }
}

function scanCodeAndConfigMetrics(text, classification) {
  if (!text) {
    return {
      codeLines: 0,
      commentLines: 0,
      blankLines: 0,
      definitions: 0,
      keys: 0,
      topLevelKeys: null
    };
  }

  const lines = text.split(/\r\n|\r|\n/);
  const style = classification.commentStyle;
  let blankLines = 0;
  let commentLines = 0;
  let codeLines = 0;
  let definitions = 0;
  let lineKeyCount = 0;

  let blockEnd = null;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (trimmed.length === 0) {
      if (blockEnd !== null) {
        commentLines++;
      } else {
        blankLines++;
      }
      continue;
    }

    if (blockEnd !== null) {
      commentLines++;
      const endIdx = trimmed.indexOf(blockEnd);
      if (endIdx !== -1) {
        blockEnd = null;
      }
      continue;
    }

    let isComment = false;
    if (style === 'c') {
      if (trimmed.startsWith('//')) {
        isComment = true;
      } else if (trimmed.startsWith('/*')) {
        isComment = true;
        if (!trimmed.includes('*/', 2)) {
          blockEnd = '*/';
        }
      }
    } else if (style === 'python') {
      if (trimmed.startsWith('#')) {
        isComment = true;
      } else if (trimmed.startsWith('"""') || trimmed.startsWith("'''")) {
        const quote = trimmed.slice(0, 3);
        isComment = true;
        if (trimmed.indexOf(quote, 3) === -1) {
          blockEnd = quote;
        }
      }
    } else if (style === 'hash') {
      if (trimmed.startsWith('#')) {
        isComment = true;
      }
    } else if (style === 'ini') {
      if (trimmed.startsWith('#') || trimmed.startsWith(';')) {
        isComment = true;
      }
    } else if (style === 'sql') {
      if (trimmed.startsWith('--')) {
        isComment = true;
      } else if (trimmed.startsWith('/*')) {
        isComment = true;
        if (!trimmed.includes('*/', 2)) {
          blockEnd = '*/';
        }
      }
    } else if (style === 'lua') {
      if (trimmed.startsWith('--[[')) {
        isComment = true;
        if (!trimmed.includes(']]', 4)) {
          blockEnd = ']]';
        }
      } else if (trimmed.startsWith('--')) {
        isComment = true;
      }
    } else if (style === 'html') {
      if (trimmed.startsWith('<!--')) {
        isComment = true;
        if (!trimmed.includes('-->', 4)) {
          blockEnd = '-->';
        }
      }
    }

    if (isComment) {
      commentLines++;
      continue;
    }

    codeLines++;

    if (classification.category === 'code') {
      for (const pat of DEFINITION_PATTERNS) {
        if (pat.test(trimmed)) {
          definitions++;
          break;
        }
      }
    } else if (classification.category === 'config') {
      if (CONFIG_KEY_PATTERN.test(trimmed)) {
        lineKeyCount++;
      }
    }
  }

  let keys = lineKeyCount;
  let topLevelKeys = null;
  if (classification.subtype === 'json') {
    const parsedJsonCounts = countJsonKeysBounded(text);
    if (parsedJsonCounts !== null) {
      keys = parsedJsonCounts.keys;
      topLevelKeys = parsedJsonCounts.topLevelKeys;
    }
  }

  return {
    codeLines,
    commentLines,
    blankLines,
    definitions,
    keys,
    topLevelKeys
  };
}

/**
 * Compute full universal + category-specific statistics for a document.
 *
 * @param {string} text
 * @param {ReturnType<typeof classifyFile>} [classification]
 */
export function computeDocumentStats(text, classification = { category: 'prose', subtype: 'markdown', commentStyle: 'none' }) {
  const safeText = typeof text === 'string' ? text : '';
  const includeProse = classification.category === 'prose';
  const raw = scanRawText(safeText, includeProse);
  const bytes = Buffer.byteLength(safeText, 'utf8');
  const estimatedTokens =
    raw.charactersWithSpaces === 0 ? 0 : Math.ceil(raw.charactersWithSpaces / 4);

  const universal = {
    lines: raw.lines,
    charactersWithSpaces: raw.charactersWithSpaces,
    charactersNoSpaces: raw.charactersNoSpaces,
    estimatedTokens,
    bytes
  };

  if (includeProse) {
    const readingTimeMinutes = raw.words === 0 ? 0 : Math.max(1, Math.ceil(raw.words / 200));
    const prose = {
      words: raw.words,
      paragraphs: raw.paragraphs,
      readingTimeMinutes
    };
    if (classification.subtype === 'markdown') {
      const md = scanMarkdownExtras(safeText);
      prose.headings = md.headings;
      prose.codeBlocks = md.codeBlocks;
    }
    return { ...universal, prose, code: null };
  }

  const code = scanCodeAndConfigMetrics(safeText, classification);
  return { ...universal, prose: null, code };
}

/**
 * Format compact byte sizes for display.
 *
 * @param {number} bytes
 * @returns {string}
 */
export function formatByteSize(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return '0 B';
  }
  if (bytes < 1024) {
    return `${bytes.toLocaleString('en-US')} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * Format compact status bar text within Orca's 64-character limit.
 * Prose files show "{n} words"; code/config files show "{n} lines".
 *
 * @param {ReturnType<typeof computeDocumentStats>} stats
 * @param {'prose' | 'code' | 'config'} category
 * @returns {string}
 */
export function formatStatusText(stats, category = 'prose') {
  if (category === 'prose') {
    const count = stats.prose?.words ?? 0;
    const formatted = count.toLocaleString('en-US');
    const label = `${formatted} ${count === 1 ? 'word' : 'words'}`;
    return label.length <= STATUS_BAR_TEXT_MAX_LENGTH
      ? label
      : `${formatted}w`.slice(0, STATUS_BAR_TEXT_MAX_LENGTH);
  }

  const count = stats.lines ?? 0;
  const formatted = count.toLocaleString('en-US');
  const label = `${formatted} ${count === 1 ? 'line' : 'lines'}`;
  return label.length <= STATUS_BAR_TEXT_MAX_LENGTH
    ? label
    : `${formatted}L`.slice(0, STATUS_BAR_TEXT_MAX_LENGTH);
}

/**
 * Format concise single-line tooltip compatible with Orca's safePluginDisplayText
 * sanitizer and 256-character cap.
 *
 * @param {ReturnType<typeof computeDocumentStats>} stats
 * @param {'prose' | 'code' | 'config'} category
 * @param {string} [languageLabel]
 * @returns {string}
 */
export function formatStatsTooltip(stats, category = 'prose', languageLabel = '') {
  const summary = formatStatusText(stats, category);
  const tokens = `~${stats.estimatedTokens.toLocaleString('en-US')} tokens`;
  const prefix = languageLabel ? `${languageLabel}: ${summary}` : summary;
  const full = `${prefix} (${tokens}) - Click to toggle Document & Code Stats sidebar`;
  if (full.length <= STATUS_BAR_TOOLTIP_MAX_LENGTH) {
    return full;
  }
  return `${prefix} (${tokens})`.slice(0, STATUS_BAR_TOOLTIP_MAX_LENGTH);
}
