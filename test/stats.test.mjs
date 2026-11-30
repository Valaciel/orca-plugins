import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeDocumentStats,
  formatStatsTooltip,
  formatStatusText,
  getDisplayFileName,
  isMarkdownFile,
  STATUS_BAR_TEXT_MAX_LENGTH,
  STATUS_BAR_TOOLTIP_MAX_LENGTH
} from '../src/stats.mjs';

test('isMarkdownFile strictly matches .md files', () => {
  assert.equal(isMarkdownFile('/repo/README.md', 'markdown'), true);
  assert.equal(isMarkdownFile('notes.MD', undefined), true);
  assert.equal(isMarkdownFile('/repo/component.mdx', 'mdx'), false);
  assert.equal(isMarkdownFile('/repo/notes.txt', 'plaintext'), false);
  assert.equal(isMarkdownFile('/repo/app.mjs', 'javascript'), false);
  assert.equal(isMarkdownFile('', 'markdown'), true);
  assert.equal(isMarkdownFile(null, 'plaintext'), false);
});

test('computeDocumentStats handles empty and whitespace-only inputs', () => {
  assert.deepEqual(computeDocumentStats(''), {
    words: 0,
    charactersNoSpaces: 0,
    charactersWithSpaces: 0,
    paragraphs: 0,
    lines: 0
  });

  assert.deepEqual(computeDocumentStats(null), {
    words: 0,
    charactersNoSpaces: 0,
    charactersWithSpaces: 0,
    paragraphs: 0,
    lines: 0
  });

  assert.deepEqual(computeDocumentStats('   \n\n  \t '), {
    words: 0,
    charactersNoSpaces: 0,
    charactersWithSpaces: 9,
    paragraphs: 0,
    lines: 3
  });
});

test('computeDocumentStats counts everything including YAML frontmatter', () => {
  const doc = [
    '---',
    'title: Sample Note',
    'tags: [orca, markdown]',
    '---',
    '',
    '# Heading One',
    '',
    'First paragraph with four words.',
    '   ',
    'Second paragraph.'
  ].join('\n');

  const stats = computeDocumentStats(doc);
  // Words: "---" (1), "title:" (2), "Sample" (3), "Note" (4), "tags:" (5),
  // "[orca," (6), "markdown]" (7), "---" (8), "#" (9), "Heading" (10), "One" (11),
  // "First" (12), "paragraph" (13), "with" (14), "four" (15), "words." (16),
  // "Second" (17), "paragraph." (18)
  assert.equal(stats.words, 18);
  assert.equal(stats.lines, 10);
  // Paragraphs: frontmatter block (1), heading (2), first paragraph (3), second paragraph (4).
  // Blank line containing spaces ("   ") properly separates First and Second paragraphs.
  assert.equal(stats.paragraphs, 4);
  assert.equal(stats.charactersWithSpaces, doc.length);
  assert.equal(stats.charactersNoSpaces, doc.replace(/\s+/g, '').length);
});

test('computeDocumentStats handles CRLF line endings and surrogate pairs', () => {
  const crlf = 'One two\r\n\r\nThree\u{1D400}';
  const stats = computeDocumentStats(crlf);

  assert.equal(stats.words, 3);
  assert.equal(stats.lines, 3);
  assert.equal(stats.paragraphs, 2);
  // "One"(3) + "two"(3) + "Three"(5) + "\u{1D400}"(1) = 12; total code points = 17.
  assert.equal(stats.charactersNoSpaces, 12);
  assert.equal(stats.charactersWithSpaces, [...crlf].length);
});

test('formatStatusText and formatStatsTooltip honor Orca limits and single-line rule', () => {
  assert.equal(formatStatusText({ words: 1 }), '1 word');
  assert.equal(formatStatusText({ words: 1250 }), '1,250 words');

  const stats = {
    words: 1250,
    charactersNoSpaces: 6412,
    charactersWithSpaces: 7850,
    paragraphs: 34,
    lines: 128
  };
  const tooltip = formatStatsTooltip(stats);
  assert.ok(!/[\r\n\t]/.test(tooltip), 'tooltip must be single-line');
  assert.ok(tooltip.length <= STATUS_BAR_TOOLTIP_MAX_LENGTH);
  assert.equal(tooltip, '1,250 words - Click to toggle Word Count sidebar');
  assert.equal(getDisplayFileName('/workspace/docs/notes.md'), 'notes.md');
  assert.equal(getDisplayFileName('C:\\repo\\README.md'), 'README.md');
  assert.equal(getDisplayFileName(''), 'Untitled.md');

  const hugeStats = {
    words: 999999999999999,
    charactersNoSpaces: 999999999999999,
    charactersWithSpaces: 999999999999999,
    paragraphs: 999999999999999,
    lines: 999999999999999
  };
  assert.ok(formatStatusText(hugeStats).length <= STATUS_BAR_TEXT_MAX_LENGTH);
  assert.ok(formatStatsTooltip(hugeStats).length <= STATUS_BAR_TOOLTIP_MAX_LENGTH);
});

test('computeDocumentStats processes 50,000 lines rapidly without lag', () => {
  const line = 'Markdown performance benchmark line with eight distinct words.\n';
  const largeDoc = line.repeat(50000);
  const start = performance.now();
  const stats = computeDocumentStats(largeDoc);
  const elapsedMs = performance.now() - start;

  assert.equal(stats.words, 400000);
  assert.equal(stats.lines, 50001);
  assert.ok(elapsedMs < 150, `expected < 150ms, took ${elapsedMs.toFixed(2)}ms`);
});
