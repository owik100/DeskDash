import { memo, useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { useTheme } from '@/hooks/use-theme-preference';
import { appsCard, appsOf } from '@/lib/apps/apps';
import { WAITING_FOR_PC, useWaitingFor } from '@/lib/desk-provider';
import { optionBoolean, optionIds } from '@/lib/protocol/widget-kinds';
import { shortcutIconPath } from '@/lib/shortcuts/icons';
import { keyLabel, keysText, readChord } from '@/lib/shortcuts/keys';
import { readShortcuts, type PcShortcut } from '@/lib/shortcuts/shortcuts';
import { useData } from '@/lib/use-data';
import { widgetTitle } from '@/lib/widget-logic';
import { ButtonGrid, useButtonAction } from '@/widgets/button-grid';
import { WidgetCard, cardInner } from '@/widgets/widget-card';
import { widgetAccent, type WidgetProps } from '@/widgets/widget-props';

/**
 * kind "shortcuts": keyboard shortcuts pressed on the PC with a tap, chosen in the editor (config "shortcuts", ids of the
 * list shortcuts.list); the window in front there gets them. The PC presses them only for a device allowed it in the
 * panel; the card shows what it answers. Options: lib/protocol/widget-kinds.ts; what fits: lib/apps/apps.ts.
 */
export const ShortcutsWidget = memo(function ShortcutsWidget({ widget, width, height }: WidgetProps) {
  const theme = useTheme();
  const waitingFor = useWaitingFor();
  const value = useData(widget.bind.value);
  const all = useMemo(() => readShortcuts(value?.v), [value?.v]);
  const ids = optionIds(widget, 'shortcuts');
  const shortcuts = all ? appsOf(all, ids) : [];
  const action = useButtonAction('shortcuts.press', 'Hold to press');

  const title = widgetTitle(widget.title);
  const accent = widgetAccent(widget, theme);
  const inner = cardInner(width, height, title !== undefined);

  const nothing =
    ids.length === 0
      ? inner.width < 120
        ? 'Choose a shortcut'
        : 'Choose a shortcut in the editor'
      : all
        ? 'Not on the list of the PC any more'
        : waitingFor === 'pc'
          ? WAITING_FOR_PC
          : 'Loading…';

  return (
    <WidgetCard title={title} accent={accent} width={width} height={height}>
      <ButtonGrid
        items={shortcuts}
        card={appsCard(inner, shortcuts.length, optionBoolean(widget, 'names') !== false)}
        inner={inner}
        nothing={nothing}
        old={waitingFor === 'pc' || value?.stale === true}
        hold={optionBoolean(widget, 'hold') === true}
        action={action}
        // Undo, undo, undo.
        again
        label={shortcut => `${shortcut.name}: press ${keysText(shortcut.keys)} on the PC`}
        detail={shortcut => keysText(shortcut.keys)}
        picture={(shortcut, size) => <ShortcutIcon shortcut={shortcut} size={size} color={accent} />}
      />
    </WidgetCard>
  );
});

/** The picture of the shortcut on a tile in the widget's color; without one the key itself: "M", "F5", "Esc". */
function ShortcutIcon({ shortcut, size, color }: { shortcut: PcShortcut; size: number; color: string }) {
  const path = shortcutIconPath(shortcut.icon);
  const key = keyLabel(readChord(shortcut.keys).key);
  const radius = Math.round(size * 0.24);
  const drawn = Math.round(size * 0.6);
  const font = Math.round(size * (key.length === 1 ? 0.5 : key.length <= 3 ? 0.36 : 0.24));
  return (
    <View style={[styles.tile, { width: size, height: size, borderRadius: radius }]}>
      <View style={[StyleSheet.absoluteFill, { backgroundColor: color, opacity: 0.2, borderRadius: radius }]} />
      {path ? (
        <Svg width={drawn} height={drawn} viewBox="0 0 24 24" accessible={false}>
          <Path d={path} fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
        </Svg>
      ) : (
        <Text style={[styles.key, { color, fontSize: font, lineHeight: Math.round(font * 1.25) }]} numberOfLines={1} allowFontScaling={false}>
          {key}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  tile: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  key: { fontWeight: '700', textAlign: 'center' },
});
