import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Hourglass } from '@/components/picture';
import { useTheme } from '@/hooks/use-theme-preference';
import { optionBoolean, optionNumbers } from '@/lib/protocol/widget-kinds';
import { BUTTON_GAP, READY_ASIDE, READY_GAP, READY_HEIGHT, readyTimes, timeCard, withPicture } from '@/lib/timers/time-card';
import {
  HOUR,
  MINUTE,
  SECOND,
  addMinute,
  countdownText,
  newCountdown,
  nextReady,
  partLeft,
  resetCountdown,
  setLength,
  shortLength,
  stepLength,
  timeLeft,
  toggleCountdown,
  type Countdown,
} from '@/lib/timers/timers';
import type { TimerEntry } from '@/lib/timers/entries';
import { useTicker, useTimerEntry } from '@/lib/timers/use-timers';
import { DETAILS_FROM, DETAILS_HEIGHT, widgetDetails, widgetTitle } from '@/lib/widget-logic';
import { PicturedTime, TimeButton, TimeFill, TimeText } from '@/widgets/time-parts';
import { WidgetCard, cardInner } from '@/widgets/widget-card';
import { DetailsLine } from '@/widgets/widget-details';
import { widgetAccent, type WidgetProps } from '@/widgets/widget-props';

/** The extra data shows only when the time keeps at least this much height above it. */
const TIME_WITH_DETAILS = 28;

/**
 * kind "timer": counts down from a ready time (set in the editor) or one changed with − and +, with the part left as a
 * tint over the card. When the time is up, components/timer-alerts.tsx rings and says so over every screen; the
 * widget only shows it. On the smallest card a tap starts and pauses, and holding resets; where the ready times have no
 * buttons of their own, a tap on the time takes the next one. Options: lib/protocol/widget-kinds.ts; logic: lib/timers/.
 */
export const TimerWidget = memo(function TimerWidget({ widget, width, height }: WidgetProps) {
  const theme = useTheme();
  const [entry, update] = useTimerEntry(widget.id);
  const ready = [...new Set(optionNumbers(widget, 'times').map(minutes => Math.round(minutes * 60) * SECOND))];
  const base = ready[0] ?? 5 * MINUTE;
  const timer = current(entry, base);
  const { status } = timer;
  const idle = status === 'idle';
  const now = useTicker(status === 'running', 1000, status === 'running' ? timer.endsAt : 0);

  const title = widgetTitle(widget.title);
  const accent = widgetAccent(widget, theme);
  const art = optionBoolean(widget, 'art') ?? true;
  const alert = { name: title ?? 'Timer', sound: optionBoolean(widget, 'ring') ?? true, art };
  const change = (to: (timer: Countdown) => Countdown) =>
    update(saved => {
      const next = to(current(saved, base));
      // As new: nothing to keep.
      return next.status === 'idle' && next.length === base ? null : next;
    });
  const toggle = () => change(t => toggleCountdown(t, Date.now(), alert));
  const reset = () => change(resetCountdown);
  const pick = (length: number) => change(t => setLength(t, length, base));
  const step = (direction: 1 | -1) => change(t => setLength(t, stepLength(t.length, direction), base));

  const inner = cardInner(width, height, title !== undefined);
  const details = widgetDetails(widget);
  const showDetails = details.length > 0 && inner.width >= DETAILS_FROM && inner.height - DETAILS_HEIGHT >= TIME_WITH_DETAILS;
  const room = { width: inner.width, height: inner.height - (showDetails ? DETAILS_HEIGHT : 0) };
  const left = timeLeft(timer, now);
  const longest = Math.max(left, timer.length);
  const widest = longest >= 10 * HOUR ? '00:00:00' : longest >= HOUR ? '0:00:00' : '00:00';
  // Room for the ready times is kept while it runs, so nothing jumps at the start.
  const readyPlace = readyTimes(room, ready.length, widest, 3);
  const beside = readyPlace.place === 'beside';
  const plain = timeCard(readyPlace.room, widest, 3);
  const { card, picture } = art ? withPicture(readyPlace.room, plain, widest) : { card: plain, picture: 0 };

  const digits = (
    <PicturedTime
      above={card.place === 'none'}
      picture={picture > 0 && <Hourglass size={picture} part={partLeft(timer, now)} running={status === 'running'} />}>
      <TimeText text={countdownText(left)} size={card.size} color={status === 'paused' ? theme.muted : accent} />
    </PicturedTime>
  );
  const mainIcon = status === 'running' ? 'pause.fill' : status === 'done' ? 'stop.fill' : 'play.fill';
  const mainLabel = status === 'running' ? 'Pause' : status === 'done' ? 'Stop' : 'Start';

  return (
    <WidgetCard
      title={title}
      accent={accent}
      width={width}
      height={height}
      alert={status === 'done' ? { color: accent, blink: true } : undefined}
      background={status === 'running' || status === 'paused' ? <TimeFill part={partLeft(timer, now)} color={accent} /> : undefined}>
      {card.place === 'none' ? (
        <Pressable
          onPress={toggle}
          onLongPress={reset}
          accessibilityRole="button"
          accessibilityLabel={`${alert.name} ${countdownText(left)}, ${mainLabel}; hold to reset`}
          style={styles.body}>
          {digits}
        </Pressable>
      ) : (
        <View style={[styles.body, beside && styles.bodyBeside]}>
          <View style={[styles.main, card.place === 'right' && styles.row, beside && styles.mainBeside]}>
            <Pressable
              onPress={() => pick(nextReady(ready, timer.length))}
              disabled={!idle || readyPlace.place !== 'none' || ready.length < 2}
              hitSlop={4}
              accessibilityRole="button"
              accessibilityLabel={`${countdownText(left)}${idle && ready.length > 1 ? ', next ready time' : ''}`}>
              {digits}
            </Pressable>
            <View style={styles.buttons}>
              {card.buttons > 1 &&
                (idle ? (
                  <TimeButton repeat icon="minus" label="Shorter" size={card.button} color={accent} onPress={() => step(-1)} />
                ) : (
                  <TimeButton icon="arrow.counterclockwise" label="Reset" size={card.button} color={accent} onPress={reset} />
                ))}
              <TimeButton main icon={mainIcon} label={mainLabel} size={card.button} color={accent} onPress={toggle} onLongPress={reset} />
              {card.buttons > 1 &&
                (idle ? (
                  <TimeButton repeat key="longer" icon="plus" label="Longer" size={card.button} color={accent} onPress={() => step(1)} />
                ) : (
                  <TimeButton
                    key="minute"
                    icon="plus"
                    label="One more minute"
                    size={card.button}
                    color={accent}
                    onPress={() => change(t => addMinute(t, Date.now()))}
                  />
                ))}
            </View>
          </View>
          {readyPlace.place !== 'none' && (
            // One more than they need: a width rounded down would put the last one in a new line.
            <View style={beside ? [styles.readyBeside, { width: readyPlace.width + 1 }] : styles.ready}>
              {/* Beside a running time they stay, dimmed: an empty side would look broken. */}
              {(idle || beside) &&
                ready.map(length => (
                  <Pressable
                    key={length}
                    onPress={() => pick(length)}
                    disabled={!idle}
                    accessibilityRole="button"
                    accessibilityState={{ selected: length === timer.length, disabled: !idle }}
                    style={({ pressed }) => [
                      styles.chip,
                      beside ? { width: readyPlace.button, height: READY_HEIGHT } : styles.chipUnder,
                      { backgroundColor: theme.track, borderColor: length === timer.length ? accent : theme.track },
                      pressed && styles.pressed,
                      !idle && styles.dimmed,
                    ]}>
                    <Text style={[styles.chipText, { color: theme.text }]} numberOfLines={1} allowFontScaling={false}>
                      {shortLength(length)}
                    </Text>
                  </Pressable>
                ))}
            </View>
          )}
        </View>
      )}
      {showDetails && <DetailsLine widget={widget} keys={details} mainKey={undefined} width={inner.width} />}
    </WidgetCard>
  );
});

/** The widget's timer: the saved one, or a new one with the first ready time, also when that was changed in the editor. */
function current(entry: TimerEntry | undefined, base: number): Countdown {
  if (entry?.kind !== 'timer' || (entry.status === 'idle' && entry.base !== base)) return newCountdown(base);
  return entry;
}

const styles = StyleSheet.create({
  body: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: BUTTON_GAP },
  bodyBeside: { flexDirection: 'row', gap: READY_ASIDE },
  main: { alignItems: 'center', justifyContent: 'center', gap: BUTTON_GAP },
  mainBeside: { flex: 1 },
  row: { flexDirection: 'row' },
  buttons: { flexDirection: 'row', gap: BUTTON_GAP },
  ready: { alignSelf: 'stretch', height: READY_HEIGHT, flexDirection: 'row', justifyContent: 'center', gap: READY_GAP },
  readyBeside: { flexDirection: 'row', flexWrap: 'wrap', gap: READY_GAP },
  chipUnder: { flex: 1, maxWidth: 72 },
  chip: { alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderRadius: 8 },
  chipText: { fontSize: 13, fontWeight: '600' },
  pressed: { opacity: 0.6 },
  dimmed: { opacity: 0.4 },
});
