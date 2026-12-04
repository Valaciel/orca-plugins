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

  let headings = 0;
  let codeBlocks = 0;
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

    if (!activeFenceChar && firstCode === 35) {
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
  });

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
      definitions: 0,
      keys: 0,
      topLevelKeys: null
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
      if (hasTokenInRange(text, blockEnd, trimStart, trimEnd)) {
        blockEnd = null;
      }
      return;
    }

    const commentBlockEnd = matchCommentStart(text, trimStart, trimEnd, style);
    if (commentBlockEnd !== false) {
      commentLines++;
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
      } else if (CONFIG_KEY_PATTERN.test(trimmed)) {
        lineKeyCount++;
      }
    }
  });

  const keys = parsedJsonCounts !== null ? parsedJsonCounts.keys : lineKeyCount;
  const topLevelKeys = parsedJsonCounts !== null ? parsedJsonCounts.topLevelKeys : null;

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
export function computeDocumentStats(text, classification = DEFAULT_CLASSIFICATION) {
  const safeText = typeof text === 'string' ? text : '';
  const safeClassification = isPlainObject(classification)
    ? classification
    : DEFAULT_CLASSIFICATION;
  const includeProse = safeClassification.category === 'prose';
  const raw = scanRawText(safeText, includeProse);
  const bytes = getUtf8ByteLength(safeText);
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
    if (safeClassification.subtype === 'markdown') {
      const md = scanMarkdownExtras(safeText);
      prose.headings = md.headings;
      prose.codeBlocks = md.codeBlocks;
    }
    return { ...universal, prose, code: null };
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

/**
 * Format compact status bar text within Orca's 64-character limit.
 * Prose files show "{n} words"; code/config files show "{n} lines".
 *
 * @param {ReturnType<typeof computeDocumentStats>} stats
 * @param {'prose' | 'code' | 'config'} category
 * @returns {string}
 */
export function formatStatusText(stats, category = 'prose') {
  const safeStats = isPlainObject(stats) ? stats : null;
  if (category === 'prose') {
    const count = toNonNegativeCount(safeStats?.prose?.words);
    const formatted = count.toLocaleString('en-US');
    const label = `${formatted} ${count === 1 ? 'word' : 'words'}`;
    return label.length <= STATUS_BAR_TEXT_MAX_LENGTH
      ? label
      : `${formatted}w`.slice(0, STATUS_BAR_TEXT_MAX_LENGTH);
  }

  const count = toNonNegativeCount(safeStats?.lines);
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
  const safeStats = isPlainObject(stats) ? stats : null;
  const summary = formatStatusText(safeStats, category);
  const tokenCount = toNonNegativeCount(safeStats?.estimatedTokens);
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
