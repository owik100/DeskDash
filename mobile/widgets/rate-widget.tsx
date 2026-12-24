import { memo, useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Sparkline } from '@/components/charts/sparkline';
import { useTheme } from '@/hooks/use-theme-preference';
import { useWidgetShape } from '@/hooks/use-widget-style';
import { WAITING_FOR_PC, useWaitingFor } from '@/lib/desk-provider';
import { optionBoolean } from '@/lib/protocol/widget-kinds';
import { amountText, changeOf, chartRange, noteTexts, pairText, readRate, spreadText, type RateReport } from '@/lib/rates/rate';
import { PART_GAP, SIDE_GAP, TEXT_GAP, lineOf, rateCard, rateLineOf, type ChartPart, type Room } from '@/lib/rates/rate-card';
import { useData } from '@/lib/use-data';
import { DETAILS_FROM, DETAILS_HEIGHT, widgetDetails, widgetTitle } from '@/lib/widget-logic';
import { WidgetCard, cardInner } from '@/widgets/widget-card';
import { DetailsLine } from '@/widgets/widget-details';
import { widgetAccent, type WidgetProps } from '@/widgets/widget-props';

/** The extra data shows only when the rate keeps at least this much height above it. */
const REST_WITH_DETAILS = 60;
/** A rate that is not the newest any more, as on other cards. */
const OLD_OPACITY = 0.45;

/**
 * kind "rate": what a currency or a coin costs in another currency, how it changed and, where the card has room, its
 * last days on a chart. The value is one report of the server (currency.<pair>.rate, crypto.<pair>.rate). When the
 * service does not answer, the last rate stays, faded, until the server drops it. Options: lib/protocol/widget-kinds.ts;
 * texts: lib/rates/rate.ts; sizes: lib/rates/rate-card.ts.
 */
export const RateWidget = memo(function RateWidget({ widget, width, height }: WidgetProps) {
  const theme = useTheme();
  const key = widget.bind.value;
  const value = useData(key);
  const report = useMemo(() => readRate(value?.v), [value?.v]);
  const waitingFor = useWaitingFor();
  const accent = widgetAccent(widget, theme);
  const title = widgetTitle(widget.title);
  const inner = cardInner(width, height, title !== undefined);
  const details = widgetDetails(widget);
  const showDetails = details.length > 0 && inner.width >= DETAILS_FROM && inner.height - DETAILS_HEIGHT >= REST_WITH_DETAILS;
  const room = { width: inner.width, height: inner.height - (showDetails ? DETAILS_HEIGHT : 0) };

  const nothing = !key
    ? 'Choose a pair in the editor'
    : waitingFor === 'pc'
      ? WAITING_FOR_PC
      : value?.stale
        ? 'No rate now'
        : 'Loading…';

  return (
    <WidgetCard title={title} accent={accent} width={width} height={height}>
      {report ? (
        <Rate
          report={report}
          room={room}
          color={accent}
          old={value?.stale === true}
          withChange={optionBoolean(widget, 'change') !== false}
          withChart={optionBoolean(widget, 'chart') !== false}
        />
      ) : (
        <View style={styles.nothing}>
          <Text style={[styles.center, { color: theme.muted, fontSize: 11, lineHeight: lineOf(11) }]} numberOfLines={2} allowFontScaling={false}>
            {nothing}
          </Text>
        </View>
      )}
      {showDetails && <DetailsLine widget={widget} keys={details} mainKey={undefined} width={inner.width} />}
    </WidgetCard>
  );
});

function Rate({
  report,
  room,
  color,
  old,
  withChange,
  withChart,
}: {
  report: RateReport;
  room: Room;
  color: string;
  old: boolean;
  withChange: boolean;
  withChart: boolean;
}) {
  const theme = useTheme();
  const { numberWeight } = useWidgetShape();
  const change = withChange ? changeOf(report) : undefined;
  const pair = pairText(report);
  const rate = amountText(report.rate, report.date === null);
  const span = report.days > 0 ? `${report.days} days` : undefined;
  const spread = spreadText(report);
  const card = rateCard(room, { pair, rate, change: change?.text, notes: noteTexts(report, old), span, spread }, withChart && report.history.length > 1);

  const line = { fontSize: card.text, lineHeight: lineOf(card.text) };
  // Not the warning and critical colors: a rate that fell is no alarm. The arrow says the same without color.
  const changeColor = change?.direction === 'up' ? theme.palette.jade : change?.direction === 'down' ? theme.palette.rose : theme.muted;
  const changeText = change && (
    <Text style={[styles.number, styles.strong, line, { color: changeColor }]} numberOfLines={1} allowFontScaling={false}>
      {change.text}
    </Text>
  );
  const chart = card.chart && <Chart part={card.chart} history={report.history} color={color} text={card.text} span={span} spread={spread} />;

  return (
    <View
      style={[styles.body, card.chart?.at === 'beside' ? styles.beside : !card.chart && styles.middle, old && styles.old]}
      accessible
      accessibilityLabel={[`${pair} ${rate}`, change?.spoken, noteTexts(report, old)[0]].filter(Boolean).join(', ')}>
      <View style={{ width: card.width }}>
        {card.pair && (
          <View style={styles.top}>
            <Text style={[styles.pair, line, { color: theme.muted }]} numberOfLines={1} allowFontScaling={false}>
              {pair}
            </Text>
            {card.change === 'beside' && changeText}
          </View>
        )}
        <Text
          style={[styles.number, { color: theme.text, fontWeight: numberWeight, fontSize: card.rate, lineHeight: rateLineOf(card.rate) }]}
          numberOfLines={1}
          allowFontScaling={false}>
          {rate}
        </Text>
        {card.change === 'under' && changeText}
        {card.note !== undefined && (
          <Text style={[line, { color: theme.muted }]} numberOfLines={1} allowFontScaling={false}>
            {card.note}
          </Text>
        )}
      </View>
      {chart}
    </View>
  );
}

function Chart({
  part,
  history,
  color,
  text,
  span,
  spread,
}: {
  part: ChartPart;
  history: readonly number[];
  color: string;
  text: number;
  span: string | undefined;
  spread: string | undefined;
}) {
  const theme = useTheme();
  // The history is at even steps, so its places are its times.
  const points = useMemo(() => history.map((v, t) => ({ t, v })), [history]);
  const range = useMemo(() => chartRange(history), [history]);
  const line = [styles.number, { color: theme.muted, fontSize: text, lineHeight: lineOf(text) }];
  return (
    <View style={part.at === 'beside' ? styles.chartBeside : styles.chartUnder}>
      <Sparkline points={points} width={part.width} height={part.height} color={color} window={history.length - 1} {...range} />
      {part.caption !== 'none' && (
        <View style={styles.top}>
          <Text style={line} allowFontScaling={false}>
            {span}
          </Text>
          {part.caption === 'both' && (
            <Text style={line} allowFontScaling={false}>
              {spread}
            </Text>
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  body: { flex: 1 },
  beside: { flexDirection: 'row', alignItems: 'center' },
  middle: { justifyContent: 'center' },
  old: { opacity: OLD_OPACITY },
  top: { flexDirection: 'row', justifyContent: 'space-between', gap: TEXT_GAP },
  pair: { flexShrink: 1, fontWeight: '600' },
  number: { fontVariant: ['tabular-nums'] },
  strong: { fontWeight: '600' },
  chartBeside: { marginLeft: SIDE_GAP },
  chartUnder: { marginTop: PART_GAP },
  nothing: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  center: { textAlign: 'center' },
});
