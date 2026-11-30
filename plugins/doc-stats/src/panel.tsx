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
  Stack,
  Text,
  ui
} from 'orca';

type DocumentStats = {
  lines: number;
  charactersWithSpaces: number;
  charactersNoSpaces: number;
  estimatedTokens: number;
  bytes: number;
  prose: {
    words: number;
    paragraphs: number;
    readingTimeMinutes: number;
    headings?: number;
    codeBlocks?: number;
  } | null;
  code: {
    codeLines: number;
    commentLines: number;
    blankLines: number;
    definitions: number;
    keys: number;
    topLevelKeys: number | null;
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

const docStats = atom<StoredStatsSnapshot | null>('docStats', null, { persist: 'storage' });

function compactFileName(name: string, maxLength = 42): string {
  if (!name) return 'Untitled';
  if (name.length <= maxLength) return name;
  const dotIdx = name.lastIndexOf('.');
  const ext = dotIdx > 0 && name.length - dotIdx <= 12 ? name.slice(dotIdx) : '';
  const available = Math.max(8, maxLength - ext.length - 3);
  const headLen = Math.ceil(available * 0.65);
  const tailLen = Math.max(0, available - headLen);
  const stem = ext ? name.slice(0, dotIdx) : name;
  const tail = tailLen > 0 ? stem.slice(-tailLen) : '';
  return `${stem.slice(0, headLen)}...${tail}${ext}`;
}

function formatNum(value: number | undefined): string {
  return (typeof value === 'number' && Number.isFinite(value) ? value : 0).toLocaleString('en-US');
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

function formatReadingTime(words: number, minutes: number): string {
  if (words <= 0) return '0 min';
  if (words < 200) return '< 1 min';
  return `~${minutes.toLocaleString('en-US')} min`;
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
  const trackedName = compactFileName(snapshot.fileName ?? 'previous file', 32);
  const otherName = snapshot.lastSavedFileName
    ? compactFileName(snapshot.lastSavedFileName, 32)
    : null;

  let body = `Showing last recorded metrics for ${trackedName}.`;
  if (snapshot.staleReason === 'unsupported-file' && otherName) {
    body = `Showing last saved stats for ${trackedName}. Most recently saved file (${otherName}) is not a tracked text or code type.`;
  } else if (snapshot.staleReason === 'workspace') {
    body = `Workspace changed. Showing last saved stats for ${trackedName} until a file is saved here.`;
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

  if (!snapshot || !snapshot.hasData || !snapshot.stats) {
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

  const { stats } = snapshot;
  const isProse = snapshot.category === 'prose' && stats.prose !== null;
  const isCodeOrConfig =
    (snapshot.category === 'code' || snapshot.category === 'config') && stats.code !== null;
  const displayFileName = compactFileName(snapshot.fileName ?? 'Untitled', 42);
  const categoryBadge = snapshot.languageLabel ?? (isProse ? 'Text' : 'Code');

  const primaryLabel = isProse ? 'Words' : 'Lines';
  const primaryValue = isProse ? formatNum(stats.prose?.words) : formatNum(stats.lines);
  const tokenValue = `~${formatNum(stats.estimatedTokens)}`;

  const universalCard = (
    <StatCard title="Universal" description="Full raw file measurements">
      <Stack gap="xs">
        <MetricRow label="Lines" value={formatNum(stats.lines)} />
        <MetricRow
          label="Chars (spaces)"
          value={formatNum(stats.charactersWithSpaces)}
        />
        <MetricRow
          label="Chars (no spaces)"
          value={formatNum(stats.charactersNoSpaces)}
        />
        <MetricRow label="Est. Tokens" value={tokenValue} />
        <MetricRow label="File Size" value={formatBytes(stats.bytes)} />
      </Stack>
    </StatCard>
  );

  let breakdownCard: ReturnType<typeof StatCard> | null = null;
  if (isProse && stats.prose) {
    breakdownCard = (
      <StatCard title="Prose & Reading" description="Word count, paragraphs, and reading time">
        <Stack gap="xs">
          <MetricRow label="Words" value={formatNum(stats.prose.words)} />
          <MetricRow label="Paragraphs" value={formatNum(stats.prose.paragraphs)} />
          <MetricRow
            label="Reading Time"
            value={formatReadingTime(stats.prose.words, stats.prose.readingTimeMinutes)}
          />
          {snapshot.subtype === 'markdown' ? (
            <>
              <Separator />
              <MetricRow label="Headings" value={formatNum(stats.prose.headings)} />
              <MetricRow label="Code Blocks" value={formatNum(stats.prose.codeBlocks)} />
            </>
          ) : null}
        </Stack>
      </StatCard>
    );
  } else if (isCodeOrConfig && stats.code) {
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
          <MetricRow label="Code Lines" value={formatNum(stats.code.codeLines)} />
          <MetricRow label="Comment Lines" value={formatNum(stats.code.commentLines)} />
          <MetricRow label="Blank Lines" value={formatNum(stats.code.blankLines)} />
          <Separator />
          {snapshot.category === 'code' ? (
            <MetricRow label="Functions / Classes" value={formatNum(stats.code.definitions)} />
          ) : (
            <>
              <MetricRow label="Keys" value={formatNum(stats.code.keys)} />
              {stats.code.topLevelKeys !== null ? (
                <MetricRow
                  label="Top-level Keys"
                  value={formatNum(stats.code.topLevelKeys)}
                />
              ) : null}
            </>
          )}
        </Stack>
      </StatCard>
    );
  }

  const panelContent = (
    <>
      <Row justify="between" align="center" gap="sm" wrap>
        <Heading level={2}>Document &amp; Code Stats</Heading>
        <Badge tone={snapshot.isCurrentFile ? 'success' : 'warning'}>
          {snapshot.isCurrentFile ? 'Active' : 'Inactive'}
        </Badge>
      </Row>

      {!snapshot.isCurrentFile ? <StaleNotice snapshot={snapshot} /> : null}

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

      {ui.has('Box') ? (
        <Box direction="row" align="stretch" wrap={true} gap="sm">
          {universalCard}
          {breakdownCard}
        </Box>
      ) : ui.has('Grid') ? (
        <Grid columns={breakdownCard ? 2 : 1} gap="sm">
          {universalCard}
          {breakdownCard}
        </Grid>
      ) : (
        <Stack gap="md">
          {universalCard}
          {breakdownCard}
        </Stack>
      )}

      {typeof snapshot.updatedAt === 'number' && ui.has('RelativeTime') ? (
        <Text muted size="xs">
          Last updated <RelativeTime at={snapshot.updatedAt} format="short" />
        </Text>
      ) : null}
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
