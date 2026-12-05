import { StyleSheet, Text, View } from 'react-native';

import { useTheme } from '@/hooks/use-theme-preference';
import { useCatalogKey } from '@/lib/catalog';
import { useData } from '@/lib/use-data';
import { DETAILS_HEIGHT, detailLabel, detailText } from '@/lib/widget-logic';

/**
 * The widget's extra data (bind detail1, detail2) in one line of small text, e.g. "TEMP 54°C · USED 12.4 GB". The
 * widget decides whether there is room (DETAILS_HEIGHT, DETAILS_FROM in lib/widget-logic.ts).
 */
export function DetailsLine({ keys, mainKey, width }: { keys: readonly string[]; mainKey: string | undefined; width: number }) {
  return (
    <View style={[styles.line, { width, height: DETAILS_HEIGHT }]}>
      {keys.map(key => (
        <Detail key={key} dataKey={key} label={detailLabel(mainKey, key)} />
      ))}
    </View>
  );
}

function Detail({ dataKey, label }: { dataKey: string; label: string }) {
  const theme = useTheme();
  const value = useData(dataKey);
  const info = useCatalogKey(dataKey);

  return (
    <Text style={[styles.item, { color: theme.muted }, value?.stale && styles.stale]} numberOfLines={1}>
      {label} <Text style={[styles.value, { color: theme.text }]}>{detailText(value, info)}</Text>
    </Text>
  );
}

const styles = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'flex-end', gap: 12, overflow: 'hidden' },
  item: { flexShrink: 1, fontSize: 11, lineHeight: 14, fontWeight: '600', letterSpacing: 0.3 },
  value: { fontWeight: '700', fontVariant: ['tabular-nums'], letterSpacing: 0 },
  stale: { opacity: 0.45 },
});
