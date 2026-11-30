import {
  atom,
  Badge,
  Card,
  Heading,
  KeyValue,
  read,
  RelativeTime,
  Row,
  Stack,
  Text,
  ui
} from 'orca';

type DocumentStats = {
  words: number;
  charactersNoSpaces: number;
  charactersWithSpaces: number;
  paragraphs: number;
  lines: number;
};

type StoredStatsSnapshot = {
  visible: boolean;
  fileName?: string;
  stats?: DocumentStats;
  updatedAt?: number;
};

const mdStats = atom<StoredStatsSnapshot | null>('mdStats', null, { persist: 'storage' });

function formatMetricRows(stats: DocumentStats) {
  return [
    { label: 'Words', value: stats.words.toLocaleString('en-US') },
    { label: 'Characters (no spaces)', value: stats.charactersNoSpaces.toLocaleString('en-US') },
    { label: 'Characters (with spaces)', value: stats.charactersWithSpaces.toLocaleString('en-US') },
    { label: 'Paragraphs', value: stats.paragraphs.toLocaleString('en-US') },
    { label: 'Lines', value: stats.lines.toLocaleString('en-US') }
  ];
}

export default function WordCountPanel() {
  const snapshot = read(mdStats);

  if (!snapshot || !snapshot.visible || !snapshot.stats) {
    return (
      <Stack gap="md">
        <Heading level={2}>Markdown Statistics</Heading>
        <Card
          title="No active Markdown file"
          description="Save a .md file in the current workspace to view word, character, paragraph, and line counts."
        />
      </Stack>
    );
  }

  const rows = formatMetricRows(snapshot.stats);
  const fileLabel = snapshot.fileName ?? 'Markdown';

  return (
    <Stack gap="md">
      <Row justify="between" align="center" wrap>
        <Heading level={2}>Markdown Statistics</Heading>
        <Badge tone="accent">{fileLabel}</Badge>
      </Row>
      <Card>
        {ui.has('KeyValue') ? (
          <KeyValue label="MS Word Statistics" items={rows} />
        ) : (
          <Stack gap="xs">
            {rows.map((row) => (
              <Row key={row.label} justify="between">
                <Text muted>{row.label}</Text>
                <Text weight="medium">{row.value}</Text>
              </Row>
            ))}
          </Stack>
        )}
      </Card>
      {typeof snapshot.updatedAt === 'number' && ui.has('RelativeTime') ? (
        <Text muted size="xs">
          Updated <RelativeTime at={snapshot.updatedAt} format="short" />
        </Text>
      ) : null}
    </Stack>
  );
}
