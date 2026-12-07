import {
  atom,
  Badge,
  Box,
  Callout,
  Card,
  Code,
  Grid,
  Heading,
  read,
  RelativeTime,
  Row,
  Separator,
  set,
  settings,
  Stack,
  Text,
  ui,
  type PanelContext
} from 'orca';
import {
  DEFAULT_SETTINGS,
  DEFAULT_SPEAKING_SPEED_WPM,
  estimateMinutes,
  estimateTokens,
  normalizeSettings
} from './settings.js';

type DocumentStats = {
  lines: number;
  charactersWithSpaces: number;
  charactersNoSpaces: number;
  estimatedTokens: number;
  bytes: number;
  maxLineLength?: number;
  avgLineLength?: number;
  lineEnding?: string;
  indentStyle?: string;
  prose: {
    words: number;
    paragraphs: number;
    readingTimeMinutes: number;
    speakingTimeMinutes?: number;
    sentences?: number;
    avgWordsPerSentence?: number;
    headings?: number;
    codeBlocks?: number;
    tasksDone?: number;
    tasksTotal?: number;
    links?: number;
    images?: number;
  } | null;
  code: {
    codeLines: number;
    commentLines: number;
    blankLines: number;
    commentRatioPct?: number;
    definitions: number;
    imports?: number;
    todoCount?: number;
    keys: number;
    topLevelKeys: number | null;
    maxDepth?: number | null;
  } | null;
};

type StoredStatsSnapshot = {
  hasData?: boolean;
  isCurrentFile?: boolean;
  staleReason?: 'unsupported-file' | 'workspace' | 'session-start' | 'no-file' | null;
  lastSavedFileName?: string | null;
  fileName?: string;
  category?: 'prose' | 'code' | 'config';
  subtype?: string | null;
  languageLabel?: string;
  stats?: DocumentStats;
  updatedAt?: number;
};

type MetricItem = {
  key: string;
  label: string;
  value: string;
};

const docStats = atom<StoredStatsSnapshot | null>('docStats', null, { persist: 'storage' });
const pluginSettings = atom('pluginSettings', DEFAULT_SETTINGS);

async function syncPluginSettings(): Promise<void> {
  if (!settings?.get) {
    return;
  }
  try {
    const raw = await settings.get();
    set(pluginSettings, normalizeSettings(raw));
  } catch {
    // Keep existing settings state if host settings API is unavailable.
  }
}

export function setup(ctx: PanelContext): void {
  void syncPluginSettings();
  if (settings?.onDidChange) {
    const sub = settings.onDidChange(() => {
      void syncPluginSettings();
    });
    if (sub && ctx?.subscriptions) {
      ctx.subscriptions.push(sub);
    }
  }
}

function compactFileName(name: string, maxLength = 42): string {
  const safeName = typeof name === 'string' && name.length > 0 ? name : 'Untitled';
  if (maxLength === Infinity) return safeName;
  const rawLimit = typeof maxLength === 'number' && !Number.isNaN(maxLength) ? maxLength : 42;
  const limit = Math.floor(rawLimit);
  if (limit <= 0) return '';
  if (safeName.length <= limit) return safeName;
  if (limit <= 3) return safeName.slice(0, limit);
  const dotIdx = safeName.lastIndexOf('.');
  const ext = dotIdx > 0 && safeName.length - dotIdx <= 12 ? safeName.slice(dotIdx) : '';
  const available = limit - ext.length - 3;
  if (available < 1) return `${safeName.slice(0, limit - 3)}...`;
  const headLen = Math.ceil(available * 0.65);
  const tailLen = Math.max(0, available - headLen);
  const stem = ext ? safeName.slice(0, dotIdx) : safeName;
  const tail = tailLen > 0 ? stem.slice(-tailLen) : '';
  return `${stem.slice(0, headLen)}...${tail}${ext}`;
}

function formatNum(value: number | undefined): string {
  const safeValue =
    typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0;
  return safeValue.toLocaleString('en-US');
}

function formatBytes(bytes: number | undefined): string {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes <= 0) {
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

function formatReadingTime(words: number | undefined, wpm: number): string {
  const safeWords = typeof words === 'number' && Number.isFinite(words) && words > 0 ? words : 0;
  if (safeWords <= 0) return '0 min';
  if (safeWords < wpm) return '< 1 min';
  const resolvedMinutes = estimateMinutes(safeWords, wpm);
  return `~${resolvedMinutes.toLocaleString('en-US')} min`;
}

function formatTextLabel(value: string | undefined, fallback = 'None'): string {
  return typeof value === 'string' && value.length > 0 ? value : fallback;
}

function MetricRow({ label, value }: { label: string; value: string }) {
  return (
    <Row justify="between" align="center" gap="sm" wrap>
      <Text muted size="sm">
        {label}
      </Text>
      <Text weight="medium" size="sm" truncate>
        {value}
      </Text>
    </Row>
  );
}

function renderSectionRows(primaryItems: MetricItem[], secondaryItems: MetricItem[]) {
  if (primaryItems.length === 0 && secondaryItems.length === 0) {
    return null;
  }
  return (
    <Stack gap="xs">
      {primaryItems.map((item) => (
        <MetricRow key={item.key} label={item.label} value={item.value} />
      ))}
      {primaryItems.length > 0 && secondaryItems.length > 0 ? <Separator /> : null}
      {secondaryItems.map((item) => (
        <MetricRow key={item.key} label={item.label} value={item.value} />
      ))}
    </Stack>
  );
}

function KpiCard({ title, value }: { title: string; value: string }) {
  return (
    <Card>
      <Stack gap="xs">
        <Heading level={3}>{title}</Heading>
        <Heading level={1}>{value}</Heading>
      </Stack>
    </Card>
  );
}

function StatCard({
  title,
  description,
  children
}: {
  title: string;
  description: string;
  children: unknown;
}) {
  if (ui.has('Box')) {
    return (
      <Box
        direction="column"
        gap="xs"
        grow={true}
        shrink={true}
        width="45%"
        minWidth={240}
        background="card"
        border={true}
        radius="lg"
        padding="md"
      >
        <Stack gap="xs">
          <Text weight="semibold" size="sm">
            {title}
          </Text>
          <Text muted size="xs">
            {description}
          </Text>
        </Stack>
        {children}
      </Box>
    );
  }

  return (
    <Card title={title} description={description}>
      {children}
    </Card>
  );
}

function StaleNotice({ snapshot }: { snapshot: StoredStatsSnapshot }) {
  const trackedName = compactFileName(
    typeof snapshot.fileName === 'string' && snapshot.fileName.length > 0
      ? snapshot.fileName
      : 'previous file',
    32
  );
  const otherName =
    typeof snapshot.lastSavedFileName === 'string' && snapshot.lastSavedFileName.length > 0
      ? compactFileName(snapshot.lastSavedFileName, 32)
      : null;

  let body = `Showing last recorded metrics for ${trackedName}.`;
  if (snapshot.staleReason === 'unsupported-file' && otherName) {
    body = `Showing last saved stats for ${trackedName}. Most recently saved file (${otherName}) is not a tracked text or code type.`;
  } else if (snapshot.staleReason === 'workspace') {
    body = `Showing last saved stats for ${trackedName} in this workspace. Save a file to refresh.`;
  } else if (snapshot.staleReason === 'session-start') {
    body = `Showing stats from your previous session for ${trackedName}. Save a file to refresh.`;
  }

  if (ui.has('Callout')) {
    return (
      <Callout tone="warning" title="Not currently active">
        <Text size="xs">{body}</Text>
      </Callout>
    );
  }

  return (
    <Card title="Not currently active" description={body}>
      <Text size="xs" muted>
        Save a supported file to refresh.
      </Text>
    </Card>
  );
}

export default function DocumentStatsPanel() {
  const snapshot = read(docStats);
  const activeSettings = normalizeSettings(read(pluginSettings));

  if (
    !snapshot ||
    typeof snapshot !== 'object' ||
    Array.isArray(snapshot) ||
    !snapshot.hasData ||
    !snapshot.stats ||
    typeof snapshot.stats !== 'object' ||
    Array.isArray(snapshot.stats)
  ) {
    const idleContent = (
      <>
        <Row justify="between" align="center" gap="sm" wrap>
          <Heading level={2}>Document &amp; Code Stats</Heading>
          <Badge tone="neutral">Idle</Badge>
        </Row>
        <Card
          title="No file measured yet"
          description="Save a prose file (.md, .txt) or code/config file (.py, .ts, .json, .yaml) to inspect its statistics."
        />
      </>
    );

    if (ui.has('Box')) {
      return (
        <Box direction="column" gap="md" minWidth={240}>
          {idleContent}
        </Box>
      );
    }

    return <Stack gap="md">{idleContent}</Stack>;
  }

  const stats = snapshot.stats;
  const proseStats =
    stats.prose && typeof stats.prose === 'object' && !Array.isArray(stats.prose)
      ? stats.prose
      : null;
  const codeStats =
    stats.code && typeof stats.code === 'object' && !Array.isArray(stats.code)
      ? stats.code
      : null;
  const isProse = snapshot.category === 'prose' && proseStats !== null;
  const isCodeOrConfig =
    (snapshot.category === 'code' || snapshot.category === 'config') && codeStats !== null;
  const displayFileName = compactFileName(snapshot.fileName ?? 'Untitled', 42);
  const categoryBadge =
    typeof snapshot.languageLabel === 'string' && snapshot.languageLabel.trim().length > 0
      ? snapshot.languageLabel
      : isProse
        ? 'Text'
        : 'Code';

  const computedTokens = estimateTokens(stats.charactersWithSpaces, activeSettings.charsPerToken);
  const primaryLabel = isProse ? 'Words' : 'Lines';
  const primaryValue = isProse ? formatNum(proseStats?.words) : formatNum(stats.lines);
  const tokenValue = `~${formatNum(computedTokens)}`;

  const universalDefaults: MetricItem[] = [];
  if (activeSettings.showLines) {
    universalDefaults.push({ key: 'lines', label: 'Lines', value: formatNum(stats.lines) });
  }
  if (activeSettings.showCharsWithSpaces) {
    universalDefaults.push({
      key: 'charsWithSpaces',
      label: 'Chars (spaces)',
      value: formatNum(stats.charactersWithSpaces)
    });
  }
  if (activeSettings.showCharsNoSpaces) {
    universalDefaults.push({
      key: 'charsNoSpaces',
      label: 'Chars (no spaces)',
      value: formatNum(stats.charactersNoSpaces)
    });
  }
  if (activeSettings.showEstimatedTokens) {
    universalDefaults.push({ key: 'estimatedTokens', label: 'Est. Tokens', value: tokenValue });
  }
  if (activeSettings.showFileSize) {
    universalDefaults.push({
      key: 'fileSize',
      label: 'File Size',
      value: formatBytes(stats.bytes)
    });
  }

  const universalOptIns: MetricItem[] = [];
  if (activeSettings.showMaxLineLength) {
    universalOptIns.push({
      key: 'maxLineLength',
      label: 'Longest Line',
      value: `${formatNum(stats.maxLineLength)} chars`
    });
  }
  if (activeSettings.showAvgLineLength) {
    universalOptIns.push({
      key: 'avgLineLength',
      label: 'Avg. Line Length',
      value: `${formatNum(stats.avgLineLength)} chars`
    });
  }
  if (activeSettings.showLineEnding) {
    universalOptIns.push({
      key: 'lineEnding',
      label: 'Line Endings',
      value: formatTextLabel(stats.lineEnding)
    });
  }
  if (activeSettings.showIndentStyle) {
    universalOptIns.push({
      key: 'indentStyle',
      label: 'Indentation',
      value: formatTextLabel(stats.indentStyle)
    });
  }

  const universalRows = renderSectionRows(universalDefaults, universalOptIns);
  const universalCard = universalRows ? (
    <StatCard title="Universal" description="Full raw file measurements">
      {universalRows}
    </StatCard>
  ) : null;

  let breakdownCard: ReturnType<typeof StatCard> | null = null;
  if (isProse && proseStats) {
    const proseCore: MetricItem[] = [];
    if (activeSettings.showWords) {
      proseCore.push({ key: 'words', label: 'Words', value: formatNum(proseStats.words) });
    }
    if (activeSettings.showParagraphs) {
      proseCore.push({
        key: 'paragraphs',
        label: 'Paragraphs',
        value: formatNum(proseStats.paragraphs)
      });
    }
    if (activeSettings.showReadingTime) {
      proseCore.push({
        key: 'readingTime',
        label: 'Reading Time',
        value: formatReadingTime(proseStats.words, activeSettings.readingSpeedWpm)
      });
    }

    const mdCore: MetricItem[] = [];
    if (snapshot.subtype === 'markdown') {
      if (activeSettings.showMdHeadings) {
        mdCore.push({
          key: 'headings',
          label: 'Headings',
          value: formatNum(proseStats.headings)
        });
      }
      if (activeSettings.showMdCodeBlocks) {
        mdCore.push({
          key: 'codeBlocks',
          label: 'Code Blocks',
          value: formatNum(proseStats.codeBlocks)
        });
      }
    }

    const proseOptIns: MetricItem[] = [];
    if (activeSettings.showSentences) {
      proseOptIns.push({
        key: 'sentences',
        label: 'Sentences',
        value: formatNum(proseStats.sentences)
      });
    }
    if (activeSettings.showAvgWordsPerSentence) {
      const avgWps =
        typeof proseStats.avgWordsPerSentence === 'number' &&
        Number.isFinite(proseStats.avgWordsPerSentence) &&
        proseStats.avgWordsPerSentence > 0
          ? proseStats.avgWordsPerSentence.toFixed(1)
          : '0.0';
      proseOptIns.push({
        key: 'avgWordsPerSentence',
        label: 'Avg. Words / Sent.',
        value: avgWps
      });
    }
    if (activeSettings.showSpeakingTime) {
      proseOptIns.push({
        key: 'speakingTime',
        label: 'Speaking Time',
        value: formatReadingTime(proseStats.words, DEFAULT_SPEAKING_SPEED_WPM)
      });
    }
    if (snapshot.subtype === 'markdown') {
      if (activeSettings.showMdTasks) {
        proseOptIns.push({
          key: 'tasks',
          label: 'Tasks',
          value: `${formatNum(proseStats.tasksDone)} / ${formatNum(proseStats.tasksTotal)}`
        });
      }
      if (activeSettings.showMdLinks) {
        proseOptIns.push({
          key: 'links',
          label: 'Links',
          value: formatNum(proseStats.links)
        });
      }
      if (activeSettings.showMdImages) {
        proseOptIns.push({
          key: 'images',
          label: 'Images',
          value: formatNum(proseStats.images)
        });
      }
    }

    if (proseCore.length > 0 || mdCore.length > 0 || proseOptIns.length > 0) {
      breakdownCard = (
        <StatCard title="Prose & Reading" description="Word count, paragraphs, and reading time">
          <Stack gap="xs">
            {proseCore.map((item) => (
              <MetricRow key={item.key} label={item.label} value={item.value} />
            ))}
            {proseCore.length > 0 && mdCore.length > 0 ? <Separator /> : null}
            {mdCore.map((item) => (
              <MetricRow key={item.key} label={item.label} value={item.value} />
            ))}
            {(proseCore.length > 0 || mdCore.length > 0) && proseOptIns.length > 0 ? (
              <Separator />
            ) : null}
            {proseOptIns.map((item) => (
              <MetricRow key={item.key} label={item.label} value={item.value} />
            ))}
          </Stack>
        </StatCard>
      );
    }
  } else if (isCodeOrConfig && codeStats) {
    const lineItems: MetricItem[] = [];
    if (activeSettings.showCodeLines) {
      lineItems.push({
        key: 'codeLines',
        label: 'Code Lines',
        value: formatNum(codeStats.codeLines)
      });
    }
    if (activeSettings.showCommentLines) {
      lineItems.push({
        key: 'commentLines',
        label: 'Comment Lines',
        value: formatNum(codeStats.commentLines)
      });
    }
    if (activeSettings.showBlankLines) {
      lineItems.push({
        key: 'blankLines',
        label: 'Blank Lines',
        value: formatNum(codeStats.blankLines)
      });
    }

    const coreExtraItems: MetricItem[] = [];
    const optInItems: MetricItem[] = [];

    if (snapshot.category === 'code') {
      if (activeSettings.showDefinitions) {
        coreExtraItems.push({
          key: 'definitions',
          label: 'Functions / Classes',
          value: formatNum(codeStats.definitions)
        });
      }
      if (activeSettings.showCommentRatio) {
        const ratio =
          typeof codeStats.commentRatioPct === 'number' &&
          Number.isFinite(codeStats.commentRatioPct)
            ? Math.max(0, Math.round(codeStats.commentRatioPct))
            : 0;
        optInItems.push({
          key: 'commentRatio',
          label: 'Comment Ratio',
          value: `${ratio}%`
        });
      }
      if (activeSettings.showTodoComments) {
        optInItems.push({
          key: 'todoCount',
          label: 'TODO / FIXME',
          value: formatNum(codeStats.todoCount)
        });
      }
      if (activeSettings.showImports) {
        optInItems.push({
          key: 'imports',
          label: 'Imports',
          value: formatNum(codeStats.imports)
        });
      }
    } else {
      if (activeSettings.showConfigKeys) {
        coreExtraItems.push({
          key: 'keys',
          label: 'Keys',
          value: formatNum(codeStats.keys)
        });
      }
      if (
        activeSettings.showConfigTopLevelKeys &&
        typeof codeStats.topLevelKeys === 'number' &&
        Number.isFinite(codeStats.topLevelKeys)
      ) {
        coreExtraItems.push({
          key: 'topLevelKeys',
          label: 'Top-level Keys',
          value: formatNum(codeStats.topLevelKeys)
        });
      }
      if (
        activeSettings.showConfigMaxDepth &&
        typeof codeStats.maxDepth === 'number' &&
        Number.isFinite(codeStats.maxDepth)
      ) {
        optInItems.push({
          key: 'maxDepth',
          label: 'Max Depth',
          value: formatNum(codeStats.maxDepth)
        });
      }
    }

    if (lineItems.length > 0 || coreExtraItems.length > 0 || optInItems.length > 0) {
      breakdownCard = (
        <StatCard
          title={snapshot.category === 'config' ? 'Config Structure' : 'Code Breakdown'}
          description={
            snapshot.category === 'config'
              ? 'Lines and key counts'
              : 'Line breakdown and symbol definitions'
          }
        >
          <Stack gap="xs">
            {lineItems.map((item) => (
              <MetricRow key={item.key} label={item.label} value={item.value} />
            ))}
            {lineItems.length > 0 && coreExtraItems.length > 0 ? <Separator /> : null}
            {coreExtraItems.map((item) => (
              <MetricRow key={item.key} label={item.label} value={item.value} />
            ))}
            {(lineItems.length > 0 || coreExtraItems.length > 0) && optInItems.length > 0 ? (
              <Separator />
            ) : null}
            {optInItems.map((item) => (
              <MetricRow key={item.key} label={item.label} value={item.value} />
            ))}
          </Stack>
        </StatCard>
      );
    }
  }

  const hasDetailCards = Boolean(universalCard || breakdownCard);

  const panelContent = (
    <>
      <Row justify="between" align="center" gap="sm" wrap>
        <Heading level={2}>Document &amp; Code Stats</Heading>
        <Badge tone={snapshot.isCurrentFile ? 'success' : 'warning'}>
          {snapshot.isCurrentFile ? 'Active' : 'Inactive'}
        </Badge>
      </Row>

      <Card>
        <Row justify="between" align="center" gap="xs" wrap>
          <Text weight="semibold" size="sm">
            <Code>{displayFileName}</Code>
          </Text>
          <Badge tone="accent">{categoryBadge}</Badge>
        </Row>
      </Card>

      {ui.has('Grid') ? (
        <Grid columns={2} gap="sm">
          <KpiCard title={primaryLabel} value={primaryValue} />
          <KpiCard title="Est. Tokens" value={tokenValue} />
        </Grid>
      ) : (
        <Row gap="sm" align="stretch" wrap>
          <KpiCard title={primaryLabel} value={primaryValue} />
          <KpiCard title="Est. Tokens" value={tokenValue} />
        </Row>
      )}

      {hasDetailCards ? (
        ui.has('Box') ? (
          <Box direction="row" align="stretch" wrap={true} gap="sm">
            {universalCard}
            {breakdownCard}
          </Box>
        ) : ui.has('Grid') ? (
          <Grid columns={universalCard && breakdownCard ? 2 : 1} gap="sm">
            {universalCard}
            {breakdownCard}
          </Grid>
        ) : (
          <Stack gap="md">
            {universalCard}
            {breakdownCard}
          </Stack>
        )
      ) : null}

      {typeof snapshot.updatedAt === 'number' &&
      Number.isFinite(snapshot.updatedAt) &&
      ui.has('RelativeTime') ? (
        <Text muted size="xs">
          Last updated <RelativeTime at={snapshot.updatedAt} format="short" />
        </Text>
      ) : null}

      {!snapshot.isCurrentFile ? <StaleNotice snapshot={snapshot} /> : null}
    </>
  );

  if (ui.has('Box')) {
    return (
      <Box direction="column" gap="md" minWidth={240}>
        {panelContent}
      </Box>
    );
  }

  return <Stack gap="md">{panelContent}</Stack>;
}
