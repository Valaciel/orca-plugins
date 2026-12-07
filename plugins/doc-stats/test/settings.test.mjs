import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_SETTINGS,
  estimateMinutes,
  estimateTokens,
  normalizeSettings
} from '../src/settings.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const manifestPath = path.resolve(__dirname, '../orca-plugin.json');

test('DEFAULT_SETTINGS enables v1.2.8 metrics and disables new opt-in metrics', () => {
  assert.equal(DEFAULT_SETTINGS.statusBarEnabled, true);
  assert.equal(DEFAULT_SETTINGS.statusBarProseMetric, 'words');
  assert.equal(DEFAULT_SETTINGS.statusBarCodeMetric, 'lines');
  assert.equal(DEFAULT_SETTINGS.readingSpeedWpm, 200);
  assert.equal(DEFAULT_SETTINGS.charsPerToken, 4);
  assert.equal(DEFAULT_SETTINGS.watchTrackedFileOnDisk, false);

  for (const onKey of [
    'showLines',
    'showCharsWithSpaces',
    'showCharsNoSpaces',
    'showEstimatedTokens',
    'showFileSize',
    'showWords',
    'showParagraphs',
    'showReadingTime',
    'showMdHeadings',
    'showMdCodeBlocks',
    'showCodeLines',
    'showCommentLines',
    'showBlankLines',
    'showDefinitions',
    'showConfigKeys',
    'showConfigTopLevelKeys'
  ]) {
    assert.equal(DEFAULT_SETTINGS[onKey], true, `${onKey} should default to true`);
  }

  for (const offKey of [
    'showMaxLineLength',
    'showAvgLineLength',
    'showLineEnding',
    'showIndentStyle',
    'showSentences',
    'showAvgWordsPerSentence',
    'showSpeakingTime',
    'showMdTasks',
    'showMdLinks',
    'showMdImages',
    'showCommentRatio',
    'showTodoComments',
    'showImports',
    'showConfigMaxDepth'
  ]) {
    assert.equal(DEFAULT_SETTINGS[offKey], false, `${offKey} should default to false`);
  }

  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  for (const item of manifest.contributes.settings) {
    assert.equal(DEFAULT_SETTINGS[item.key], item.default);
  }
});

test('normalizeSettings validates enums, booleans, and clamps numeric ranges', () => {
  assert.deepEqual(normalizeSettings(null), DEFAULT_SETTINGS);
  assert.deepEqual(normalizeSettings([]), DEFAULT_SETTINGS);

  const normalized = normalizeSettings({
    statusBarEnabled: false,
    statusBarProseMetric: 'sentences',
    statusBarCodeMetric: 'codeLines',
    readingSpeedWpm: 9999,
    charsPerToken: 0.5,
    watchTrackedFileOnDisk: true,
    showMaxLineLength: true,
    showLines: 'not-a-boolean'
  });

  assert.equal(normalized.statusBarEnabled, false);
  assert.equal(normalized.statusBarProseMetric, 'sentences');
  assert.equal(normalized.statusBarCodeMetric, 'codeLines');
  assert.equal(normalized.readingSpeedWpm, 600);
  assert.equal(normalized.charsPerToken, 2);
  assert.equal(normalized.watchTrackedFileOnDisk, true);
  assert.equal(normalized.showMaxLineLength, true);
  assert.equal(normalized.showLines, true);

  const invalidEnums = normalizeSettings({
    statusBarProseMetric: 'unknown',
    statusBarCodeMetric: 'unknown',
    readingSpeedWpm: 10,
    charsPerToken: NaN
  });
  assert.equal(invalidEnums.statusBarProseMetric, 'words');
  assert.equal(invalidEnums.statusBarCodeMetric, 'lines');
  assert.equal(invalidEnums.readingSpeedWpm, 60);
  assert.equal(invalidEnums.charsPerToken, 4);
});

test('estimateTokens and estimateMinutes handle zero, valid, and boundary inputs', () => {
  assert.equal(estimateTokens(0, 4), 0);
  assert.equal(estimateTokens(-5, 4), 0);
  assert.equal(estimateTokens(10, 4), 3);
  assert.equal(estimateTokens(10, 2), 5);
  assert.equal(estimateTokens(10, 100), 2); // clamps charsPerToken to 8

  assert.equal(estimateMinutes(0, 200), 0);
  assert.equal(estimateMinutes(50, 200), 1);
  assert.equal(estimateMinutes(401, 200), 3);
  assert.equal(estimateMinutes(400, 100), 4);
});
