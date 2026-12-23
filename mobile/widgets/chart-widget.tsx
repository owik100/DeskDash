import { memo, useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Sparkline } from '@/components/charts/sparkline';
import { useTheme } from '@/hooks/use-theme-preference';
import { useWidgetShape } from '@/hooks/use-widget-style';
import { useCatalogKey } from '@/lib/catalog';
import { optionBoolean, optionNumber, optionString } from '@/lib/protocol/widget-kinds';
import { useData, useHistory } from '@/lib/use-data';
import {
  DETAILS_FROM,
  DETAILS_HEIGHT,
  chartAutoRange,
  dataRange,
  numberParts,
  numberText,
  setupNote,
  thresholdGuides,
  widgetDetails,
  widgetRate,
  widgetLevels,
  widgetTitle,
} from '@/lib/widget-logic';
import { PlaceholderWidget } from '@/widgets/placeholder-widget';
import { WidgetCard, cardInner } from '@/widgets/widget-card';
import { DetailsLine } from '@/widgets/widget-details';
import { useStatusLook } from '@/widgets/widget-hooks';
import { widgetAccent, type WidgetProps } from '@/widgets/widget-props';

/** The newest reading over the chart: its size follows the card's height within these bounds (px). */
const READING_MIN = 13;
const READING_MAX = 26;
/** The lowest and highest reading at the right of the newest one, when the card is at least this wide. */
const SPREAD_FROM = 200;
/** With extra data under it the chart keeps at least this height (px); else the extra data is left out. */
const CHART_WITH_DETAILS = 40;

/**
 * kind "chart": the course of a number over the last minute on the whole card, the newest reading over it and
 * dashed lines at its warning and critical levels (an option), extra data under it when the card has room. Binds and options:
 * lib/protocol/widget-kinds.ts.
 */
export const ChartWidget = memo(function ChartWidget(props: WidgetProps) {
  const key = props.widget.bind.value;
  if (!key) return <PlaceholderWidget {...props} note="bind.value is missing" />;
  return <Chart {...props} dataKey={key} />;
});

function Chart({ widget, width, height, dataKey }: WidgetProps & { dataKey: string }) {
  const theme = useTheme();
  const { numberWeight } = useWidgetShape();
  const value = useData(dataKey);
  const history = useHistory(dataKey);
  const info = useCatalogKey(dataKey);
  // The value of the data's upper bound (ram.total for ram.used), when the catalog names one.
  const total = useData(info?.maxKey);

  const accent = widgetAccent(widget, theme);
  const look = useStatusLook(value, widget, accent);
  const unit = optionString(widget, 'unit') ?? info?.unit ?? '';
  const showCurrent = optionBoolean(widget, 'current') ?? true;
  const showGuides = optionBoolean(widget, 'thresholds') ?? false;
  const number = typeof value?.v === 'number' ? value.v : null;
  const note = setupNote(value, info);

  const values = useMemo(() => history.map(p => p.v), [history]);
  const range = useMemo(() => {
    // Set by the user, else the data's own (0–100 %, 0 up to ram.total), else around the readings; with warning lines
    // that automatic range also covers the levels, so the lines are always in view.
    const fixed = dataRange(info, total);
    const auto = chartAutoRange(values, widgetLevels(widget), showGuides);
    return {
      min: optionNumber(widget, 'min') ?? fixed?.min ?? auto.min,
      max: optionNumber(widget, 'max') ?? fixed?.max ?? auto.max,
    };
  }, [values, widget, showGuides, info, total]);
  const guides = useMemo(
    () => (showGuides ? thresholdGuides(widgetLevels(widget), range, theme) : []),
    [showGuides, widget, range, theme],
  );

  const title = widgetTitle(widget.title);
  const inner = cardInner(width, height, title !== undefined);
  const readingSize = Math.max(READING_MIN, Math.min(READING_MAX, Math.round(inner.height * 0.24)));
  const readingHeight = showCurrent ? Math.round(readingSize * 1.3) : 0;
  const details = widgetDetails(widget);
  const showDetails =
    details.length > 0 && inner.width >= DETAILS_FROM && inner.height - readingHeight - DETAILS_HEIGHT >= CHART_WITH_DETAILS;
  const chartHeight = Math.max(0, inner.height - readingHeight - (showDetails ? DETAILS_HEIGHT : 0));
  // Bytes as KB…TB (ram.used), anything else at the data's precision.
  const rate = widgetRate(widget);
  const show = (v: number) => numberText(v, unit, info?.precision, rate);
  const reading = number === null ? null : numberParts(number, unit, info?.precision, rate);
  const spread =
    inner.width >= SPREAD_FROM && values.length > 1
      ? `min ${show(Math.min(...values))} · max ${show(Math.max(...values))}`
      : undefined;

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
        {showCurrent && (
          <View style={[styles.top, { height: readingHeight }]}>
            <View style={styles.reading}>
              <Text style={[styles.number, { color: theme.text, fontWeight: numberWeight, fontSize: readingSize }]} numberOfLines={1}>
                {reading === null ? '—' : reading.text}
              </Text>
              {reading !== null && reading.unit !== '' && (
                <Text style={[styles.unit, { color: theme.muted, fontSize: Math.max(10, Math.round(readingSize * 0.5)) }]}>
                  {reading.unit}
                </Text>
              )}
            </View>
            {spread && (
              <Text style={[styles.spread, { color: theme.muted }]} numberOfLines={1}>
                {spread}
              </Text>
            )}
          </View>
        )}
        {note ? (
          <Text style={[styles.note, { color: theme.muted }]} numberOfLines={3}>
            {note}
          </Text>
        ) : (
          <Sparkline
            points={history}
            width={inner.width}
            height={chartHeight}
            color={look.color}
            min={range.min}
            max={range.max}
            guides={guides}
          />
        )}
        {showDetails && <DetailsLine widget={widget} keys={details} mainKey={dataKey} width={inner.width} rate={rate} />}
      </View>
    </WidgetCard>
  );
}

const styles = StyleSheet.create({
  body: { flex: 1 },
  stale: { opacity: 0.45 },
  top: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 },
  reading: { flexDirection: 'row', alignItems: 'baseline', gap: 2, flexShrink: 0 },
  number: { fontWeight: '700', fontVariant: ['tabular-nums'], letterSpacing: -0.5 },
  unit: { fontWeight: '600' },
  spread: { flexShrink: 1, fontSize: 11, marginTop: 4, fontVariant: ['tabular-nums'] },
  note: { fontSize: 11, lineHeight: 15 },
});
