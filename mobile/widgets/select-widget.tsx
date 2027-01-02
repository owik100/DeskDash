import { memo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useCoveredBottom } from '@/hooks/use-covered-bottom';
import { useTheme } from '@/hooks/use-theme-preference';
import { useData } from '@/lib/use-data';
import { DETAILS_FROM, DETAILS_HEIGHT, toOption, toOptions, widgetDetails, widgetName, widgetTitle, type Option } from '@/lib/widget-logic';
import { PlaceholderWidget } from '@/widgets/placeholder-widget';
import { WidgetCard, cardInner } from '@/widgets/widget-card';
import { DetailsLine } from '@/widgets/widget-details';
import { useOptimistic, useWidgetAction } from '@/widgets/widget-hooks';
import { widgetAccent, type WidgetProps } from '@/widgets/widget-props';
import { optionIds } from '@/lib/protocol/widget-kinds';

/** After a choice the card shows it this long, unless the PC confirms sooner (switching audio can take a moment). */
const HOLD_MS = 3000;
const LINE = 22;
const HINT = 18;

/**
 * kind "select": one choice from a list, e.g. the audio output. Tapping the card opens the list.
 * The list: [{ id, name }] or plain strings; the current one: { id, name } or an id; the action takes { value: id }.
 * Binds and options: lib/protocol/widget-kinds.ts.
 */
export const SelectWidget = memo(function SelectWidget(props: WidgetProps) {
  const { options, value, set } = props.widget.bind;
  if (!options || !value || !set) return <PlaceholderWidget {...props} note="needs bind.options, bind.value and bind.set" />;
  return <Select {...props} optionsKey={options} valueKey={value} setId={set} />;
});

function Select({
  widget,
  width,
  height,
  optionsKey,
  valueKey,
  setId,
}: WidgetProps & { optionsKey: string; valueKey: string; setId: string }) {
  const theme = useTheme();
  // Without the items unticked in the editor (config.hide).
  const hidden = optionIds(widget, 'hide');
  const options = toOptions(useData(optionsKey)?.v).filter(o => !hidden.includes(o.id));
  const value = useData(valueKey);
  const { run, error } = useWidgetAction(setId);
  const [open, setOpen] = useState(false);
  const accent = widgetAccent(widget, theme);

  const currentOption = value?.v === undefined ? null : toOption(value.v);
  const { shown, pending, hold, release } = useOptimistic(currentOption?.id ?? null, HOLD_MS);
  const label = options.find(o => o.id === shown)?.label ?? currentOption?.label ?? '—';
  const canOpen = options.length > 0;
  // The extra data at the bottom when the card is wide enough and one line of the name still fits; then as many lines
  // of the name as fit, and the hint under it only when there is room for it too.
  const title = widgetTitle(widget.title);
  const name = widgetName(widget.title, valueKey);
  const inner = cardInner(width, height, title !== undefined);
  const details = widgetDetails(widget);
  const showDetails = details.length > 0 && inner.width >= DETAILS_FROM && inner.height >= LINE + DETAILS_HEIGHT;
  const room = inner.height - (showDetails ? DETAILS_HEIGHT : 0);
  const showHint = room >= LINE + HINT;
  const lines = Math.max(1, Math.min(3, Math.floor((room - (showHint ? HINT : 0)) / LINE)));

  const choose = async (option: Option) => {
    setOpen(false);
    if (option.id === shown) return;
    hold(option.id);
    if (!(await run(option.id))) release();
  };

  return (
    <>
      <Pressable
        onPress={canOpen ? () => setOpen(true) : undefined}
        disabled={!canOpen}
        accessibilityRole="button"
        accessibilityLabel={`${name}: ${label}`}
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
                    {canOpen ? `${options.length} to choose from  ›` : 'Nothing to choose'}
                  </Text>
                ))}
              {showDetails && <DetailsLine widget={widget} keys={details} mainKey={valueKey} width={inner.width} />}
            </View>
          </View>
        </WidgetCard>
      </Pressable>
      {open && (
        <OptionSheet
          title={name}
          options={options}
          selected={shown}
          accent={accent}
          onChoose={choose}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

/** The list of choices, as a sheet from the bottom of the screen (the media widget's app list and the dashboards too). */
export function OptionSheet({
  title,
  options,
  selected,
  accent,
  locked,
  onChoose,
  onClose,
}: {
  title: string;
  /** detail: a second, smaller line. */
  options: (Option & { detail?: string })[];
  selected: string | null;
  accent: string;
  /** Why nothing can be chosen now: said above the list, which is then only to look at. */
  locked?: string;
  onChoose: (option: Option) => void;
  onClose: () => void;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const covered = useCoveredBottom();

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close" />
      <View
        style={[
          styles.sheet,
          { backgroundColor: theme.card, borderColor: theme.line, paddingBottom: insets.bottom + covered.beyond + 12 },
        ]}>
        <Text style={[styles.sheetTitle, { color: theme.muted }]}>{title.toUpperCase()}</Text>
        {locked !== undefined && <Text style={[styles.locked, { color: theme.text }]}>{locked}</Text>}
        <ScrollView style={styles.list}>
          {options.map(option => {
            const isSelected = option.id === selected;
            return (
              <Pressable
                key={option.id}
                onPress={() => onChoose(option)}
                disabled={locked !== undefined}
                accessibilityRole="button"
                accessibilityState={{ selected: isSelected, disabled: locked !== undefined }}
                style={({ pressed }) => [
                  styles.row,
                  { borderColor: theme.line },
                  (pressed || isSelected) && { backgroundColor: theme.track },
                  locked !== undefined && !isSelected && styles.off,
                ]}>
                <View style={styles.rowText}>
                  <Text style={[styles.rowLabel, { color: theme.text }]} numberOfLines={2}>
                    {option.label}
                  </Text>
                  {option.detail !== undefined && <Text style={[styles.hint, { color: theme.muted }]}>{option.detail}</Text>}
                </View>
                {isSelected && <Text style={[styles.check, { color: accent }]}>✓</Text>}
              </Pressable>
            );
          })}
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  body: { flex: 1, justifyContent: 'space-between' },
  current: { fontSize: 17, fontWeight: '700', lineHeight: LINE },
  pending: { opacity: 0.6 },
  hint: { fontSize: 12 },
  backdrop: { flex: 1, backgroundColor: 'rgba(0, 0, 0, 0.45)' },
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    maxHeight: '70%',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderWidth: StyleSheet.hairlineWidth * 2,
    paddingTop: 18,
    paddingHorizontal: 12,
  },
  sheetTitle: { fontSize: 11, fontWeight: '600', letterSpacing: 1.2, marginBottom: 10, marginLeft: 8 },
  list: { flexGrow: 0 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 14,
    paddingHorizontal: 12,
    borderRadius: 12,
  },
  rowText: { flex: 1, gap: 2 },
  rowLabel: { fontSize: 16 },
  off: { opacity: 0.45 },
  locked: { fontSize: 14, lineHeight: 20, marginHorizontal: 8, marginBottom: 12 },
  check: { fontSize: 18, fontWeight: '700' },
});
