import {
  DEFAULT_SPEAKING_SPEED_WPM,
  estimateMinutes,
  estimateTokens,
  normalizeSettings
} from './settings.js';

export const STATUS_BAR_TEXT_MAX_LENGTH = 64;
export const STATUS_BAR_TOOLTIP_MAX_LENGTH = 256;
export const MAX_DISPLAY_FILE_NAME_LENGTH = 128;
const DEFAULT_COMPACT_FILE_NAME_LENGTH = 36;
const DEFAULT_CLASSIFICATION = {
  category: 'prose',
  subtype: 'markdown',
  commentStyle: 'none'
};

let utf8Encoder = null;

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function toNonNegativeCount(value) {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0;
}

function countUtf8BytesFallback(text) {
  let bytes = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code < 0x80) {
      bytes += 1;
    } else if (code < 0x800) {
      bytes += 2;
    } else if (code >= 0xd800 && code <= 0xdbff && i + 1 < text.length) {
      const next = text.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        bytes += 4;
        i++;
      } else {
        bytes += 3;
      }
    } else {
      bytes += 3;
    }
  }
  return bytes;
}

function getUtf8ByteLength(text) {
  if (typeof Buffer === 'function' && typeof Buffer.byteLength === 'function') {
    return Buffer.byteLength(text, 'utf8');
  }
  if (typeof TextEncoder === 'function') {
    utf8Encoder ??= new TextEncoder();
    return utf8Encoder.encode(text).byteLength;
  }
  return countUtf8BytesFallback(text);
}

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

const BINARY_EXTENSIONS = new Set([
  '.png', '.jpg', '.jpeg', '.gif', '.webp', '.ico', '.bmp', '.tiff', '.avif',
  '.pdf', '.zip', '.gz', '.tar', '.tgz', '.bz2', '.xz', '.7z', '.rar',
  '.woff', '.woff2', '.ttf', '.otf', '.eot',
  '.mp3', '.wav', '.ogg', '.flac', '.mp4', '.webm', '.mov', '.avi',
  '.exe', '.dll', '.so', '.dylib', '.bin', '.dat', '.wasm', '.pyc', '.class', '.o', '.a'
]);

const UNAMBIGUOUS_LANGUAGE_IDS = new Map([
  ['markdown', { category: 'prose', subtype: 'markdown', commentStyle: 'none', label: 'Markdown' }],
  ['json', { category: 'config', subtype: 'json', commentStyle: 'none', label: 'JSON' }],
  ['jsonc', { category: 'config', subtype: 'json', commentStyle: 'c', label: 'JSONC' }],
  ['yaml', { category: 'config', subtype: 'yaml', commentStyle: 'hash', label: 'YAML' }],
  ['toml', { category: 'config', subtype: 'toml', commentStyle: 'hash', label: 'TOML' }],
  ['dockerfile', { category: 'code', subtype: 'source', commentStyle: 'hash', label: 'Dockerfile' }],
  ['makefile', { category: 'code', subtype: 'source', commentStyle: 'hash', label: 'Makefile' }],
  ['dotenv', { category: 'config', subtype: 'env', commentStyle: 'hash', label: 'Env' }]
]);

const UNSUPPORTED_CLASSIFICATION = Object.freeze({
  supported: false,
  category: null,
  subtype: null,
  commentStyle: 'none',
  label: 'Unsupported'
});

function lookupExtension(ext) {
  const prose = PROSE_EXTENSIONS.get(ext);
  if (prose) {
    return { category: 'prose', subtype: prose.subtype, commentStyle: 'none', label: prose.label };
  }
  const code = CODE_EXTENSIONS.get(ext);
  if (code) {
    return { category: 'code', subtype: 'source', commentStyle: code.commentStyle, label: code.label };
  }
  const config = CONFIG_EXTENSIONS.get(ext);
  if (config) {
    return { category: 'config', subtype: config.subtype, commentStyle: config.commentStyle, label: config.label };
  }
  return null;
}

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

const IMPORT_PATTERNS = [
  /^import\s+(?:type\s+)?(?:\{|["']|[A-Za-z_$*])/,
  /^import\s*\(/,
  /^from\s+\S+\s+import\b/,
  /^(?:const|let|var)\s+.+=\s*require\(/,
  /^require\s+['"]/,
  /^#\s*include\s+[<"]/,
  /^use\s+[A-Za-z_:]/,
  /^using\s+[A-Za-z_]/,
  /^source\s+\S+/
];

const TODO_TOKENS = ['TODO', 'FIXME', 'HACK', 'XXX'];

const CONFIG_KEY_PATTERN = /^(?:-\s+)?(?:"[^"]+"|'[^']+'|[A-Za-z0-9_.-]+)\s*[:=]/;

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
export function getCompactFileName(fileName, maxLength = DEFAULT_COMPACT_FILE_NAME_LENGTH) {
  const safeName = typeof fileName === 'string' && fileName.length > 0 ? fileName : 'Untitled';
  if (maxLength === Infinity) {
    return safeName;
  }
  const rawLimit =
    typeof maxLength === 'number' && !Number.isNaN(maxLength)
      ? maxLength
      : DEFAULT_COMPACT_FILE_NAME_LENGTH;
  const limit = Math.floor(rawLimit);
  if (limit <= 0) {
    return '';
  }
  if (safeName.length <= limit) {
    return safeName;
  }
  if (limit <= 3) {
    return safeName.slice(0, limit);
  }
  const dotIdx = safeName.lastIndexOf('.');
  const ext = dotIdx > 0 && safeName.length - dotIdx <= 12 ? safeName.slice(dotIdx) : '';
  const available = limit - ext.length - 3;
  if (available < 1) {
    return `${safeName.slice(0, limit - 3)}...`;
  }
  const headLen = Math.ceil(available * 0.65);
  const tailLen = Math.max(0, available - headLen);
  const stem = ext ? safeName.slice(0, dotIdx) : safeName;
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
  const lastSlash =
    trimmedPath.length > 0
      ? Math.max(trimmedPath.lastIndexOf('/'), trimmedPath.lastIndexOf('\\'))
      : -1;
  const name = trimmedPath.length > 0 ? trimmedPath.slice(lastSlash + 1).toLowerCase() : '';

  if (trimmedPath.length > 0 && !name) {
    return { ...UNSUPPORTED_CLASSIFICATION };
  }

  if (name) {
    const special = SPECIAL_BASENAMES.get(name);
    if (special) {
      return { supported: true, ...special };
    }

    const dotIdx = name.lastIndexOf('.');
    const ext = dotIdx >= 0 ? name.slice(dotIdx) : '';
    if (BINARY_EXTENSIONS.has(ext)) {
      return { ...UNSUPPORTED_CLASSIFICATION };
    }

    if (name.startsWith('.env.') && name.length > 5) {
      return {
        supported: true,
        category: 'config',
        subtype: 'env',
        commentStyle: 'hash',
        label: 'Env'
      };
    }

    const byExt = ext ? lookupExtension(ext) : null;
    if (byExt) {
      return { supported: true, ...byExt };
    }
  }

  const normalizedLang = typeof languageId === 'string' ? languageId.trim().toLowerCase() : '';
  const byLang = UNAMBIGUOUS_LANGUAGE_IDS.get(normalizedLang);
  if (byLang) {
    return { supported: true, ...byLang };
  }
  if (!trimmedPath && normalizedLang === 'plaintext') {
    return {
      supported: true,
      category: 'prose',
      subtype: 'text',
      commentStyle: 'none',
      label: 'Text'
    };
  }

  return { ...UNSUPPORTED_CLASSIFICATION };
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

function isDigitCode(code) {
  return code >= 48 && code <= 57;
}

function isIdentifierCode(code) {
  return (
    (code >= 48 && code <= 57) ||
    (code >= 65 && code <= 90) ||
    (code >= 97 && code <= 122) ||
    code === 95
  );
}

function isSentenceTrailIgnoredCode(code) {
  return (
    code === 34 || // "
    code === 39 || // '
    code === 41 || // )
    code === 93 || // ]
    code === 42 || // *
    code === 95 || // _
    code === 96    // `
  );
}

function forEachLineRange(text, callback) {
  const len = text.length;
  let lineStart = 0;

  for (let i = 0; i < len; i++) {
    const code = text.charCodeAt(i);
    if (code === 13 || code === 10 || code === 8232 || code === 8233) {
      callback(lineStart, i);
      if (code === 13 && i + 1 < len && text.charCodeAt(i + 1) === 10) {
        i++;
      }
      lineStart = i + 1;
    }
  }

  callback(lineStart, len);
}

function findTrimmedStart(text, start, end) {
  let pos = start;
  while (pos < end && isWhitespaceCode(text.charCodeAt(pos))) {
    pos++;
  }
  return pos;
}

function findTrimmedEnd(text, trimStart, end) {
  let pos = end;
  while (pos > trimStart && isWhitespaceCode(text.charCodeAt(pos - 1))) {
    pos--;
  }
  return pos;
}

function hasTokenInRange(text, token, start, end) {
  const tokenLen = token.length;
  const limit = end - tokenLen;
  if (limit < start) {
    return false;
  }
  if (end - start > 4096) {
    return text.slice(start, end).indexOf(token) !== -1;
  }
  const firstCode = token.charCodeAt(0);
  for (let i = start; i <= limit; i++) {
    if (text.charCodeAt(i) !== firstCode) {
      continue;
    }
    let matched = true;
    for (let j = 1; j < tokenLen; j++) {
      if (text.charCodeAt(i + j) !== token.charCodeAt(j)) {
        matched = false;
        break;
      }
    }
    if (matched) {
      return true;
    }
  }
  return false;
}

function indexOfCharInRange(text, charCode, start, end) {
  for (let i = start; i < end; i++) {
    if (text.charCodeAt(i) === charCode) {
      return i;
    }
  }
  return -1;
}

function matchAsciiWordAt(text, idx, token, start, end) {
  const tokenLen = token.length;
  if (idx + tokenLen > end) {
    return false;
  }
  if (idx > start && isIdentifierCode(text.charCodeAt(idx - 1))) {
    return false;
  }
  if (idx + tokenLen < end && isIdentifierCode(text.charCodeAt(idx + tokenLen))) {
    return false;
  }
  for (let j = 1; j < tokenLen; j++) {
    if (text.charCodeAt(idx + j) !== token.charCodeAt(j)) {
      return false;
    }
  }
  return true;
}

function countTodoMarkersInRange(text, start, end) {
  let count = 0;
  for (let i = start; i <= end - 3; i++) {
    const code = text.charCodeAt(i);
    let matchedToken = null;
    if (code === 84) {
      matchedToken = 'TODO';
    } else if (code === 70) {
      matchedToken = 'FIXME';
    } else if (code === 72) {
      matchedToken = 'HACK';
    } else if (code === 88) {
      matchedToken = 'XXX';
    }
    if (matchedToken !== null && matchAsciiWordAt(text, i, matchedToken, start, end)) {
      count++;
      i += matchedToken.length - 1;
    }
  }
  return count;
}

function resolveLineEnding(lfCount, crlfCount, crCount) {
  const kinds = (lfCount > 0 ? 1 : 0) + (crlfCount > 0 ? 1 : 0) + (crCount > 0 ? 1 : 0);
  if (kinds === 0) {
    return 'None';
  }
  if (kinds > 1) {
    return 'Mixed';
  }
  if (crlfCount > 0) {
    return 'CRLF';
  }
  if (lfCount > 0) {
    return 'LF';
  }
  return 'CR';
}

function resolveIndentStyle(tabLines, spaceLines, oddTwoSpaceLines, fourMultipleLines, mixedIndentLines) {
  if (tabLines + spaceLines + mixedIndentLines === 0) {
    return 'None';
  }
  if (mixedIndentLines > 0 || (tabLines > 0 && spaceLines > 0)) {
    return 'Mixed';
  }
  if (tabLines > 0) {
    return 'Tabs';
  }
  if (oddTwoSpaceLines > 0) {
    return 'Spaces (2)';
  }
  if (fourMultipleLines > 0) {
    return 'Spaces (4)';
  }
  return 'Spaces';
}

function advanceSentenceState(text, idx, code, end, state) {
  if (state.trackInlineCode && code === 96) {
    state.inInlineCode = !state.inInlineCode;
    state.hasWordInSentence = true;
    state.inSentenceEndRun = false;
    return;
  }
  if (state.inInlineCode) {
    return;
  }

  if (code === 46 || code === 33 || code === 63) {
    if (
      (code === 46 &&
        idx + 1 < end &&
        (isIdentifierCode(text.charCodeAt(idx + 1)) || text.charCodeAt(idx + 1) === 47)) ||
      (code === 33 && idx + 1 < end && text.charCodeAt(idx + 1) === 91)
    ) {
      state.hasWordInSentence = true;
      state.inSentenceEndRun = false;
      return;
    }
    if (state.hasWordInSentence && !state.inSentenceEndRun) {
      state.sentences++;
      state.inSentenceEndRun = true;
      state.hasWordInSentence = false;
    }
    return;
  }

  if (isWhitespaceCode(code) || isSentenceTrailIgnoredCode(code)) {
    return;
  }

  state.hasWordInSentence = true;
  state.inSentenceEndRun = false;
}

function scanSentencesIntoState(text, start, end, state) {
  state.inInlineCode = false;
  for (let i = start; i < end; i++) {
    const code = text.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff && i + 1 < end) {
      const next = text.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        i++;
      }
    }
    advanceSentenceState(text, i, code, end, state);
  }
}

/**
 * Compute universal raw counts and optional non-markdown sentence count in a single O(N) pass.
 *
 * @param {string} text
 * @param {boolean} includeProseCounts
 * @param {boolean} [countSentencesRaw]
 */
function scanRawText(text, includeProseCounts, countSentencesRaw = false) {
  if (typeof text !== 'string' || text.length === 0) {
    return {
      lines: 0,
      charactersWithSpaces: 0,
      charactersNoSpaces: 0,
      maxLineLength: 0,
      avgLineLength: 0,
      lineEnding: 'None',
      indentStyle: 'None',
      words: 0,
      paragraphs: 0,
      sentences: 0
    };
  }

  const len = text.length;
  let lines = 1;
  let charactersWithSpaces = 0;
  let charactersNoSpaces = 0;
  let words = 0;
  let paragraphs = 0;
  let maxLineLength = 0;
  let totalLineCols = 0;
  let currentLineCols = 0;

  let lfCount = 0;
  let crlfCount = 0;
  let crCount = 0;

  let atLineStart = true;
  let leadingSpaces = 0;
  let leadingTabs = 0;
  let tabLines = 0;
  let spaceLines = 0;
  let oddTwoSpaceLines = 0;
  let fourMultipleLines = 0;
  let mixedIndentLines = 0;

  let inWord = false;
  let inParagraph = false;
  let consecutiveNewlines = 0;

  const sentenceState = countSentencesRaw
    ? {
        sentences: 0,
        hasWordInSentence: false,
        inSentenceEndRun: false,
        trackInlineCode: false,
        inInlineCode: false
      }
    : null;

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
        crlfCount++;
        i++;
      } else if (isCr) {
        crCount++;
      } else if (isLf) {
        lfCount++;
      }

      if (currentLineCols > maxLineLength) {
        maxLineLength = currentLineCols;
      }
      totalLineCols += currentLineCols;
      currentLineCols = 0;
      atLineStart = true;
      leadingSpaces = 0;
      leadingTabs = 0;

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

    currentLineCols++;

    if (atLineStart) {
      if (code === 32) {
        leadingSpaces++;
        if (inWord) {
          inWord = false;
        }
        continue;
      }
      if (code === 9) {
        leadingTabs++;
        if (inWord) {
          inWord = false;
        }
        continue;
      }
      if (isWhitespaceCode(code)) {
        if (inWord) {
          inWord = false;
        }
        continue;
      }
      // First non-whitespace character on the line
      atLineStart = false;
      if (leadingTabs > 0 && leadingSpaces > 0) {
        mixedIndentLines++;
      } else if (leadingTabs > 0) {
        tabLines++;
      } else if (leadingSpaces > 0) {
        spaceLines++;
        if (leadingSpaces % 4 === 2) {
          oddTwoSpaceLines++;
        } else if (leadingSpaces >= 4 && leadingSpaces % 4 === 0) {
          fourMultipleLines++;
        }
      }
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
      if (sentenceState) {
        advanceSentenceState(text, i, code, len, sentenceState);
      }
    }
  }

  if (currentLineCols > maxLineLength) {
    maxLineLength = currentLineCols;
  }
  totalLineCols += currentLineCols;
  const avgLineLength = lines > 0 ? Math.round(totalLineCols / lines) : 0;

  return {
    lines,
    charactersWithSpaces,
    charactersNoSpaces,
    maxLineLength,
    avgLineLength,
    lineEnding: resolveLineEnding(lfCount, crlfCount, crCount),
    indentStyle: resolveIndentStyle(
      tabLines,
      spaceLines,
      oddTwoSpaceLines,
      fourMultipleLines,
      mixedIndentLines
    ),
    words,
    paragraphs,
    sentences: sentenceState ? sentenceState.sentences : 0
  };
}

function matchMarkdownTaskAt(text, pos, lineEnd) {
  let cursor = pos;
  const marker = text.charCodeAt(cursor);
  if (marker === 45 || marker === 42 || marker === 43) {
    cursor++;
  } else if (isDigitCode(marker)) {
    while (cursor < lineEnd && isDigitCode(text.charCodeAt(cursor))) {
      cursor++;
    }
    if (cursor >= lineEnd || (text.charCodeAt(cursor) !== 46 && text.charCodeAt(cursor) !== 41)) {
      return null;
    }
    cursor++;
  } else {
    return null;
  }

  if (cursor >= lineEnd || !isWhitespaceCode(text.charCodeAt(cursor))) {
    return null;
  }
  cursor = findTrimmedStart(text, cursor, lineEnd);
  if (cursor + 2 >= lineEnd || text.charCodeAt(cursor) !== 91 || text.charCodeAt(cursor + 2) !== 93) {
    return null;
  }
  const stateCode = text.charCodeAt(cursor + 1);
  if (stateCode !== 32 && stateCode !== 120 && stateCode !== 88) {
    return null;
  }
  if (cursor + 3 < lineEnd && !isWhitespaceCode(text.charCodeAt(cursor + 3))) {
    return null;
  }
  return stateCode === 120 || stateCode === 88 ? 'done' : 'open';
}

function scanMarkdownLineLinksAndImages(text, pos, lineEnd, counters) {
  let inInlineCode = false;
  for (let i = pos; i < lineEnd; i++) {
    const code = text.charCodeAt(i);
    if (code === 92) {
      i++;
      continue;
    }
    if (code === 96) {
      inInlineCode = !inInlineCode;
      continue;
    }
    if (inInlineCode) {
      continue;
    }
    if (code === 93 && i + 1 < lineEnd && text.charCodeAt(i + 1) === 40) {
      // Find matching unescaped '[' earlier on the line (without crossing newline)
      let openBracket = -1;
      for (let j = i - 1; j >= pos; j--) {
        const ch = text.charCodeAt(j);
        if (ch === 91 && (j === pos || text.charCodeAt(j - 1) !== 92)) {
          openBracket = j;
          break;
        }
        if (ch === 93 || ch === 96) {
          break;
        }
      }
      if (openBracket !== -1) {
        const closeParen = indexOfCharInRange(text, 41, i + 2, lineEnd);
        if (closeParen !== -1) {
          const isImage = openBracket > pos && text.charCodeAt(openBracket - 1) === 33;
          if (isImage) {
            counters.images++;
          } else {
            counters.links++;
          }
          i = closeParen;
        }
      }
    }
  }
}

function scanMarkdownExtras(text) {
  if (!text) {
    return {
      headings: 0,
      codeBlocks: 0,
      sentences: 0,
      tasksDone: 0,
      tasksTotal: 0,
      links: 0,
      images: 0
    };
  }

  let headings = 0;
  let codeBlocks = 0;
  let tasksDone = 0;
  let tasksTotal = 0;
  const linkCounters = { links: 0, images: 0 };
  const sentenceState = {
    sentences: 0,
    hasWordInSentence: false,
    inSentenceEndRun: false,
    trackInlineCode: true,
    inInlineCode: false
  };

  let activeFenceChar = 0;
  let activeFenceLength = 0;

  forEachLineRange(text, (lineStart, lineEnd) => {
    const pos = findTrimmedStart(text, lineStart, lineEnd);
    if (pos >= lineEnd) {
      return;
    }

    const firstCode = text.charCodeAt(pos);
    if (firstCode === 96 || firstCode === 126) {
      let markerLen = 1;
      while (pos + markerLen < lineEnd && text.charCodeAt(pos + markerLen) === firstCode) {
        markerLen++;
      }
      if (markerLen >= 3) {
        const afterMarker = pos + markerLen;
        if (!activeFenceChar) {
          if (firstCode === 96 && hasTokenInRange(text, '`', afterMarker, lineEnd)) {
            return;
          }
          activeFenceChar = firstCode;
          activeFenceLength = markerLen;
          codeBlocks++;
        } else if (
          activeFenceChar === firstCode &&
          markerLen >= activeFenceLength &&
          findTrimmedStart(text, afterMarker, lineEnd) === lineEnd
        ) {
          activeFenceChar = 0;
          activeFenceLength = 0;
        }
        return;
      }
    }

    if (activeFenceChar) {
      return;
    }

    if (firstCode === 35) {
      let hashCount = 1;
      while (
        hashCount <= 6 &&
        pos + hashCount < lineEnd &&
        text.charCodeAt(pos + hashCount) === 35
      ) {
        hashCount++;
      }
      if (
        hashCount <= 6 &&
        (pos + hashCount === lineEnd || isWhitespaceCode(text.charCodeAt(pos + hashCount)))
      ) {
        headings++;
      }
    }

    const taskState = matchMarkdownTaskAt(text, pos, lineEnd);
    if (taskState !== null) {
      tasksTotal++;
      if (taskState === 'done') {
        tasksDone++;
      }
    }

    scanMarkdownLineLinksAndImages(text, pos, lineEnd, linkCounters);
    scanSentencesIntoState(text, pos, lineEnd, sentenceState);
  });

  return {
    headings,
    codeBlocks,
    sentences: sentenceState.sentences,
    tasksDone,
    tasksTotal,
    links: linkCounters.links,
    images: linkCounters.images
  };
}

function countJsonKeysBounded(text) {
  if (text.length > 2 * 1024 * 1024) {
    return null;
  }
  try {
    const parsed = JSON.parse(text);
    if (typeof parsed !== 'object' || parsed === null) {
      return { keys: 0, topLevelKeys: 0, maxDepth: 0 };
    }
    const topLevelKeys = Array.isArray(parsed) ? 0 : Object.keys(parsed).length;
    let keys = 0;
    let maxDepth = 0;
    const stack = [[parsed, 0]];
    while (stack.length > 0) {
      const [curr, depth] = stack.pop();
      if (Array.isArray(curr)) {
        if (curr.length > 0 && depth + 1 > maxDepth) {
          maxDepth = depth + 1;
        }
        for (let i = 0; i < curr.length; i++) {
          const item = curr[i];
          if (typeof item === 'object' && item !== null) {
            stack.push([item, depth + 1]);
          }
        }
      } else if (typeof curr === 'object' && curr !== null) {
        const objKeys = Object.keys(curr);
        if (objKeys.length > 0 && depth + 1 > maxDepth) {
          maxDepth = depth + 1;
        }
        keys += objKeys.length;
        for (const k of objKeys) {
          const val = curr[k];
          if (typeof val === 'object' && val !== null) {
            stack.push([val, depth + 1]);
          }
        }
      }
    }
    return { keys, topLevelKeys, maxDepth };
  } catch {
    return null;
  }
}

function matchCommentStart(text, trimStart, trimEnd, style) {
  if (style === 'c' || style === 'sql') {
    const linePrefix = style === 'c' ? '//' : '--';
    if (text.startsWith(linePrefix, trimStart)) {
      return null;
    }
    if (text.startsWith('/*', trimStart)) {
      return hasTokenInRange(text, '*/', trimStart + 2, trimEnd) ? null : '*/';
    }
    return false;
  }

  if (style === 'python') {
    if (text.startsWith('#', trimStart)) {
      return null;
    }
    const quote = text.startsWith('"""', trimStart)
      ? '"""'
      : text.startsWith("'''", trimStart)
        ? "'''"
        : null;
    if (quote !== null) {
      return hasTokenInRange(text, quote, trimStart + 3, trimEnd) ? null : quote;
    }
    return false;
  }

  if (style === 'hash') {
    return text.startsWith('#', trimStart) ? null : false;
  }

  if (style === 'ini') {
    return text.startsWith('#', trimStart) || text.startsWith(';', trimStart) ? null : false;
  }

  if (style === 'lua') {
    if (text.startsWith('--[[', trimStart)) {
      return hasTokenInRange(text, ']]', trimStart + 4, trimEnd) ? null : ']]';
    }
    return text.startsWith('--', trimStart) ? null : false;
  }

  if (style === 'html' && text.startsWith('<!--', trimStart)) {
    return hasTokenInRange(text, '-->', trimStart + 4, trimEnd) ? null : '-->';
  }

  return false;
}

function scanCodeAndConfigMetrics(text, classification) {
  if (!text) {
    return {
      codeLines: 0,
      commentLines: 0,
      blankLines: 0,
      commentRatioPct: 0,
      definitions: 0,
      imports: 0,
      todoCount: 0,
      keys: 0,
      topLevelKeys: null,
      maxDepth: null
    };
  }

  const safeClassification = isPlainObject(classification) ? classification : {};
  const category = safeClassification.category;
  const style = safeClassification.commentStyle ?? 'none';
  const parsedJsonCounts =
    safeClassification.subtype === 'json' ? countJsonKeysBounded(text) : null;

  let blankLines = 0;
  let commentLines = 0;
  let codeLines = 0;
  let definitions = 0;
  let imports = 0;
  let todoCount = 0;
  let lineKeyCount = 0;

  let blockEnd = null;

  forEachLineRange(text, (lineStart, lineEnd) => {
    const trimStart = findTrimmedStart(text, lineStart, lineEnd);
    const trimEnd = findTrimmedEnd(text, trimStart, lineEnd);
    if (trimStart >= trimEnd) {
      if (blockEnd !== null) {
        commentLines++;
      } else {
        blankLines++;
      }
      return;
    }

    if (blockEnd !== null) {
      commentLines++;
      todoCount += countTodoMarkersInRange(text, trimStart, trimEnd);
      if (hasTokenInRange(text, blockEnd, trimStart, trimEnd)) {
        blockEnd = null;
      }
      return;
    }

    const commentBlockEnd = matchCommentStart(text, trimStart, trimEnd, style);
    if (commentBlockEnd !== false) {
      commentLines++;
      todoCount += countTodoMarkersInRange(text, trimStart, trimEnd);
      blockEnd = commentBlockEnd;
      return;
    }

    codeLines++;

    if (category === 'code' || (category === 'config' && parsedJsonCounts === null)) {
      const trimmed = text.slice(trimStart, trimEnd);
      if (category === 'code') {
        for (const pat of DEFINITION_PATTERNS) {
          if (pat.test(trimmed)) {
            definitions++;
            break;
          }
        }
        const firstCode = text.charCodeAt(trimStart);
        const maybeImport =
          firstCode === 105 || // i
          firstCode === 102 || // f
          firstCode === 114 || // r
          firstCode === 35 ||  // #
          firstCode === 117 || // u
          firstCode === 115 || // s
          ((firstCode === 99 || firstCode === 108 || firstCode === 118) &&
            hasTokenInRange(text, 'require(', trimStart, trimEnd));
        if (maybeImport) {
          for (const pat of IMPORT_PATTERNS) {
            if (pat.test(trimmed)) {
              imports++;
              break;
            }
          }
        }
      } else if (CONFIG_KEY_PATTERN.test(trimmed)) {
        lineKeyCount++;
      }
    }
  });

  const keys = parsedJsonCounts !== null ? parsedJsonCounts.keys : lineKeyCount;
  const topLevelKeys = parsedJsonCounts !== null ? parsedJsonCounts.topLevelKeys : null;
  const maxDepth = parsedJsonCounts !== null ? parsedJsonCounts.maxDepth : null;
  const nonBlankLines = codeLines + commentLines;
  const commentRatioPct = nonBlankLines > 0 ? Math.round((commentLines / nonBlankLines) * 100) : 0;

  return {
    codeLines,
    commentLines,
    blankLines,
    commentRatioPct,
    definitions,
    imports,
    todoCount,
    keys,
    topLevelKeys,
    maxDepth
  };
}

/**
 * Compute full universal + category-specific statistics for a document.
 *
 * @param {string} text
 * @param {ReturnType<typeof classifyFile>} [classification]
 */
export function computeDocumentStats(text, classification = DEFAULT_CLASSIFICATION) {
  const safeText = typeof text === 'string' ? text : '';
  const safeClassification = isPlainObject(classification)
    ? classification
    : DEFAULT_CLASSIFICATION;
  const includeProse = safeClassification.category === 'prose';
  const isMarkdown = includeProse && safeClassification.subtype === 'markdown';
  const raw = scanRawText(safeText, includeProse, includeProse && !isMarkdown);
  const bytes = getUtf8ByteLength(safeText);
  const estimatedTokens = estimateTokens(raw.charactersWithSpaces);

  const universal = {
    lines: raw.lines,
    charactersWithSpaces: raw.charactersWithSpaces,
    charactersNoSpaces: raw.charactersNoSpaces,
    estimatedTokens,
    bytes,
    maxLineLength: raw.maxLineLength,
    avgLineLength: raw.avgLineLength,
    lineEnding: raw.lineEnding,
    indentStyle: raw.indentStyle
  };

  if (includeProse) {
    const readingTimeMinutes = estimateMinutes(raw.words);
    const speakingTimeMinutes = estimateMinutes(raw.words, DEFAULT_SPEAKING_SPEED_WPM);

    if (isMarkdown) {
      const md = scanMarkdownExtras(safeText);
      const sentences = md.sentences;
      const avgWordsPerSentence =
        sentences > 0 ? Number((raw.words / sentences).toFixed(1)) : 0;
      return {
        ...universal,
        prose: {
          words: raw.words,
          paragraphs: raw.paragraphs,
          readingTimeMinutes,
          speakingTimeMinutes,
          sentences,
          avgWordsPerSentence,
          headings: md.headings,
          codeBlocks: md.codeBlocks,
          tasksDone: md.tasksDone,
          tasksTotal: md.tasksTotal,
          links: md.links,
          images: md.images
        },
        code: null
      };
    }

    const sentences = raw.sentences;
    const avgWordsPerSentence =
      sentences > 0 ? Number((raw.words / sentences).toFixed(1)) : 0;
    return {
      ...universal,
      prose: {
        words: raw.words,
        paragraphs: raw.paragraphs,
        readingTimeMinutes,
        speakingTimeMinutes,
        sentences,
        avgWordsPerSentence
      },
      code: null
    };
  }

  const code = scanCodeAndConfigMetrics(safeText, safeClassification);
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

function formatCountWithUnit(count, singular, plural, compactSuffix) {
  const safe = toNonNegativeCount(count);
  const formatted = safe.toLocaleString('en-US');
  const label = `${formatted} ${safe === 1 ? singular : plural}`;
  return label.length <= STATUS_BAR_TEXT_MAX_LENGTH
    ? label
    : `${formatted}${compactSuffix}`.slice(0, STATUS_BAR_TEXT_MAX_LENGTH);
}

function resolveTokenCount(safeStats, charsPerToken) {
  const charsWithSpaces = toNonNegativeCount(safeStats?.charactersWithSpaces);
  if (charsWithSpaces > 0) {
    return estimateTokens(charsWithSpaces, charsPerToken);
  }
  return toNonNegativeCount(safeStats?.estimatedTokens);
}

/**
 * Format compact status bar text within Orca's 64-character limit.
 * Always displays a single metric selected per category (Prose vs Code/Config).
 *
 * @param {ReturnType<typeof computeDocumentStats>} stats
 * @param {'prose' | 'code' | 'config'} category
 * @param {Record<string, unknown>} [rawSettings]
 * @returns {string}
 */
export function formatStatusText(stats, category = 'prose', rawSettings = undefined) {
  const safeStats = isPlainObject(stats) ? stats : null;
  const settings = normalizeSettings(rawSettings);
  const charsWithSpaces = toNonNegativeCount(safeStats?.charactersWithSpaces);
  const tokens = resolveTokenCount(safeStats, settings.charsPerToken);

  if (category === 'prose') {
    const words = toNonNegativeCount(safeStats?.prose?.words);
    switch (settings.statusBarProseMetric) {
      case 'lines':
        return formatCountWithUnit(safeStats?.lines, 'line', 'lines', 'L');
      case 'estimatedTokens': {
        const formatted = tokens.toLocaleString('en-US');
        const label = `~${formatted} ${tokens === 1 ? 'token' : 'tokens'}`;
        return label.length <= STATUS_BAR_TEXT_MAX_LENGTH
          ? label
          : `~${formatted}t`.slice(0, STATUS_BAR_TEXT_MAX_LENGTH);
      }
      case 'readingTime': {
        if (words <= 0) {
          return '0 min read';
        }
        if (words < settings.readingSpeedWpm) {
          return '< 1 min read';
        }
        const mins = estimateMinutes(words, settings.readingSpeedWpm);
        const label = `~${mins.toLocaleString('en-US')} min read`;
        return label.length <= STATUS_BAR_TEXT_MAX_LENGTH
          ? label
          : `~${mins}m`.slice(0, STATUS_BAR_TEXT_MAX_LENGTH);
      }
      case 'sentences':
        return formatCountWithUnit(safeStats?.prose?.sentences, 'sentence', 'sentences', 's');
      case 'charsWithSpaces':
        return formatCountWithUnit(charsWithSpaces, 'char', 'chars', 'c');
      case 'words':
      default:
        return formatCountWithUnit(words, 'word', 'words', 'w');
    }
  }

  switch (settings.statusBarCodeMetric) {
    case 'codeLines':
      return formatCountWithUnit(safeStats?.code?.codeLines, 'code line', 'code lines', 'CL');
    case 'estimatedTokens': {
      const formatted = tokens.toLocaleString('en-US');
      const label = `~${formatted} ${tokens === 1 ? 'token' : 'tokens'}`;
      return label.length <= STATUS_BAR_TEXT_MAX_LENGTH
        ? label
        : `~${formatted}t`.slice(0, STATUS_BAR_TEXT_MAX_LENGTH);
    }
    case 'definitionsOrKeys':
      return category === 'config'
        ? formatCountWithUnit(safeStats?.code?.keys, 'key', 'keys', 'k')
        : formatCountWithUnit(safeStats?.code?.definitions, 'def', 'defs', 'd');
    case 'commentLines':
      return formatCountWithUnit(safeStats?.code?.commentLines, 'comment', 'comments', 'cm');
    case 'charsWithSpaces':
      return formatCountWithUnit(charsWithSpaces, 'char', 'chars', 'c');
    case 'lines':
    default:
      return formatCountWithUnit(safeStats?.lines, 'line', 'lines', 'L');
  }
}

/**
 * Format concise single-line tooltip compatible with Orca's safePluginDisplayText
 * sanitizer and 256-character cap.
 *
 * @param {ReturnType<typeof computeDocumentStats>} stats
 * @param {'prose' | 'code' | 'config'} category
 * @param {string} [languageLabel]
 * @param {Record<string, unknown>} [rawSettings]
 * @returns {string}
 */
export function formatStatsTooltip(
  stats,
  category = 'prose',
  languageLabel = '',
  rawSettings = undefined
) {
  const safeStats = isPlainObject(stats) ? stats : null;
  const settings = normalizeSettings(rawSettings);
  const summary = formatStatusText(safeStats, category, settings);
  const tokenCount = resolveTokenCount(safeStats, settings.charsPerToken);
  const tokens = `~${tokenCount.toLocaleString('en-US')} tokens`;
  const safeLabel =
    typeof languageLabel === 'string'
      ? languageLabel.replace(/[\r\n\t\v\f\u2028\u2029]+/g, ' ').trim()
      : '';
  const prefix = safeLabel ? `${safeLabel}: ${summary}` : summary;
  const full = `${prefix} (${tokens}) - Click to toggle Document & Code Stats sidebar`;
  if (full.length <= STATUS_BAR_TOOLTIP_MAX_LENGTH) {
    return full;
  }
  return `${prefix} (${tokens})`.slice(0, STATUS_BAR_TOOLTIP_MAX_LENGTH);
}
