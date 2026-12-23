import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Tomato } from '@/components/tomato';
import type { ThemeTokens } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme-preference';
import { optionBoolean, optionNumber } from '@/lib/protocol/widget-kinds';
import {
  PHASE_NAMES,
  dismissPomodoro,
  pomodoroLeft,
  pomodoroMessage,
  pomodoroPlan,
  roundsDone,
  skipPhase,
  togglePomodoro,
  type Phase,
  type Pomodoro,
} from '@/lib/timers/pomodoro';
import { BUTTON_GAP, cornerSize, timeCard } from '@/lib/timers/time-card';
import { HOUR, countdownText } from '@/lib/timers/timers';
import { useTicker, useTimerEntry } from '@/lib/timers/use-timers';
import { DETAILS_FROM, DETAILS_HEIGHT, widgetDetails, widgetTitle } from '@/lib/widget-logic';
import { TimeButton, TimeFill, TimeText } from '@/widgets/time-parts';
import { WidgetCard, cardInner } from '@/widgets/widget-card';
import { DetailsLine } from '@/widgets/widget-details';
import { widgetAccent, type WidgetProps } from '@/widgets/widget-props';

/** The line with the phase and the round. */
const PHASE_HEIGHT = 16;
/** The phase line shows only on a card at least this tall inside. */
const PHASE_FROM = 44;
const DOT = 8;
const DOT_GAP = 4;
/** The width of the longest phase name, kept beside the dots. */
const NAME_WIDTH = 66;
/** The tomato before the phase on a card one row high, where the corner has no room; not on the narrowest. */
const INLINE_TOMATO = 14;
const INLINE_FROM = 90;
/** Where the corner tomato would get smaller than this, the dots turn into "2/4". */
const MIN_TOMATO = 18;
/** The extra data shows only when the time keeps at least this much height above it. */
const TIME_WITH_DETAILS = 28;

/**
 * kind "pomodoro": rounds of focus and breaks, in the widget's color and in a second one for the breaks, so the phase
 * is seen from across the room, and a tomato that rests in the breaks. The end of a phase is said over every screen by components/timer-alerts.tsx. On the
 * smallest card a tap starts and pauses; holding (there, or the main button) ends the set. Options:
 * lib/protocol/widget-kinds.ts; logic: lib/timers/pomodoro.ts.
 */
export const PomodoroWidget = memo(function PomodoroWidget({ widget, width, height }: WidgetProps) {
  const theme = useTheme();
  const [entry, update] = useTimerEntry(widget.id);
  const saved = entry?.kind === 'pomodoro' ? entry : undefined;
  const title = widgetTitle(widget.title);
  const art = optionBoolean(widget, 'art') ?? true;
  const options = pomodoroPlan(
    {
      focus: optionNumber(widget, 'focus') ?? 25,
      break: optionNumber(widget, 'break') ?? 5,
      long: optionNumber(widget, 'long') ?? 15,
    },
    optionNumber(widget, 'rounds') ?? 4,
    { auto: optionBoolean(widget, 'auto') ?? false, name: title ?? 'Pomodoro', sound: optionBoolean(widget, 'ring') ?? true, art },
  );
  const atStart = !saved || (saved.status === 'waiting' && saved.phase === 'focus' && saved.round === 1);
  // A set keeps the lengths it began with; the next one takes the options.
  const plan = atStart ? options : saved.plan;
  const phase = saved?.phase ?? 'focus';
  const status = saved?.status;
  const running = saved?.status === 'running';
  const now = useTicker(running, 1000, running ? saved.endsAt : 0);
  const left = saved && !atStart ? pomodoroLeft(saved, now) : plan[phase];

  const change = (to: (current: Pomodoro | undefined) => Pomodoro | null) =>
    update(current => to(current?.kind === 'pomodoro' ? current : undefined));
  const toggle = () => change(current => togglePomodoro(current, Date.now(), options));
  const skip = () => change(current => current ? skipPhase(current, Date.now()) : null);
  const reset = () => update(() => null);
  const quiet = () => change(current => current ? dismissPomodoro(current) : null);

  const accent = widgetAccent(widget, theme);
  const color = phase === 'focus' ? accent : breakColor(accent, theme);
  const inner = cardInner(width, height, title !== undefined);
  const details = widgetDetails(widget);
  const showDetails = details.length > 0 && inner.width >= DETAILS_FROM && inner.height - DETAILS_HEIGHT >= TIME_WITH_DETAILS;
  const room = { width: inner.width, height: inner.height - (showDetails ? DETAILS_HEIGHT : 0) };
  const showPhase = room.height >= PHASE_FROM;
  const widest = Math.max(plan.focus, plan.break, plan.long) >= HOUR ? '0:00:00' : '00:00';
  const card = timeCard({ width: room.width, height: room.height - (showPhase ? PHASE_HEIGHT : 0) }, widest, 3);
  const under = card.place === 'under';
  const dotsWidth = plan.rounds * (DOT + DOT_GAP);
  const dots = under && room.width >= NAME_WIDTH + dotsWidth + (art ? MIN_TOMATO + BUTTON_GAP : 0);
  const resting = phase !== 'focus';
  const tomato = art && under && showPhase ? cornerSize(room, card, widest, PHASE_HEIGHT, NAME_WIDTH + (dots ? dotsWidth : 0)) : 0;

  const digits = <TimeText text={countdownText(left)} size={card.size} color={status === 'paused' ? theme.muted : color} />;
  const line = showPhase && (
    <View style={[styles.line, !art && styles.middle]}>
      {art && !under && room.width >= INLINE_FROM && <Tomato size={INLINE_TOMATO} resting={resting} />}
      <PhaseLine phase={phase} round={atStart ? 1 : saved.round} done={atStart ? 0 : roundsDone(saved)} rounds={plan.rounds} dots={dots} color={accent} />
    </View>
  );
  const mainLabel = running ? 'Pause' : 'Start';
  const calling = saved?.status === 'waiting' && pomodoroMessage(saved) !== undefined;

  return (
    <WidgetCard
      title={title}
      accent={accent}
      width={width}
      height={height}
      alert={calling ? { color, blink: true } : undefined}
      background={status === 'running' || status === 'paused' ? <TimeFill part={Math.min(1, left / plan[phase])} color={color} /> : undefined}>
      {card.place === 'none' ? (
        <Pressable
          onPress={toggle}
          onLongPress={reset}
          accessibilityRole="button"
          accessibilityLabel={`${options.name}, ${PHASE_NAMES[phase]} ${countdownText(left)}, ${mainLabel}; hold to end the set`}
          style={styles.body}>
          {digits}
          {line}
        </Pressable>
      ) : (
        <View style={styles.card}>
          {under && line}
          <View style={[styles.main, !under && styles.row]}>
            <View style={styles.time}>
              {/* On its own page no message comes over it: a tap on the time is its Later. */}
              <Pressable
                onPress={quiet}
                disabled={!calling}
                hitSlop={4}
                accessibilityRole={calling ? 'button' : undefined}
                accessibilityLabel={`${countdownText(left)}${calling ? ', start later' : ''}`}>
                {digits}
              </Pressable>
              {!under && line}
            </View>
            <View style={styles.buttons}>
              {card.buttons > 1 && (
                <TimeButton icon="arrow.counterclockwise" label="End the set" size={card.button} color={color} disabled={!saved} onPress={reset} />
              )}
              <TimeButton
                main
                icon={running ? 'pause.fill' : 'play.fill'}
                label={mainLabel}
                size={card.button}
                color={color}
                onPress={toggle}
                onLongPress={reset}
              />
              {card.buttons > 2 && (
                <TimeButton
                  icon="forward.end.fill"
                  label={`Skip ${PHASE_NAMES[phase].toLowerCase()}`}
                  size={card.button}
                  color={color}
                  disabled={atStart}
                  onPress={skip}
                />
              )}
            </View>
          </View>
          {tomato > 0 && (
            <View pointerEvents="none" style={styles.corner}>
              <Tomato size={tomato} resting={resting} />
            </View>
          )}
        </View>
      )}
      {showDetails && <DetailsLine widget={widget} keys={details} mainKey={undefined} width={inner.width} />}
    </WidgetCard>
  );
});

/** Breaks in green, or in the palette's violet when the widget is green itself. */
function breakColor(accent: string, theme: ThemeTokens): string {
  return accent === theme.palette.jade ? theme.palette.violet : theme.palette.jade;
}

/** "Focus" and the rounds: a dot each (done: full, now: a ring), or "2/4" where the dots have no room. */
function PhaseLine({
  phase,
  round,
  done,
  rounds,
  dots,
  color,
}: {
  phase: Phase;
  round: number;
  done: number;
  rounds: number;
  dots: boolean;
  color: string;
}) {
  const theme = useTheme();
  const name = PHASE_NAMES[phase];
  return (
    <View style={styles.phase} accessible accessibilityLabel={`${name}, round ${round} of ${rounds}`}>
      <Text style={[styles.phaseText, { color: theme.muted }]} numberOfLines={1} allowFontScaling={false}>
        {dots || phase === 'long' ? name : `${name} ${round}/${rounds}`}
      </Text>
      {dots &&
        Array.from({ length: rounds }, (_, i) => (
          <View
            key={i}
            style={[
              styles.dot,
              {
                backgroundColor: i < done ? color : theme.track,
                borderColor: i < done || (phase === 'focus' && i === round - 1) ? color : theme.track,
              },
            ]}
          />
        ))}
    </View>
  );
}

const styles = StyleSheet.create({
  body: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  card: { flex: 1 },
  main: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: BUTTON_GAP },
  line: { flexDirection: 'row', alignItems: 'center', gap: DOT_GAP },
  // Without the tomato in the other corner.
  middle: { justifyContent: 'center' },
  corner: { position: 'absolute', top: 0, right: 0 },
  row: { flexDirection: 'row' },
  time: { alignItems: 'center' },
  buttons: { flexDirection: 'row', gap: BUTTON_GAP },
  phase: { height: PHASE_HEIGHT, flexDirection: 'row', alignItems: 'center', gap: DOT_GAP },
  phaseText: { fontSize: 11, lineHeight: PHASE_HEIGHT, fontWeight: '600' },
  dot: { width: DOT, height: DOT, borderRadius: DOT / 2, borderWidth: 1.5 },
});
