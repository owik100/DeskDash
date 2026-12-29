import { memo, useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { IconSymbol } from '@/components/ui/icon-symbol';
import type { ThemeTokens } from '@/constants/theme';
import { useNow } from '@/hooks/use-now';
import { useTheme } from '@/hooks/use-theme-preference';
import {
  DAY_GAP,
  DOT,
  DOTS_ABOVE,
  DOT_GAP,
  MARK,
  MARK_GAP,
  NAME_GAP,
  NOTE_FONT,
  PART_GAP,
  TIME_GAP,
  agendaCard,
  calendarColors,
  calendarKeysOf,
  canPick,
  dayOf,
  dayOnPage,
  dayText,
  knownDays,
  pageAt,
  pageCard,
  planned,
  readCalendar,
  todayCard,
  withPast,
  type AgendaCard,
  type AgendaRow,
  type MonthCard,
  type MonthDay,
  type TodayCard,
  type WeekStart,
} from '@/lib/calendars/agenda';
import { clockFormatOf } from '@/lib/clock-text';
import { contrast } from '@/lib/cover-colors';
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
/** How long the plans of a day stay after a tap. */
const PICKED_MS = 15_000;
/** How long another month or week stays: a screen on a desk should show today. */
const PAGE_MS = 60_000;

/** What taps chose: the day whose plans are shown, and how many months or weeks from this one the page is. */
interface Turned {
  picked: number | null;
  page: number;
}

/** Some time without a tap goes back, first from the day and then from the page. */
function useTurned() {
  // An object: each tap counts the time again.
  const [turned, setTurned] = useState<Turned>({ picked: null, page: 0 });
  useEffect(() => {
    if (turned.picked === null && turned.page === 0) return;
    const timer = turned.picked === null ? setTimeout(() => setTurned({ picked: null, page: 0 }), PAGE_MS) : setTimeout(() => setTurned(last => ({ ...last, picked: null })), PICKED_MS);
    return () => clearTimeout(timer);
  }, [turned]);
  /** A second tap on the day goes back. */
  const pick = useCallback((day: number) => setTurned(last => ({ ...last, picked: last.picked === day ? null : day })), []);
  /** By so many pages; 0: to this month or week. */
  const turn = useCallback((by: number) => setTurned(last => ({ picked: null, page: by === 0 ? 0 : last.page + by })), []);
  return { ...turned, pick, turn };
}

function useCalendar(key: string | undefined) {
  const value = useData(key);
  const calendar = useMemo(() => readCalendar(value?.v), [value?.v]);
  const stale = value?.stale === true;
  // Nothing at all: it was never read, or not for days.
  return { calendar, stale, failed: stale && calendar === null };
}

/**
 * kind "calendar": what is planned, the next event on a small card and a list by days, or a page of the month or the week, on a bigger one. The values are the
 * server's (calendar.<id>.events, last month to the third after this one); up to five calendars (bind calendar2 to calendar5) make one
 * list, each in its color. When a site does not answer, its last events stay, faded, until the server drops them; the list
 * then says that a calendar is missing, so an empty day is not taken for a free one. Without a calendar it is a plain page
 * of the month or the week, on a small card today's date, and needs nothing from the PC. A tap on a day of a page with
 * calendars shows its plans for a while, and arrows after the name of the month go to other months or weeks. Options: lib/protocol/widget-kinds.ts;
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
  const look = optionString(widget, 'look');
  const weekStart: WeekStart = optionString(widget, 'weekStart') === 'sunday' ? 'sunday' : 'monday';
  const plain = keys.length === 0;
  const { picked, page, pick, turn } = useTurned();
  const { card, day, known } = useMemo((): { card: AgendaCard | MonthCard | TodayCard | undefined; day?: ReturnType<typeof dayOnPage>; known?: Known } => {
    const read = [a.calendar, b.calendar, c.calendar, d.calendar, e.calendar];
    const room = { width: inner.width, height: inner.height };
    const events = planned(read, now);
    const options = { place, format, note: failed > 0 };
    if (plain) {
      const paged = { ...options, weekStart, marks: false };
      // A card too low for the month still has room for the week.
      const base = (look === 'week' ? undefined : pageCard(room, [], [], { ...paged, span: 'month' }, now)) ?? pageCard(room, [], [], { ...paged, span: 'week' }, now);
      return { card: !base ? todayCard(room, now) : page === 0 ? base : pageAt(base, page, [], paged, now) };
    }
    // A month without a plan is still a month; one that was not read would only look free.
    const span = look === 'month' || look === 'week' ? look : undefined;
    const paged = { ...options, weekStart, marks: true };
    const all = withPast(read);
    const base = span && read.some(calendar => calendar !== null) ? pageCard(room, all, events, { ...paged, span }, now) : undefined;
    if (!base) return { card: agendaCard(room, events, options, now) };
    const card = page === 0 ? base : pageAt(base, page, all, paged, now);
    const onPage = picked !== null && card.weeks.some(week => week.some(day => day?.day === picked));
    return { card, day: onPage ? dayOnPage(card, room, all, picked, options, now) : undefined, known: knownDays(read) };
  }, [a.calendar, b.calendar, c.calendar, d.calendar, e.calendar, inner.width, inner.height, plain, look, weekStart, place, format, failed, now, picked, page]);

  const configured = optionString(widget, 'accent');
  const colors = calendarColors(configured, keys.length).map((color, i) => (i === 0 ? accent : themeColor(color, theme, accent)));
  const lookOf = (i: number): EventLook => ({ color: colors[i] ?? accent, old: calendars[i]?.stale === true });

  const nothing =
    calendars.every(({ calendar }) => calendar !== null)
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
      ) : card.look === 'today' ? (
        <Today card={card} accent={accent} />
      ) : day?.whole && picked !== null ? (
        <Pressable style={styles.fill} onPress={() => pick(picked)} accessibilityRole="button" accessibilityHint="Goes back to the calendar">
          <Days card={day.card} lookOf={lookOf} note={missingText(failed, keys.length)} known={known} />
        </Pressable>
      ) : card.look === 'month' ? (
        <Month
          card={day ? { ...card, list: day.card } : card}
          picked={day ? picked : null}
          onPick={plain ? undefined : pick}
          page={page}
          onTurn={turn}
          known={known}
          lookOf={lookOf}
          today={dayOf(now)}
          mark={plain ? accent : theme.text}
          note={missingText(failed, keys.length)}
        />
      ) : (
        <Days card={card} lookOf={lookOf} note={missingText(failed, keys.length)} />
      )}
    </WidgetCard>
  );
});

const nothingOn = (day: number, known: Known | undefined) => (isKnown(day, known) ? 'Nothing planned' : 'No plans read this far');

const missingText = (failed: number, of: number) => (of === 1 ? 'No calendar data now' : `${failed} of ${of} calendars can't be read now`);

/** The days the calendars know their events of; others may have some too. */
type Known = ReturnType<typeof knownDays>;

const isKnown = (day: number, known: Known | undefined) => !known || (day >= known.from && day < known.until);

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

function Today({ card, accent }: { card: TodayCard; accent: string }) {
  const theme = useTheme();
  return (
    <View style={styles.today} accessible accessibilityLabel={`${card.weekday}, ${card.date}`}>
      <Text style={[styles.when, { color: accent, fontSize: card.small, lineHeight: lineOf(card.small) }]} numberOfLines={1} allowFontScaling={false}>
        {card.weekday}
      </Text>
      <Text style={[styles.when, { color: theme.text, fontSize: card.font, lineHeight: lineOf(card.font) }]} numberOfLines={1} allowFontScaling={false}>
        {card.date}
      </Text>
    </View>
  );
}

interface PageProps {
  card: MonthCard;
  /** The day whose plans are shown. */
  picked: number | null;
  /** Undefined: there are no plans to show. */
  onPick: ((day: number) => void) | undefined;
  /** How many months or weeks from this one it is. */
  page: number;
  known: Known | undefined;
  lookOf: (calendar: number) => EventLook;
  today: number;
  /** The circle of today: the ink of the text where colors are those of the calendars, else the widget's color. */
  mark: string;
}

function Month({ card, picked, onPick, page, onTurn, known, lookOf, today, mark, note }: PageProps & { onTurn: (by: number) => void; note: string }) {
  const theme = useTheme();
  const small = { color: theme.muted, fontSize: card.small, lineHeight: lineOf(card.small) };
  const days = onPick && canPick(card) ? onPick : undefined;
  const busy = card.weeks.flat().filter(day => day !== null && day.calendars.length > 0);
  const width = card.cell.width * 7;
  const name = card.name || (card.span === 'week' ? 'This week' : 'This month');
  const content = (
    <View style={styles.list}>
      <View style={card.list ? (card.at === 'beside' ? styles.beside : styles.stacked) : styles.alone}>
        <View style={{ width }}>
          {card.head > 0 && <PageName card={card} page={page} onTurn={onTurn} />}
          <View style={styles.through} accessible={!days} accessibilityLabel={`${name}${busy.length > 0 ? `, something planned on ${busy.map(day => day!.number).join(', ')}` : ''}`}>
            {/* Over a month the letters let a tap through to the arrows, which reach down here. */}
            <View style={[styles.row, card.span === 'month' && styles.untouched]}>
              {card.weekdays.map((letter, i) => (
                <Text
                  key={i}
                  style={[styles.center, small, { width: card.cell.width }]}
                  // Over the one line of a week it belongs to the day under it.
                  onPress={days && card.span === 'week' ? () => days(card.weeks[0][i]!.day) : undefined}
                  suppressHighlighting
                  allowFontScaling={false}>
                  {letter}
                </Text>
              ))}
            </View>
            <View style={{ height: card.high }}>
              {card.weeks.map((week, i) => (
                <View key={i} style={styles.row}>
                  {week.map((day, j) => (
                    <Day key={j} card={card} day={day} today={today} mark={mark} picked={picked} onPick={days} page={page} known={known} lookOf={lookOf} />
                  ))}
                </View>
              ))}
            </View>
          </View>
        </View>
        {card.list && (
          <>
            <View style={[card.at === 'beside' ? styles.lineBeside : styles.lineUnder, { backgroundColor: theme.line }]} />
            <View style={{ width: card.room.width, height: card.room.height, marginTop: card.drop }}>
              <Days card={card.list} lookOf={lookOf} note="" known={known} first={card.weeks.flat().find(day => day !== null)?.day} />
            </View>
          </>
        )}
      </View>
      {card.note && (
        <Text style={{ color: theme.muted, fontSize: NOTE_FONT, lineHeight: lineOf(NOTE_FONT) }} numberOfLines={1} allowFontScaling={false}>
          {note}
        </Text>
      )}
    </View>
  );
  if (!onPick || days) return content;
  // Days too small for a finger: the whole card is one button.
  return (
    <Pressable style={styles.fill} onPress={() => (page === 0 ? onPick(today) : onTurn(0))} accessibilityRole="button" accessibilityLabel={`${name}. ${page === 0 ? 'Show the plans of today' : 'Go back to today'}`}>
      {content}
    </Pressable>
  );
}

/** The name of the month, which goes back to today from another one, and the arrows to the one before and after. */
function PageName({ card, page, onTurn }: { card: MonthCard; page: number; onTurn: (by: number) => void }) {
  const theme = useTheme();
  const high = lineOf(card.head);
  const slop = { top: 14, bottom: NAME_GAP + (card.span === 'month' ? lineOf(card.small) : 0) };
  const arrow = (by: 1 | -1) => (
    <Pressable
      onPress={() => onTurn(by)}
      // The line alone is too low for a finger.
      hitSlop={{ ...slop, right: by === 1 ? 14 : 0 }}
      accessibilityRole="button"
      accessibilityLabel={`${by === 1 ? 'Next' : 'Previous'} ${card.span}`}
      style={({ pressed }) => [styles.number, { width: card.arrow, height: high }, pressed && styles.pressed]}>
      <IconSymbol name={by === 1 ? 'chevron.right' : 'chevron.left'} size={high + 4} color={theme.muted} />
    </Pressable>
  );
  return (
    <View style={[styles.name, { height: high }]}>
      <Pressable
        disabled={page === 0}
        onPress={() => onTurn(0)}
        hitSlop={{ ...slop, left: 14 }}
        accessibilityRole={page === 0 ? 'text' : 'button'}
        accessibilityHint={page === 0 ? undefined : 'Goes back to today'}
        style={({ pressed }) => [styles.fill, { marginLeft: card.inset }, pressed && styles.pressed]}>
        <Text style={[styles.strong, { color: theme.text, fontSize: card.head, lineHeight: high }]} numberOfLines={1} allowFontScaling={false}>
          {card.name}
        </Text>
      </Pressable>
      {arrow(-1)}
      {arrow(1)}
    </View>
  );
}

function Day({ card, day, today, mark, picked, onPick, page, known, lookOf }: PageProps & { day: MonthDay | null }) {
  const theme = useTheme();
  if (!day) return <View style={card.cell} />;
  const isToday = day.day === today;
  const isPicked = day.day === picked;
  // Behind today on its own page only: a whole month behind would be hard to read.
  const isBehind = page === 0 && day.day < today;
  const isQuiet = !isKnown(day.day, known) || (!isBehind && isWeekend(day.day));
  return (
    <Pressable
      disabled={!onPick}
      onPress={() => onPick?.(day.day)}
      accessible={onPick !== undefined}
      accessibilityRole="button"
      accessibilityState={{ selected: isPicked }}
      accessibilityLabel={`${dayText(day.day, today)}${day.calendars.length > 0 ? ', something planned' : ''}`}
      style={({ pressed }) => [styles.cell, card.cell, isBehind && !isPicked && styles.past, pressed && styles.pressed]}>
      {/* Never collapsed: Android drops a view without a color, and one made again for the color alone comes back square. */}
      <View collapsable={false} style={[styles.number, { height: card.disc, width: card.disc, borderRadius: card.disc / 2 }, isToday && { backgroundColor: mark }, isPicked && !isToday && { borderWidth: 1.5, borderColor: theme.text }]}>
        <Text style={[isToday ? styles.when : styles.date, { color: isToday ? inkOn(mark, theme) : isQuiet ? theme.muted : theme.text, fontSize: card.font, lineHeight: lineOf(card.font) }]} allowFontScaling={false}>
          {day.number}
        </Text>
      </View>
      {card.dots > 0 && (
        <View style={[styles.dots, { height: card.dot }]}>
          {day.calendars.slice(0, card.dots).map(calendar => {
            const { color, old } = lookOf(calendar);
            return <View key={calendar} style={[{ width: card.dot, height: card.dot, borderRadius: card.dot / 2, backgroundColor: color }, old && styles.old]} />;
          })}
        </View>
      )}
    </Pressable>
  );
}

/** The darker or the lighter ink of the theme, whichever reads better on this color. */
function inkOn(color: string, { card, text }: Pick<ThemeTokens, 'card' | 'text'>): string {
  return /^#[0-9a-f]{6}$/i.test(color) && contrast(text, color) > contrast(card, color) ? text : card;
}

const isWeekend = (day: number) => new Date(day).getDay() % 6 === 0;

/** @param first The first day of the page the list is of, for when it is empty. */
function Days({ card, lookOf, note, known, first }: { card: AgendaCard & { look: 'list' }; lookOf: (calendar: number) => EventLook; note: string; known?: Known; first?: number }) {
  const theme = useTheme();
  const small = { color: theme.muted, fontSize: card.small, lineHeight: lineOf(card.small) };
  return (
    <View style={styles.list}>
      <View style={styles.days}>
        {card.days.length === 0 && first !== undefined && (
          <Text style={small} numberOfLines={1} allowFontScaling={false}>
            {card.more ? `${card.more} planned` : nothingOn(first, known)}
          </Text>
        )}
        {card.days.map(day => (
          <View key={day.day}>
            <Text style={[styles.day, small]} numberOfLines={1} allowFontScaling={false}>
              {day.name}
            </Text>
            <View style={styles.rows}>
              {day.rows.map((row, i) => (
                <Row key={`${row.event.start}${row.event.title}${i}`} card={card} row={row} {...lookOf(row.event.calendar)} />
              ))}
              {day.rows.length === 0 && !card.more && (
                <Text style={small} numberOfLines={1} allowFontScaling={false}>
                  {nothingOn(day.day, known)}
                </Text>
              )}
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
    <View style={[styles.row, (old || row.over) && styles.old]} accessible accessibilityLabel={[row.time, row.event.title, row.under].filter(Boolean).join(', ')}>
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
  name: { flexDirection: 'row', marginBottom: NAME_GAP },
  untouched: { pointerEvents: 'none' },
  /** Only what is in it takes taps. */
  through: { pointerEvents: 'box-none' },
  rows: { gap: ROW_GAP },
  row: { flexDirection: 'row' },
  mark: { width: MARK, borderRadius: MARK / 2, marginRight: MARK_GAP },
  time: { marginRight: TIME_GAP, fontVariant: ['tabular-nums'] },
  fill: { flex: 1 },
  title: { fontWeight: '500' },
  under: { fontVariant: ['tabular-nums'] },
  today: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  beside: { flexDirection: 'row' },
  stacked: { alignItems: 'center' },
  lineBeside: { width: 1, marginHorizontal: (PART_GAP.beside - 1) / 2 },
  lineUnder: { height: 1, alignSelf: 'stretch', marginVertical: (PART_GAP.under - 1) / 2 },
  alone: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  cell: { alignItems: 'center', justifyContent: 'center' },
  past: { opacity: 0.45 },
  pressed: { opacity: 0.6 },
  date: { fontWeight: '500', fontVariant: ['tabular-nums'] },
  number: { alignItems: 'center', justifyContent: 'center' },
  dots: { flexDirection: 'row', gap: DOT_GAP, marginTop: DOTS_ABOVE },
  nothing: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  center: { textAlign: 'center' },
});
