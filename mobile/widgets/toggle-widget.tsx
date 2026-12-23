import { memo, useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { interpolateColor, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { useTheme } from '@/hooks/use-theme-preference';
import { useData } from '@/lib/use-data';
import { PlaceholderWidget } from '@/widgets/placeholder-widget';
import { DETAILS_FROM, widgetDetails, widgetName, widgetTitle } from '@/lib/widget-logic';
import { WidgetCard, cardInner } from '@/widgets/widget-card';
import { DetailsLine } from '@/widgets/widget-details';
import { useOptimistic, useWidgetAction } from '@/widgets/widget-hooks';
import { optionString } from '@/lib/protocol/widget-kinds';
import { widgetAccent, type WidgetProps } from '@/widgets/widget-props';

/** After a tap the switch shows the new state this long, unless the PC confirms sooner. */
const HOLD_MS = 2000;
const SWITCH_WIDTH = 52;
const SWITCH_HEIGHT = 30;
const KNOB = 24;
/** Lower than this, the label and the switch share one line. */
const ONE_LINE_BELOW = 64;
/** Narrower than this on one line, only the switch is shown (it shows the state too). */
const LABEL_BESIDE_FROM = 130;

/**
 * kind "toggle": an on/off value the user flips by tapping the card, e.g. mute.
 * Without an action in bind.set the card only shows the state. Binds and options: lib/protocol/widget-kinds.ts.
 */
export const ToggleWidget = memo(function ToggleWidget(props: WidgetProps) {
  const key = props.widget.bind.value;
  if (!key) return <PlaceholderWidget {...props} note="bind.value is missing" />;
  return <Toggle {...props} valueKey={key} setId={props.widget.bind.set} />;
});

function Toggle({ widget, width, height, valueKey, setId }: WidgetProps & { valueKey: string; setId?: string }) {
  const theme = useTheme();
  const value = useData(valueKey);
  const { run, error } = useWidgetAction(setId);
  const accent = widgetAccent(widget, theme);

  const server = typeof value?.v === 'boolean' ? value.v : null;
  const { shown, pending, hold, release } = useOptimistic(server, HOLD_MS);
  const onLabel = optionString(widget, 'onLabel') ?? 'On';
  const offLabel = optionString(widget, 'offLabel') ?? 'Off';
  const label = shown === null ? '—' : shown ? onLabel : offLabel;
  const canPress = setId !== undefined && shown !== null;
  const title = widgetTitle(widget.title);
  const inner = cardInner(width, height, title !== undefined);
  const oneLine = inner.height < ONE_LINE_BELOW;
  const showLabel = !oneLine || inner.width >= LABEL_BESIDE_FROM;
  // The extra data left of the switch, when the card has two lines and is wide enough.
  const details = widgetDetails(widget);
  const showDetails = !oneLine && details.length > 0 && inner.width >= DETAILS_FROM;

  const flip = async () => {
    if (shown === null) return;
    const next = !shown;
    hold(next);
    if (!(await run(next))) release();
  };

  return (
    <Pressable
      onPress={canPress ? flip : undefined}
      disabled={!canPress}
      accessibilityRole="switch"
      accessibilityState={{ checked: shown ?? undefined, disabled: !canPress }}
      accessibilityLabel={widgetName(widget.title, valueKey)}
      style={({ pressed }) => ({ opacity: pressed ? 0.75 : 1 })}>
      <WidgetCard title={title} accent={accent} width={width} height={height}>
        <View style={[styles.body, oneLine && styles.oneLine]}>
          {oneLine ? (
            showLabel && (
              <Text style={[styles.label, styles.labelBeside, { color: theme.text }]} numberOfLines={1}>
                {label}
              </Text>
            )
          ) : (
            <View>
              <Text style={[styles.label, { color: theme.text }]} numberOfLines={2}>
                {label}
              </Text>
              {error && (
                <Text style={[styles.error, { color: theme.critical }]} numberOfLines={2}>
                  {error}
                </Text>
              )}
            </View>
          )}
          <View style={[styles.footer, showDetails && styles.footerWithDetails, oneLine && !showLabel && styles.centered]}>
            {showDetails && <DetailsLine widget={widget} keys={details} mainKey={valueKey} width={inner.width - SWITCH_WIDTH - 8} />}
            <View style={pending && styles.pending}>
              <Switch on={shown === true} color={accent} track={theme.track} />
            </View>
          </View>
        </View>
      </WidgetCard>
    </Pressable>
  );
}

function Switch({ on, color, track }: { on: boolean; color: string; track: string }) {
  const position = useSharedValue(on ? 1 : 0);
  useEffect(() => {
    position.value = withTiming(on ? 1 : 0, { duration: 180 });
  }, [on, position]);

  const trackStyle = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(position.value, [0, 1], [track, color]),
  }));
  const knobStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: position.value * (SWITCH_WIDTH - KNOB - 6) }],
  }));

  return (
    <Animated.View style={[styles.switch, trackStyle]}>
      <Animated.View style={[styles.knob, knobStyle]} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  body: { flex: 1, justifyContent: 'space-between' },
  oneLine: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  labelBeside: { flex: 1, fontSize: 16 },
  label: { fontSize: 24, fontWeight: '700', letterSpacing: -0.5 },
  centered: { flex: 1, alignItems: 'center' },
  error: { fontSize: 11, lineHeight: 15, marginTop: 4 },
  footer: { alignItems: 'flex-end' },
  footerWithDetails: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  pending: { opacity: 0.6 },
  switch: { width: SWITCH_WIDTH, height: SWITCH_HEIGHT, borderRadius: SWITCH_HEIGHT / 2, padding: 3 },
  knob: { width: KNOB, height: KNOB, borderRadius: KNOB / 2, backgroundColor: '#ffffff' },
});
