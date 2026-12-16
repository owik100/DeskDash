import { StyleSheet, Text, View } from 'react-native';

import { useTheme } from '@/hooks/use-theme-preference';
import { useCatalogKey } from '@/lib/catalog';
import { useData } from '@/lib/use-data';
import { SIDE_LINE, SIDE_ROW_GAP } from '@/lib/gauge-layout';
import { DETAILS_HEIGHT, detailLabel, detailText, type Rate } from '@/lib/widget-logic';

/**
 * The widget's extra data (bind detail1, detail2) in one line of small text, e.g. "TEMP 54°C · USED 12.4 GB". The
 * widget decides whether there is room (DETAILS_HEIGHT, DETAILS_FROM in lib/widget-logic.ts). Speeds come in the
 * widget's own unit (rate: Mb/s or MB/s), like its main number.
 */
export function DetailsLine({
  keys,
  mainKey,
  width,
  rate,
}: {
  keys: readonly string[];
  mainKey: string | undefined;
  width: number;
  rate?: Rate;
}) {
  return (
    <View style={[styles.line, { width, height: DETAILS_HEIGHT }]}>
      {keys.map(key => (
        <Detail key={key} dataKey={key} label={detailLabel(mainKey, key)} rate={rate} />
      ))}
    </View>
  );
}

/**
 * The same extra data in a column, for the room beside a gauge's ring: each a label over its value ("USED" / "6.1 GB")
 * when stacked, else "USED 6.1 GB" in one line. Each line SIDE_LINE high (lib/gauge-layout.ts decides what fits).
 */
export function DetailsColumn({
  keys,
  mainKey,
  width,
  stacked,
  rate,
}: {
  keys: readonly string[];
  mainKey: string | undefined;
  width: number;
  stacked: boolean;
  rate?: Rate;
}) {
  return (
    <View style={[styles.column, { width }]}>
      {keys.map(key =>
        stacked ? (
          <StackedDetail key={key} dataKey={key} label={detailLabel(mainKey, key)} rate={rate} />
        ) : (
          <Detail key={key} dataKey={key} label={detailLabel(mainKey, key)} rate={rate} />
        ),
      )}
    </View>
  );
}

function StackedDetail({ dataKey, label, rate }: { dataKey: string; label: string; rate?: Rate }) {
  const theme = useTheme();
  const value = useData(dataKey);
  const info = useCatalogKey(dataKey);

  return (
    <View style={value?.stale && styles.stale}>
      <Text style={[styles.item, { color: theme.muted }]} numberOfLines={1}>
        {label}
      </Text>
      <Text style={[styles.item, styles.value, { color: theme.text }]} numberOfLines={1}>
        {detailText(value, info, rate, dataKey)}
      </Text>
    </View>
  );
}

function Detail({ dataKey, label, rate }: { dataKey: string; label: string; rate?: Rate }) {
  const theme = useTheme();
  const value = useData(dataKey);
  const info = useCatalogKey(dataKey);

  return (
    <Text style={[styles.item, { color: theme.muted }, value?.stale && styles.stale]} numberOfLines={1}>
      {label} <Text style={[styles.value, { color: theme.text }]}>{detailText(value, info, rate, dataKey)}</Text>
    </Text>
  );
}

const styles = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'flex-end', gap: 12, overflow: 'hidden' },
  item: { flexShrink: 1, fontSize: 11, lineHeight: SIDE_LINE, fontWeight: '600', letterSpacing: 0.3 },
  column: { justifyContent: 'center', gap: SIDE_ROW_GAP, overflow: 'hidden' },
  value: { fontWeight: '700', fontVariant: ['tabular-nums'], letterSpacing: 0 },
  stale: { opacity: 0.45 },
});
