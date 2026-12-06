import { memo, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Ring } from '@/components/charts/ring';
import { Sparkline } from '@/components/charts/sparkline';
import { useTheme } from '@/hooks/use-theme-preference';
import { useCatalogKey } from '@/lib/catalog';
import { CHART_BESIDE_GAP, CHART_UNDER_GAP, FOOTER_HEIGHT, gaugeLayout } from '@/lib/gauge-layout';
import { useData, useHistory } from '@/lib/use-data';
import { PlaceholderWidget } from '@/widgets/placeholder-widget';
import { dataRange, numberParts, widgetDetails, widgetTitle } from '@/lib/widget-logic';
import { WidgetCard, cardInner } from '@/widgets/widget-card';
import { DetailsLine } from '@/widgets/widget-details';
import { optionBoolean, optionNumber, optionString } from '@/lib/protocol/widget-kinds';
import { useStatusLook } from '@/widgets/widget-hooks';
import { widgetAccent, type WidgetProps } from '@/widgets/widget-props';

/**
 * kind "gauge": a number on a ring, with a chart of the last minute and extra data when the card has room.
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
  // The value of the data's upper bound (ram.total for ram.used), when the catalog names one.
  const total = useData(info?.maxKey);

  // Set by the user, else the data's own range (0 up to ram.total), else 0–100. With an upper bound that has no value
  // yet the ring stays empty rather than measuring against 100.
  const own = (name: 'min' | 'max') => (widget.config?.[name] !== undefined ? optionNumber(widget, name) : undefined);
  const range = dataRange(info, total);
  const min = own('min') ?? range?.min ?? 0;
  const max = own('max') ?? range?.max ?? (info?.maxKey ? undefined : 100);
  const unit = optionString(widget, 'unit') ?? info?.unit ?? '';
  const showChart = optionBoolean(widget, 'chart') ?? true;
  const accent = widgetAccent(widget, theme);
  const look = useStatusLook(value, widget, accent);
  const color = look.color;

  const number = typeof value?.v === 'number' ? value.v : null;
  const fraction =
    number === null || max === undefined || max <= min ? null : Math.min(1, Math.max(0, (number - min) / (max - min)));

  const title = widgetTitle(widget.title);
  const { width: innerWidth, height: innerHeight } = cardInner(width, height, title !== undefined);
  const details = widgetDetails(widget);
  // The biggest ring the room allows; the chart under it, beside it or left out, and where the extra data fits
  // (lib/gauge-layout.ts).
  const layout = gaugeLayout(innerWidth, innerHeight, showChart, details.length > 0);
  const ringSize = layout.ring;

  const reading = number === null ? null : gaugeNumber(number, unit);
  const center = (
    <View style={styles.reading}>
      <Text style={[styles.number, { color: theme.text, fontSize: Math.round(ringSize * 0.27) }]}>
        {reading === null ? '—' : reading.text}
      </Text>
      {reading !== null && reading.unit !== '' && (
        <Text style={[styles.unit, { color: theme.muted, fontSize: Math.round(ringSize * 0.13) }]}>{reading.unit}</Text>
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
          layout.chart === 'beside' && styles.row,
          value?.stale && styles.stale,
        ]}>
        {ring}
        {layout.chart !== 'none' && (
          <ChartBlock
            points={history}
            width={layout.chartWidth}
            height={layout.chartHeight}
            footer={layout.footer}
            color={color}
            min={min}
            max={max}
            unit={unit}>
            {layout.details === 'column' && <DetailsLine keys={details} mainKey={dataKey} width={layout.chartWidth} />}
          </ChartBlock>
        )}
      </View>
      {layout.details === 'bottom' && <DetailsLine keys={details} mainKey={dataKey} width={innerWidth} />}
    </WidgetCard>
  );
}

/**
 * The chart (beside or under the ring) and, when there is room, the lowest and highest reading under it; children
 * (the extra data) come last.
 */
function ChartBlock({
  points,
  width,
  height,
  footer,
  color,
  min,
  max,
  unit,
  children,
}: {
  points: Parameters<typeof Sparkline>[0]['points'];
  width: number;
  /** Of the chart itself; the min/max line comes on top (FOOTER_HEIGHT). */
  height: number;
  footer: boolean;
  color: string;
  min: number;
  /** Undefined while the data's upper bound has no value yet: the chart's default range meanwhile. */
  max: number | undefined;
  unit: string;
  children?: ReactNode;
}) {
  const theme = useTheme();
  const values = points.map(p => p.v);

  return (
    <View style={{ width }}>
      <Sparkline points={points} width={width} height={height} color={color} min={min} max={max} />
      {footer && (
        <Text style={[styles.footer, { color: theme.muted }]} numberOfLines={1}>
          {values.length > 1
            ? `min ${gaugeText(Math.min(...values), unit)} · max ${gaugeText(Math.max(...values), unit)}`
            : 'last minute'}
        </Text>
      )}
      {children}
    </View>
  );
}

/**
 * A number as the gauge shows it: whole, with its unit; bytes as KB…TB (ram.used as 12.4 GB). The same rounding as the
 * other widgets comes with the rounding step in docs (one rule from the catalog's precision).
 */
function gaugeNumber(value: number, unit: string): { text: string; unit: string } {
  return unit === 'B' ? numberParts(value, unit) : { text: String(Math.round(value)), unit };
}

function gaugeText(value: number, unit: string): string {
  const parts = gaugeNumber(value, unit);
  return /^[A-Za-z]/.test(parts.unit) ? `${parts.text} ${parts.unit}` : `${parts.text}${parts.unit}`;
}

const styles = StyleSheet.create({
  // Ring and chart together in the middle of the room left, the chart right under the ring.
  body: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: CHART_UNDER_GAP },
  row: { flexDirection: 'row', gap: CHART_BESIDE_GAP },
  stale: { opacity: 0.45 },
  reading: { flexDirection: 'row', alignItems: 'baseline' },
  number: { fontWeight: '700', fontVariant: ['tabular-nums'], letterSpacing: -0.5 },
  unit: { fontWeight: '600', marginLeft: 1 },
  // FOOTER_HEIGHT in all: the line and the space above it.
  footer: { fontSize: 11, lineHeight: FOOTER_HEIGHT - 4, marginTop: 4, fontVariant: ['tabular-nums'] },
});
