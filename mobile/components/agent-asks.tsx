import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { TimerAlerts } from '@/components/timer-alerts';
import { useDemo } from '@/hooks/use-app-start';
import { useCoveredBottom } from '@/hooks/use-covered-bottom';
import { usePairing } from '@/hooks/use-pairing';
import { useServerUrl } from '@/hooks/use-server-url';
import { useTheme } from '@/hooks/use-theme-preference';
import { ALLOW, ASKS_KEY, DENY, askLook, choose, nothingChosen, readAsks, shownAsks, type AgentAsk, type AskOption, type Chosen } from '@/lib/ai-sessions/asks';
import { appName } from '@/lib/ai-sessions/sessions';
import { useAuthHeaders, useConnection, useDeskClient } from '@/lib/desk-provider';
import type { ErrorBody, JsonValue } from '@/lib/protocol/types';
import { useData } from '@/lib/use-data';
import { getJson, ownDevice } from '@/lib/use-dashboard';
import { startRinging, stopRinging } from '@/widgets/ringer';

const TIMEOUT_MS = 8000;
const MAX_WIDTH = 560;
/** Around the large card. */
const PADDING = 12;
/** One sound twice, as for a reminder. */
const NUDGE_MS = 4000;
/** The most of the screen's height the question and its answers take in a popup. */
const POPUP_PART = 0.35;
/** Allow comes up under a finger that was on its way to something else: it takes a tap only after this. */
const ARMED_AFTER_MS = 800;

/** What is chosen so far; of another question than the one that waits, it is nothing. */
interface Form {
  id: string;
  chosen: Chosen;
  index: number;
  /** A popup opened to its whole size. */
  opened: boolean;
}

/**
 * What comes up over every screen (mounted once in app/_layout.tsx): the messages (components/timer-alerts.tsx), and the
 * questions of Claude Code, Codex and OpenCode on the PC and what they ask to be allowed, when the panel lets this device answer. They ask on the PC at the same
 * time and take the first answer; the question goes from here when it was answered there. "On the PC" only puts it away on
 * this device, until its session is tapped in the widget. Large or a popup above the messages, as the AI sessions widget says (lib/ai-sessions/asks.ts).
 */
export function AgentAsks() {
  const demo = useDemo();
  const may = useMayAnswer();
  const allowed = may !== '' && !demo;
  const { serverUrl } = useServerUrl();
  const authHeaders = useAuthHeaders();
  const look = useSyncExternalStore(askLook.subscribe, askLook.get, askLook.get);
  const value = useData(allowed ? ASKS_KEY : undefined);
  const ids = allowed ? idsOf(value?.v) : '';
  const [asks, setAsks] = useState<readonly AgentAsk[]>([]);
  // Answered or put away here: gone at once, not when the PC says so.
  const [away, setAway] = useState<ReadonlySet<string>>(new Set());
  /** Tapped in the widget: before the others. */
  const [front, setFront] = useState<string>();
  const [form, setForm] = useState<Form>();
  const rung = useRef(new Set<string>());
  const covered = useCoveredBottom();

  useEffect(() => {
    if (ids === '') return;
    const controller = new AbortController();
    getJson<JsonValue>(`${serverUrl}/api/ai/asks`, authHeaders(), controller.signal)
      .then(answer => setAsks(readAsks(answer)))
      .catch(() => {});
    return () => controller.abort();
  }, [ids, may, serverUrl, authHeaders]);

  const waiting = asks.filter(({ id }) => ids.split(' ').includes(id));
  // One put away here too: its message would only say again what was just put away.
  const sessions = waiting.map(({ session }) => session).join(' ');
  useEffect(() => shownAsks.set(sessions === '' ? [] : sessions.split(' ')), [sessions]);

  useEffect(
    () =>
      shownAsks.onOpen(session => {
        const asked = asks.find(ask => ask.session === session);
        if (!asked) return;
        setAway(before => new Set([...before].filter(id => id !== asked.id)));
        setFront(asked.id);
      }),
    [asks],
  );

  const open = waiting.filter(({ id }) => !away.has(id));
  const ask = open.find(({ id }) => id === front) ?? open[0];
  const id = ask?.id;
  useEffect(() => {
    // Once: not again when it is brought back.
    if (id === undefined || !look.sound || rung.current.has(id)) return;
    rung.current.add(id);
    const key = `ask/${id}`;
    startRinging(key, 'timer');
    const silence = setTimeout(() => stopRinging(key), NUDGE_MS);
    return () => {
      clearTimeout(silence);
      stopRinging(key);
    };
  }, [id, look.sound]);

  const now: Form | undefined = ask && (form?.id === ask.id ? form : { id: ask.id, chosen: nothingChosen(ask), index: 0, opened: false });
  const popup = look.popup && !now?.opened;
  const card = ask && now && (
    <Question
      key={ask.id}
      ask={ask}
      form={now}
      popup={popup}
      url={`${serverUrl}/api/ai/asks/${encodeURIComponent(ask.id)}`}
      onChange={change => setForm({ ...now, ...change })}
      onAway={() => setAway(before => new Set(before).add(ask.id))}
    />
  );
  return (
    <>
      {card && !popup && <SafeAreaView style={[styles.layer, { paddingBottom: PADDING + covered.beyond }]}>{card}</SafeAreaView>}
      <TimerAlerts first={popup ? card : undefined} />
    </>
  );
}

/** What the panel lets this device answer, empty: nothing; asked again when it connects and when the panel changes something. */
function useMayAnswer(): '' | 'questions' | 'permissions' | 'both' {
  const { serverUrl } = useServerUrl();
  const paired = usePairing().pairing !== null;
  const authHeaders = useAuthHeaders();
  const client = useDeskClient();
  const connected = useConnection().status === 'connected';
  const [allowed, setAllowed] = useState<ReturnType<typeof useMayAnswer>>('');
  useEffect(() => {
    if (!serverUrl || !paired || !connected) return;
    const controller = new AbortController();
    const ask = async () => {
      const me = await ownDevice(serverUrl, authHeaders(), controller.signal);
      const [questions, permissions] = [me?.answersAgents === true, me?.approvesAgents === true];
      if (!controller.signal.aborted) setAllowed(questions && permissions ? 'both' : questions ? 'questions' : permissions ? 'permissions' : '');
    };
    void ask();
    const stop = client?.onDashboardsChanged(() => void ask());
    return () => {
      controller.abort();
      stop?.();
    };
  }, [serverUrl, paired, connected, authHeaders, client]);
  return paired ? allowed : '';
}

/** The ids of ai.asks in one text, so nothing is read again while they are the same. */
function idsOf(value: JsonValue | undefined): string {
  const ids = value !== null && typeof value === 'object' && !Array.isArray(value) ? value.ids : undefined;
  return Array.isArray(ids) ? ids.filter(id => typeof id === 'string').join(' ') : '';
}

interface QuestionProps {
  ask: AgentAsk;
  form: Form;
  popup: boolean;
  url: string;
  onChange: (change: Partial<Form>) => void;
  onAway: () => void;
}

function Question({ ask, form: { chosen, index }, popup, url, onChange, onAway }: QuestionProps) {
  const theme = useTheme();
  const authHeaders = useAuthHeaders();
  const { height } = useWindowDimensions();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const { permission } = ask;
  const [armed, setArmed] = useState(permission === null);
  useEffect(() => {
    if (armed) return;
    const timer = setTimeout(() => setArmed(true), ARMED_AFTER_MS);
    return () => clearTimeout(timer);
  }, [armed]);
  const question = ask.questions[index];
  const last = index === ask.questions.length - 1;
  const ready = chosen[index].length > 0 && !busy;

  async function send(answers: Chosen) {
    setBusy(true);
    setError(undefined);
    const problem = await answer(url, authHeaders(), answers);
    setBusy(false);
    if (problem) setError(problem);
    else onAway();
  }

  const about = [ask.folder ?? appName(ask), ask.questions.length > 1 ? `${index + 1} of ${ask.questions.length}` : question.header].filter(Boolean).join(' · ');
  const pick = (label: string) => onChange({ chosen: choose(chosen, index, question, label) });
  return (
    <View
      style={[styles.card, popup && styles.popup, { backgroundColor: theme.card, borderColor: theme.warning }]}
      accessibilityRole="alert"
      accessibilityViewIsModal={!popup}>
      <View style={styles.head}>
        <View style={styles.texts}>
          <Text style={[styles.title, { color: theme.warning }]} numberOfLines={1}>
            {appName(ask)} {permission ? 'needs permission' : 'has a question'}
          </Text>
          <Text style={[styles.small, { color: theme.muted }]} numberOfLines={1}>
            {about}
          </Text>
        </View>
        {popup && (
          <Pressable onPress={() => onChange({ opened: true })} hitSlop={12} accessibilityRole="button" accessibilityHint="Shows the whole question" style={({ pressed }) => pressed && styles.pressed}>
            <Text style={[styles.buttonText, { color: theme.muted }]}>More</Text>
          </Pressable>
        )}
      </View>
      <ScrollView style={[styles.scroll, popup && { maxHeight: height * POPUP_PART }]} contentContainerStyle={popup && !permission ? styles.chips : styles.options}>
        <Text style={[styles.question, popup && styles.short, { color: theme.text }]} numberOfLines={popup ? 3 : undefined}>
          {question.question}
        </Text>
        {question.multiple && <Text style={[styles.small, popup && styles.whole, { color: theme.muted }]}>You can choose more than one.</Text>}
        {permission && (
          <>
            <Text style={[styles.what, { color: theme.text, backgroundColor: theme.track }]} selectable>
              {permission.what}
            </Text>
            {permission.why !== null && <Text style={[styles.small, { color: theme.muted }]}>{permission.why}</Text>}
          </>
        )}
        {!permission && question.options.map(option => {
          const props = { option, multiple: question.multiple, on: chosen[index].includes(option.label), onPress: () => pick(option.label) };
          return popup ? <Chip key={option.label} {...props} /> : <Option key={option.label} {...props} />;
        })}
      </ScrollView>
      {error !== undefined && <Text style={[styles.small, { color: theme.critical }]}>{error}</Text>}
      <View style={styles.buttons}>
        <Button text={index > 0 ? 'Back' : 'On the PC'} disabled={busy} onPress={index > 0 ? () => onChange({ index: index - 1 }) : onAway} />
        {permission ? (
          <>
            <Button text={DENY} disabled={busy || !armed} onPress={() => void send([[DENY]])} />
            <Button text={busy ? 'Sending…' : ALLOW} main disabled={busy || !armed} onPress={() => void send([[ALLOW]])} />
          </>
        ) : (
          <Button text={!last ? 'Next' : busy ? 'Sending…' : 'Answer'} main disabled={!ready} onPress={last ? () => void send(chosen) : () => onChange({ index: index + 1 })} />
        )}
      </View>
    </View>
  );
}

interface OptionProps {
  option: AskOption;
  multiple: boolean;
  on: boolean;
  onPress: () => void;
}

/** An answer in a popup: only its name. */
function Chip({ option, multiple, on, onPress }: OptionProps) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole={multiple ? 'checkbox' : 'radio'}
      accessibilityState={{ checked: on }}
      style={({ pressed }) => [styles.chip, { borderColor: on ? theme.accent : theme.line, backgroundColor: on ? theme.accent : theme.card }, pressed && styles.pressed]}>
      <Text style={[styles.chipText, { color: on ? theme.card : theme.text }]} numberOfLines={2}>
        {option.label}
      </Text>
    </Pressable>
  );
}

function Option({ option, multiple, on, onPress }: OptionProps) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole={multiple ? 'checkbox' : 'radio'}
      accessibilityState={{ checked: on }}
      style={({ pressed }) => [styles.option, { borderColor: on ? theme.accent : theme.line, backgroundColor: on ? theme.track : theme.card }, pressed && styles.pressed]}>
      <View collapsable={false} style={[styles.mark, multiple && styles.square, { borderColor: on ? theme.accent : theme.muted, backgroundColor: on ? theme.accent : 'transparent' }]} />
      <View style={styles.texts}>
        <Text style={[styles.label, { color: theme.text }]}>{option.label}</Text>
        {option.description !== null && <Text style={[styles.small, { color: theme.muted }]}>{option.description}</Text>}
      </View>
    </Pressable>
  );
}

function Button({ text, main = false, disabled, onPress }: { text: string; main?: boolean; disabled: boolean; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      style={({ pressed }) => [
        styles.button,
        main ? { backgroundColor: theme.accent, borderColor: theme.accent } : { borderColor: theme.line },
        pressed && styles.pressed,
        disabled && styles.disabled,
      ]}>
      <Text style={[styles.buttonText, { color: main ? theme.card : theme.text }]}>{text}</Text>
    </Pressable>
  );
}

/** Sends the answers; undefined when that is done, also when the PC had one already, else what went wrong. */
async function answer(url: string, headers: Record<string, string>, answers: readonly (readonly string[])[]): Promise<string | undefined> {
  const timeout = new AbortController();
  const timer = setTimeout(() => timeout.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(url, { method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify({ answers }), signal: timeout.signal });
    if (response.ok || response.status === 410) return undefined;
    const body = (await response.json().catch(() => null)) as ErrorBody | null;
    return body?.error ?? `HTTP ${response.status}`;
  } catch {
    return "The PC doesn't answer. Try again, or answer there.";
  } finally {
    clearTimeout(timer);
  }
}

const styles = StyleSheet.create({
  layer: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, alignItems: 'center', justifyContent: 'center', padding: PADDING, backgroundColor: 'rgba(0, 0, 0, 0.6)' },
  card: { width: '100%', maxWidth: MAX_WIDTH, maxHeight: '100%', borderWidth: 2, borderRadius: 16, padding: 16 },
  /** As wide as the messages under it. */
  popup: { maxWidth: 480, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 10 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  title: { fontSize: 16, fontWeight: '700' },
  small: { fontSize: 13, lineHeight: 18 },
  /** Gives way when the card is higher than the screen: the buttons stay in sight. */
  scroll: { flexGrow: 0, flexShrink: 1, marginVertical: 10 },
  options: { gap: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 40, maxWidth: '100%', justifyContent: 'center', borderWidth: 1.5, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 6 },
  chipText: { fontSize: 15, fontWeight: '600' },
  whole: { width: '100%' },
  question: { fontSize: 17, lineHeight: 23, fontWeight: '600' },
  /** A command, or a change of files: all of it, so it scrolls. */
  what: { fontFamily: Platform.select({ ios: 'Menlo', default: 'monospace' }), fontSize: 13, lineHeight: 19, borderRadius: 8, padding: 10 },
  short: { width: '100%', fontSize: 15, lineHeight: 20 },
  option: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48, borderWidth: 1.5, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8 },
  mark: { width: 16, height: 16, borderRadius: 8, borderWidth: 2 },
  square: { borderRadius: 4 },
  texts: { flex: 1, minWidth: 0 },
  label: { fontSize: 16, lineHeight: 21, fontWeight: '600' },
  buttons: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8, marginTop: 4 },
  button: { minHeight: 44, minWidth: 96, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderRadius: 10, paddingHorizontal: 16 },
  buttonText: { fontSize: 15, fontWeight: '600' },
  pressed: { opacity: 0.6 },
  disabled: { opacity: 0.4 },
});
