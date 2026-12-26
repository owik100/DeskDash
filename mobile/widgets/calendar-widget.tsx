import { memo, useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { useNow } from '@/hooks/use-now';
import { useTheme } from '@/hooks/use-theme-preference';
import {
  DAY_GAP,
  DOT,
  MARK,
  MARK_GAP,
  NAME_GAP,
  TIME_GAP,
  agendaCard,
  calendarColors,
  calendarKeysOf,
  planned,
  readCalendar,
  type AgendaCard,
  type AgendaRow,
} from '@/lib/calendars/agenda';
import { clockFormatOf } from '@/lib/clock-text';
import { WAITING_FOR_PC, useWaitingFor } from '@/lib/desk-provider';
import { ROW_GAP } from '@/lib/feeds/feed';
import { optionBoolean, optionString } from '@/lib/protocol/widget-kinds';
import { lineOf } from '@/lib/rates/rate-card';
import { useData } from '@/lib/use-data';
import { themeColor, widgetTitle } from '@/lib/widget-logic';
import { WidgetCard, cardInner } from '@/widgets/widget-card';
import { widgetAccent, type WidgetProps } from '@/widgets/widget-props';

/** Events of a calendar that does not answer, as on other cards. */
const OLD_OPACITY = 0.45;

function useCalendar(key: string | undefined) {
  const value = useData(key);
  const calendar = useMemo(() => readCalendar(value?.v), [value?.v]);
  const stale = value?.stale === true;
  // Nothing at all: it was never read, or not for days.
  return { calendar, stale, failed: stale && calendar === null };
}

/**
 * kind "calendar": what is planned, the next event on a small card and a list by days on a bigger one. The values are the
 * server's (calendar.<id>.events, today and the next 31 days); up to five calendars (bind calendar2 to calendar5) make one
 * list, each in its color. When a site does not answer, its last events stay, faded, until the server drops them; the list
 * then says that a calendar is missing, so an empty day is not taken for a free one. Options: lib/protocol/widget-kinds.ts;
 * what fits: lib/calendars/agenda.ts.
 */
export const CalendarWidget = memo(function CalendarWidget({ widget, width, height }: WidgetProps) {
  const theme = useTheme();
  const keys = useMemo(() => calendarKeysOf(widget.bind), [widget.bind]);
  // As many as there are slots, always: hooks can't be called in a loop of any length.
  const [a, b, c, d, e] = [useCalendar(keys[0]), useCalendar(keys[1]), useCalendar(keys[2]), useCalendar(keys[3]), useCalendar(keys[4])];
  const calendars = [a, b, c, d, e].slice(0, keys.length);
  // By the minute: what is over goes away, and midnight makes tomorrow today.
  const now = useNow('minute').getTime();
  const waitingFor = useWaitingFor();
  const title = widgetTitle(widget.title);
  const accent = widgetAccent(widget, theme);
  const inner = cardInner(width, height, title !== undefined);
  const place = optionBoolean(widget, 'where') !== false;
  const format = clockFormatOf(widget.config);
  const failed = calendars.filter(calendar => calendar.failed).length;
  const events = useMemo(
    () => planned([a.calendar, b.calendar, c.calendar, d.calendar, e.calendar], now),
    [a.calendar, b.calendar, c.calendar, d.calendar, e.calendar, now],
  );
  const card = useMemo(
    () => agendaCard({ width: inner.width, height: inner.height }, events, { place, format, note: failed > 0 }, now),
    [inner.width, inner.height, events, place, format, failed, now],
  );

  const configured = optionString(widget, 'accent');
  const colors = calendarColors(configured, keys.length).map((color, i) => (i === 0 ? accent : themeColor(color, theme, accent)));
  const lookOf = (i: number): EventLook => ({ color: colors[i] ?? accent, old: calendars[i]?.stale === true });

  const nothing =
    keys.length === 0
      ? inner.width < 120
        ? 'Choose a calendar'
        : 'Choose a calendar in the editor'
      : calendars.every(({ calendar }) => calendar !== null)
        ? 'Nothing planned'
        : waitingFor === 'pc'
          ? WAITING_FOR_PC
          : failed > 0
            ? missingText(failed, keys.length)
            : 'Loading…';

  return (
    <WidgetCard title={title} accent={accent} width={width} height={height}>
      {card === undefined ? (
        <View style={styles.nothing}>
          <Text style={[styles.center, { color: theme.muted, fontSize: 11, lineHeight: lineOf(11) }]} numberOfLines={2} allowFontScaling={false}>
            {nothing}
          </Text>
        </View>
      ) : card.look === 'one' ? (
        <NextEvent card={card} {...lookOf(card.event.calendar)} />
      ) : (
        <Days card={card} lookOf={lookOf} note={missingText(failed, keys.length)} />
      )}
    </WidgetCard>
  );
});

const missingText = (failed: number, of: number) => (of === 1 ? 'No calendar data now' : `${failed} of ${of} calendars can't be read now`);

interface EventLook {
  /** Of its calendar. */
  color: string;
  old: boolean;
}

function NextEvent({ card, color, old }: { card: AgendaCard & { look: 'one' } } & EventLook) {
  const theme = useTheme();
  const small = { color: theme.muted, fontSize: card.small, lineHeight: lineOf(card.small) };
  return (
    <View style={[styles.one, old && styles.old]} accessible accessibilityLabel={[card.when, card.event.title, card.place].filter(Boolean).join(', ')}>
      {card.when !== undefined && (
        <Text style={[styles.when, small]} numberOfLines={1} allowFontScaling={false}>
          <Text style={{ color }}>{DOT}</Text>
          {card.when}
        </Text>
      )}
      <Text style={[styles.strong, { color: theme.text, fontSize: card.font, lineHeight: lineOf(card.font) }]} numberOfLines={card.lines} allowFontScaling={false}>
        {card.event.title}
      </Text>
      {card.place !== undefined && (
        <Text style={small} numberOfLines={1} allowFontScaling={false}>
          {card.place}
        </Text>
      )}
    </View>
  );
}

function Days({ card, lookOf, note }: { card: AgendaCard & { look: 'list' }; lookOf: (calendar: number) => EventLook; note: string }) {
  const theme = useTheme();
  const small = { color: theme.muted, fontSize: card.small, lineHeight: lineOf(card.small) };
  return (
    <View style={styles.list}>
      <View style={styles.days}>
        {card.days.map(day => (
          <View key={day.day}>
            <Text style={[styles.day, small]} numberOfLines={1} allowFontScaling={false}>
              {day.name}
            </Text>
            <View style={styles.rows}>
              {day.rows.map((row, i) => (
                <Row key={`${row.event.start}${row.event.title}${i}`} card={card} row={row} {...lookOf(row.event.calendar)} />
              ))}
            </View>
          </View>
        ))}
      </View>
      {card.note && (
        <Text style={small} numberOfLines={1} allowFontScaling={false}>
          {note}
        </Text>
      )}
    </View>
  );
}

function Row({ card, row, color, old }: { card: AgendaCard & { look: 'list' }; row: AgendaRow } & EventLook) {
  const theme = useTheme();
  const small = { color: theme.muted, fontSize: card.small, lineHeight: lineOf(card.small) };
  return (
    <View style={[styles.row, old && styles.old]} accessible accessibilityLabel={[row.time, row.event.title, row.under].filter(Boolean).join(', ')}>
      <View style={[styles.mark, { backgroundColor: color }]} />
      {card.timeWidth > 0 && (
        <Text style={[styles.time, small, { width: card.timeWidth, lineHeight: lineOf(card.font) }, row.time === 'Now' && { color: theme.text }]} numberOfLines={1} allowFontScaling={false}>
          {row.time}
        </Text>
      )}
      <View style={styles.fill}>
        <Text style={[styles.title, { color: theme.text, fontSize: card.font, lineHeight: lineOf(card.font) }]} numberOfLines={row.lines} allowFontScaling={false}>
          {row.event.title}
        </Text>
        {row.under !== '' && (
          <Text style={[styles.under, small]} numberOfLines={1} allowFontScaling={false}>
            {row.under}
          </Text>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  one: { flex: 1, justifyContent: 'center' },
  old: { opacity: OLD_OPACITY },
  when: { fontWeight: '600', fontVariant: ['tabular-nums'] },
  strong: { fontWeight: '600' },
  list: { flex: 1, justifyContent: 'space-between' },
  days: { gap: DAY_GAP },
  day: { fontWeight: '600', marginBottom: NAME_GAP },
  rows: { gap: ROW_GAP },
  row: { flexDirection: 'row' },
  mark: { width: MARK, borderRadius: MARK / 2, marginRight: MARK_GAP },
  time: { marginRight: TIME_GAP, fontVariant: ['tabular-nums'] },
  fill: { flex: 1 },
  title: { fontWeight: '500' },
  under: { fontVariant: ['tabular-nums'] },
  nothing: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  center: { textAlign: 'center' },
});
