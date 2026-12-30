import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';

import { Shapes } from '@/components/picture';
import { useTheme } from '@/hooks/use-theme-preference';
import { APP_GAP, BESIDE_GAP, NAME_GAP, appIconUri, appsCard, appsOf, letterOf, readApps, rowsOf, tileColor, type AppsCard, type PcApp } from '@/lib/apps/apps';
import { demoAppShapes } from '@/lib/demo/demo-app-pictures';
import { WAITING_FOR_PC, useDeskClient, useWaitingFor } from '@/lib/desk-provider';
import { optionBoolean, optionIds } from '@/lib/protocol/widget-kinds';
import { lineOf } from '@/lib/rates/rate-card';
import { useAction } from '@/lib/use-action';
import { useData } from '@/lib/use-data';
import { widgetTitle } from '@/lib/widget-logic';
import { WidgetCard, cardInner } from '@/widgets/widget-card';
import { widgetAccent, type WidgetProps } from '@/widgets/widget-props';

/** The apps while the PC does not answer, and under a message. */
const OLD_OPACITY = 0.45;
const UNDER_MESSAGE_OPACITY = 0.12;
/** How long the card says that an app has to be held, or why one did not open. */
const HINT_MS = 1500;
const FAILED_MS = 5000;
const HOLD_MS = 500;
const MESSAGE_FONT = 11;

interface Message {
  text: string;
  failed: boolean;
}

/** Opens an app on the PC (the server's apps.open): which one is being opened, and what to say when it does not. */
function useOpenApp() {
  const action = useAction('apps.open');
  const [opening, setOpening] = useState<string | null>(null);
  const [message, setMessage] = useState<Message | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  // The last tap: an answer to an earlier one says nothing any more.
  const last = useRef(0);
  useEffect(
    () => () => {
      last.current = -1;
      clearTimeout(timer.current);
    },
    [],
  );

  const say = useCallback((next: Message, ms: number) => {
    clearTimeout(timer.current);
    setMessage(next);
    timer.current = setTimeout(() => setMessage(null), ms);
  }, []);

  const open = useCallback(
    async (id: string) => {
      const tap = ++last.current;
      clearTimeout(timer.current);
      setMessage(null);
      setOpening(id);
      const result = await action(id);
      if (tap !== last.current) return;
      setOpening(null);
      if (!result.ok) say({ text: result.error ?? 'Failed', failed: true }, FAILED_MS);
    },
    [action, say],
  );
  const hint = useCallback(() => say({ text: 'Hold to open', failed: false }, HINT_MS), [say]);
  return { opening, message, open, hint };
}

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
  const hold = optionBoolean(widget, 'hold') === true;
  const { opening, message, open, hint } = useOpenApp();

  const title = widgetTitle(widget.title);
  const accent = widgetAccent(widget, theme);
  const inner = cardInner(width, height, title !== undefined);
  const card = appsCard(inner, apps.length, optionBoolean(widget, 'names') !== false);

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
      {apps.length > 0 ? (
        <View style={[styles.grid, (waitingFor === 'pc' || value?.stale === true) && styles.old, message && styles.under]}>
          {rowsOf(apps, card).map(row => (
            <View key={row[0].id} style={styles.row}>
              {row.map(app => (
                <AppButton
                  key={app.id}
                  app={app}
                  card={card}
                  uri={client ? appIconUri(client.url, app.icon) : undefined}
                  accent={accent}
                  hold={hold}
                  opening={opening === app.id}
                  onOpen={open}
                  onTooShort={hint}
                />
              ))}
            </View>
          ))}
        </View>
      ) : (
        <View style={styles.grid}>
          <Text style={[styles.message, { color: theme.muted }]} numberOfLines={linesIn(inner.height)} allowFontScaling={false}>
            {nothing}
          </Text>
        </View>
      )}
      {message && (
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.grid, { padding: inner.padding, paddingTop: inner.padding + inner.header }]}>
          <Text
            accessibilityLiveRegion="polite"
            style={[styles.message, { color: message.failed ? theme.critical : theme.text }]}
            numberOfLines={linesIn(inner.height)}
            allowFontScaling={false}>
            {message.text}
          </Text>
        </View>
      )}
    </WidgetCard>
  );
});

const linesIn = (height: number) => Math.max(1, Math.floor(height / lineOf(MESSAGE_FONT)));

function AppButton({
  app,
  card,
  uri,
  accent,
  hold,
  opening,
  onOpen,
  onTooShort,
}: {
  app: PcApp;
  card: AppsCard;
  uri: string | undefined;
  accent: string;
  /** It opens only when held; a tap says so. */
  hold: boolean;
  opening: boolean;
  onOpen: (id: string) => Promise<void>;
  onTooShort: () => void;
}) {
  const theme = useTheme();
  const start = () => {
    // Not again while the PC is at it: a second tap would start a second one.
    if (!opening) void onOpen(app.id);
  };
  const beside = card.name === 'beside';
  return (
    <Pressable
      onPress={hold ? onTooShort : start}
      onLongPress={hold ? start : undefined}
      delayLongPress={HOLD_MS}
      hitSlop={APP_GAP / 2}
      accessibilityRole="button"
      accessibilityLabel={`${app.running ? `Show ${app.name}, it is running` : `Open ${app.name}`} on the PC${hold ? '; hold' : ''}`}
      accessibilityState={{ busy: opening }}
      // Screen readers have no holding: their double tap opens it.
      accessibilityActions={hold ? [{ name: 'activate' }] : undefined}
      onAccessibilityAction={hold ? start : undefined}
      style={({ pressed }) => [styles.cell, beside && styles.beside, { width: card.cellWidth, height: card.cellHeight }, (pressed || opening) && styles.pressed]}>
      <View style={{ width: card.icon, height: card.icon }}>
        <AppIcon key={uri} app={app} uri={uri} size={card.icon} />
        {app.running && <RunningDot size={card.icon} color={accent} ring={theme.card} />}
      </View>
      {card.name !== 'none' && (
        <Text
          style={[
            styles.name,
            { color: theme.text, fontSize: card.font, lineHeight: lineOf(card.font) },
            beside ? styles.nameBeside : { marginTop: NAME_GAP, maxWidth: card.cellWidth, textAlign: 'center' },
          ]}
          numberOfLines={beside && card.icon >= 2 * lineOf(card.font) ? 2 : 1}
          allowFontScaling={false}>
          {app.name}
        </Text>
      )}
    </Pressable>
  );
}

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
  grid: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: APP_GAP },
  row: { flexDirection: 'row', gap: APP_GAP },
  old: { opacity: OLD_OPACITY },
  under: { opacity: UNDER_MESSAGE_OPACITY },
  cell: { alignItems: 'center', justifyContent: 'center' },
  beside: { flexDirection: 'row' },
  pressed: { opacity: 0.5 },
  name: { fontWeight: '500' },
  nameBeside: { flexShrink: 1, marginLeft: BESIDE_GAP },
  tile: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  letter: { fontWeight: '700', textAlign: 'center' },
  dot: { position: 'absolute', right: -2, bottom: -2, borderWidth: 2 },
  message: { textAlign: 'center', fontSize: MESSAGE_FONT, lineHeight: lineOf(MESSAGE_FONT) },
});
