import { memo, useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Sparkline } from '@/components/charts/sparkline';
import { useTheme } from '@/hooks/use-theme-preference';
import { useCatalogKey } from '@/lib/catalog';
import type { CatalogKey, DataValue } from '@/lib/protocol/types';
import { useData, useHistory } from '@/lib/use-data';
import { autoRange, formatNumber } from '@/lib/widget-logic';
import { PlaceholderWidget } from '@/widgets/placeholder-widget';
import { CARD_HEADER, CARD_PADDING, WidgetCard } from '@/widgets/widget-card';
import {
  configNumber,
  configString,
  statusColor,
  valueBadge,
  widgetAccent,
  type WidgetProps,
} from '@/widgets/widget-props';

const SPARK_HEIGHT = 34;

/**
 * kind "value": one value in big digits, with a chart of the last minute for numbers.
 * bind: value. config: accent, unit (default: the catalog's), min and max of the chart (default: around the readings).
 */
export const ValueWidget = memo(function ValueWidget(props: WidgetProps) {
  const key = props.widget.bind.value;
  if (!key) return <PlaceholderWidget {...props} note="bind.value is missing" />;
  return <Value {...props} dataKey={key} />;
});

function Value({ widget, width, height, dataKey }: WidgetProps & { dataKey: string }) {
  const theme = useTheme();
  const value = useData(dataKey);
  const history = useHistory(dataKey);
  const info = useCatalogKey(dataKey);

  const accent = widgetAccent(widget, theme);
  const color = statusColor(value, accent, theme);
  const unit = configString(widget, 'unit', info?.unit ?? '');
  const number = typeof value?.v === 'number' ? value.v : null;
  const note = setupNote(value, info);

  const range = useMemo(() => {
    const auto = autoRange(history.map(p => p.v));
    return { min: configNumber(widget, 'min', auto.min), max: configNumber(widget, 'max', auto.max) };
  }, [history, widget]);

  const innerWidth = width - 2 * CARD_PADDING;
  const big = Math.min(44, Math.round((height - 2 * CARD_PADDING - CARD_HEADER - SPARK_HEIGHT) * 0.55));

  return (
    <WidgetCard
      title={widget.title ?? dataKey}
      accent={accent}
      width={width}
      height={height}
      badge={valueBadge(value)}
      badgeColor={value?.stale ? undefined : color}>
      <View style={[styles.body, value?.stale && styles.stale]}>
        {number !== null ? (
          <View style={styles.reading}>
            <Text style={[styles.number, { color: theme.text, fontSize: big }]} numberOfLines={1}>
              {formatNumber(number, info?.precision)}
            </Text>
            {unit !== '' && <Text style={[styles.unit, { color: theme.muted }]}>{unit}</Text>}
          </View>
        ) : (
          <Text style={[styles.text, { color: theme.text }]} numberOfLines={2}>
            {describe(value)}
          </Text>
        )}
        {note ? (
          <Text style={[styles.note, { color: theme.muted }]} numberOfLines={3}>
            {note}
          </Text>
        ) : (
          <Sparkline points={history} width={innerWidth} height={SPARK_HEIGHT} color={color} {...range} />
        )}
      </View>
    </WidgetCard>
  );
}

function describe(value: DataValue | undefined): string {
  const v = value?.v;
  if (v === undefined || v === null) return '—';
  if (typeof v === 'string') return v;
  if (typeof v === 'boolean') return v ? 'On' : 'Off';
  return JSON.stringify(v);
}

/** Why there is no value, when the catalog says the PC cannot give it yet (e.g. "Start LibreHardwareMonitor..."). */
function setupNote(value: DataValue | undefined, info: CatalogKey | undefined): string | undefined {
  if (value?.v !== undefined && value.v !== null) return undefined;
  if (!info || info.state === 'available') return undefined;
  return info.reason ?? (info.state === 'needsSetup' ? 'Needs setup on the PC' : 'Not available on this PC');
}

const styles = StyleSheet.create({
  body: { flex: 1, justifyContent: 'space-between' },
  stale: { opacity: 0.45 },
  reading: { flexDirection: 'row', alignItems: 'baseline', gap: 3 },
  number: { fontWeight: '700', fontVariant: ['tabular-nums'], letterSpacing: -1 },
  unit: { fontSize: 16, fontWeight: '600' },
  text: { fontSize: 20, fontWeight: '600' },
  note: { fontSize: 11, lineHeight: 15 },
});
