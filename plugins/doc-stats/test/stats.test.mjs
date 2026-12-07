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
    maxLineLength: 0,
    avgLineLength: 0,
    lineEnding: 'None',
    indentStyle: 'None',
    prose: {
      words: 0,
      paragraphs: 0,
      readingTimeMinutes: 0,
      speakingTimeMinutes: 0,
      sentences: 0,
      avgWordsPerSentence: 0,
      headings: 0,
      codeBlocks: 0,
      tasksDone: 0,
      tasksTotal: 0,
      links: 0,
      images: 0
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

test('Issue #20: getCompactFileName enforces bounds for empty, small, zero, negative, NaN, and Infinity limits', () => {
  assert.equal(getCompactFileName('', 0), '');
  assert.equal(getCompactFileName(null, 0), '');
  assert.equal(getCompactFileName(undefined, 3), 'Unt');
  assert.equal(getCompactFileName('', 36), 'Untitled');

  const longFile = 'extremely_long_architectural_specification_document_revision_final_v2.md';
  for (const limit of [1, 3, 5, 10, 10.7, 12]) {
    const out = getCompactFileName(longFile, limit);
    assert.ok(out.length <= Math.floor(limit), `expected len <= ${Math.floor(limit)}, got ${out}`);
  }
  assert.equal(getCompactFileName('abcdef.ts', 5), 'ab...');
  assert.equal(getCompactFileName(longFile, 0), '');
  assert.equal(getCompactFileName(longFile, -5), '');
  assert.equal(getCompactFileName(longFile, -Infinity), '');
  assert.equal(getCompactFileName(longFile, Infinity), longFile);

  const nanFallback = getCompactFileName(longFile, NaN);
  assert.ok(nanFallback.length <= 36 && nanFallback.endsWith('.md'));
  assert.equal(getCompactFileName('short.ts', NaN), 'short.ts');
  assert.ok(getCompactFileName(longFile, '10').length <= 36);
});

test('Issue #20: scanMarkdownExtras and scanCodeAndConfigMetrics handle Unicode line separators and fence lengths', () => {
  const mdDoc = [
    '# Heading 1',
    '````markdown',
    '```js',
    '# Not a heading inside 4-backtick fence',
    '```',
    '````js',
    '# Still inside 4-backtick fence because closing has info string',
    '````',
    '```inline` not a fence opener',
    '# Heading 2'
  ].join('\u2028') + '\u2029~~~~\n~~~\n# Hidden in tilde fence\n~~~~\n# Heading 3';

  const mdStats = computeDocumentStats(mdDoc, classifyFile('unicode.md', 'markdown'));
  assert.equal(mdStats.prose?.headings, 3);
  assert.equal(mdStats.prose?.codeBlocks, 2);
  assert.equal(mdStats.lines, 15);

  const jsDoc = 'const a = 1;\u2028// comment\u2029\u2028function run() {}';
  const jsStats = computeDocumentStats(jsDoc, classifyFile('app.js', 'javascript'));
  assert.equal(jsStats.lines, 4);
  assert.equal(jsStats.code?.codeLines, 2);
  assert.equal(jsStats.code?.commentLines, 1);
  assert.equal(jsStats.code?.blankLines, 1);
  assert.equal(jsStats.code?.definitions, 1);
});

test('Issue #20: computeDocumentStats guards malformed classification and matches UTF-8 bytes without Buffer/TextEncoder', () => {
  const text = '# Hi\nhello \u{1D400}';
  for (const bad of [null, undefined, 'prose', []]) {
    const res = computeDocumentStats(text, bad);
    assert.equal(res.prose?.words, 4);
    assert.equal(res.prose?.headings, 1);
    assert.equal(res.code, null);
  }

  const emptyClassRes = computeDocumentStats('line1\n\nline3', {});
  assert.equal(emptyClassRes.prose, null);
  assert.deepEqual(emptyClassRes.code, {
    codeLines: 2,
    commentLines: 0,
    blankLines: 1,
    commentRatioPct: 0,
    definitions: 0,
    imports: 0,
    todoCount: 0,
    keys: 0,
    topLevelKeys: null,
    maxDepth: null
  });

  const utf8Sample = 'ascii \u00e9 \u20ac \u{1D400} \uD800 lone';
  const expectedBytes = Buffer.byteLength(utf8Sample, 'utf8');
  const origBufferDesc = Object.getOwnPropertyDescriptor(globalThis, 'Buffer');
  const origTextEncoderDesc = Object.getOwnPropertyDescriptor(globalThis, 'TextEncoder');

  let textEncoderResult;
  try {
    Object.defineProperty(globalThis, 'Buffer', {
      value: undefined,
      configurable: true,
      writable: true
    });
    textEncoderResult = computeDocumentStats(utf8Sample, null);
  } finally {
    if (origBufferDesc) {
      Object.defineProperty(globalThis, 'Buffer', origBufferDesc);
    }
  }
  assert.equal(textEncoderResult.bytes, expectedBytes);

  let fallbackResult;
  try {
    Object.defineProperty(globalThis, 'Buffer', {
      value: undefined,
      configurable: true,
      writable: true
    });
    Object.defineProperty(globalThis, 'TextEncoder', {
      value: undefined,
      configurable: true,
      writable: true
    });
    fallbackResult = computeDocumentStats(utf8Sample, null);
  } finally {
    if (origBufferDesc) {
      Object.defineProperty(globalThis, 'Buffer', origBufferDesc);
    }
    if (origTextEncoderDesc) {
      Object.defineProperty(globalThis, 'TextEncoder', origTextEncoderDesc);
    }
  }
  assert.equal(fallbackResult.bytes, expectedBytes);
});

test('Issue #20: formatStatusText and formatStatsTooltip sanitize null, negative, -0, NaN, and multi-line labels', () => {
  for (const badStats of [null, undefined, [], {}]) {
    assert.equal(formatStatusText(badStats, 'prose'), '0 words');
    assert.equal(formatStatusText(badStats, 'code'), '0 lines');
    assert.equal(
      formatStatsTooltip(badStats, 'prose', 'Markdown'),
      'Markdown: 0 words (~0 tokens) - Click to toggle Document & Code Stats sidebar'
    );
  }

  const badMetrics = { lines: -5, estimatedTokens: -0, prose: { words: NaN } };
  assert.equal(formatStatusText(badMetrics, 'prose'), '0 words');
  assert.equal(formatStatusText(badMetrics, 'code'), '0 lines');
  assert.equal(
    formatStatsTooltip({ lines: -1, estimatedTokens: -5, prose: { words: -0 } }, 'prose', '  \n\t '),
    '0 words (~0 tokens) - Click to toggle Document & Code Stats sidebar'
  );

  const multilineLabel = 'Type\r\nScript\u2028Lang\u2029';
  const singleLineTip = formatStatsTooltip({ lines: 3, estimatedTokens: 12 }, 'code', multilineLabel);
  assert.ok(!/[\r\n\t\v\f\u2028\u2029]/.test(singleLineTip));
  assert.match(singleLineTip, /^Type Script Lang: 3 lines \(~12 tokens\)/);

  const hugeLabelTip = formatStatsTooltip(
    { lines: 10, estimatedTokens: 100 },
    'code',
    'X'.repeat(300)
  );
  assert.ok(hugeLabelTip.length <= STATUS_BAR_TOOLTIP_MAX_LENGTH);
});

test('Issue #18: computeDocumentStats never calls String.prototype.split across markdown, code, and config inputs', () => {
  const cases = [
    {
      classification: classifyFile('notes.md', 'markdown'),
      text: '# Title\n\n```js\nconst x = 1;\n```\n\n## End\n'
    },
    {
      classification: classifyFile('app.ts', 'typescript'),
      text: '// c\n/* open\n   close */\nexport function f() {}\n'
    },
    {
      classification: classifyFile('app.py', 'python'),
      text: '# py\n"""doc\nline"""\ndef f():\n    pass\n'
    },
    {
      classification: classifyFile('query.sql', 'sql'),
      text: '-- line\n/* block */\nSELECT 1;\n'
    },
    {
      classification: classifyFile('mod.lua', 'lua'),
      text: '--[[ block\n]]\nlocal function f() end\n'
    },
    {
      classification: classifyFile('index.html', 'html'),
      text: '<!-- comment -->\n<div>hi</div>\n'
    },
    {
      classification: classifyFile('app.ini', 'ini'),
      text: '; semicolon\n# hash\nhost=localhost\n'
    },
    {
      classification: classifyFile('config.yml', 'yaml'),
      text: '# yaml\nname: demo\n'
    },
    {
      classification: classifyFile('small.json', 'json'),
      text: '{"a": 1, "b": {"c": 2}}'
    },
    {
      classification: classifyFile('large.json', 'json'),
      text: `{\n${'"k": 1,\n'.repeat(300000)}"end": true\n}`
    }
  ];

  const origSplitDesc = Object.getOwnPropertyDescriptor(String.prototype, 'split');
  let splitCalls = 0;
  const results = [];

  try {
    Object.defineProperty(String.prototype, 'split', {
      configurable: true,
      writable: true,
      value() {
        splitCalls++;
        throw new Error('String.prototype.split must not be called by computeDocumentStats');
      }
    });

    for (const tc of cases) {
      results.push(computeDocumentStats(tc.text, tc.classification));
    }
  } finally {
    if (origSplitDesc) {
      Object.defineProperty(String.prototype, 'split', origSplitDesc);
    }
  }

  assert.equal(splitCalls, 0);
  assert.equal(results[0].prose?.headings, 2);
  assert.equal(results[1].code?.commentLines, 3);
  assert.equal(results[9].code?.topLevelKeys, null);
  assert.equal(results[9].code?.keys, 300001);
});

test('Issue #18: streaming scanCodeAndConfigMetrics handles all comment styles, block boundaries, and unclosed comments', () => {
  const sqlStats = computeDocumentStats(
    '  -- sql comment\n/* same line */\n/* multi\n\nline */\nSELECT 1;\n',
    classifyFile('q.sql', 'sql')
  );
  assert.equal(sqlStats.lines, 7);
  assert.equal(sqlStats.code?.commentLines, 5);
  assert.equal(sqlStats.code?.codeLines, 1);
  assert.equal(sqlStats.code?.blankLines, 1);

  const luaStats = computeDocumentStats(
    '--[[\ncomment\n]]\n-- single\nlocal function run()\nend',
    classifyFile('m.lua', 'lua')
  );
  assert.equal(luaStats.code?.commentLines, 4);
  assert.equal(luaStats.code?.codeLines, 2);
  assert.equal(luaStats.code?.definitions, 1);

  const htmlStats = computeDocumentStats(
    '<!-- open\ninside\n-->\n<p>text</p>',
    classifyFile('p.html', 'html')
  );
  assert.equal(htmlStats.code?.commentLines, 3);
  assert.equal(htmlStats.code?.codeLines, 1);

  const iniStats = computeDocumentStats(
    '; ini comment\n# hash comment\n\nkey = val\n',
    classifyFile('s.ini', 'ini')
  );
  assert.equal(iniStats.lines, 5);
  assert.equal(iniStats.code?.commentLines, 2);
  assert.equal(iniStats.code?.codeLines, 1);
  assert.equal(iniStats.code?.blankLines, 2);
  assert.equal(iniStats.code?.keys, 1);

  const unclosedBlockStats = computeDocumentStats(
    '/* unclosed start\n\nstill comment\nexport function fake() {}\n',
    classifyFile('u.ts', 'typescript')
  );
  assert.equal(unclosedBlockStats.lines, 5);
  assert.equal(unclosedBlockStats.code?.commentLines, 5);
  assert.equal(unclosedBlockStats.code?.codeLines, 0);
  assert.equal(unclosedBlockStats.code?.blankLines, 0);
  assert.equal(unclosedBlockStats.code?.definitions, 0);
});

test('Issue #18: streaming scanners process 100k+ code lines, >2MB JSON, and 50k+ unclosed block comments in O(N) time', () => {
  const codeDoc = 'const fn = (x) => x + 1;\n// comment\n'.repeat(55000);
  const codeStart = performance.now();
  const codeStats = computeDocumentStats(codeDoc, classifyFile('bench.ts', 'typescript'));
  const codeElapsed = performance.now() - codeStart;

  assert.equal(codeStats.lines, 110001);
  assert.equal(codeStats.code?.codeLines, 55000);
  assert.equal(codeStats.code?.commentLines, 55000);
  assert.equal(codeStats.code?.blankLines, 1);
  assert.equal(codeStats.code?.definitions, 55000);
  assert.ok(codeElapsed < 500, `expected < 500ms, took ${codeElapsed.toFixed(2)}ms`);

  const largeJson = `{\n${'  "entry": 123,\n'.repeat(160000)}  "last": true\n}`;
  assert.ok(largeJson.length > 2 * 1024 * 1024);
  const jsonStart = performance.now();
  const jsonStats = computeDocumentStats(largeJson, classifyFile('huge.json', 'json'));
  const jsonElapsed = performance.now() - jsonStart;

  assert.equal(jsonStats.code?.topLevelKeys, null);
  assert.equal(jsonStats.code?.keys, 160001);
  assert.ok(jsonElapsed < 500, `expected < 500ms, took ${jsonElapsed.toFixed(2)}ms`);

  const unclosedDoc = `/* unclosed\n${'comment line inside block\n'.repeat(55000)}`;
  const unclosedStart = performance.now();
  const unclosedStats = computeDocumentStats(unclosedDoc, classifyFile('unclosed.ts', 'typescript'));
  const unclosedElapsed = performance.now() - unclosedStart;

  assert.equal(unclosedStats.lines, 55002);
  assert.equal(unclosedStats.code?.commentLines, 55002);
  assert.ok(unclosedElapsed < 150, `expected < 150ms, took ${unclosedElapsed.toFixed(2)}ms`);
});

test('Issue #17: classifyFile supports unambiguous languageId fallback for extensionless/custom files while blocking plaintext and binaries', () => {
  // 1. Extensionless, dotfile, Windows, and variant names with unambiguous languageId
  assert.deepEqual(classifyFile('/repo/README', 'markdown'), {
    supported: true,
    category: 'prose',
    subtype: 'markdown',
    commentStyle: 'none',
    label: 'Markdown'
  });
  assert.equal(classifyFile('CHANGELOG', ' Markdown ').label, 'Markdown');
  assert.equal(classifyFile('untitled-1', 'markdown').subtype, 'markdown');
  assert.equal(classifyFile('C:\\repo\\README', 'markdown').label, 'Markdown');

  assert.deepEqual(classifyFile('/repo/.eslintrc', 'jsonc'), {
    supported: true,
    category: 'config',
    subtype: 'json',
    commentStyle: 'c',
    label: 'JSONC'
  });
  assert.equal(classifyFile('/repo/.prettierrc', 'json').commentStyle, 'none');
  assert.equal(classifyFile('/repo/Dockerfile.dev', 'dockerfile').label, 'Dockerfile');
  assert.equal(classifyFile('/repo/GNUmakefile', 'makefile').label, 'Makefile');
  assert.equal(classifyFile('/repo/.env.', 'dotenv').label, 'Env');
  assert.equal(classifyFile('/repo/.env.', undefined).supported, false);

  // 2. Custom-extension and trailing-dot filenames
  assert.equal(classifyFile('/repo/notes.custom', 'markdown').label, 'Markdown');
  assert.equal(classifyFile('/repo/manifest.webmanifest', 'json').label, 'JSON');
  assert.equal(classifyFile('/repo/file.', 'markdown').label, 'Markdown');
  assert.equal(classifyFile('/repo/file.', 'plaintext').supported, false);

  // 3. Strict 'plaintext' restriction, trailing-slash directories, binaries, and >128-char paths
  assert.equal(classifyFile('', 'plaintext').label, 'Text');
  assert.equal(classifyFile('   ', 'plaintext').label, 'Text');
  for (const dirPath of ['/', '///', '/repo/dir/', 'C:\\repo\\dir\\']) {
    assert.equal(classifyFile(dirPath, 'plaintext').supported, false);
    assert.equal(classifyFile(dirPath, 'markdown').supported, false);
  }
  for (const namedPlain of ['/repo/logo.png', '/repo/archive.zip', '/repo/README', '/repo/notes.custom']) {
    assert.equal(classifyFile(namedPlain, 'plaintext').supported, false);
  }
  for (const [binPath, lang] of [
    ['/repo/logo.PNG', 'markdown'],
    ['/repo/data.json.gz', 'json'],
    ['/repo/.env.zip', 'plaintext'],
    ['/repo/.env.png', 'dotenv']
  ]) {
    assert.equal(classifyFile(binPath, lang).supported, false);
  }

  const longMd = `/repo/${'a'.repeat(130)}.md`;
  const longPng = `/repo/${'a'.repeat(130)}.png`;
  const longPyc = `/repo/${'a'.repeat(125)}.pyc`;
  assert.equal(classifyFile(longMd, undefined).label, 'Markdown');
  assert.equal(classifyFile(longPng, 'markdown').supported, false);
  assert.equal(classifyFile(longPyc, undefined).supported, false);

  // 4. Existing extension maps take precedence over languageId
  assert.equal(classifyFile('/repo/notes.txt', 'markdown').subtype, 'text');
  assert.equal(classifyFile('/repo/icon.svg', undefined).label, 'SVG');
});

test('computes opt-in universal, prose/markdown, code, and config metrics in O(1) space without split()', () => {
  const md = [
    '# Title',
    '',
    'First sentence here. Second one! Is v1.2.8 ready?',
    '',
    '- [x] Done task',
    '- [ ] Open task',
    'See [Orca](https://orca.dev) and ![logo](cover.png) and `[ignored](x)`.',
    '',
    '```ts',
    'const ignored = "Fake sentence. ![no](img.png)";',
    '```'
  ].join('\n');

  const mdStats = computeDocumentStats(md, classifyFile('README.md', 'markdown'));
  assert.equal(mdStats.lineEnding, 'LF');
  assert.equal(mdStats.indentStyle, 'None');
  assert.equal(mdStats.maxLineLength, 71);
  assert.ok(mdStats.avgLineLength > 0);
  assert.equal(mdStats.prose?.sentences, 4);
  assert.ok((mdStats.prose?.avgWordsPerSentence ?? 0) > 0);
  assert.equal(mdStats.prose?.speakingTimeMinutes, 1);
  assert.equal(mdStats.prose?.tasksDone, 1);
  assert.equal(mdStats.prose?.tasksTotal, 2);
  assert.equal(mdStats.prose?.links, 1);
  assert.equal(mdStats.prose?.images, 1);

  const crlfTxt = 'Line one. Line two.\r\n\tIndented line.\r\n';
  const txtStats = computeDocumentStats(crlfTxt, classifyFile('notes.txt', 'plaintext'));
  assert.equal(txtStats.lineEnding, 'CRLF');
  assert.equal(txtStats.indentStyle, 'Tabs');
  assert.equal(txtStats.prose?.sentences, 3);

  const mixedTxt = 'a\nb\r\nc';
  assert.equal(computeDocumentStats(mixedTxt, classifyFile('m.txt')).lineEnding, 'Mixed');

  const code = [
    "import { read } from 'orca';",
    "import type { PanelContext } from 'orca';",
    '// TODO: clean up helper',
    '/* FIXME: check edge case',
    '   HACK: temporary guard */',
    'export function run() {',
    '  const todoItem = 1;',
    '  return todoItem;',
    '}'
  ].join('\n');
  const codeStats = computeDocumentStats(code, classifyFile('app.ts', 'typescript'));
  assert.equal(codeStats.indentStyle, 'Spaces (2)');
  assert.equal(codeStats.code?.imports, 2);
  assert.equal(codeStats.code?.todoCount, 3);
  assert.equal(codeStats.code?.commentLines, 3);
  assert.equal(codeStats.code?.codeLines, 6);
  assert.equal(codeStats.code?.commentRatioPct, 33);

  const json = JSON.stringify({ a: { b: [{ c: 1 }] } }, null, 4);
  const jsonStats = computeDocumentStats(json, classifyFile('cfg.json', 'json'));
  assert.equal(jsonStats.indentStyle, 'Spaces (4)');
  assert.equal(jsonStats.code?.maxDepth, 4);
});

test('formatStatusText and formatStatsTooltip honor single-metric per-category settings', () => {
  const mdStats = computeDocumentStats(
    '# Heading\n\nOne two three four five six. Seven eight.',
    classifyFile('doc.md', 'markdown')
  );
  assert.equal(
    formatStatusText(mdStats, 'prose', { statusBarProseMetric: 'sentences' }),
    '2 sentences'
  );
  assert.equal(
    formatStatusText(mdStats, 'prose', { statusBarProseMetric: 'lines' }),
    '3 lines'
  );
  assert.equal(
    formatStatusText(mdStats, 'prose', {
      statusBarProseMetric: 'estimatedTokens',
      charsPerToken: 2
    }),
    '~26 tokens'
  );
  assert.equal(
    formatStatusText(mdStats, 'prose', { statusBarProseMetric: 'readingTime' }),
    '< 1 min read'
  );

  const tsStats = computeDocumentStats(
    '// comment\nexport function a() {}\nexport function b() {}',
    classifyFile('index.ts', 'typescript')
  );
  assert.equal(
    formatStatusText(tsStats, 'code', { statusBarCodeMetric: 'codeLines' }),
    '2 code lines'
  );
  assert.equal(
    formatStatusText(tsStats, 'code', { statusBarCodeMetric: 'definitionsOrKeys' }),
    '2 defs'
  );
  assert.equal(
    formatStatusText(tsStats, 'code', { statusBarCodeMetric: 'commentLines' }),
    '1 comment'
  );

  const cfgStats = computeDocumentStats('{"a":1,"b":2}', classifyFile('a.json', 'json'));
  assert.equal(
    formatStatusText(cfgStats, 'config', { statusBarCodeMetric: 'definitionsOrKeys' }),
    '2 keys'
  );
  assert.equal(
    formatStatsTooltip(cfgStats, 'config', 'JSON', {
      statusBarCodeMetric: 'definitionsOrKeys',
      charsPerToken: 2
    }),
    'JSON: 2 keys (~7 tokens) - Click to toggle Document & Code Stats sidebar'
  );
});
