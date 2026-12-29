import { memo, useMemo, useSyncExternalStore } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useNow } from '@/hooks/use-now';
import { useTheme } from '@/hooks/use-theme-preference';
import { shownAsks } from '@/lib/ai-sessions/asks';
import { ANSWER, DOT, DOT_GAP, PROBLEMS, RIGHT_GAP, ROW_GAP, readSessions, sessionsCard, stateText, timeRuns, type SessionRow, type SessionState, type SessionsCard } from '@/lib/ai-sessions/sessions';
import { WAITING_FOR_PC, useDeskClient, useWaitingFor } from '@/lib/desk-provider';
import { optionBoolean, optionString } from '@/lib/protocol/widget-kinds';
import { lineOf } from '@/lib/rates/rate-card';
import { useData } from '@/lib/use-data';
import { widgetTitle } from '@/lib/widget-logic';
import { WidgetCard, cardInner } from '@/widgets/widget-card';
import { widgetAccent, type WidgetProps } from '@/widgets/widget-props';

const OLD_OPACITY = 0.45;

/**
 * kind "sessions": the open sessions of Claude Code, Codex and OpenCode on the PC (ai.sessions): which wait for the user, which work and which
 * are idle, and for how long. The ones that wait come first, in the warning color. A tap brings back the question of one that
 * this device may answer (components/agent-asks.tsx); else it is only to look at. Options:
 * lib/protocol/widget-kinds.ts; what fits: lib/ai-sessions/sessions.ts; the messages: widgets/session-watch.tsx.
 */
export const SessionsWidget = memo(function SessionsWidget({ widget, width, height }: WidgetProps) {
  const theme = useTheme();
  const client = useDeskClient();
  const waitingFor = useWaitingFor();
  const value = useData(widget.bind.value);
  const read = useMemo(() => readSessions(value?.v), [value?.v]);
  const title = widgetTitle(widget.title);
  const accent = widgetAccent(widget, theme);
  const inner = cardInner(width, height, title !== undefined);
  const withIdle = optionBoolean(widget, 'idle') !== false;
  const folderOnly = optionString(widget, 'label') === 'folder';
  const sessions = useMemo(() => read?.sessions.filter(session => withIdle || session.state !== 'idle') ?? [], [read, withIdle]);
  // By the second only while a time runs; on the PC's clock, as the times of the sessions are.
  const now = useNow(sessions.some(timeRuns) ? 'second' : 'minute').getTime() - (client?.clockShift() ?? 0);
  const asked = useSyncExternalStore(shownAsks.subscribe, shownAsks.sessions, shownAsks.sessions);
  const card = sessions.length > 0 ? sessionsCard({ width: inner.width, height: inner.height }, sessions, folderOnly, now, asked) : undefined;
  const first = sessions.find(session => asked.has(session.id))?.id;
  const colors = { waiting: theme.warning, working: accent, idle: theme.muted };
  const old = waitingFor === 'pc' || value?.stale === true;

  const nothing = !read ? (waitingFor === 'pc' ? WAITING_FOR_PC : 'Loading…') : read.problem ? PROBLEMS[read.problem] : read.sessions.length > 0 ? 'All idle' : 'No open sessions';
  return (
    <WidgetCard title={title} accent={accent} width={width} height={height}>
      <Pressable
        onPress={first === undefined ? undefined : () => shownAsks.open(first)}
        disabled={first === undefined}
        accessible={first !== undefined && card?.look === 'count'}
        accessibilityRole={first === undefined ? undefined : 'button'}
        accessibilityHint={first === undefined ? undefined : 'Opens the question'}
        style={({ pressed }) => [styles.body, old && styles.old, pressed && styles.pressed]}>
        {!card ? (
          <Text style={[styles.centered, { color: theme.muted, fontSize: 12, lineHeight: lineOf(12) }]} numberOfLines={3} allowFontScaling={false}>
            {nothing}
          </Text>
        ) : card.look === 'count' ? (
          <Count card={card} colors={colors} />
        ) : (
          <List card={card} colors={colors} asked={asked} />
        )}
      </Pressable>
    </WidgetCard>
  );
});

type Colors = Readonly<Record<SessionState, string>>;

function Count({ card, colors }: { card: Extract<SessionsCard, { look: 'count' }>; colors: Colors }) {
  const theme = useTheme();
  return (
    <View accessible accessibilityLabel={[card.main, ...card.others].map(({ state, count }) => `${count} ${state}`).join(', ')}>
      <Text style={[styles.centered, styles.count, { color: colors[card.main.state], fontSize: card.font, lineHeight: lineOf(card.font) }]} numberOfLines={1} allowFontScaling={false}>
        {card.main.count}
      </Text>
      <Text style={[styles.centered, styles.strong, { color: theme.text, fontSize: card.small, lineHeight: lineOf(card.small) }]} numberOfLines={1} adjustsFontSizeToFit allowFontScaling={false}>
        {card.main.state}
      </Text>
      {card.others.map(({ state, count }) => (
        <Text key={state} style={[styles.centered, { color: theme.muted, fontSize: 11, lineHeight: lineOf(11) }]} numberOfLines={1} adjustsFontSizeToFit allowFontScaling={false}>
          {count} {state}
        </Text>
      ))}
    </View>
  );
}

function List({ card, colors, asked }: { card: Extract<SessionsCard, { look: 'list' }>; colors: Colors; asked: ReadonlySet<string> }) {
  const theme = useTheme();
  return (
    <View style={styles.list}>
      {card.rows.map(row => (
        <Row key={row.session.id} row={row} card={card} color={colors[row.session.state]} onAnswer={asked.has(row.session.id) ? () => shownAsks.open(row.session.id) : undefined} />
      ))}
      {card.more > 0 && (
        <Text style={[styles.more, { color: theme.muted, fontSize: card.small, lineHeight: lineOf(card.font) }]} numberOfLines={1} allowFontScaling={false}>
          +{card.more} more
        </Text>
      )}
    </View>
  );
}

/** `onAnswer`: its question can be answered here; a tap opens it. */
function Row({ row, card, color, onAnswer }: { row: SessionRow; card: Extract<SessionsCard, { look: 'list' }>; color: string; onAnswer?: () => void }) {
  const theme = useTheme();
  const { state } = row.session;
  const waits = state === 'waiting';
  const said = waits ? color : theme.muted;
  return (
    <Pressable
      accessible
      onPress={onAnswer}
      disabled={!onAnswer}
      hitSlop={ROW_GAP / 2}
      accessibilityRole={onAnswer && 'button'}
      accessibilityLabel={[row.name, row.under || stateText(row.session), row.right].filter(Boolean).join(', ')}
      style={({ pressed }) => pressed && styles.pressed}>
      <View style={styles.line}>
        {/* A ring when idle, filled else. Its color changes, so it stays a view of its own on Android. */}
        <View collapsable={false} style={[styles.dot, { borderColor: color, backgroundColor: state === 'idle' ? 'transparent' : color }]} />
        <Text
          style={[styles.name, waits && styles.strong, { color: state === 'idle' ? theme.muted : theme.text, fontSize: card.font, lineHeight: lineOf(card.font) }]}
          numberOfLines={1}
          allowFontScaling={false}>
          {row.name}
        </Text>
        {row.right !== '' && (
          <Text style={[styles.right, row.right.startsWith(ANSWER) && styles.strong, { color: said, width: card.rightWidth, fontSize: card.small, lineHeight: lineOf(card.font) }]} numberOfLines={1} allowFontScaling={false}>
            {row.right}
          </Text>
        )}
      </View>
      {row.under !== '' && (
        <Text style={[styles.more, { color: said, fontSize: card.small, lineHeight: lineOf(card.small) }]} numberOfLines={1} allowFontScaling={false}>
          {row.under}
        </Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  body: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  old: { opacity: OLD_OPACITY },
  pressed: { opacity: 0.6 },
  centered: { textAlign: 'center' },
  count: { fontWeight: '700', fontVariant: ['tabular-nums'] },
  strong: { fontWeight: '700' },
  list: { alignSelf: 'stretch', gap: ROW_GAP },
  line: { flexDirection: 'row', alignItems: 'center' },
  dot: { width: DOT, height: DOT, borderRadius: DOT / 2, borderWidth: 1.5, marginRight: DOT_GAP },
  name: { flex: 1, minWidth: 0, fontWeight: '500' },
  right: { marginLeft: RIGHT_GAP, textAlign: 'right', fontVariant: ['tabular-nums'] },
  more: { marginLeft: DOT + DOT_GAP },
});
