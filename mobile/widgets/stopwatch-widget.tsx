import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { StopwatchPicture } from '@/components/picture';
import { useTheme } from '@/hooks/use-theme-preference';
import { optionBoolean } from '@/lib/protocol/widget-kinds';
import { BUTTON_GAP, timeCard, timeCardWithRow, withPicture, type TimeCard } from '@/lib/timers/time-card';
import {
  HOUR,
  lapStopwatch,
  lastLaps,
  newStopwatch,
  stopwatchText,
  stopwatchTime,
  toggleStopwatch,
  type Stopwatch,
} from '@/lib/timers/timers';
import { useTicker, useTimerEntry } from '@/lib/timers/use-timers';
import { DETAILS_FROM, DETAILS_HEIGHT, widgetDetails, widgetTitle } from '@/lib/widget-logic';
import { PicturedTime, TimeButton, TimeText } from '@/widgets/time-parts';
import { WidgetCard, cardInner } from '@/widgets/widget-card';
import { DetailsLine } from '@/widgets/widget-details';
import { widgetAccent, type WidgetProps } from '@/widgets/widget-props';

const LAP_HEIGHT = 18;
/** On a card this wide the laps go beside the time, in a column of their own. */
const LAPS_BESIDE_FROM = 280;
const LAPS_WIDTH = 120;
const LAPS_GAP = 16;
/** The extra data shows only when the time keeps at least this much height above it. */
const TIME_WITH_DETAILS = 28;

/**
 * kind "stopwatch": counts up with start, pause, reset and laps, as many controls as the card has room for; on the
 * smallest a tap starts and pauses, and holding resets. It goes on on other pages and with the app closed
 * (lib/timers/). Options: lib/protocol/widget-kinds.ts.
 */
export const StopwatchWidget = memo(function StopwatchWidget({ widget, width, height }: WidgetProps) {
  const theme = useTheme();
  const [entry, update] = useTimerEntry(widget.id);
  const watch = entry?.kind === 'stopwatch' ? entry : newStopwatch;
  const running = watch.startedAt !== null;
  const tenths = optionBoolean(widget, 'tenths') ?? true;
  const now = useTicker(running, tenths && watch.elapsed < HOUR ? 100 : 1000, (watch.startedAt ?? 0) - watch.elapsed);

  const time = stopwatchTime(watch, now);
  const zero = time === 0 && !running;
  const title = widgetTitle(widget.title);
  const accent = widgetAccent(widget, theme);
  const inner = cardInner(width, height, title !== undefined);
  const details = widgetDetails(widget);
  const showDetails = details.length > 0 && inner.width >= DETAILS_FROM && inner.height - DETAILS_HEIGHT >= TIME_WITH_DETAILS;
  const room = { width: inner.width, height: inner.height - (showDetails ? DETAILS_HEIGHT : 0) };

  const widest = time >= 10 * HOUR ? '00:00:00' : time >= HOUR ? '0:00:00' : tenths ? '00:00.0' : '00:00';
  const wantLaps = optionBoolean(widget, 'laps') ?? true;
  const beside = wantLaps && room.width >= LAPS_BESIDE_FROM && room.height >= 2 * LAP_HEIGHT;
  const main = { width: room.width - (beside ? LAPS_WIDTH + LAPS_GAP : 0), height: room.height };
  const art = optionBoolean(widget, 'art') ?? true;
  const pictured = (plain: TimeCard) => (art ? withPicture(main, plain, widest) : { card: plain, picture: 0 });
  const withLap = pictured(beside ? timeCard(main, widest, 3) : timeCardWithRow(main, widest, 3, LAP_HEIGHT));
  const lapRows = !wantLaps ? 0 : Math.floor((beside ? room.height : withLap.card.free) / LAP_HEIGHT);
  // The lap button only where a lap can be seen.
  const { card, picture } = lapRows > 0 ? withLap : pictured(timeCard(main, widest, 2));

  const change = (to: (watch: Stopwatch) => Stopwatch) =>
    update(current => to(current?.kind === 'stopwatch' ? current : newStopwatch));
  const toggle = () => change(current => toggleStopwatch(current, Date.now()));
  const reset = () => update(() => null);

  const digits = (
    <PicturedTime
      above={card.place === 'none'}
      picture={picture > 0 && <StopwatchPicture size={picture} ms={time} />}>
      <TimeText text={stopwatchText(time, tenths)} size={card.size} color={running || zero ? accent : theme.muted} />
    </PicturedTime>
  );
  const laps = lapRows > 0 && watch.laps.length > 0 && (
    <View style={beside ? { width: LAPS_WIDTH } : styles.under}>
      {lastLaps(watch, lapRows).map(lap => (
        <View key={lap.number} style={styles.lap}>
          <Text style={[styles.lapText, { color: theme.muted }]} allowFontScaling={false}>
            {lap.number}
          </Text>
          <Text style={[styles.lapText, { color: theme.text }]} allowFontScaling={false}>
            {stopwatchText(lap.time, tenths)}
          </Text>
        </View>
      ))}
    </View>
  );

  return (
    <WidgetCard title={title} accent={accent} width={width} height={height}>
      {card.place === 'none' ? (
        <Pressable
          onPress={toggle}
          onLongPress={reset}
          accessibilityRole="button"
          accessibilityLabel={`Stopwatch ${stopwatchText(time, false)}, ${running ? 'pause' : 'start'}; hold to reset`}
          style={styles.body}>
          {digits}
        </Pressable>
      ) : (
        <View style={[styles.body, beside && styles.sides]}>
          <View style={[styles.main, { width: main.width }, card.place === 'right' && styles.row]}>
            {digits}
            <View style={styles.buttons}>
              {card.buttons > 1 && (
                <TimeButton icon="arrow.counterclockwise" label="Reset" size={card.button} color={accent} disabled={zero} onPress={reset} />
              )}
              <TimeButton
                main
                icon={running ? 'pause.fill' : 'play.fill'}
                label={running ? 'Pause' : 'Start'}
                size={card.button}
                color={accent}
                onPress={toggle}
                onLongPress={reset}
              />
              {card.buttons > 2 && (
                <TimeButton
                  icon="flag.fill"
                  label="Lap"
                  size={card.button}
                  color={accent}
                  disabled={!running}
                  onPress={() => change(current => lapStopwatch(current, Date.now()))}
                />
              )}
            </View>
          </View>
          {laps}
        </View>
      )}
      {showDetails && <DetailsLine widget={widget} keys={details} mainKey={undefined} width={inner.width} />}
    </WidgetCard>
  );
});

const styles = StyleSheet.create({
  body: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  sides: { flexDirection: 'row', gap: LAPS_GAP },
  main: { alignItems: 'center', justifyContent: 'center', gap: BUTTON_GAP },
  row: { flexDirection: 'row' },
  buttons: { flexDirection: 'row', gap: BUTTON_GAP },
  under: { alignSelf: 'stretch' },
  lap: { height: LAP_HEIGHT, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  lapText: { fontSize: 13, fontWeight: '600', fontVariant: ['tabular-nums'] },
});
