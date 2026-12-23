import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Picture } from '@/components/picture';
import { useTheme } from '@/hooks/use-theme-preference';
import { CARD_GAP, buttonsWidth, lineOf, reminderCard } from '@/lib/timers/reminder-card';
import { doneReminder, reminderLook, reminderPlan, resetReminder, syncReminder, toggleReminder, type Reminder } from '@/lib/timers/reminder';
import { useTicker, useTimerEntry } from '@/lib/timers/use-timers';
import { DETAILS_FROM, DETAILS_HEIGHT, widgetDetails, widgetTitle } from '@/lib/widget-logic';
import { TimeButton, TimeFill } from '@/widgets/time-parts';
import { WidgetCard, cardInner } from '@/widgets/widget-card';
import { DetailsLine } from '@/widgets/widget-details';
import { widgetAccent, type WidgetProps } from '@/widgets/widget-props';

/** The extra data shows only when the rest keeps at least this much height above it. */
const REST_WITH_DETAILS = 86;

/**
 * kind "reminder": a picture, what to do, when the next one comes and how many are done today. Done works at any time,
 * also before it comes; pause stops the reminders and starts them again (holding the card does
 * too, where the button has no room), and reset starts the day again. They run without the widget on
 * screen: app/index.tsx puts them in the timer store, components/timer-alerts.tsx says them over every screen. Options:
 * lib/protocol/widget-kinds.ts; logic: lib/timers/reminder.ts.
 */
export const ReminderWidget = memo(function ReminderWidget({ widget, width, height }: WidgetProps) {
  const theme = useTheme();
  const [entry, update] = useTimerEntry(widget.id);
  const reminder = entry?.kind === 'reminder' ? entry : undefined;
  const plan = reminderPlan(widget);
  const status = reminder?.status;
  const due = status === 'due';
  const paused = status === 'paused';
  const running = reminder?.status === 'running' ? reminder : undefined;
  // By the second while it counts down; else by the minute, always: the count starts again at midnight.
  const now = useTicker(true, running ? 1000 : 60_000, running?.endsAt ?? (reminder?.status === 'waiting' ? reminder.nextAt : 0));
  const look = reminderLook(plan, reminder, now);

  const change = (to: (reminder: Reminder, now: number) => Reminder) =>
    update(current => {
      const at = Date.now();
      return to(syncReminder(current?.kind === 'reminder' ? current : undefined, plan, at), at);
    });
  const toggle = () => change(toggleReminder);
  const title = widgetTitle(widget.title);
  const accent = widgetAccent(widget, theme);
  const inner = cardInner(width, height, title !== undefined);
  const details = widgetDetails(widget);
  const showDetails = details.length > 0 && inner.width >= DETAILS_FROM && inner.height - DETAILS_HEIGHT >= REST_WITH_DETAILS;
  const card = reminderCard({ width: inner.width, height: inner.height - (showDetails ? DETAILS_HEIGHT : 0) }, plan.picture !== '');

  // Without a pause button of its own the main one starts paused reminders again.
  const goOn = paused && card.small === 0;
  const main = goOn ? toggle : () => change(doneReminder);
  const mainLabel = goOn ? 'Go on' : 'Done';

  const picture = card.picture > 0 && <Picture name={plan.picture} size={card.picture} resting={look.resting} part={look.part} />;
  const done = card.done > 0 && (
    <TimeButton
      main={due || running !== undefined}
      icon={goOn ? 'play.fill' : 'checkmark'}
      label={`${plan.name}: ${mainLabel}`}
      size={card.done}
      width={card.buttons === 'group' ? buttonsWidth(card) : card.done}
      color={accent}
      onPress={main}
      onLongPress={toggle}
    />
  );
  const pause = card.small > 0 && (
    <TimeButton
      icon={paused ? 'play.fill' : 'pause.fill'}
      label={`${plan.name}: ${paused ? 'go on' : 'pause'}`}
      size={card.small}
      color={accent}
      onPress={toggle}
    />
  );
  const reset = card.small > 0 && (
    <TimeButton
      icon="arrow.counterclockwise"
      label={`${plan.name}: start the day again`}
      size={card.small}
      color={accent}
      onPress={() => change(resetReminder)}
    />
  );
  const buttons =
    card.buttons === 'group' ? (
      <View style={styles.group}>
        {done}
        <View style={styles.row}>
          {pause}
          {reset}
        </View>
      </View>
    ) : (
      <View style={styles.row}>
        {card.reset === 'row' && reset}
        {pause}
        {done}
      </View>
    );
  const texts = (
    <View style={[{ width: card.texts }, card.place === 'tap' && styles.centered]}>
      {card.name > 0 && (
        <Text style={[styles.name, { color: theme.text, fontSize: card.name, lineHeight: lineOf(card.name) }]} numberOfLines={card.lines} allowFontScaling={false}>
          {plan.name}
        </Text>
      )}
      <Text
        style={[styles.detail, { color: due || running ? accent : theme.muted, fontSize: card.detail, lineHeight: lineOf(card.detail) }]}
        numberOfLines={1}
        allowFontScaling={false}>
        {look.text}
      </Text>
    </View>
  );

  return (
    <WidgetCard
      title={title}
      accent={accent}
      width={width}
      height={height}
      alert={due ? { color: accent, blink: true } : undefined}
      background={running && <TimeFill part={Math.min(1, Math.max(0, running.endsAt - now) / running.total)} color={accent} />}>
      <Pressable
        onPress={card.place === 'tap' ? main : undefined}
        onLongPress={toggle}
        accessibilityRole={card.place === 'tap' ? 'button' : undefined}
        accessibilityLabel={`${plan.name}, ${look.text}${card.place === 'tap' ? `, ${mainLabel}` : ''}; hold to ${paused ? 'go on' : 'pause'}`}
        style={[styles.body, card.place === 'side' && styles.side, card.place === 'tap' && styles.centered]}>
        {card.place === 'stack' ? (
          picture && (
            <View style={styles.top}>
              {picture}
              {buttons}
            </View>
          )
        ) : (
          picture
        )}
        {card.reset === 'texts' ? (
          <View style={styles.row}>
            {texts}
            {reset}
          </View>
        ) : (
          texts
        )}
        {card.place === 'side' && buttons}
        {card.place === 'stack' && !picture && <View style={styles.below}>{buttons}</View>}
      </Pressable>
      {showDetails && <DetailsLine widget={widget} keys={details} mainKey={undefined} width={inner.width} />}
    </WidgetCard>
  );
});

const styles = StyleSheet.create({
  body: { flex: 1, justifyContent: 'center' },
  side: { flexDirection: 'row', alignItems: 'center', gap: CARD_GAP },
  below: { marginTop: CARD_GAP },
  group: { gap: CARD_GAP },
  row: { flexDirection: 'row', alignItems: 'center', gap: CARD_GAP },
  centered: { alignItems: 'center' },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: CARD_GAP },
  name: { fontWeight: '700' },
  detail: { fontWeight: '600', fontVariant: ['tabular-nums'] },
});
