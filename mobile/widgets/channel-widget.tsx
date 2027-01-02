import { memo, useMemo } from 'react';
import { Pressable, StyleSheet, Text, View, type AccessibilityActionEvent } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';

import { TWITCH_ICON_MIN, TwitchIcon } from '@/components/twitch-icon';
import { YOUTUBE_ICON_MIN, YouTubeIcon } from '@/components/youtube-icon';
import { useTheme } from '@/hooks/use-theme-preference';
import { useWidgetShape } from '@/hooks/use-widget-style';
import { channelCard } from '@/lib/channels/channel-card';
import { channelKeysOf, channelSaid, followersText, followersWord, readChannel, serviceName, statTexts, type ChannelReport } from '@/lib/channels/channel';
import { WAITING_FOR_PC, useWaitingFor } from '@/lib/desk-provider';
import { openLink } from '@/lib/open-link';
import { optionBoolean } from '@/lib/protocol/widget-kinds';
import { PART_GAP, SIDE_GAP, TEXT_GAP, lineOf, rateLineOf, type Room } from '@/lib/rates/rate-card';
import { useData } from '@/lib/use-data';
import { widgetTitle } from '@/lib/widget-logic';
import { useRotation } from '@/widgets/use-rotation';
import { WidgetCard, cardInner } from '@/widgets/widget-card';
import { widgetAccent, type WidgetProps } from '@/widgets/widget-props';

/** Numbers that are not the newest any more, as on other cards. */
const OLD_OPACITY = 0.45;
const FADE_MS = 250;
/** Around the icon of the service: as much as the triangle of YouTube's is high. */
const ICON_GAP = 5;

/** The service's own icon beside a text of this size; null for one without. */
function serviceIcon(service: string, text: number) {
  if (service === 'youtube') return <YouTubeIcon height={Math.max(YOUTUBE_ICON_MIN, text)} />;
  // Narrower than YouTube's, so a little higher.
  if (service === 'twitch') return <TwitchIcon height={Math.max(TWITCH_ICON_MIN, text + 2)} />;
  return null;
}

/** For a screen reader, which takes the card as one thing: the link in it. */
const linkActions = (report: ChannelReport | null) =>
  report?.link
    ? {
        accessibilityActions: [{ name: 'open', label: `Open on ${serviceName(report.service)}` }],
        onAccessibilityAction: ({ nativeEvent }: AccessibilityActionEvent) => nativeEvent.actionName === 'open' && report.link && openLink(report.link),
      }
    : undefined;

function useChannel(key: string | undefined) {
  const value = useData(key);
  const report = useMemo(() => readChannel(value?.v), [value?.v]);
  return { report, stale: value?.stale === true };
}

/**
 * kind "channel": how many subscribe to a YouTube channel, and its views and videos where the card has room; kind
 * "twitch": how many follow a Twitch channel. value is one report of the server (channel.<id>.stats, twitch.<id>.stats). When the service does not answer, the last numbers stay, faded,
 * until the server drops them. A tap on the icon of the service opens the channel there. With several channels (bind channel2 to channel5) a tap on the card shows the next one,
 * and it can change by itself; all are watched, so the next is there at once. Options: lib/protocol/widget-kinds.ts; texts: lib/channels/channel.ts; sizes:
 * lib/channels/channel-card.ts.
 */
export const ChannelWidget = memo(function ChannelWidget({ widget, width, height }: WidgetProps) {
  const theme = useTheme();
  const keys = useMemo(() => channelKeysOf(widget.bind), [widget.bind]);
  // As many as there are slots, always: hooks can't be called in a loop of any length.
  const channels = [useChannel(keys[0]), useChannel(keys[1]), useChannel(keys[2]), useChannel(keys[3]), useChannel(keys[4])];
  const several = keys.length > 1;
  const { index, showNext } = useRotation(widget, keys, keys.map((_, i) => channels[i].report !== null));
  const key: string | undefined = keys[index];
  const { report, stale } = channels[index];
  const waitingFor = useWaitingFor();
  const accent = widgetAccent(widget, theme);
  const title = widgetTitle(widget.title);
  const inner = cardInner(width, height, title !== undefined);

  const nothing = !key
    ? inner.width < 120
      ? 'Choose a channel'
      : 'Choose a channel in the editor'
    : waitingFor === 'pc'
      ? WAITING_FOR_PC
      : stale
        ? 'No numbers now'
        : 'Loading…';

  const stats = report ? statTexts(report, { views: optionBoolean(widget, 'views') !== false, videos: optionBoolean(widget, 'videos') !== false }) : [];
  const shown = report ? (
    <Channel report={report} stats={stats} room={inner} color={accent} old={stale} index={index} channels={Math.max(1, keys.length)} />
  ) : (
    <View style={styles.nothing}>
      <Text style={[styles.center, { color: theme.muted, fontSize: 11, lineHeight: lineOf(11) }]} numberOfLines={2} allowFontScaling={false}>
        {nothing}
      </Text>
    </View>
  );

  return (
    <WidgetCard title={title} accent={accent} width={width} height={height}>
      {several ? (
        // Also without numbers, so a channel that has none does not keep the others away.
        <Pressable
          onPress={showNext}
          // The whole card but the link to the service.
          hitSlop={14}
          accessibilityRole="button"
          accessibilityLabel={`${report ? channelSaid(report, stats) : nothing}, channel ${index + 1} of ${keys.length}. Show the next one`}
          {...linkActions(report)}
          style={({ pressed }) => [styles.fill, pressed && styles.pressed]}>
          <Animated.View key={key} entering={FadeIn.duration(FADE_MS)} style={styles.fill}>
            {shown}
          </Animated.View>
        </Pressable>
      ) : (
        shown
      )}
    </WidgetCard>
  );
});

function Channel({
  report,
  stats,
  room,
  color,
  old,
  index,
  channels,
}: {
  report: ChannelReport;
  stats: string[];
  room: Room;
  color: string;
  old: boolean;
  /** Which of the widget's channels it is, and how many there are. */
  index: number;
  channels: number;
}) {
  const theme = useTheme();
  const { numberWeight } = useWidgetShape();
  const service = serviceName(report.service);
  const followers = followersText(report);
  const card = channelCard(room, { name: report.name, service, icon: serviceIcon(report.service, 0) !== null, channels, followers, word: followersWord(report), stats });

  const line = { color: theme.muted, fontSize: card.text, lineHeight: lineOf(card.text) };
  const faded = old && styles.old;
  const link = report.link;
  const serviceLine = (
    <View style={[styles.service, { height: lineOf(card.text) }]}>
      <Pressable
        disabled={link === null}
        onPress={() => link !== null && openLink(link)}
        hitSlop={8}
        accessibilityRole="link"
        accessibilityLabel={`${report.name} on ${service}`}
        style={({ pressed }) => [styles.service, pressed && styles.pressed]}>
        {/* Never faded: it is the service's, to be shown as it is. */}
        {serviceIcon(report.service, card.text) ?? <Text style={[line, { color }]} allowFontScaling={false}>●</Text>}
        {card.service.named && (
          <Text style={[styles.strong, line, faded]} numberOfLines={1} allowFontScaling={false}>
            {service}
          </Text>
        )}
      </Pressable>
      {card.service.dots > 0 && (
        <Text style={[line, faded]} numberOfLines={1} allowFontScaling={false}>
          {Array.from({ length: card.service.dots }, (_, i) => (
            <Text key={i} style={{ color: i === index ? color : theme.track }}>
              ●
            </Text>
          ))}
        </Text>
      )}
    </View>
  );
  const more = card.more.lines.map(text => (
    <Text key={text} style={[styles.number, line, card.more.at === 'beside' && styles.right, faded]} numberOfLines={1} allowFontScaling={false}>
      {text}
    </Text>
  ));

  return (
    <View style={styles.body} accessible accessibilityLabel={channelSaid(report, stats)} {...linkActions(report)}>
      {card.pair && (
        <View style={styles.row}>
          <Text style={[styles.name, line, faded]} numberOfLines={1} allowFontScaling={false}>
            {report.name}
          </Text>
          {card.change === 'beside' && serviceLine}
        </View>
      )}
      <View style={[styles.row, styles.middle]}>
        <Text
          style={[styles.number, { color: theme.text, fontWeight: numberWeight, fontSize: card.rate, lineHeight: rateLineOf(card.rate) }, faded]}
          numberOfLines={1}
          allowFontScaling={false}>
          {followers}
        </Text>
        {card.more.at === 'beside' && more.length > 0 && <View style={styles.beside}>{more}</View>}
      </View>
      {card.note !== undefined && (
        <Text style={[line, faded]} numberOfLines={1} allowFontScaling={false}>
          {card.note}
        </Text>
      )}
      {card.change === 'under' && serviceLine}
      {card.more.at === 'under' && <View style={styles.under}>{more}</View>}
    </View>
  );
}

const styles = StyleSheet.create({
  body: { flex: 1, justifyContent: 'center' },
  fill: { flex: 1 },
  pressed: { opacity: 0.6 },
  old: { opacity: OLD_OPACITY },
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: TEXT_GAP },
  middle: { alignItems: 'center' },
  name: { flexShrink: 1, fontWeight: '600' },
  number: { fontVariant: ['tabular-nums'] },
  strong: { fontWeight: '600' },
  service: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: ICON_GAP },
  beside: { marginLeft: SIDE_GAP - TEXT_GAP },
  right: { textAlign: 'right' },
  under: { marginTop: PART_GAP },
  nothing: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  center: { textAlign: 'center' },
});
