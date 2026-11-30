import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyFile,
  computeDocumentStats,
  formatByteSize,
  formatStatsTooltip,
  formatStatusText,
  getCompactFileName,
  getDisplayFileName,
  STATUS_BAR_TEXT_MAX_LENGTH,
  STATUS_BAR_TOOLTIP_MAX_LENGTH
} from '../src/stats.mjs';

test('classifyFile categorizes prose, code, config, and unsupported files', () => {
  assert.deepEqual(classifyFile('/repo/README.md', 'markdown'), {
    supported: true,
    category: 'prose',
    subtype: 'markdown',
    commentStyle: 'none',
    label: 'Markdown'
  });
  assert.equal(classifyFile('/repo/notes.txt', 'plaintext').category, 'prose');
  assert.equal(classifyFile('/repo/notes.txt', 'plaintext').subtype, 'text');
  assert.equal(classifyFile('/repo/app.py', 'python').category, 'code');
  assert.equal(classifyFile('/repo/app.py', 'python').commentStyle, 'python');
  assert.equal(classifyFile('/repo/index.tsx', 'typescriptreact').category, 'code');
  assert.equal(classifyFile('/repo/package.json', 'json').category, 'config');
  assert.equal(classifyFile('/repo/config.yaml', 'yaml').category, 'config');
  assert.equal(classifyFile('/repo/.env.local', 'dotenv').category, 'config');
  assert.equal(classifyFile('/repo/Dockerfile', 'dockerfile').category, 'code');
  assert.equal(classifyFile('', 'markdown').category, 'prose');
  assert.equal(classifyFile('', 'markdown').subtype, 'markdown');
  assert.equal(classifyFile('/repo/logo.png', undefined).supported, false);
  assert.equal(classifyFile('/repo/archive.zip', undefined).supported, false);
});

test('computeDocumentStats handles empty and whitespace-only inputs', () => {
  const mdClass = classifyFile('a.md', 'markdown');
  assert.deepEqual(computeDocumentStats('', mdClass), {
    lines: 0,
    charactersWithSpaces: 0,
    charactersNoSpaces: 0,
    estimatedTokens: 0,
    bytes: 0,
    prose: {
      words: 0,
      paragraphs: 0,
      readingTimeMinutes: 0,
      headings: 0,
      codeBlocks: 0
    },
    code: null
  });

  const wsStats = computeDocumentStats('   \n\n  \t ', mdClass);
  assert.equal(wsStats.lines, 3);
  assert.equal(wsStats.charactersWithSpaces, 9);
  assert.equal(wsStats.charactersNoSpaces, 0);
  assert.equal(wsStats.prose?.words, 0);
  assert.equal(wsStats.prose?.paragraphs, 0);
});

test('computeDocumentStats counts all prose content including YAML frontmatter and markdown extras', () => {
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
    'Second paragraph.',
    '',
    '```bash',
    '# Not a markdown heading inside fence',
    'echo hello',
    '```'
  ].join('\n');

  const stats = computeDocumentStats(doc, classifyFile('notes.md', 'markdown'));
  assert.equal(stats.lines, 15);
  assert.equal(stats.charactersWithSpaces, doc.length);
  assert.equal(stats.charactersNoSpaces, doc.replace(/\s+/g, '').length);
  assert.equal(stats.estimatedTokens, Math.ceil(doc.length / 4));
  assert.equal(stats.prose?.words, 29);
  assert.equal(stats.prose?.paragraphs, 5);
  assert.equal(stats.prose?.headings, 1);
  assert.equal(stats.prose?.codeBlocks, 1);
  assert.equal(stats.code, null);
});

test('computeDocumentStats separates code, comment, blank lines and counts definitions', () => {
  const pyCode = [
    '# Module docstring comment',
    '"""',
    'Multi-line docstring',
    '"""',
    '',
    'class Greeter:',
    '    def greet(self):',
    '        return "hi"',
    '',
    'async def run():',
    '    pass'
  ].join('\n');

  const pyStats = computeDocumentStats(pyCode, classifyFile('app.py', 'python'));
  assert.equal(pyStats.prose, null);
  assert.equal(pyStats.lines, 11);
  assert.equal(pyStats.code?.commentLines, 4);
  assert.equal(pyStats.code?.blankLines, 2);
  assert.equal(pyStats.code?.codeLines, 5);
  assert.equal(pyStats.code?.definitions, 3);

  const tsCode = [
    '// single line comment',
    '/* block',
    '   comment */',
    '',
    'export function build() {}',
    'const helper = (x) => x + 1;',
    'interface Item { id: string; }'
  ].join('\n');

  const tsStats = computeDocumentStats(tsCode, classifyFile('app.ts', 'typescript'));
  assert.equal(tsStats.code?.commentLines, 3);
  assert.equal(tsStats.code?.blankLines, 1);
  assert.equal(tsStats.code?.codeLines, 3);
  assert.equal(tsStats.code?.definitions, 3);
});

test('computeDocumentStats counts JSON and YAML keys cleanly', () => {
  const jsonText = JSON.stringify(
    {
      name: 'doc-stats',
      nested: { a: 1, b: 2 },
      enabled: true
    },
    null,
    2
  );
  const jsonStats = computeDocumentStats(jsonText, classifyFile('package.json', 'json'));
  assert.equal(jsonStats.code?.topLevelKeys, 3);
  assert.equal(jsonStats.code?.keys, 5);

  const yamlText = [
    '# config',
    'name: demo',
    'port: 8080',
    'debug: false'
  ].join('\n');
  const yamlStats = computeDocumentStats(yamlText, classifyFile('config.yml', 'yaml'));
  assert.equal(yamlStats.code?.commentLines, 1);
  assert.equal(yamlStats.code?.codeLines, 3);
  assert.equal(yamlStats.code?.keys, 3);
  assert.equal(yamlStats.code?.topLevelKeys, null);
});

test('computeDocumentStats handles CRLF line endings and surrogate pairs', () => {
  const crlf = 'One two\r\n\r\nThree\u{1D400}';
  const stats = computeDocumentStats(crlf, classifyFile('sample.txt', 'plaintext'));

  assert.equal(stats.prose?.words, 3);
  assert.equal(stats.lines, 3);
  assert.equal(stats.prose?.paragraphs, 2);
  assert.equal(stats.charactersNoSpaces, 12);
  assert.equal(stats.charactersWithSpaces, [...crlf].length);
});

test('getCompactFileName preserves extensions for extremely long filenames', () => {
  const longName = 'extremely_long_architectural_specification_document_revision_final_v2.md';
  const compact = getCompactFileName(longName, 32);
  assert.ok(compact.length <= 32);
  assert.ok(compact.endsWith('.md'), `expected .md suffix in ${compact}`);
  assert.ok(compact.includes('...'));
  assert.equal(getCompactFileName('short.ts', 32), 'short.ts');
  assert.equal(getDisplayFileName('C:\\repo\\README.md'), 'README.md');
  assert.equal(formatByteSize(512), '512 B');
  assert.equal(formatByteSize(2048), '2.0 KB');
});

test('formatStatusText and formatStatsTooltip handle prose vs code and enforce limits', () => {
  const proseStats = computeDocumentStats('hello world', classifyFile('a.md', 'markdown'));
  assert.equal(formatStatusText(proseStats, 'prose'), '2 words');
  const proseTooltip = formatStatsTooltip(proseStats, 'prose', 'Markdown');
  assert.ok(!/[\r\n\t]/.test(proseTooltip));
  assert.ok(proseTooltip.length <= STATUS_BAR_TOOLTIP_MAX_LENGTH);
  assert.match(proseTooltip, /^Markdown: 2 words/);

  const codeStats = computeDocumentStats('const a = 1;\nconst b = 2;', classifyFile('a.ts', 'typescript'));
  assert.equal(formatStatusText(codeStats, 'code'), '2 lines');
  const codeTooltip = formatStatsTooltip(codeStats, 'code', 'TypeScript');
  assert.match(codeTooltip, /^TypeScript: 2 lines/);
  assert.ok(formatStatusText({ prose: { words: 999999999999999 } }, 'prose').length <= STATUS_BAR_TEXT_MAX_LENGTH);
});

test('computeDocumentStats processes 50,000 lines rapidly without lag', () => {
  const line = 'Markdown performance benchmark line with eight distinct words.\n';
  const largeDoc = line.repeat(50000);
  const start = performance.now();
  const stats = computeDocumentStats(largeDoc, classifyFile('bench.md', 'markdown'));
  const elapsedMs = performance.now() - start;

  assert.equal(stats.prose?.words, 400000);
  assert.equal(stats.lines, 50001);
  assert.ok(elapsedMs < 200, `expected < 200ms, took ${elapsedMs.toFixed(2)}ms`);
});
