import { memo } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Ring } from '@/components/charts/ring';
import { Sparkline } from '@/components/charts/sparkline';
import { useTheme } from '@/hooks/use-theme-preference';
import { useCatalogKey } from '@/lib/catalog';
import { useData, useHistory } from '@/lib/use-data';
import { PlaceholderWidget } from '@/widgets/placeholder-widget';
import { widgetTitle } from '@/lib/widget-logic';
import { WidgetCard, cardInner } from '@/widgets/widget-card';
import { optionBoolean, optionNumber, optionString } from '@/lib/protocol/widget-kinds';
import { useStatusLook } from '@/widgets/widget-hooks';
import { widgetAccent, type WidgetProps } from '@/widgets/widget-props';

/** Cells at least this wide show the chart next to the ring instead of under it. */
const WIDE = 260;
const SPARK_HEIGHT = 30;
const MAX_RING = 116;
const MIN_RING = 24;
/** Under the ring the chart needs at least this much ring above it; in a lower cell only the ring is shown. */
const RING_WITH_CHART = 48;

/**
 * kind "gauge": a number on a ring, with a chart of the last minute.
 * Binds and options: lib/protocol/widget-kinds.ts.
 */
export const GaugeWidget = memo(function GaugeWidget(props: WidgetProps) {
  const key = props.widget.bind.value;
  if (!key) return <PlaceholderWidget {...props} note="bind.value is missing" />;
  return <Gauge {...props} dataKey={key} />;
});

function Gauge({ widget, width, height, dataKey }: WidgetProps & { dataKey: string }) {
  const theme = useTheme();
  const value = useData(dataKey);
  const history = useHistory(dataKey);
  const info = useCatalogKey(dataKey);

  const min = optionNumber(widget, 'min') ?? 0;
  const max = optionNumber(widget, 'max') ?? 100;
  const unit = optionString(widget, 'unit') ?? info?.unit ?? '';
  const showChart = optionBoolean(widget, 'chart') ?? true;
  const accent = widgetAccent(widget, theme);
  const look = useStatusLook(value, widget, accent);
  const color = look.color;

  const number = typeof value?.v === 'number' ? value.v : null;
  const fraction = number === null || max <= min ? null : Math.min(1, Math.max(0, (number - min) / (max - min)));

  const title = widgetTitle(widget.title);
  const { width: innerWidth, height: innerHeight } = cardInner(width, height, title !== undefined);
  const wide = showChart && width >= WIDE;
  const chartUnder = showChart && !wide && innerHeight - SPARK_HEIGHT - 6 >= RING_WITH_CHART;
  const ringRoom = wide ? innerHeight : Math.min(innerWidth, chartUnder ? innerHeight - SPARK_HEIGHT - 6 : innerHeight);
  const ringSize = Math.floor(Math.max(MIN_RING, Math.min(MAX_RING, ringRoom)));

  const center = (
    <View style={styles.reading}>
      <Text style={[styles.number, { color: theme.text, fontSize: Math.round(ringSize * 0.27) }]}>
        {number === null ? '—' : Math.round(number)}
      </Text>
      {number !== null && unit !== '' && (
        <Text style={[styles.unit, { color: theme.muted, fontSize: Math.round(ringSize * 0.13) }]}>{unit}</Text>
      )}
    </View>
  );
  const ring = (
    <Ring size={ringSize} fraction={fraction} color={color} track={theme.track} glow={theme.glow}>
      {center}
    </Ring>
  );

  return (
    <WidgetCard
      title={title}
      accent={accent}
      width={width}
      height={height}
      badge={look.badge}
      badgeColor={look.badgeColor}
      alert={look.alert}>
      <View
        style={[
          styles.body,
          wide && styles.row,
          !chartUnder && !wide && styles.centered,
          value?.stale && styles.stale,
        ]}>
        {ring}
        {wide ? (
          <WideChart
            points={history}
            width={innerWidth - ringSize - 16}
            height={innerHeight}
            color={color}
            min={min}
            max={max}
            unit={unit}
          />
        ) : (
          chartUnder && (
            <Sparkline points={history} width={innerWidth} height={SPARK_HEIGHT} color={color} min={min} max={max} />
          )
        )}
      </View>
    </WidgetCard>
  );
}

/** The chart beside the ring in a wide cell, with the lowest and highest reading under it. */
function WideChart({
  points,
  width,
  height,
  color,
  min,
  max,
  unit,
}: {
  points: Parameters<typeof Sparkline>[0]['points'];
  width: number;
  height: number;
  color: string;
  min: number;
  max: number;
  unit: string;
}) {
  const theme = useTheme();
  const values = points.map(p => p.v);
  const footer = 18;

  return (
    <View style={{ width, height }}>
      <Sparkline points={points} width={width} height={height - footer} color={color} min={min} max={max} />
      <Text style={[styles.footer, { color: theme.muted }]}>
        {values.length > 1
          ? `min ${Math.round(Math.min(...values))}${unit} · max ${Math.round(Math.max(...values))}${unit} · 1 min`
          : 'last minute'}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  body: { flex: 1, alignItems: 'center', justifyContent: 'space-between' },
  row: { flexDirection: 'row', gap: 16 },
  centered: { justifyContent: 'center' },
  stale: { opacity: 0.45 },
  reading: { flexDirection: 'row', alignItems: 'baseline' },
  number: { fontWeight: '700', fontVariant: ['tabular-nums'], letterSpacing: -0.5 },
  unit: { fontWeight: '600', marginLeft: 1 },
  footer: { fontSize: 11, marginTop: 4, fontVariant: ['tabular-nums'] },
});
