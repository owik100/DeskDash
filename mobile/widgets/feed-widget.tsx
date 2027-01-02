import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';

import { useNow } from '@/hooks/use-now';
import { useTheme } from '@/hooks/use-theme-preference';
import { useDashboardId, usePageLive } from '@/lib/dashboard-context';
import { WAITING_FOR_PC, useWaitingFor } from '@/lib/desk-provider';
import { AGE_GAP, ROW_GAP, SWITCH_GAP, TOP_GAP, feedCard, feedKeysOf, hasSwitch, nextWithNews, readFeed, smallOf, type FeedCard, type FeedRow } from '@/lib/feeds/feed';
import { openLink } from '@/lib/open-link';
import { optionBoolean, optionString } from '@/lib/protocol/widget-kinds';
import { lineOf } from '@/lib/rates/rate-card';
import { useAction } from '@/lib/use-action';
import { useData } from '@/lib/use-data';
import { widgetTitle } from '@/lib/widget-logic';
import { WidgetCard, cardInner } from '@/widgets/widget-card';
import { widgetAccent, type WidgetProps } from '@/widgets/widget-props';

/** News that are not the newest any more, as on other cards. */
const OLD_OPACITY = 0.45;
const FADE_MS = 250;
/** How long a headline says that it opened on the PC, or why it did not. */
const OPENED_MS = 2500;
const FAILED_MS = 4000;

/** The feed each widget showed last (dashboard/widget → data key), so it is still there after a look at another page. */
const lastShown = new Map<string, string>();

interface Said {
  link: string;
  text: string;
  failed?: boolean;
}

/** Opens an article in the browser of the PC (the server's feed.open), and what to say about it in place of the headline. */
function useOpenOnPc(): { said: Said | null; open: (link: string) => void } {
  const action = useAction('feed.open');
  const [said, setSaid] = useState<Said | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  // The last tap: an answer to an earlier one says nothing any more.
  const last = useRef(0);
  useEffect(
    () => () => {
      last.current = -1;
      clearTimeout(timer.current);
    },
    [],
  );

  const open = useCallback(
    async (link: string) => {
      const tap = ++last.current;
      clearTimeout(timer.current);
      setSaid({ link, text: 'Opening on the PC…' });
      const result = await action(link);
      if (tap !== last.current) return;
      setSaid(result.ok ? { link, text: 'Opened on the PC' } : { link, text: result.error ?? 'Failed', failed: true });
      timer.current = setTimeout(() => setSaid(null), result.ok ? OPENED_MS : FAILED_MS);
    },
    [action],
  );
  return { said, open: link => void open(link) };
}

function useFeed(key: string | undefined) {
  const value = useData(key);
  const feed = useMemo(() => readFeed(value?.v), [value?.v]);
  return { feed, stale: value?.stale === true };
}

/**
 * kind "feed": the headlines of a news feed, the newest one on a small card and a list on a bigger one; a tap opens the
 * article in the browser of the device, or of the PC. The value is the server's (feed.<id>.items). When the site does not answer, the last
 * headlines stay, faded, until the server drops them. With several feeds (bind feed2 to feed5) a tap on the line at the
 * top shows the next one, and it can change by itself; all are watched, so the next is there at once. Options: lib/protocol/widget-kinds.ts; what fits: lib/feeds/feed.ts.
 */
export const FeedWidget = memo(function FeedWidget({ widget, width, height }: WidgetProps) {
  const theme = useTheme();
  const keys = useMemo(() => feedKeysOf(widget.bind), [widget.bind]);
  // As many as there are slots, always: hooks can't be called in a loop of any length.
  const feeds = [useFeed(keys[0]), useFeed(keys[1]), useFeed(keys[2]), useFeed(keys[3]), useFeed(keys[4])];
  const several = keys.length > 1;
  const memory = `${useDashboardId()}/${widget.id}`;
  const [picked, setPicked] = useState(() => lastShown.get(memory));
  const index = Math.max(0, keys.indexOf(picked ?? ''));
  const key: string | undefined = keys[index];
  const { feed, stale } = feeds[index];
  const show = useCallback(
    (next: string) => {
      lastShown.set(memory, next);
      setPicked(next);
    },
    [memory],
  );

  // Counted again from every change, by a tap too.
  const seconds = Number(optionString(widget, 'rotate')) || 0;
  const following = keys[nextWithNews(keys.map((_, i) => (feeds[i].feed?.items.length ?? 0) > 0), index)];
  const live = usePageLive();
  useEffect(() => {
    if (!live || seconds === 0 || following === undefined || following === key) return;
    const timer = setTimeout(() => show(following), seconds * 1000);
    return () => clearTimeout(timer);
  }, [live, seconds, key, following, show]);

  // By the minute: the ages.
  const now = useNow('minute').getTime();
  const waitingFor = useWaitingFor();
  const title = widgetTitle(widget.title);
  const accent = widgetAccent(widget, theme);
  const inner = cardInner(width, height, title !== undefined);
  const source = optionBoolean(widget, 'source') !== false;
  const age = optionBoolean(widget, 'age') !== false;
  const onPc = useOpenOnPc();
  const open = optionString(widget, 'opens') === 'pc' ? onPc.open : openLink;
  const card = useMemo(
    () => (feed && feed.items.length > 0 ? feedCard({ width: inner.width, height: inner.height }, feed, { source, age, several }, now) : undefined),
    [feed, inner.width, inner.height, source, age, several, now],
  );

  const nothing = !key
    ? inner.width < 120
      ? 'Choose a feed'
      : 'Choose a feed in the editor'
    : feed
      ? 'Nothing in this feed yet'
      : waitingFor === 'pc'
        ? WAITING_FOR_PC
        : stale
          ? 'No news now'
          : 'Loading…';

  // Without news too, so a feed that has none does not keep the others away.
  const line = several && hasSwitch(inner) ? (card?.top ?? (source ? (feed?.title ?? '') : '')) : card?.top;

  return (
    <WidgetCard title={title} accent={accent} width={width} height={height}>
      {line !== undefined && (
        <TopLine
          text={line}
          font={card?.small ?? smallOf(inner.width)}
          accent={accent}
          old={stale}
          several={several ? { count: keys.length, index, onNext: () => show(keys[(index + 1) % keys.length]) } : undefined}
        />
      )}
      {card ? (
        <Animated.View key={key} entering={several ? FadeIn.duration(FADE_MS) : undefined} style={styles.body}>
          <Headlines card={card} old={stale} said={onPc.said} onOpen={open} />
        </Animated.View>
      ) : (
        <View style={styles.nothing}>
          <Text style={[styles.center, { color: theme.muted, fontSize: 11, lineHeight: lineOf(11) }]} numberOfLines={2} allowFontScaling={false}>
            {nothing}
          </Text>
        </View>
      )}
    </WidgetCard>
  );
});

/** The feed's name; with several feeds also a dot for each, and a tap on the line shows the next one. */
function TopLine({ text, font, accent, old, several }: { text: string; font: number; accent: string; old: boolean; several: { count: number; index: number; onNext: () => void } | undefined }) {
  const theme = useTheme();
  const name = (
    <Text style={[styles.name, { color: theme.muted, fontSize: font, lineHeight: lineOf(font) }]} numberOfLines={1} allowFontScaling={false}>
      {text !== '' && (
        <>
          <Text style={{ color: accent }}>●</Text> {text}
        </>
      )}
    </Text>
  );
  if (!several) return <View style={[styles.top, old && styles.old]}>{name}</View>;
  return (
    <Pressable
      onPress={several.onNext}
      // Into the card's edge: the line alone is too low for a finger.
      hitSlop={{ top: 14, bottom: SWITCH_GAP - ROW_GAP / 2, left: 14, right: 14 }}
      accessibilityRole="button"
      accessibilityLabel={`${text ? `${text}, ` : ''}feed ${several.index + 1} of ${several.count}. Show the next one`}
      style={({ pressed }) => [styles.switch, pressed && styles.pressed]}>
      {name}
      <View style={styles.dots}>
        {Array.from({ length: several.count }, (_, i) => (
          <View key={i} style={[styles.dot, { backgroundColor: i === several.index ? accent : theme.track }]} />
        ))}
      </View>
    </Pressable>
  );
}

function Headlines({ card, old, said, onOpen }: { card: FeedCard; old: boolean; said: Said | null; onOpen: (link: string) => void }) {
  return (
    <View style={[styles.body, card.look === 'one' && styles.middle, old && styles.old]}>
      <View style={styles.rows}>
        {card.rows.map((row, i) => (
          <Headline key={`${row.item.link ?? row.item.title}${i}`} card={card} row={row} said={said !== null && said.link === row.item.link ? said : undefined} onOpen={onOpen} />
        ))}
      </View>
    </View>
  );
}

function Headline({ card, row, said, onOpen }: { card: FeedCard; row: FeedRow; said: Said | undefined; onOpen: (link: string) => void }) {
  const theme = useTheme();
  const { title, link } = row.item;
  const inList = card.look === 'list' && row.age !== '';
  const age = inList && (
    <Text
      style={[styles.age, { color: theme.muted, fontSize: card.small }, card.ages === 'beside' ? { width: card.ageWidth, marginLeft: AGE_GAP, lineHeight: lineOf(card.font), textAlign: 'right' } : { lineHeight: lineOf(card.small) }]}
      numberOfLines={1}
      allowFontScaling={false}>
      {row.age}
    </Text>
  );
  return (
    <Pressable
      disabled={link === null}
      // Not again while it says that it opened: a second tap would open a second tab.
      onPress={() => link !== null && (!said || said.failed) && onOpen(link)}
      hitSlop={{ top: ROW_GAP / 2, bottom: ROW_GAP / 2 }}
      accessibilityRole={link === null ? 'text' : 'link'}
      accessibilityLabel={[said?.text ?? title, said ? '' : row.age].filter(Boolean).join(', ')}
      style={({ pressed }) => [card.ages === 'beside' && styles.beside, pressed && styles.pressed]}>
      <Text
        style={[
          styles.title,
          card.ages === 'beside' && styles.fill,
          card.look === 'one' && styles.strong,
          { color: said ? (said.failed ? theme.critical : theme.muted) : theme.text, fontSize: card.font, lineHeight: lineOf(card.font) },
          // As high as the headline it stands in for, so the others stay in their places.
          said && { minHeight: row.lines * lineOf(card.font) },
        ]}
        numberOfLines={row.lines}
        allowFontScaling={false}>
        {said?.text ?? title}
      </Text>
      {age}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  body: { flex: 1 },
  middle: { justifyContent: 'center' },
  old: { opacity: OLD_OPACITY },
  top: { marginBottom: TOP_GAP },
  switch: { marginBottom: SWITCH_GAP, flexDirection: 'row', alignItems: 'center', gap: 8 },
  name: { flex: 1, fontWeight: '600' },
  dots: { flexDirection: 'row', gap: 4 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  rows: { gap: ROW_GAP },
  beside: { flexDirection: 'row' },
  fill: { flex: 1 },
  title: { fontWeight: '500' },
  strong: { fontWeight: '600' },
  age: { fontVariant: ['tabular-nums'] },
  pressed: { opacity: 0.6 },
  nothing: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  center: { textAlign: 'center' },
});
