import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useTheme } from '@/hooks/use-theme-preference';
import { APP_GAP, BESIDE_GAP, NAME_GAP, rowsOf, type AppsCard } from '@/lib/apps/apps';
import { lineOf } from '@/lib/rates/rate-card';
import { useAction } from '@/lib/use-action';
import type { cardInner } from '@/widgets/widget-card';

/** The buttons while the PC does not answer, and under a message. */
const OLD_OPACITY = 0.45;
const UNDER_MESSAGE_OPACITY = 0.12;
/** How long the card says that a button has to be held, or why it did not work. */
const HINT_MS = 1500;
const FAILED_MS = 5000;
const HOLD_MS = 500;
const MESSAGE_FONT = 11;

interface Message {
  text: string;
  failed: boolean;
}

export interface ButtonAction {
  /** The id of the button whose action runs now. */
  running: string | null;
  message: Message | null;
  run: (id: string) => Promise<void>;
  /** Says that the button has to be held. */
  tooShort: () => void;
}

/** Runs an action of the PC with the id of the button tapped: which one runs, and what to say when it fails. */
export function useButtonAction(name: string, holdHint: string): ButtonAction {
  const action = useAction(name);
  const [running, setRunning] = useState<string | null>(null);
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

  const run = useCallback(
    async (id: string) => {
      const tap = ++last.current;
      clearTimeout(timer.current);
      setMessage(null);
      setRunning(id);
      const result = await action(id);
      if (tap !== last.current) return;
      setRunning(null);
      if (!result.ok) say({ text: result.error ?? 'Failed', failed: true }, FAILED_MS);
    },
    [action, say],
  );
  const tooShort = useCallback(() => say({ text: holdHint, failed: false }, HINT_MS), [holdHint, say]);
  return { running, message, run, tooShort };
}

/**
 * What fills the card of the apps and of the shortcuts: a button for each item, a picture with its name, laid out by
 * appsCard (lib/apps/apps.ts), and over them what the PC answered.
 */
export function ButtonGrid<T extends { id: string; name: string }>({
  items,
  card,
  inner,
  nothing,
  old,
  hold,
  action,
  again = false,
  label,
  detail,
  picture,
}: {
  items: readonly T[];
  card: AppsCard;
  inner: ReturnType<typeof cardInner>;
  /** Shown in place of the buttons when there are none. */
  nothing: string;
  /** The PC does not answer. */
  old: boolean;
  /** A button works only when held; a tap says so. */
  hold: boolean;
  action: ButtonAction;
  /** A button can be tapped again while its action runs. */
  again?: boolean;
  /** For screen readers: what the button does. */
  label: (item: T) => string;
  /** A second line under a name beside the picture, when it has the room. */
  detail?: (item: T) => string;
  picture: (item: T, size: number) => ReactNode;
}) {
  const theme = useTheme();
  const { running, message, run, tooShort } = action;
  return (
    <>
      {items.length > 0 ? (
        <View style={[styles.grid, old && styles.old, message && styles.under]}>
          {rowsOf(items, card).map(row => (
            <View key={row[0].id} style={styles.row}>
              {row.map(item => (
                <GridButton
                  key={item.id}
                  name={item.name}
                  label={label(item)}
                  detail={detail?.(item)}
                  card={card}
                  hold={hold}
                  busy={running === item.id}
                  // Not again while the PC is at it: a second tap would start a second program.
                  onRun={() => (again || running !== item.id) && void run(item.id)}
                  onTooShort={tooShort}>
                  {picture(item, card.icon)}
                </GridButton>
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
    </>
  );
}

const linesIn = (height: number) => Math.max(1, Math.floor(height / lineOf(MESSAGE_FONT)));

function GridButton({
  name,
  label,
  detail,
  card,
  hold,
  busy,
  onRun,
  onTooShort,
  children,
}: {
  name: string;
  label: string;
  detail: string | undefined;
  card: AppsCard;
  hold: boolean;
  busy: boolean;
  onRun: () => void;
  onTooShort: () => void;
  children: ReactNode;
}) {
  const theme = useTheme();
  const beside = card.name === 'beside';
  const twoLines = beside && card.icon >= 2 * lineOf(card.font);
  const text = { fontSize: card.font, lineHeight: lineOf(card.font) };
  return (
    <Pressable
      onPress={hold ? onTooShort : onRun}
      onLongPress={hold ? onRun : undefined}
      delayLongPress={HOLD_MS}
      hitSlop={APP_GAP / 2}
      accessibilityRole="button"
      accessibilityLabel={`${label}${hold ? '; hold' : ''}`}
      accessibilityState={{ busy }}
      // Screen readers have no holding: their double tap does it.
      accessibilityActions={hold ? [{ name: 'activate' }] : undefined}
      onAccessibilityAction={hold ? onRun : undefined}
      style={({ pressed }) => [styles.cell, beside && styles.beside, { width: card.cellWidth, height: card.cellHeight }, (pressed || busy) && styles.pressed]}>
      <View style={{ width: card.icon, height: card.icon }}>{children}</View>
      {card.name !== 'none' && (
        <View style={beside ? styles.nameBeside : { marginTop: NAME_GAP, maxWidth: card.cellWidth }}>
          <Text style={[styles.name, text, { color: theme.text }, !beside && styles.centered]} numberOfLines={twoLines && !detail ? 2 : 1} allowFontScaling={false}>
            {name}
          </Text>
          {twoLines && detail && (
            <Text style={[text, { color: theme.muted }]} numberOfLines={1} allowFontScaling={false}>
              {detail}
            </Text>
          )}
        </View>
      )}
    </Pressable>
  );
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
  centered: { textAlign: 'center' },
  nameBeside: { flexShrink: 1, marginLeft: BESIDE_GAP },
  message: { textAlign: 'center', fontSize: MESSAGE_FONT, lineHeight: lineOf(MESSAGE_FONT) },
});
