export const DEFAULT_READING_SPEED_WPM = 200;
export const MIN_READING_SPEED_WPM = 60;
export const MAX_READING_SPEED_WPM = 600;

export const DEFAULT_SPEAKING_SPEED_WPM = 130;

export const DEFAULT_CHARS_PER_TOKEN = 4;
export const MIN_CHARS_PER_TOKEN = 2;
export const MAX_CHARS_PER_TOKEN = 8;

export const STATUS_BAR_PROSE_METRICS = Object.freeze([
  'words',
  'lines',
  'estimatedTokens',
  'readingTime',
  'sentences',
  'charsWithSpaces'
]);

export const STATUS_BAR_CODE_METRICS = Object.freeze([
  'lines',
  'codeLines',
  'estimatedTokens',
  'definitionsOrKeys',
  'commentLines',
  'charsWithSpaces'
]);

export const DEFAULT_SETTINGS = Object.freeze({
  statusBarEnabled: true,
  statusBarProseMetric: 'words',
  statusBarCodeMetric: 'lines',
  readingSpeedWpm: DEFAULT_READING_SPEED_WPM,
  charsPerToken: DEFAULT_CHARS_PER_TOKEN,
  watchTrackedFileOnDisk: false,

  // Universal card (v1.2.8 defaults ON, new opt-in OFF)
  showLines: true,
  showCharsWithSpaces: true,
  showCharsNoSpaces: true,
  showEstimatedTokens: true,
  showFileSize: true,
  showMaxLineLength: false,
  showAvgLineLength: false,
  showLineEnding: false,
  showIndentStyle: false,

  // Prose & Reading card (v1.2.8 defaults ON, new opt-in OFF)
  showWords: true,
  showParagraphs: true,
  showReadingTime: true,
  showMdHeadings: true,
  showMdCodeBlocks: true,
  showSentences: false,
  showAvgWordsPerSentence: false,
  showSpeakingTime: false,
  showMdTasks: false,
  showMdLinks: false,
  showMdImages: false,

  // Code Breakdown & Config Structure cards (v1.2.8 defaults ON, new opt-in OFF)
  showCodeLines: true,
  showCommentLines: true,
  showBlankLines: true,
  showDefinitions: true,
  showConfigKeys: true,
  showConfigTopLevelKeys: true,
  showCommentRatio: false,
  showTodoComments: false,
  showImports: false,
  showConfigMaxDepth: false
});

const PROSE_METRIC_SET = new Set(STATUS_BAR_PROSE_METRICS);
const CODE_METRIC_SET = new Set(STATUS_BAR_CODE_METRICS);
const BOOLEAN_SETTING_KEYS = Object.freeze(
  Object.keys(DEFAULT_SETTINGS).filter((key) => typeof DEFAULT_SETTINGS[key] === 'boolean')
);

function clampFinite(value, min, max, fallback, integerOnly = false) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fallback;
  }
  const bounded = Math.min(max, Math.max(min, value));
  return integerOnly ? Math.round(bounded) : bounded;
}

/**
 * Normalize partial or untrusted plugin settings into a complete, bounded settings object.
 *
 * @param {unknown} raw
 * @returns {typeof DEFAULT_SETTINGS}
 */
export function normalizeSettings(raw) {
  const source = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const next = { ...DEFAULT_SETTINGS };

  for (const key of BOOLEAN_SETTING_KEYS) {
    if (typeof source[key] === 'boolean') {
      next[key] = source[key];
    }
  }

  if (typeof source.statusBarProseMetric === 'string' && PROSE_METRIC_SET.has(source.statusBarProseMetric)) {
    next.statusBarProseMetric = source.statusBarProseMetric;
  }

  if (typeof source.statusBarCodeMetric === 'string' && CODE_METRIC_SET.has(source.statusBarCodeMetric)) {
    next.statusBarCodeMetric = source.statusBarCodeMetric;
  }

  next.readingSpeedWpm = clampFinite(
    source.readingSpeedWpm,
    MIN_READING_SPEED_WPM,
    MAX_READING_SPEED_WPM,
    DEFAULT_READING_SPEED_WPM,
    true
  );

  next.charsPerToken = clampFinite(
    source.charsPerToken,
    MIN_CHARS_PER_TOKEN,
    MAX_CHARS_PER_TOKEN,
    DEFAULT_CHARS_PER_TOKEN,
    false
  );

  return next;
}

/**
 * Estimate LLM tokens from raw character count and configured characters-per-token ratio.
 *
 * @param {number | undefined} charactersWithSpaces
 * @param {number} [charsPerToken]
 * @returns {number}
 */
export function estimateTokens(charactersWithSpaces, charsPerToken = DEFAULT_CHARS_PER_TOKEN) {
  const chars =
    typeof charactersWithSpaces === 'number' && Number.isFinite(charactersWithSpaces) && charactersWithSpaces > 0
      ? charactersWithSpaces
      : 0;
  if (chars === 0) {
    return 0;
  }
  const divisor = clampFinite(
    charsPerToken,
    MIN_CHARS_PER_TOKEN,
    MAX_CHARS_PER_TOKEN,
    DEFAULT_CHARS_PER_TOKEN,
    false
  );
  return Math.ceil(chars / divisor);
}

/**
 * Estimate duration in whole minutes from word count and words-per-minute speed.
 *
 * @param {number | undefined} words
 * @param {number} [wpm]
 * @returns {number}
 */
export function estimateMinutes(words, wpm = DEFAULT_READING_SPEED_WPM) {
  const safeWords = typeof words === 'number' && Number.isFinite(words) && words > 0 ? words : 0;
  if (safeWords === 0) {
    return 0;
  }
  const safeWpm = clampFinite(wpm, 1, 10000, DEFAULT_READING_SPEED_WPM, true);
  return Math.max(1, Math.ceil(safeWords / safeWpm));
}
