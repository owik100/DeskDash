import { memo, useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Sparkline } from '@/components/charts/sparkline';
import { useTheme } from '@/hooks/use-theme-preference';
import { useWidgetShape } from '@/hooks/use-widget-style';
import { useCatalogKey } from '@/lib/catalog';
import type { DataValue } from '@/lib/protocol/types';
import { useData, useHistory } from '@/lib/use-data';
import { DETAILS_FROM, DETAILS_HEIGHT, autoRange, dataRange, flagText, numberParts, setupNote, toOption, widgetDetails, widgetRate, widgetTitle } from '@/lib/widget-logic';
import { PlaceholderWidget } from '@/widgets/placeholder-widget';
import { WidgetCard, cardInner } from '@/widgets/widget-card';
import { DetailsLine } from '@/widgets/widget-details';
import { isSteady, optionBoolean, optionNumber, optionString } from '@/lib/protocol/widget-kinds';
import { useStatusLook } from '@/widgets/widget-hooks';
import { widgetAccent, type WidgetProps } from '@/widgets/widget-props';

const SPARK_HEIGHT = 34;
/** The chart is shown only when the number keeps at least this much height above it. */
const NUMBER_WITH_CHART = 28;

/**
 * kind "value": one value in big digits, with a chart of the last minute for numbers and extra data when the card
 * has room.
 * Binds and options: lib/protocol/widget-kinds.ts.
 */
export const ValueWidget = memo(function ValueWidget(props: WidgetProps) {
  const key = props.widget.bind.value;
  if (!key) return <PlaceholderWidget {...props} note="bind.value is missing" />;
  return <Value {...props} dataKey={key} />;
});

function Value({ widget, width, height, dataKey }: WidgetProps & { dataKey: string }) {
  const theme = useTheme();
  const { numberWeight } = useWidgetShape();
  const value = useData(dataKey);
  const history = useHistory(dataKey);
  const info = useCatalogKey(dataKey);
  // The value of the data's upper bound (ram.total for ram.used), when the catalog names one.
  const total = useData(info?.maxKey);

  const accent = widgetAccent(widget, theme);
  const look = useStatusLook(value, widget, accent);
  const color = look.color;
  const unit = optionString(widget, 'unit') ?? info?.unit ?? '';
  const number = typeof value?.v === 'number' ? value.v : null;
  // Bytes as KB…TB (ram.used), anything else at the data's precision.
  const rate = widgetRate(widget);
  const parts = number === null ? null : numberParts(number, unit, info?.precision, rate);
  const note = setupNote(value, info);

  // The data's own range (0–100 %), else around the readings.
  const range = useMemo(() => dataRange(info, total) ?? autoRange(history.map(p => p.v)), [history, info, total]);

  const title = widgetTitle(widget.title);
  const inner = cardInner(width, height, title !== undefined);
  // Room under the number for the chart, or for the note on why there is no value.
  const withChart = inner.height - SPARK_HEIGHT >= NUMBER_WITH_CHART;
  // Data that does not change (ram.total) would only draw a flat line.
  const showChart = withChart && !isSteady(info) && (optionBoolean(widget, 'chart') ?? false);
  // The extra data at the bottom, when the number keeps its least height above the chart (or the note) and it.
  const details = widgetDetails(widget);
  const below = showChart || (withChart && note) ? SPARK_HEIGHT : 0;
  const showDetails =
    details.length > 0 && inner.width >= DETAILS_FROM && inner.height - below - DETAILS_HEIGHT >= NUMBER_WITH_CHART;
  const room = inner.height - (showDetails ? DETAILS_HEIGHT : 0);
  const numberRoom = below > 0 ? (room - SPARK_HEIGHT) * 0.55 : room * 0.8;
  const big = Math.max(12, Math.min(44, Math.round(numberRoom)));
  const unitSize = Math.max(10, Math.min(16, Math.round(big * 0.4)));

  return (
    <WidgetCard
      title={title}
      accent={accent}
      width={width}
      height={height}
      badge={look.badge}
      badgeColor={look.badgeColor}
      alert={look.alert}>
      <View style={[styles.body, value?.stale && styles.stale]}>
        {parts ? (
          <View style={styles.reading}>
            <Text style={[styles.number, { color: theme.text, fontWeight: numberWeight, fontSize: big }]} numberOfLines={1}>
              {parts.text}
            </Text>
            {parts.unit !== '' && <Text style={[styles.unit, { color: theme.muted, fontSize: unitSize }]}>{parts.unit}</Text>}
          </View>
        ) : (
          <Text style={[styles.text, { color: theme.text }]} numberOfLines={2}>
            {describe(value, dataKey)}
          </Text>
        )}
        {note ? (
          <Text style={[styles.note, { color: theme.muted }]} numberOfLines={withChart ? 3 : 1}>
            {note}
          </Text>
        ) : (
          showChart && <Sparkline points={history} width={inner.width} height={SPARK_HEIGHT} color={color} {...range} />
        )}
        {showDetails && <DetailsLine widget={widget} keys={details} mainKey={dataKey} width={inner.width} rate={rate} />}
      </View>
    </WidgetCard>
  );
}

function describe(value: DataValue | undefined, key: string): string {
  const v = value?.v;
  if (v === undefined || v === null) return '—';
  if (typeof v === 'string') return v;
  if (typeof v === 'boolean') return flagText(v, key);
  // An item such as the audio output { id, name }: its name, not the raw object.
  if (typeof v === 'object' && !Array.isArray(v)) return toOption(v)?.label ?? '—';
  return JSON.stringify(v);
}

const styles = StyleSheet.create({
  body: { flex: 1, justifyContent: 'space-between' },
  stale: { opacity: 0.45 },
  reading: { flexDirection: 'row', alignItems: 'baseline', gap: 3 },
  number: { fontWeight: '700', fontVariant: ['tabular-nums'], letterSpacing: -1 },
  unit: { fontWeight: '600' },
  text: { fontSize: 20, fontWeight: '600' },
  note: { fontSize: 11, lineHeight: 15 },
});
