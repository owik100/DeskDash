import { memo, useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useNow } from '@/hooks/use-now';
import { useTheme } from '@/hooks/use-theme-preference';
import { WAITING_FOR_PC, useWaitingFor } from '@/lib/desk-provider';
import { AGE_GAP, ROW_GAP, TOP_GAP, feedCard, readFeed, type FeedCard, type FeedRow } from '@/lib/feeds/feed';
import { openLink } from '@/lib/open-link';
import { optionBoolean } from '@/lib/protocol/widget-kinds';
import { lineOf } from '@/lib/rates/rate-card';
import { useData } from '@/lib/use-data';
import { widgetTitle } from '@/lib/widget-logic';
import { WidgetCard, cardInner } from '@/widgets/widget-card';
import { widgetAccent, type WidgetProps } from '@/widgets/widget-props';

/** News that are not the newest any more, as on other cards. */
const OLD_OPACITY = 0.45;

/**
 * kind "feed": the headlines of a news feed, the newest one on a small card and a list on a bigger one; a tap opens the
 * article in the device's browser. The value is the server's (feed.<id>.items). When the site does not answer, the last
 * headlines stay, faded, until the server drops them. Options: lib/protocol/widget-kinds.ts; what fits: lib/feeds/feed.ts.
 */
export const FeedWidget = memo(function FeedWidget({ widget, width, height }: WidgetProps) {
  const theme = useTheme();
  const key = widget.bind.value;
  const value = useData(key);
  // By the minute: the ages.
  const now = useNow('minute').getTime();
  const feed = useMemo(() => readFeed(value?.v), [value?.v]);
  const waitingFor = useWaitingFor();
  const title = widgetTitle(widget.title);
  const accent = widgetAccent(widget, theme);
  const inner = cardInner(width, height, title !== undefined);
  const source = optionBoolean(widget, 'source') !== false;
  const age = optionBoolean(widget, 'age') !== false;
  const card = useMemo(
    () => (feed && feed.items.length > 0 ? feedCard({ width: inner.width, height: inner.height }, feed, { source, age }, now) : undefined),
    [feed, inner.width, inner.height, source, age, now],
  );

  const nothing = !key
    ? inner.width < 120
      ? 'Choose a feed'
      : 'Choose a feed in the editor'
    : feed
      ? 'Nothing in this feed yet'
      : waitingFor === 'pc'
        ? WAITING_FOR_PC
        : value?.stale
          ? 'No news now'
          : 'Loading…';

  return (
    <WidgetCard title={title} accent={accent} width={width} height={height}>
      {card ? (
        <Headlines card={card} accent={accent} old={value?.stale === true} />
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

function Headlines({ card, accent, old }: { card: FeedCard; accent: string; old: boolean }) {
  const theme = useTheme();
  return (
    <View style={[styles.body, card.look === 'one' && styles.middle, old && styles.old]}>
      {card.top !== undefined && (
        <Text style={[styles.top, { color: theme.muted, fontSize: card.small, lineHeight: lineOf(card.small) }]} numberOfLines={1} allowFontScaling={false}>
          <Text style={{ color: accent }}>●</Text> {card.top}
        </Text>
      )}
      <View style={styles.rows}>
        {card.rows.map((row, i) => (
          <Headline key={`${row.item.link ?? row.item.title}${i}`} card={card} row={row} />
        ))}
      </View>
    </View>
  );
}

function Headline({ card, row }: { card: FeedCard; row: FeedRow }) {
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
      onPress={() => link !== null && openLink(link)}
      hitSlop={{ top: ROW_GAP / 2, bottom: ROW_GAP / 2 }}
      accessibilityRole={link === null ? 'text' : 'link'}
      accessibilityLabel={[title, row.age].filter(Boolean).join(', ')}
      style={({ pressed }) => [card.ages === 'beside' && styles.beside, pressed && styles.pressed]}>
      <Text
        style={[styles.title, card.ages === 'beside' && styles.fill, card.look === 'one' && styles.strong, { color: theme.text, fontSize: card.font, lineHeight: lineOf(card.font) }]}
        numberOfLines={row.lines}
        allowFontScaling={false}>
        {title}
      </Text>
      {age}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  body: { flex: 1 },
  middle: { justifyContent: 'center' },
  old: { opacity: OLD_OPACITY },
  top: { marginBottom: TOP_GAP, fontWeight: '600' },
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
