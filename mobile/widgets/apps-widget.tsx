import { memo, useMemo, useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';

import { Shapes } from '@/components/picture';
import { useTheme } from '@/hooks/use-theme-preference';
import { appIconUri, appsCard, appsOf, letterOf, readApps, tileColor, type PcApp } from '@/lib/apps/apps';
import { demoAppShapes } from '@/lib/demo/demo-app-pictures';
import { WAITING_FOR_PC, useDeskClient, useWaitingFor } from '@/lib/desk-provider';
import { optionBoolean, optionIds } from '@/lib/protocol/widget-kinds';
import { useData } from '@/lib/use-data';
import { widgetTitle } from '@/lib/widget-logic';
import { ButtonGrid, useButtonAction } from '@/widgets/button-grid';
import { WidgetCard, cardInner } from '@/widgets/widget-card';
import { widgetAccent, type WidgetProps } from '@/widgets/widget-props';

/**
 * kind "apps": apps and web pages of the PC to open with a tap, chosen in the editor (config "apps", ids of the list
 * apps.list), each with its icon and its name; a dot marks one that runs, and a tap brings that one to the front. The PC
 * opens them only for a device allowed it in the panel; the card shows what it answers. Options:
 * lib/protocol/widget-kinds.ts; what fits: lib/apps/apps.ts.
 */
export const AppsWidget = memo(function AppsWidget({ widget, width, height }: WidgetProps) {
  const theme = useTheme();
  const client = useDeskClient();
  const waitingFor = useWaitingFor();
  const value = useData(widget.bind.value);
  const all = useMemo(() => readApps(value?.v), [value?.v]);
  const ids = optionIds(widget, 'apps');
  const apps = all ? appsOf(all, ids) : [];
  const action = useButtonAction('apps.open', 'Hold to open');

  const title = widgetTitle(widget.title);
  const accent = widgetAccent(widget, theme);
  const inner = cardInner(width, height, title !== undefined);

  const nothing =
    ids.length === 0
      ? inner.width < 120
        ? 'Choose an app'
        : 'Choose an app in the editor'
      : all
        ? 'Not on the list of the PC any more'
        : waitingFor === 'pc'
          ? WAITING_FOR_PC
          : 'Loading…';

  return (
    <WidgetCard title={title} accent={accent} width={width} height={height}>
      <ButtonGrid
        items={apps}
        card={appsCard(inner, apps.length, optionBoolean(widget, 'names') !== false)}
        inner={inner}
        nothing={nothing}
        old={waitingFor === 'pc' || value?.stale === true}
        hold={optionBoolean(widget, 'hold') === true}
        action={action}
        label={app => `${app.running ? `Show ${app.name}, it is running` : `Open ${app.name}`} on the PC`}
        picture={(app, size) => {
          const uri = client ? appIconUri(client.url, app.icon) : undefined;
          return (
            <>
              <AppIcon key={uri} app={app} uri={uri} size={size} />
              {app.running && <RunningDot size={size} color={accent} ring={theme.card} />}
            </>
          );
        }}
      />
    </WidgetCard>
  );
});

/** The app's own icon (the demo's are drawn); without one (a web page, or it does not load) the first letter of its name on a tile. */
function AppIcon({ app, uri, size }: { app: PcApp; uri: string | undefined; size: number }) {
  const theme = useTheme();
  const [failed, setFailed] = useState(false);
  const drawn = demoAppShapes(app.icon);
  if (drawn) return <Shapes shapes={drawn} size={size} />;
  if (uri !== undefined && !failed) {
    return <Image source={{ uri }} style={{ width: size, height: size }} resizeMode="contain" onError={() => setFailed(true)} accessibilityIgnoresInvertColors />;
  }
  const color = theme.palette[tileColor(app.id)];
  const radius = Math.round(size * 0.24);
  return (
    <View style={[styles.tile, { width: size, height: size, borderRadius: radius }]}>
      <View style={[StyleSheet.absoluteFill, { backgroundColor: color, opacity: 0.2, borderRadius: radius }]} />
      <Text style={[styles.letter, { color, fontSize: Math.round(size * 0.5), lineHeight: Math.round(size * 0.62) }]} allowFontScaling={false}>
        {letterOf(app.name)}
      </Text>
    </View>
  );
}

/** On the lower corner of the icon, with a ring of the card's color so it is seen on any icon. */
function RunningDot({ size, color, ring }: { size: number; color: string; ring: string }) {
  const dot = Math.max(9, Math.round(size * 0.22));
  return <View style={[styles.dot, { width: dot, height: dot, borderRadius: dot / 2, backgroundColor: color, borderColor: ring }]} />;
}

const styles = StyleSheet.create({
  tile: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  letter: { fontWeight: '700', textAlign: 'center' },
  dot: { position: 'absolute', right: -2, bottom: -2, borderWidth: 2 },
});
