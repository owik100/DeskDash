import { memo, useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Sparkline } from '@/components/charts/sparkline';
import { CoinIcon } from '@/components/coin-icon';
import { useTheme } from '@/hooks/use-theme-preference';
import { useWidgetShape } from '@/hooks/use-widget-style';
import { WAITING_FOR_PC, useWaitingFor } from '@/lib/desk-provider';
import { optionBoolean } from '@/lib/protocol/widget-kinds';
import { coinIconOf, type CoinIconShapes } from '@/lib/rates/coin-icons';
import { amountText, changeText, chartRange, noteTexts, pairText, readRate, spreadText, type RateReport } from '@/lib/rates/rate';
import { ICON_GAP, PART_GAP, SIDE_GAP, TEXT_GAP, lineOf, rateCard, rateLineOf, type ChartPart, type Room } from '@/lib/rates/rate-card';
import { changeOver, chartHistory, periodText, readYear, spanDays, spanText, yearKeyOf, type History } from '@/lib/rates/span';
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
 * kind "rate": what a currency or a coin (the best known with their icons) costs in another currency, how it changed and, where the card has room, its
 * last days on a chart. The value is one report of the server (currency.<pair>.rate, crypto.<pair>.rate). When the
 * service does not answer, the last rate stays, faded, until the server drops it. Options: lib/protocol/widget-kinds.ts;
 * texts: lib/rates/rate.ts; sizes: lib/rates/rate-card.ts.
 */
export const RateWidget = memo(function RateWidget({ widget, width, height }: WidgetProps) {
  const theme = useTheme();
  const key = widget.bind.value;
  const value = useData(key);
  const report = useMemo(() => readRate(value?.v), [value?.v]);
  const yearValue = useData(yearKeyOf(widget));
  const days = spanDays(widget);
  const history = useMemo(() => report && chartHistory(report, readYear(yearValue?.v), days), [report, yearValue?.v, days]);
  const change = report && history && optionBoolean(widget, 'change') !== false ? changeOver(widget, report, history) : undefined;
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
      {report && history ? (
        <Rate
          report={report}
          icon={coinIconOf(key)}
          history={history}
          room={room}
          color={accent}
          old={value?.stale === true}
          changed={change}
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
  icon,
  history,
  room,
  color,
  old,
  changed,
  withChart,
}: {
  report: RateReport;
  icon: CoinIconShapes | undefined;
  history: History;
  room: Room;
  color: string;
  old: boolean;
  /** In percent, and over how many days; undefined: turned off. */
  changed: { percent: number | null; days: number } | undefined;
  withChart: boolean;
}) {
  const theme = useTheme();
  const { numberWeight } = useWidgetShape();
  const pair = pairText(report);
  const isCoin = report.date === null;
  const change = changed && changeText(changed.percent);
  const period = changed && periodText(changed.days, isCoin);
  const rate = amountText(report.rate, isCoin);
  const span = spanText(history.days);
  const spread = spreadText(history.rates, isCoin);
  const card = rateCard(room, { pair, icon: icon !== undefined, rate, change: change?.text, period, notes: noteTexts(report, old), span, spread }, withChart && history.rates.length > 1);

  const line = { fontSize: card.text, lineHeight: lineOf(card.text) };
  // Not the warning and critical colors: a rate that fell is no alarm. The arrow says the same without color.
  const changeColor = change?.direction === 'up' ? theme.palette.jade : change?.direction === 'down' ? theme.palette.rose : theme.muted;
  const changeLine = change && (
    <Text style={[styles.number, styles.strong, line, { color: changeColor }]} numberOfLines={1} allowFontScaling={false}>
      {change.text}
      {card.period && <Text style={[styles.period, { color: theme.muted }]}> {period}</Text>}
    </Text>
  );
  const chart = card.chart && <Chart part={card.chart} history={history.rates} color={color} text={card.text} span={span} spread={spread} />;

  return (
    <View
      style={[styles.body, card.chart?.at === 'beside' ? styles.beside : !card.chart && styles.middle, old && styles.old]}
      accessible
      accessibilityLabel={[`${pair} ${rate}`, change && changed && `${change.spoken} in ${spanText(changed.days)}`, noteTexts(report, old)[0]].filter(Boolean).join(', ')}>
      <View style={{ width: card.width }}>
        {card.pair && (
          <View style={styles.top}>
            <View style={styles.coin}>
              {icon && card.icon > 0 && <CoinIcon icon={icon} size={card.icon} />}
              <Text style={[styles.pair, line, { color: theme.muted }]} numberOfLines={1} allowFontScaling={false}>
                {pair}
              </Text>
            </View>
            {card.change === 'beside' && changeLine}
          </View>
        )}
        <Text
          style={[styles.number, { color: theme.text, fontWeight: numberWeight, fontSize: card.rate, lineHeight: rateLineOf(card.rate) }]}
          numberOfLines={1}
          allowFontScaling={false}>
          {rate}
        </Text>
        {card.change === 'under' && changeLine}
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
  coin: { flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: ICON_GAP },
  pair: { flexShrink: 1, fontWeight: '600' },
  number: { fontVariant: ['tabular-nums'] },
  period: { fontWeight: '400' },
  strong: { fontWeight: '600' },
  chartBeside: { marginLeft: SIDE_GAP },
  chartUnder: { marginTop: PART_GAP },
  nothing: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  center: { textAlign: 'center' },
});
