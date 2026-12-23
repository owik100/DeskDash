import { memo } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { MovingSky } from '@/components/moving-sky';
import { SkyPicture } from '@/components/picture';
import { Pulse } from '@/components/pulse';
import { useNow } from '@/hooks/use-now';
import { useTheme } from '@/hooks/use-theme-preference';
import { useWidgetShape } from '@/hooks/use-widget-style';
import { WAITING_FOR_PC, useWaitingFor } from '@/lib/desk-provider';
import { optionBoolean, optionString } from '@/lib/protocol/widget-kinds';
import { useData } from '@/lib/use-data';
import {
  Readings,
  asOf,
  comingDays,
  comingHours,
  dayRange,
  dayText,
  degrees,
  hourText,
  readWeather,
  readingText,
  weatherOf,
  type Units,
  type WeatherDay,
  type WeatherReport,
} from '@/lib/weather/report';
import {
  PART_GAP,
  RANGE_GAP,
  READING,
  SIDE_GAP,
  fitting,
  lineOf,
  tempLineOf,
  weatherCard,
  type ForecastPart,
  type NowPart,
  type ReadingsPart,
} from '@/lib/weather/weather-card';
import { DETAILS_FROM, DETAILS_HEIGHT, widgetDetails, widgetTitle } from '@/lib/widget-logic';
import { WidgetCard, cardInner } from '@/widgets/widget-card';
import { DetailsLine } from '@/widgets/widget-details';
import { widgetAccent, type WidgetProps } from '@/widgets/widget-props';

/** The extra data shows only when the weather keeps at least this much height above it. */
const REST_WITH_DETAILS = 100;
/** A row of a day this wide has a bar between its lowest and highest temperature. */
const BAR_FROM = 180;
/** The whole text about the weather on its way fits a card this wide. */
const GETTING_FROM = 134;
/** The picture of a weather that is not the newest any more. */
const OLD_OPACITY = 0.45;

/**
 * kind "weather": the weather at a place, with the next hours and days where the card has room. The value is one report
 * of the server (weather.<place>.report); hours and days are in the place's own time zone. When the service does not
 * answer, the last report stays with the time it is from, until the server drops it. Options: lib/protocol/widget-kinds.ts;
 * texts: lib/weather/report.ts; sizes: lib/weather/weather-card.ts.
 */
export const WeatherWidget = memo(function WeatherWidget(props: WidgetProps) {
  const { widget, width, height } = props;
  const theme = useTheme();
  const key = widget.bind.value;
  const value = useData(key);
  // By the minute: hours that have passed go.
  const now = useNow('minute').getTime();
  const report = readWeather(value?.v);
  const waitingFor = useWaitingFor();
  const accent = widgetAccent(widget, theme);
  const title = widgetTitle(widget.title);
  const inner = cardInner(width, height, title !== undefined);
  const details = widgetDetails(widget);
  const showDetails = details.length > 0 && inner.width >= DETAILS_FROM && inner.height - DETAILS_HEIGHT >= REST_WITH_DETAILS;
  const room = { width: inner.width, height: inner.height - (showDetails ? DETAILS_HEIGHT : 0) };

  const units: Units = optionString(widget, 'degrees') === 'f' ? 'f' : 'c';
  const hours = report && optionBoolean(widget, 'hours') !== false ? comingHours(report, now) : [];
  const days = report ? comingDays(report, now) : [];
  const readings = Readings.filter(name => optionBoolean(widget, name) !== false);
  const card = weatherCard(
    room,
    { hours: hours.length, days: optionBoolean(widget, 'days') === false ? 0 : days.length },
    { picture: optionBoolean(widget, 'art') !== false, readings: readings.length },
  );

  const hoursPart = report && card.hours && (
    <Hours part={card.hours} units={units} items={hours.slice(0, card.hours.count).map(h => ({ ...h, label: hourText(h, report.zone) }))} />
  );
  const shownDays = report && card.days ? days.slice(0, card.days.count).map(d => ({ ...d, label: dayText(d, report.zone, now) })) : [];
  const daysPart = card.days && <Days part={card.days} units={units} items={shownDays} color={accent} />;
  const nowPart = report && (
    <Now
      part={card.now}
      report={report}
      today={days[0]}
      place={optionString(widget, 'place')}
      old={value?.stale === true}
      moving={optionBoolean(widget, 'motion') !== false}
      units={units}
      color={accent}
    />
  );
  const readingsPart = report && card.readings && (
    <ReadingsGrid part={card.readings} items={readings.slice(0, card.readings.count).map(name => readingText(report, name, now, units))} />
  );

  return (
    <WidgetCard title={title} accent={accent} width={width} height={height}>
      {!report && key && !value?.stale && waitingFor === 'data' ? (
        <Awaited room={room} place={optionString(widget, 'place')} picture={optionBoolean(widget, 'art') !== false} moving={optionBoolean(widget, 'motion') !== false} />
      ) : report ? (
        <View style={[styles.body, styles.beside]}>
          <View style={[styles.left, card.hours?.at === 'beside' && styles.beside]}>
            {card.readings?.at === 'beside' ? (
              <View style={styles.beside}>
                {nowPart}
                {readingsPart}
              </View>
            ) : (
              <>
                {nowPart}
                {readingsPart}
              </>
            )}
            {hoursPart}
            {card.days?.at === 'under' && daysPart}
          </View>
          {card.days?.at === 'beside' && daysPart}
        </View>
      ) : (
        <Nothing
          room={room}
          text={!key ? (room.width < 120 ? 'Choose a city' : 'Choose a city in the editor') : waitingFor === 'pc' ? WAITING_FOR_PC : 'No weather now'}
        />
      )}
      {showDetails && <DetailsLine widget={widget} keys={details} mainKey={undefined} width={inner.width} />}
    </WidgetCard>
  );
});

/** Until the first report: a cloud on its way, and whose weather is coming. */
function Awaited({ room, place, picture, moving }: { room: { width: number; height: number }; place: string | undefined; picture: boolean; moving: boolean }) {
  const theme = useTheme();
  const line = { fontSize: 11, lineHeight: lineOf(11) };
  const text = room.width < GETTING_FROM ? 'Loading…' : 'Getting the weather…';
  const named = place && room.height >= 2 * lineOf(11) ? place : undefined;
  const size = picture ? Math.floor(Math.min(room.width, room.height - 2 * lineOf(11), 72)) : 0;
  const Sky = moving ? MovingSky : SkyPicture;
  return (
    <View style={[styles.body, styles.centered]} accessible accessibilityLabel={[place, 'getting the weather'].filter(Boolean).join(': ')}>
      {size >= 20 && (
        <Pulse on>
          <Sky sky="overcast" day size={size} />
        </Pulse>
      )}
      {named && (
        <Text style={[styles.centerText, styles.first, line, { color: theme.text }]} numberOfLines={1} allowFontScaling={false}>
          {named}
        </Text>
      )}
      <Text style={[styles.centerText, line, { color: theme.muted }]} numberOfLines={1} allowFontScaling={false}>
        {text}
      </Text>
    </View>
  );
}

/** Before a city is chosen, without the PC, and when there is no report to show any more. */
function Nothing({ room, text }: { room: { width: number; height: number }; text: string }) {
  const theme = useTheme();
  const picture = Math.floor(Math.min(room.width, room.height - 2 * lineOf(11), 72));
  return (
    <View style={[styles.body, styles.centered]}>
      {picture >= 20 && (
        <View style={styles.none}>
          <SkyPicture sky="overcast" day size={picture} />
        </View>
      )}
      <Text style={[styles.centerText, { color: theme.muted, fontSize: 11, lineHeight: lineOf(11) }]} numberOfLines={2} allowFontScaling={false}>
        {text}
      </Text>
    </View>
  );
}

function Now({
  part,
  report,
  today,
  place,
  old,
  moving,
  units,
  color,
}: {
  part: NowPart;
  report: WeatherReport;
  today: WeatherDay | undefined;
  place: string | undefined;
  old: boolean;
  moving: boolean;
  units: Units;
  color: string;
}) {
  const theme = useTheme();
  const { numberWeight } = useWidgetShape();
  const weather = weatherOf(report.code);
  const temp = degrees(report.temp, units);
  const [high, low] = [degrees(today?.max ?? null, units), degrees(today?.min ?? null, units)];
  const Sky = moving && !old ? MovingSky : SkyPicture;
  const hasRange = today !== undefined && today.max !== null && today.min !== null;
  const line = { fontSize: part.text, lineHeight: lineOf(part.text) };
  // An old report says when it is from, in place of what the weather was.
  const texts = [place || undefined, old ? asOf(report) : weather?.text].filter((t): t is string => t !== undefined).slice(0, part.lines);
  const spoken = [place, temp, weather?.text, hasRange ? `${high} to ${low}` : undefined, old ? asOf(report) : undefined].filter(Boolean).join(', ');
  const inColumn = part.place === 'column';

  return (
    <View
      style={[inColumn ? styles.nowColumn : styles.nowRow, { width: part.width, height: part.height }]}
      accessible
      accessibilityLabel={spoken}>
      {part.picture > 0 && (
        <View style={[{ width: part.picture, height: part.picture }, old && styles.old]}>
          {weather && <Sky sky={weather.sky} day={report.day} size={part.picture} />}
        </View>
      )}
      <View style={inColumn ? styles.centered : styles.texts}>
        <View style={styles.temp}>
          <Text
            style={[styles.number, { color, fontWeight: numberWeight, fontSize: part.temp, lineHeight: tempLineOf(part.temp) }]}
            numberOfLines={1}
            allowFontScaling={false}>
            {temp}
          </Text>
          {part.range === 'beside' && hasRange && (
            <View>
              {[`↑${high}`, `↓${low}`].map(text => (
                <Text key={text} style={[styles.number, { color: theme.muted, fontSize: part.text, lineHeight: tempLineOf(part.text) }]} allowFontScaling={false}>
                  {text}
                </Text>
              ))}
            </View>
          )}
        </View>
        {texts.map((text, i) => (
          <Text key={text} style={[line, i === 0 && styles.first, { color: i === 0 ? theme.text : theme.muted }]} numberOfLines={1} allowFontScaling={false}>
            {text}
          </Text>
        ))}
        {part.range === 'under' && hasRange && (
          <Text style={[line, styles.number, { color: theme.muted }]} numberOfLines={1} allowFontScaling={false}>
            {fitting([`${high} / ${low}`, `${high}/${low}`], inColumn ? part.width : part.width - part.picture - PART_GAP, part.text)}
          </Text>
        )}
      </View>
    </View>
  );
}

function ReadingsGrid({ part, items }: { part: ReadingsPart; items: { label: string; value: string }[] }) {
  const theme = useTheme();
  return (
    <View style={[styles.grid, { width: part.columns * part.width }]}>
      {items.map(({ label, value }) => (
        <View key={label} style={{ width: part.width, height: part.height }} accessible accessibilityLabel={`${label} ${value}`}>
          <Text style={{ color: theme.muted, fontSize: READING.label, lineHeight: lineOf(READING.label) }} numberOfLines={1} allowFontScaling={false}>
            {label}
          </Text>
          <Text
            style={[styles.number, styles.strong, { color: theme.text, fontSize: READING.value, lineHeight: lineOf(READING.value) }]}
            numberOfLines={1}
            allowFontScaling={false}>
            {value}
          </Text>
        </View>
      ))}
    </View>
  );
}

interface Item {
  label: string;
  code: number | null;
}

function ItemPicture({ code, day, size }: { code: number | null; day: boolean; size: number }) {
  const weather = weatherOf(code);
  return <View style={{ width: size, height: size }}>{weather && <SkyPicture sky={weather.sky} day={day} size={size} />}</View>;
}

function Hours({ part, units, items }: { part: ForecastPart; units: Units; items: (Item & { at: number; day: boolean; temp: number | null })[] }) {
  const theme = useTheme();
  const label = [styles.number, { color: theme.muted, fontSize: part.label, lineHeight: lineOf(part.label) }];
  const temp = [styles.number, styles.strong, { color: theme.text, fontSize: part.value, lineHeight: lineOf(part.value) }];
  const inRows = part.as === 'rows';
  return (
    <View style={inRows ? undefined : styles.columns}>
      {items.map(hour => (
        <View key={hour.at} style={[inRows ? styles.hourRow : styles.column, { width: part.width, height: part.height }]}>
          <Text style={label} allowFontScaling={false}>
            {hour.label}
          </Text>
          <ItemPicture code={hour.code} day={hour.day} size={part.picture} />
          <Text style={temp} allowFontScaling={false}>
            {degrees(hour.temp, units)}
          </Text>
        </View>
      ))}
    </View>
  );
}

function Days({ part, units, items, color }: { part: ForecastPart; units: Units; items: (Item & WeatherDay)[]; color: string }) {
  const theme = useTheme();
  const label = [{ color: theme.muted, fontSize: part.label, lineHeight: lineOf(part.label) }];
  const high = [styles.number, styles.strong, { color: theme.text, fontSize: part.value, lineHeight: lineOf(part.value) }];

  if (part.as === 'columns') {
    return (
      <View style={styles.columns}>
        {items.map(day => (
          <View key={day.date} style={[styles.column, { width: part.width, height: part.height }]}>
            <Text style={label} allowFontScaling={false}>
              {day.label}
            </Text>
            <ItemPicture code={day.code} day size={part.picture} />
            <Text style={high} allowFontScaling={false}>
              {degrees(day.max, units)}
            </Text>
            <Text style={[styles.number, label]} allowFontScaling={false}>
              {degrees(day.min, units)}
            </Text>
          </View>
        ))}
      </View>
    );
  }

  const temp = { width: Math.ceil(part.value * 2.35) };
  return (
    <View>
      {items.map(day => {
        const range = dayRange(day, items);
        return (
          <View key={day.date} style={[styles.dayRow, { width: part.width, height: part.height }]}>
            <Text style={[label, { width: Math.ceil(part.label * 2.9) }]} numberOfLines={1} allowFontScaling={false}>
              {day.label}
            </Text>
            <ItemPicture code={day.code} day size={part.picture} />
            <Text style={[high, styles.right, temp, styles.low, { color: theme.muted }]} allowFontScaling={false}>
              {degrees(day.min, units)}
            </Text>
            {part.width >= BAR_FROM && (
              <View style={[styles.bar, { backgroundColor: theme.track }]}>
                {range && (
                  <View style={[styles.fill, { backgroundColor: color, left: `${range.from * 100}%`, right: `${(1 - range.to) * 100}%` }]} />
                )}
              </View>
            )}
            <Text style={[high, styles.right, temp]} allowFontScaling={false}>
              {degrees(day.max, units)}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  body: { flex: 1 },
  left: { flex: 1, justifyContent: 'center', gap: PART_GAP },
  beside: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-start', gap: SIDE_GAP },
  centered: { alignItems: 'center', justifyContent: 'center' },
  centerText: { textAlign: 'center' },
  none: { opacity: 0.35 },
  old: { opacity: OLD_OPACITY },
  nowRow: { flexDirection: 'row', alignItems: 'center', gap: PART_GAP },
  nowColumn: { alignItems: 'center', justifyContent: 'center' },
  texts: { flex: 1, justifyContent: 'center' },
  temp: { flexDirection: 'row', alignItems: 'center', gap: RANGE_GAP },
  number: { fontVariant: ['tabular-nums'] },
  first: { fontWeight: '600' },
  strong: { fontWeight: '600' },
  low: { fontWeight: '400' },
  right: { textAlign: 'right' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: READING.gap },
  columns: { flexDirection: 'row' },
  column: { alignItems: 'center', justifyContent: 'space-between' },
  hourRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  dayRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 5 },
  bar: { flex: 1, height: 4, borderRadius: 2, overflow: 'hidden' },
  fill: { position: 'absolute', top: 0, bottom: 0, minWidth: 4, borderRadius: 2 },
});
