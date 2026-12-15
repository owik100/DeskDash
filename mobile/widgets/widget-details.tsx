import { StyleSheet, Text, View } from 'react-native';

import { useTheme } from '@/hooks/use-theme-preference';
import { useCatalogKey } from '@/lib/catalog';
import { useData } from '@/lib/use-data';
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

function Detail({ dataKey, label, rate }: { dataKey: string; label: string; rate?: Rate }) {
  const theme = useTheme();
  const value = useData(dataKey);
  const info = useCatalogKey(dataKey);

  return (
    <Text style={[styles.item, { color: theme.muted }, value?.stale && styles.stale]} numberOfLines={1}>
      {label} <Text style={[styles.value, { color: theme.text }]}>{detailText(value, info, rate)}</Text>
    </Text>
  );
}

const styles = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'flex-end', gap: 12, overflow: 'hidden' },
  item: { flexShrink: 1, fontSize: 11, lineHeight: 14, fontWeight: '600', letterSpacing: 0.3 },
  value: { fontWeight: '700', fontVariant: ['tabular-nums'], letterSpacing: 0 },
  stale: { opacity: 0.45 },
});
