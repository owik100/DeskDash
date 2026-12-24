import { memo, useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Rect } from 'react-native-svg';

import type { ThemeTokens } from '@/constants/theme';
import { useNow } from '@/hooks/use-now';
import { useTheme } from '@/hooks/use-theme-preference';
import { useWidgetShape } from '@/hooks/use-widget-style';
import { airBars, airHours, airLevel, airNotes, airSpread, levelFont, levelSaid, readAir, type AirHour, type AirLevel, type AirReport } from '@/lib/air/air';
import { WAITING_FOR_PC, useWaitingFor } from '@/lib/desk-provider';
import { optionBoolean, optionString } from '@/lib/protocol/widget-kinds';
import { PART_GAP, SIDE_GAP, TEXT_GAP, lineOf, rateCard, rateLineOf, type ChartPart, type Room } from '@/lib/rates/rate-card';
import { useData } from '@/lib/use-data';
import { DETAILS_FROM, DETAILS_HEIGHT, widgetDetails, widgetTitle } from '@/lib/widget-logic';
import { WidgetCard, cardInner } from '@/widgets/widget-card';
import { DetailsLine } from '@/widgets/widget-details';
import type { WidgetProps } from '@/widgets/widget-props';

/** The extra data shows only when the air keeps at least this much height above it. */
const REST_WITH_DETAILS = 60;
/** A report that is not the newest any more, as on other cards. */
const OLD_OPACITY = 0.45;

const colorOf = (color: AirLevel['color'], theme: ThemeTokens) =>
  color === 'warning' ? theme.warning : color === 'critical' ? theme.critical : theme.palette[color];

/**
 * kind "air": how clean the air of a place is, by the European index, with its dust and the next hours where the card has
 * room. The value is one report of the server (air.<place>.report). When the service does not answer, the last report
 * stays, faded, with the time it is from, until the server drops it. Options: lib/protocol/widget-kinds.ts; texts and
 * levels: lib/air/air.ts; the parts are placed as those of a rate: lib/rates/rate-card.ts.
 */
export const AirWidget = memo(function AirWidget({ widget, width, height }: WidgetProps) {
  const theme = useTheme();
  const key = widget.bind.value;
  const value = useData(key);
  // By the minute: hours that have passed go.
  const now = useNow('minute').getTime();
  const report = useMemo(() => readAir(value?.v), [value?.v]);
  const waitingFor = useWaitingFor();
  const title = widgetTitle(widget.title);
  const inner = cardInner(width, height, title !== undefined);
  const details = widgetDetails(widget);
  const showDetails = details.length > 0 && inner.width >= DETAILS_FROM && inner.height - DETAILS_HEIGHT >= REST_WITH_DETAILS;
  const room = { width: inner.width, height: inner.height - (showDetails ? DETAILS_HEIGHT : 0) };

  const nothing = !key
    ? room.width < 120
      ? 'Choose a city'
      : 'Choose a city in the editor'
    : waitingFor === 'pc'
      ? WAITING_FOR_PC
      : value?.stale
        ? 'No air quality now'
        : 'Loading…';

  return (
    <WidgetCard title={title} accent={report ? colorOf(airLevel(report.index).color, theme) : theme.accent} width={width} height={height}>
      {report ? (
        <Air
          report={report}
          hours={optionBoolean(widget, 'hours') === false ? [] : airHours(report, now)}
          place={optionString(widget, 'place') ?? 'Air quality'}
          room={room}
          old={value?.stale === true}
          dust={optionBoolean(widget, 'dust') !== false}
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

function Air({ report, hours, place, room, old, dust }: { report: AirReport; hours: AirHour[]; place: string; room: Room; old: boolean; dust: boolean }) {
  const theme = useTheme();
  const { numberWeight } = useWidgetShape();
  const level = airLevel(report.index);
  const said = levelSaid(level, room.width);
  const index = String(Math.round(report.index));
  const notes = airNotes(report, { dust, old });
  const withChart = hours.length > 1;
  const span = withChart ? `Next ${hours.length} hours` : undefined;
  const spread = withChart ? airSpread(hours) : undefined;
  const card = rateCard(room, { pair: place, rate: index, change: `● ${said}`, notes, span, spread }, withChart);

  const line = { fontSize: card.text, lineHeight: lineOf(card.text) };
  // The word in the color of the text: the lighter level colors are hard to read on white. The dot has the color.
  const levelLine = (
    <Text style={[styles.strong, line, { color: theme.text, fontSize: levelFont(said, card.width, card.text) }]} numberOfLines={1} allowFontScaling={false}>
      <Text style={{ color: colorOf(level.color, theme) }}>●</Text> {said}
    </Text>
  );

  return (
    <View
      style={[styles.body, card.chart?.at === 'beside' ? styles.beside : !card.chart && styles.middle, old && styles.old]}
      accessible
      accessibilityLabel={[place, `air quality index ${index}, ${level.text.toLowerCase()}`, notes[0]].filter(Boolean).join(', ')}>
      <View style={{ width: card.width }}>
        {card.pair && (
          <View style={styles.top}>
            <Text style={[styles.place, line, { color: theme.muted }]} numberOfLines={1} allowFontScaling={false}>
              {place}
            </Text>
            {card.change === 'beside' && levelLine}
          </View>
        )}
        <Text
          style={[styles.number, { color: theme.text, fontWeight: numberWeight, fontSize: card.rate, lineHeight: rateLineOf(card.rate) }]}
          numberOfLines={1}
          allowFontScaling={false}>
          {index}
        </Text>
        {card.change === 'under' && levelLine}
        {card.note !== undefined && (
          <Text style={[styles.number, line, { color: theme.muted }]} numberOfLines={1} allowFontScaling={false}>
            {card.note}
          </Text>
        )}
      </View>
      {card.chart && <Hours part={card.chart} hours={hours} text={card.text} span={span} spread={spread} />}
    </View>
  );
}

/** The next hours, a bar each in the color of its level. */
function Hours({ part, hours, text, span, spread }: { part: ChartPart; hours: AirHour[]; text: number; span: string | undefined; spread: string | undefined }) {
  const theme = useTheme();
  const line = [styles.number, { color: theme.muted, fontSize: text, lineHeight: lineOf(text) }];
  return (
    <View style={part.at === 'beside' ? styles.chartBeside : styles.chartUnder}>
      <Svg width={part.width} height={part.height}>
        {airBars(hours, part.width, part.height).map(({ color, ...bar }, i) => (
          <Rect key={hours[i].at} {...bar} rx={Math.min(2, bar.width / 2)} fill={colorOf(color, theme)} />
        ))}
      </Svg>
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
  place: { flexShrink: 1, fontWeight: '600' },
  number: { fontVariant: ['tabular-nums'] },
  strong: { fontWeight: '600' },
  chartBeside: { marginLeft: SIDE_GAP },
  chartUnder: { marginTop: PART_GAP },
  nothing: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  center: { textAlign: 'center' },
});
