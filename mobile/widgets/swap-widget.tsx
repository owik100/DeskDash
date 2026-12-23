import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useTheme } from '@/hooks/use-theme-preference';
import { optionIds } from '@/lib/protocol/widget-kinds';
import { useData } from '@/lib/use-data';
import { DETAILS_FROM, DETAILS_HEIGHT, toOption, toOptions, widgetDetails, widgetName, widgetTitle } from '@/lib/widget-logic';
import { PlaceholderWidget } from '@/widgets/placeholder-widget';
import { WidgetCard, cardInner } from '@/widgets/widget-card';
import { DetailsLine } from '@/widgets/widget-details';
import { useOptimistic, useWidgetAction } from '@/widgets/widget-hooks';
import { widgetAccent, type WidgetProps } from '@/widgets/widget-props';

/** After a tap the card shows the other one this long, unless the PC confirms sooner (switching audio takes a moment). */
const HOLD_MS = 3000;
const LINE = 22;
const HINT = 18;

/**
 * kind "swap": two items of a list, e.g. speakers and headphones; a tap on the card switches to the other one.
 * The two: config.pair (ids, ticked in the editor). The list: [{ id, name }]; the current one: { id, name } or an id;
 * the action takes { value: id }. Binds and options: lib/protocol/widget-kinds.ts.
 */
export const SwapWidget = memo(function SwapWidget(props: WidgetProps) {
  const { options, value, set } = props.widget.bind;
  const pair = optionIds(props.widget, 'pair');
  if (!options || !value || !set) return <PlaceholderWidget {...props} note="needs bind.options, bind.value and bind.set" />;
  if (pair.length !== 2) return <PlaceholderWidget {...props} note="tick the two to swap in the editor" />;
  return <Swap {...props} optionsKey={options} valueKey={value} setId={set} pair={[pair[0], pair[1]]} />;
});

function Swap({
  widget,
  width,
  height,
  optionsKey,
  valueKey,
  setId,
  pair,
}: WidgetProps & { optionsKey: string; valueKey: string; setId: string; pair: [string, string] }) {
  const theme = useTheme();
  const options = toOptions(useData(optionsKey)?.v);
  const value = useData(valueKey);
  const { run, error } = useWidgetAction(setId);
  const accent = widgetAccent(widget, theme);

  const currentOption = value?.v === undefined ? null : toOption(value.v);
  const { shown, pending, hold, release } = useOptimistic(currentOption?.id ?? null, HOLD_MS);
  const labelOf = (id: string) =>
    options.find(o => o.id === id)?.label ?? (id === currentOption?.id ? currentOption.label : 'Not connected');
  const label = shown === null ? '—' : labelOf(shown);
  // The other one of the two; the first when the current one is neither.
  const next = shown === pair[0] ? pair[1] : pair[0];
  const canPress = shown !== null;

  // The extra data at the bottom when the card is wide enough and one line of the name still fits; then as many lines
  // of the name as fit, and what a tap switches to under it when there is room.
  const title = widgetTitle(widget.title);
  const name = widgetName(widget.title, valueKey);
  const inner = cardInner(width, height, title !== undefined);
  const details = widgetDetails(widget);
  const showDetails = details.length > 0 && inner.width >= DETAILS_FROM && inner.height >= LINE + DETAILS_HEIGHT;
  const room = inner.height - (showDetails ? DETAILS_HEIGHT : 0);
  const showHint = room >= LINE + HINT;
  const lines = Math.max(1, Math.min(3, Math.floor((room - (showHint ? HINT : 0)) / LINE)));

  const swap = async () => {
    hold(next);
    if (!(await run(next))) release();
  };

  return (
    <Pressable
      onPress={canPress ? swap : undefined}
      disabled={!canPress}
      accessibilityRole="button"
      accessibilityLabel={`${name}: ${label}`}
      accessibilityHint={`Switches to ${labelOf(next)}`}
      style={({ pressed }) => ({ opacity: pressed ? 0.75 : 1 })}>
      <WidgetCard title={title} accent={accent} width={width} height={height}>
        <View style={styles.body}>
          <Text style={[styles.current, { color: theme.text }, pending && styles.pending]} numberOfLines={lines}>
            {label}
          </Text>
          <View>
            {showHint &&
              (error ? (
                <Text style={[styles.hint, { color: theme.critical }]} numberOfLines={2}>
                  {error}
                </Text>
              ) : (
                <Text style={[styles.hint, { color: theme.muted }]} numberOfLines={1}>
                  ⇄ <Text style={{ color: accent }}>{labelOf(next)}</Text>
                </Text>
              ))}
            {showDetails && <DetailsLine widget={widget} keys={details} mainKey={valueKey} width={inner.width} />}
          </View>
        </View>
      </WidgetCard>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  body: { flex: 1, justifyContent: 'space-between' },
  current: { fontSize: 17, fontWeight: '700', lineHeight: LINE },
  pending: { opacity: 0.6 },
  hint: { fontSize: 12 },
});
