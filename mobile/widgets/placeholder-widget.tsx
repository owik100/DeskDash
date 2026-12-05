import { memo } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { useTheme } from '@/hooks/use-theme-preference';
import { WidgetCard } from '@/widgets/widget-card';
import { widgetName } from '@/lib/widget-logic';
import { widgetAccent, type WidgetProps } from '@/widgets/widget-props';

/** Stands in for a widget kind the app does not know (yet), or one it cannot show. */
export const PlaceholderWidget = memo(function PlaceholderWidget({
  widget,
  width,
  height,
  note,
}: WidgetProps & { note?: string }) {
  const theme = useTheme();

  return (
    <WidgetCard title={widgetName(widget.title, widget.id)} accent={widgetAccent(widget, theme)} width={width} height={height}>
      <View style={styles.body}>
        <Text style={[styles.kind, { color: theme.text }]}>{widget.kind}</Text>
        <Text style={[styles.note, { color: theme.muted }]} numberOfLines={3}>
          {note ?? 'This widget kind is not in the app yet.'}
        </Text>
      </View>
    </WidgetCard>
  );
});

const styles = StyleSheet.create({
  body: { flex: 1, justifyContent: 'center', gap: 4 },
  kind: { fontSize: 16, fontWeight: '600' },
  note: { fontSize: 12, lineHeight: 16 },
});
