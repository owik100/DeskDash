import { memo, useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { useTheme } from '@/hooks/use-theme-preference';
import { useWidgetShape } from '@/hooks/use-widget-style';
import { channelCard } from '@/lib/channels/channel-card';
import { channelSaid, followersText, followersWord, readChannel, serviceName, statTexts, type ChannelReport } from '@/lib/channels/channel';
import { WAITING_FOR_PC, useWaitingFor } from '@/lib/desk-provider';
import { optionBoolean } from '@/lib/protocol/widget-kinds';
import { PART_GAP, SIDE_GAP, TEXT_GAP, lineOf, rateLineOf, type Room } from '@/lib/rates/rate-card';
import { useData } from '@/lib/use-data';
import { widgetTitle } from '@/lib/widget-logic';
import { WidgetCard, cardInner } from '@/widgets/widget-card';
import { widgetAccent, type WidgetProps } from '@/widgets/widget-props';

/** Numbers that are not the newest any more, as on other cards. */
const OLD_OPACITY = 0.45;

/**
 * kind "channel": how many follow a channel (on YouTube for now), and its views and videos where the card has room. The
 * value is one report of the server (channel.<id>.stats). When the service does not answer, the last numbers stay, faded,
 * until the server drops them. Options: lib/protocol/widget-kinds.ts; texts: lib/channels/channel.ts; sizes:
 * lib/channels/channel-card.ts.
 */
export const ChannelWidget = memo(function ChannelWidget({ widget, width, height }: WidgetProps) {
  const theme = useTheme();
  const key = widget.bind.value;
  const value = useData(key);
  const report = useMemo(() => readChannel(value?.v), [value?.v]);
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
      : value?.stale
        ? 'No numbers now'
        : 'Loading…';

  return (
    <WidgetCard title={title} accent={accent} width={width} height={height}>
      {report ? (
        <Channel
          report={report}
          stats={statTexts(report, { views: optionBoolean(widget, 'views') !== false, videos: optionBoolean(widget, 'videos') !== false })}
          room={inner}
          color={accent}
          old={value?.stale === true}
        />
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

function Channel({ report, stats, room, color, old }: { report: ChannelReport; stats: string[]; room: Room; color: string; old: boolean }) {
  const theme = useTheme();
  const { numberWeight } = useWidgetShape();
  const service = serviceName(report.service);
  const followers = followersText(report);
  const card = channelCard(room, { name: report.name, service: `● ${service}`, followers, word: followersWord(report), stats });

  const line = { color: theme.muted, fontSize: card.text, lineHeight: lineOf(card.text) };
  const serviceLine = (
    <Text style={[styles.strong, line]} numberOfLines={1} allowFontScaling={false}>
      <Text style={{ color }}>●</Text> {service}
    </Text>
  );
  const more = card.more.lines.map(text => (
    <Text key={text} style={[styles.number, line, card.more.at === 'beside' && styles.right]} numberOfLines={1} allowFontScaling={false}>
      {text}
    </Text>
  ));

  return (
    <View style={[styles.body, old && styles.old]} accessible accessibilityLabel={channelSaid(report, stats)}>
      {card.pair && (
        <View style={styles.row}>
          <Text style={[styles.name, line]} numberOfLines={1} allowFontScaling={false}>
            {report.name}
          </Text>
          {card.change === 'beside' && serviceLine}
        </View>
      )}
      <View style={[styles.row, styles.middle]}>
        <Text
          style={[styles.number, { color: theme.text, fontWeight: numberWeight, fontSize: card.rate, lineHeight: rateLineOf(card.rate) }]}
          numberOfLines={1}
          allowFontScaling={false}>
          {followers}
        </Text>
        {card.more.at === 'beside' && more.length > 0 && <View style={styles.beside}>{more}</View>}
      </View>
      {card.note !== undefined && (
        <Text style={line} numberOfLines={1} allowFontScaling={false}>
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
  old: { opacity: OLD_OPACITY },
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: TEXT_GAP },
  middle: { alignItems: 'center' },
  name: { flexShrink: 1, fontWeight: '600' },
  number: { fontVariant: ['tabular-nums'] },
  strong: { fontWeight: '600' },
  beside: { marginLeft: SIDE_GAP - TEXT_GAP },
  right: { textAlign: 'right' },
  under: { marginTop: PART_GAP },
  nothing: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  center: { textAlign: 'center' },
});
