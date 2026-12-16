import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useTheme } from '@/hooks/use-theme-preference';
import { useWidgetShape } from '@/hooks/use-widget-style';
import { useCatalogAction, useCatalogKey } from '@/lib/catalog';
import { useData } from '@/lib/use-data';
import {
  BUTTONS_GAP,
  DETAILS_FROM,
  DETAILS_HEIGHT,
  buttonsLayout,
  formatNumber,
  stepValue,
  throttle,
  widgetDetails,
  widgetName,
  widgetTitle,
} from '@/lib/widget-logic';
import { PlaceholderWidget } from '@/widgets/placeholder-widget';
import { WidgetCard, cardInner } from '@/widgets/widget-card';
import { DetailsLine } from '@/widgets/widget-details';
import { useOptimistic, useStatusLook, useWidgetAction } from '@/widgets/widget-hooks';
import { optionNumber, optionString } from '@/lib/protocol/widget-kinds';
import { widgetAccent, type WidgetProps } from '@/widgets/widget-props';

/** How often a value goes to the PC while a button is held: as the slider's. */
const SEND_EVERY_MS = 100;
/** After letting go, the number stays where the taps left it this long, unless the PC confirms sooner. */
const HOLD_MS = 1500;
/** Holding a button repeats it after this long, then every REPEAT_EVERY_MS. */
const REPEAT_AFTER_MS = 400;
const REPEAT_EVERY_MS = 100;
/** The height of an action's error under the number. */
const ERROR_HEIGHT = 14;

/**
 * kind "buttons": a number changed with − and +, e.g. the volume; a tap moves it by the step, holding keeps going.
 * Binds and options: lib/protocol/widget-kinds.ts.
 */
export const ButtonsWidget = memo(function ButtonsWidget(props: WidgetProps) {
  const { value, set } = props.widget.bind;
  if (!value || !set) return <PlaceholderWidget {...props} note="needs bind.value and bind.set" />;
  return <Buttons {...props} valueKey={value} setId={set} />;
});

function Buttons({ widget, width, height, valueKey, setId }: WidgetProps & { valueKey: string; setId: string }) {
  const theme = useTheme();
  const shape = useWidgetShape();
  const value = useData(valueKey);
  const keyInfo = useCatalogKey(valueKey);
  const actionInfo = useCatalogAction(setId);
  const { run, error } = useWidgetAction(setId);

  // The action's range (the volume 0–100); not set per widget.
  const min = actionInfo?.value?.min ?? 0;
  const max = actionInfo?.value?.max ?? 100;
  const step = optionNumber(widget, 'step') ?? 1;
  const unit = optionString(widget, 'unit') ?? keyInfo?.unit ?? '';
  const accent = widgetAccent(widget, theme);
  const color = useStatusLook(value, widget, accent).color;

  const server = typeof value?.v === 'number' ? value.v : null;
  const { shown, hold } = useOptimistic(server, HOLD_MS);
  // While a button is down, the taps decide; values from the PC wait (no jumping back and forth).
  const [pressing, setPressing] = useState<number | null>(null);
  const current = pressing ?? shown;
  // The timers read the newest value from here; moved: whether the taps changed it since the button went down.
  const latest = useRef(current);
  useLayoutEffect(() => {
    latest.current = current;
  });
  const moved = useRef(false);

  const lastSent = useRef<number | null>(null);
  const send = useMemo(
    () =>
      throttle<number>(v => {
        if (v === lastSent.current) return;
        lastSent.current = v;
        void run(v);
      }, SEND_EVERY_MS),
    [run],
  );
  const timers = useRef<{ after?: ReturnType<typeof setTimeout>; every?: ReturnType<typeof setInterval> }>({});
  const stopRepeat = () => {
    clearTimeout(timers.current.after);
    clearInterval(timers.current.every);
    timers.current = {};
  };
  // A new sender (the action changed) or the card going: what is waiting still goes to the PC.
  useEffect(() => () => send.flush(), [send]);
  useEffect(() => () => stopRepeat(), []);

  const move = (direction: 1 | -1) => {
    if (latest.current === null) return;
    const next = stepValue(latest.current, direction, step, min, max);
    if (next === latest.current) return;
    latest.current = next;
    moved.current = true;
    setPressing(next);
    send(next);
  };
  const press = (direction: 1 | -1) => {
    stopRepeat();
    lastSent.current = null;
    move(direction);
    timers.current.after = setTimeout(() => {
      timers.current.every = setInterval(() => move(direction), REPEAT_EVERY_MS);
    }, REPEAT_AFTER_MS);
  };
  const release = () => {
    stopRepeat();
    send.flush();
    if (moved.current && latest.current !== null) hold(latest.current);
    moved.current = false;
    setPressing(null);
  };

  const title = widgetTitle(widget.title);
  const inner = cardInner(width, height, title !== undefined);
  const reading = current === null ? '—' : formatNumber(current, keyInfo?.precision ?? 0);
  // The extra data under the buttons, when the card is wide and tall enough.
  const details = widgetDetails(widget);
  const showDetails = details.length > 0 && inner.width >= DETAILS_FROM && inner.height >= 32 + DETAILS_HEIGHT + 6;
  const rowHeight = inner.height - (showDetails ? DETAILS_HEIGHT + 6 : 0);
  const layout = buttonsLayout(inner.width, rowHeight, reading + (current === null ? '' : unit));
  const button = layout.button;
  // An action's error goes under the number, which makes room for it.
  const numberSize = error ? Math.max(10, Math.min(layout.numberSize, rowHeight - ERROR_HEIGHT - 2)) : layout.numberSize;
  const unitSize = Math.min(16, Math.max(9, Math.round(numberSize * 0.45)));
  const canPress = current !== null;

  return (
    <WidgetCard title={title} accent={accent} width={width} height={height}>
      <View
        style={styles.body}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={widgetName(widget.title, valueKey)}
        accessibilityValue={current === null ? undefined : { text: `${formatNumber(current, keyInfo?.precision ?? 0)}${unit}` }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={event => {
          lastSent.current = null;
          move(event.nativeEvent.actionName === 'increment' ? 1 : -1);
          release();
        }}>
        <View style={styles.row}>
          <StepButton
            sign={-1}
            size={button}
            color={color}
            track={theme.track}
            disabled={!canPress}
            dimmed={!canPress || current <= min}
            onPressIn={() => press(-1)}
            onPressOut={release}
          />
          <View style={styles.middle}>
            <View style={styles.reading}>
              <Text
                style={[styles.number, { color: theme.text, fontWeight: shape.numberWeight, fontSize: numberSize }]}
                numberOfLines={1}>
                {reading}
              </Text>
              {current !== null && unit !== '' && (
                <Text style={[styles.unit, { color: theme.muted, fontSize: unitSize }]} numberOfLines={1}>
                  {unit}
                </Text>
              )}
            </View>
            {error && (
              <Text style={[styles.error, { color: theme.critical }]} numberOfLines={1}>
                {error}
              </Text>
            )}
          </View>
          <StepButton
            sign={1}
            size={button}
            color={color}
            track={theme.track}
            disabled={!canPress}
            dimmed={!canPress || current >= max}
            onPressIn={() => press(1)}
            onPressOut={release}
          />
        </View>
        {showDetails && <DetailsLine keys={details} mainKey={valueKey} width={inner.width} />}
      </View>
    </WidgetCard>
  );
}

interface StepButtonProps {
  sign: 1 | -1;
  size: number;
  color: string;
  track: string;
  /** No value yet: nothing to change. */
  disabled: boolean;
  /** At its end of the range: still pressable (a tap does nothing), so letting go of a held button always counts. */
  dimmed: boolean;
  onPressIn: () => void;
  onPressOut: () => void;
}

/**
 * A − or + button: a rounded square in the track color, the sign in the accent; dimmed at the end of the range. Its
 * handlers are always given, so letting go of a button that reached the end still ends the hold; it keeps the touch
 * against the page swipe, as the slider does.
 */
function StepButton({ sign, size, color, track, disabled, dimmed, onPressIn, onPressOut }: StepButtonProps) {
  const bar = Math.round(size * 0.4);
  const thickness = Math.max(2, Math.round(size / 14));
  return (
    <Pressable
      onPressIn={onPressIn}
      onPressOut={onPressOut}
      disabled={disabled}
      cancelable={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      hitSlop={6}
      style={({ pressed }) => [
        styles.button,
        { width: size, height: size, borderRadius: size / 4, backgroundColor: track, opacity: dimmed ? 0.35 : pressed ? 0.7 : 1 },
      ]}>
      <View style={{ width: bar, height: thickness, borderRadius: thickness / 2, backgroundColor: color }} />
      {sign === 1 && (
        <View style={[styles.vertical, { width: thickness, height: bar, borderRadius: thickness / 2, backgroundColor: color }]} />
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  body: { flex: 1, justifyContent: 'space-between' },
  row: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: BUTTONS_GAP },
  middle: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  reading: { flexDirection: 'row', alignItems: 'baseline', gap: 2, maxWidth: '100%' },
  number: { flexShrink: 1, fontWeight: '700', fontVariant: ['tabular-nums'], letterSpacing: -1 },
  unit: { flexShrink: 0, fontWeight: '600' },
  error: { fontSize: 10, lineHeight: ERROR_HEIGHT, textAlign: 'center' },
  button: { alignItems: 'center', justifyContent: 'center' },
  vertical: { position: 'absolute' },
});
