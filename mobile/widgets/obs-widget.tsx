import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

import { useTheme } from '@/hooks/use-theme-preference';
import { WAITING_FOR_PC, useWaitingFor } from '@/lib/desk-provider';
import { OBS_GAP, buttonLook, obsCard, obsTime, outputLabel, pageOf, readObs, withPause, type ObsCells, type ObsOutput, type ObsSound, type ObsState, type OutputName } from '@/lib/obs/obs';
import { optionBoolean, optionString } from '@/lib/protocol/widget-kinds';
import type { ActionResult } from '@/lib/protocol/types';
import { lineOf, type Room } from '@/lib/rates/rate-card';
import { useAction } from '@/lib/use-action';
import { useData } from '@/lib/use-data';
import { widgetTitle } from '@/lib/widget-logic';
import { WidgetCard, cardInner } from '@/widgets/widget-card';
import { widgetAccent, type WidgetProps } from '@/widgets/widget-props';

const OLD_OPACITY = 0.45;
const UNDER_MESSAGE_OPACITY = 0.12;
const HOLD_MS = 500;
/** How long the card says that a button has to be held, or why something did not happen. */
const HINT_MS = 1500;
const FAILED_MS = 5000;
/** OBS says yes before the stream really starts: this long the button says "Starting…". */
const OUTPUT_MS = 12_000;
/** The rest happens at once. */
const QUICK_MS = 3000;
/** A program takes its time to start. */
const START_MS = 30_000;
/** After looking at other scenes or sounds, back to the first ones. */
const PAGE_MS = 15_000;
const MESSAGE_FONT = 12;
const SCENE_FONT = 12;
const SOUND_FONT = 11;

interface Message {
  text: string;
  failed: boolean;
}

/**
 * kind "obs": OBS Studio on the PC (obs.now): the stream and the recording with their times, each a button that starts and
 * stops it, one more to pause the recording, the scenes to put on air and the sounds to mute. The stream is started and stopped only by holding. When OBS does not run the card
 * offers to open it, if it is among the apps of the PC. Options: lib/protocol/widget-kinds.ts; what fits: lib/obs/obs.ts.
 */
export const ObsWidget = memo(function ObsWidget({ widget, width, height }: WidgetProps) {
  const theme = useTheme();
  const waitingFor = useWaitingFor();
  const value = useData(widget.bind.value);
  const obs = useMemo(() => readObs(value?.v), [value?.v]);
  const [message, say] = useMessage();

  const title = widgetTitle(widget.title);
  const accent = widgetAccent(widget, theme);
  const inner = cardInner(width, height, title !== undefined);
  const old = waitingFor === 'pc' || value?.stale === true;

  return (
    <WidgetCard title={title} accent={accent} width={width} height={height}>
      <View style={[styles.body, old && styles.old, message && styles.under]} pointerEvents={old ? 'none' : 'auto'}>
        {obs?.state === 'ready' ? (
          <Ready
            obs={obs}
            room={inner}
            accent={accent}
            shows={optionString(widget, 'shows') ?? 'both'}
            withScenes={optionBoolean(widget, 'scenes') !== false}
            withSounds={optionBoolean(widget, 'sounds') !== false}
            holdRecord={optionBoolean(widget, 'holdRecord') === true}
            say={say}
          />
        ) : obs?.state === 'off' ? (
          <Off app={obs.app} room={inner} accent={accent} say={say} />
        ) : (
          <Words room={inner}>{obs ? setupText(obs.message, inner) : waitingFor === 'pc' ? WAITING_FOR_PC : 'Loading…'}</Words>
        )}
      </View>
      {message && (
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.body, { padding: inner.padding, paddingTop: inner.padding + inner.header }]}>
          <Words room={inner} color={message.failed ? theme.critical : theme.text}>
            {message.text}
          </Words>
        </View>
      )}
    </WidgetCard>
  );
});

/** A word on the card for a while: failed ones stay longer. */
function useMessage(): [Message | null, (text: string, failed?: boolean) => void] {
  const [message, setMessage] = useState<Message | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const say = useCallback((text: string, failed = false) => {
    clearTimeout(timer.current);
    setMessage({ text, failed });
    timer.current = setTimeout(() => setMessage(null), failed ? FAILED_MS : HINT_MS);
  }, []);
  return [message, say];
}

/**
 * What was asked of the PC and has not happened yet: wanted until `now` is it, the PC refuses, or the time is up; then
 * `late` is called.
 */
function useWanted<T extends string | boolean>(now: T | null, ms: number, say: (text: string, failed: boolean) => void, late?: (wanted: T) => string) {
  const [wanted, setWanted] = useState<T | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  // The last thing asked: an answer to an earlier one says nothing any more.
  const last = useRef(0);
  useEffect(() => () => clearTimeout(timer.current), []);
  // It happened. (State set during render: React renders again before anything is drawn.)
  if (wanted !== null && wanted === now) setWanted(null);
  const done = wanted === null;
  useEffect(() => {
    if (done) clearTimeout(timer.current);
  }, [done]);

  const ask = async (next: T, act: () => Promise<ActionResult>) => {
    const asked = ++last.current;
    clearTimeout(timer.current);
    setWanted(next);
    timer.current = setTimeout(() => {
      setWanted(null);
      if (late) say(late(next), true);
    }, ms);
    const result = await act();
    if (result.ok || asked !== last.current) return;
    clearTimeout(timer.current);
    setWanted(null);
    say(result.error ?? 'Failed', true);
  };
  return { wanted, ask };
}

function Ready({
  obs,
  room,
  accent,
  shows,
  withScenes,
  withSounds,
  holdRecord,
  say,
}: {
  obs: Extract<ObsState, { state: 'ready' }>;
  room: Room;
  accent: string;
  shows: string;
  withScenes: boolean;
  withSounds: boolean;
  holdRecord: boolean;
  say: (text: string, failed?: boolean) => void;
}) {
  const names: OutputName[] = shows === 'none' ? [] : shows === 'record' ? ['record'] : shows === 'stream' ? ['stream'] : ['record', 'stream'];
  const card = obsCard(room, names.length, withScenes ? obs.scenes.length : 0, withSounds ? obs.sounds.length : 0);
  if (card.outputs === 0 && card.scenesAt === 'none' && !card.sounds) return <Words room={room}>Nothing to show</Words>;
  return (
    <View style={styles.parts}>
      {(card.outputs > 0 || card.scenesAt !== 'none') && (
        <View style={[styles.parts, card.scenesAt === 'beside' && styles.row]}>
          {card.outputs > 0 && (
            <View style={[styles.parts, card.outputsIn === 'row' && styles.row]}>
              {names.slice(0, card.outputs).map(name =>
                name === 'record' ? (
                  <Recording key={name} output={obs.record} size={card.button} accent={accent} hold={holdRecord} say={say} />
                ) : (
                  <OutputButton key={name} name={name} output={obs.stream} size={card.button} accent={accent} hold say={say} />
                ),
              )}
            </View>
          )}
          {card.scenesAt !== 'none' && <Scenes scenes={obs.scenes} current={obs.scene} cells={{ columns: card.columns, rows: card.rows, size: card.scene }} accent={accent} say={say} />}
        </View>
      )}
      {card.sounds && <Sounds sounds={obs.sounds} cells={card.sounds} say={say} />}
    </View>
  );
}

/** The recording, with a button to pause it beside while it runs. */
function Recording({ output, size, accent, hold, say }: { output: ObsOutput; size: Room; accent: string; hold: boolean; say: (text: string, failed?: boolean) => void }) {
  const split = output.active ? withPause(size) : null;
  // The same tree with and without the pause, so the first button keeps what it waits for.
  return (
    <View style={[styles.parts, split?.in === 'row' && styles.row]}>
      <OutputButton name="record" output={output} size={split?.main ?? size} accent={accent} hold={hold} say={say} />
      {split && <PauseButton paused={output.halted} size={split.pause} hold={hold} say={say} />}
    </View>
  );
}

function PauseButton({ paused, size, hold, say }: { paused: boolean; size: Room; hold: boolean; say: (text: string, failed?: boolean) => void }) {
  const theme = useTheme();
  const act = useAction('obs.setPause');
  const { wanted, ask } = useWanted<boolean>(paused, QUICK_MS, say, on => `The recording did not ${on ? 'pause' : 'go on'}: look at OBS on the PC`);
  const busy = wanted !== null;
  const flip = () => {
    if (!busy) void ask(!paused, () => act(!paused));
  };
  return (
    <Pressable
      onPress={hold ? () => say(`Hold to ${paused ? 'go on' : 'pause'}`) : flip}
      onLongPress={hold ? flip : undefined}
      delayLongPress={HOLD_MS}
      accessibilityRole="button"
      accessibilityLabel={`${paused ? 'Go on with' : 'Pause'} the recording${hold ? '; hold' : ''}`}
      accessibilityState={{ busy }}
      accessibilityActions={hold ? [{ name: 'activate' }] : undefined}
      onAccessibilityAction={hold ? flip : undefined}
      style={({ pressed }) => [styles.button, { width: size.width, height: size.height }, (pressed || busy) && styles.pressed]}>
      <Plate color={theme.track} faint={false} />
      <Svg width={20} height={20} viewBox="0 0 24 24">
        <Path d={paused ? 'M8 5.5l10 6.5l-10 6.5z' : 'M8.5 6v12 M15.5 6v12'} stroke={theme.text} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" fill={paused ? theme.text : 'none'} />
      </Svg>
    </Pressable>
  );
}

function OutputButton({ name, output, size, accent, hold, say }: { name: OutputName; output: ObsOutput; size: Room; accent: string; hold: boolean; say: (text: string, failed?: boolean) => void }) {
  const theme = useTheme();
  const act = useAction(name === 'record' ? 'obs.setRecord' : 'obs.setStream');
  const what = name === 'record' ? 'recording' : 'stream';
  const { wanted, ask } = useWanted<boolean>(output.active, OUTPUT_MS, say, on => `The ${what} did not ${on ? 'start' : 'stop'}: look at OBS on the PC`);
  const label = outputLabel(name, output, wanted);
  const look = buttonLook(size);
  const busy = wanted !== null;
  const flip = () => {
    if (!busy) void ask(!output.active, () => act(!output.active));
  };
  const hint = () => say(name === 'record' ? `Hold to ${output.active ? 'stop' : 'record'}` : `Hold to ${output.active ? 'end the stream' : 'go live'}`);
  const time = output.active && !busy ? obsTime(output.seconds) : undefined;
  const color = output.active ? accent : theme.muted;
  // Room for one line: the time while it runs, else what the button does.
  const lines: { text: string; font: number; strong: boolean }[] =
    look.time === 0
      ? [{ text: time ?? label, font: look.label, strong: time !== undefined }]
      : [{ text: label, font: look.label, strong: false }, ...(time === undefined ? [] : [{ text: time, font: look.time, strong: true }])];
  return (
    <Pressable
      onPress={hold ? hint : flip}
      onLongPress={hold ? flip : undefined}
      delayLongPress={HOLD_MS}
      hitSlop={OBS_GAP / 2}
      accessibilityRole="button"
      accessibilityLabel={`${output.active ? `Stop the ${what}, ${label.toLowerCase()}` : `Start the ${what}`}${time ? `, ${time}` : ''}${hold ? '; hold' : ''}`}
      accessibilityState={{ busy }}
      // Screen readers have no holding: their double tap does it.
      accessibilityActions={hold ? [{ name: 'activate' }] : undefined}
      onAccessibilityAction={hold ? flip : undefined}
      style={({ pressed }) => [styles.button, look.beside && styles.beside, { width: size.width, height: size.height }, (pressed || busy) && styles.pressed]}>
      <Plate color={output.active ? accent : theme.track} faint={output.active} />
      <Sign name={name} on={output.active} paused={name === 'record' && output.halted} size={look.icon} color={color} />
      <View style={look.beside ? styles.wordsBeside : styles.wordsUnder}>
        {lines.map(line => (
          <Text
            key={line.strong ? 'time' : 'label'}
            style={[line.strong ? styles.time : styles.label, { color: theme.text, fontSize: line.font, lineHeight: lineOf(line.font) }, !look.beside && styles.centered]}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.7}
            allowFontScaling={false}>
            {line.text}
          </Text>
        ))}
      </View>
    </Pressable>
  );
}

/** The page the user turned to, for a while; undefined: none. */
function useTurned(): [number | undefined, (page: number | undefined) => void] {
  const [turned, setTurned] = useState<number | undefined>(undefined);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const turn = useCallback((page: number | undefined) => {
    clearTimeout(timer.current);
    setTurned(page);
    if (page !== undefined) timer.current = setTimeout(() => setTurned(undefined), PAGE_MS);
  }, []);
  return [turned, turn];
}

const gridWidth = ({ columns, size }: ObsCells) => columns * size.width + OBS_GAP * (columns - 1);

function MoreButton({ label, size, onPress }: { label: string; size: Room; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable onPress={onPress} hitSlop={OBS_GAP / 2} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => [styles.button, { width: size.width, height: size.height }, pressed && styles.pressed]}>
      <Svg width={18} height={18} viewBox="0 0 24 24">
        <Path d="M9 5l7 7l-7 7" stroke={theme.muted} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" fill="none" />
      </Svg>
    </Pressable>
  );
}

function Scenes({ scenes, current, cells, accent, say }: { scenes: readonly string[]; current: string | null; cells: ObsCells; accent: string; say: (text: string, failed?: boolean) => void }) {
  const theme = useTheme();
  const act = useAction('obs.setScene');
  const { wanted, ask } = useWanted<string>(current, QUICK_MS, say);
  const [turned, turn] = useTurned();
  const { size } = cells;
  const shown = pageOf(scenes, cells.columns * cells.rows, current, turned);
  return (
    <View style={[styles.cells, { width: gridWidth(cells) }]}>
      {shown.names.map(name => {
        const on = name === (wanted ?? current);
        return (
          <Pressable
            key={`scene ${name}`}
            onPress={() => {
              if (name === current) return;
              turn(shown.more ? shown.page : undefined);
              void ask(name, () => act(name));
            }}
            hitSlop={OBS_GAP / 2}
            accessibilityRole="button"
            accessibilityLabel={`Scene ${name}`}
            accessibilityState={{ selected: name === current, busy: name === wanted }}
            style={({ pressed }) => [styles.button, { width: size.width, height: size.height }, (pressed || name === wanted) && styles.pressed]}>
            <Plate color={on ? accent : theme.track} faint={on} framed={on} />
            <Text
              style={[styles.scene, { color: on ? theme.text : theme.muted, fontSize: SCENE_FONT, lineHeight: lineOf(SCENE_FONT) }]}
              numberOfLines={size.height >= 2 * lineOf(SCENE_FONT) + 8 ? 2 : 1}
              allowFontScaling={false}>
              {name}
            </Text>
          </Pressable>
        );
      })}
      {shown.more && <MoreButton label="More scenes" size={size} onPress={() => turn(shown.page + 1)} />}
    </View>
  );
}

/** The sources with sound, microphones first: a tap mutes one or lets it be heard. */
function Sounds({ sounds, cells, say }: { sounds: readonly ObsSound[]; cells: ObsCells; say: (text: string, failed?: boolean) => void }) {
  const [turned, turn] = useTurned();
  const shown = pageOf(
    sounds.map(sound => sound.name),
    cells.columns * cells.rows,
    null,
    turned,
  );
  return (
    <View style={[styles.cells, { width: gridWidth(cells) }]}>
      {shown.names.map(name => (
        <SoundButton key={name} sound={sounds.find(sound => sound.name === name)!} size={cells.size} say={say} onUse={() => turn(shown.more ? shown.page : undefined)} />
      ))}
      {shown.more && <MoreButton label="More sounds" size={cells.size} onPress={() => turn(shown.page + 1)} />}
    </View>
  );
}

function SoundButton({ sound, size, say, onUse }: { sound: ObsSound; size: Room; say: (text: string, failed?: boolean) => void; onUse: () => void }) {
  const theme = useTheme();
  const act = useAction('obs.setMute');
  const { wanted, ask } = useWanted<boolean>(sound.muted, QUICK_MS, say);
  const busy = wanted !== null;
  const muted = wanted ?? sound.muted;
  const over = size.height >= 48 && size.width < 110;
  const color = muted ? theme.muted : theme.text;
  return (
    <Pressable
      onPress={() => {
        if (busy) return;
        onUse();
        void ask(!sound.muted, () => act({ name: sound.name, muted: !sound.muted }));
      }}
      hitSlop={OBS_GAP / 2}
      accessibilityRole="switch"
      accessibilityLabel={sound.name}
      accessibilityState={{ checked: !sound.muted, busy }}
      style={({ pressed }) => [styles.button, !over && styles.sound, { width: size.width, height: size.height }, (pressed || busy) && styles.pressed]}>
      <Plate color={theme.track} faint={muted} />
      <SoundSign mic={sound.mic} muted={muted} size={over ? 22 : 17} color={color} off={theme.critical} />
      <Text style={[styles.scene, !over && styles.soundName, { color, fontSize: SOUND_FONT, lineHeight: lineOf(SOUND_FONT) }]} numberOfLines={1} allowFontScaling={false}>
        {sound.name}
      </Text>
    </Pressable>
  );
}

/** A microphone or a speaker, crossed out when muted. */
function SoundSign({ mic, muted, size, color, off }: { mic: boolean; muted: boolean; size: number; color: string; off: string }) {
  const line = { stroke: color, strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', fill: 'none' } as const;
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d={mic ? 'M12 3a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3z M6 11a6 6 0 0 0 12 0 M12 17v4' : 'M4 9.5v5h3.5l5 4v-13l-5 4z M16 9a4.5 4.5 0 0 1 0 6 M18.8 6.5a8.5 8.5 0 0 1 0 11'} {...line} />
      {muted && <Path d="M4 4l16 16" {...line} stroke={off} />}
    </Svg>
  );
}

/** OBS does not run: a button that opens it, when the PC has it among its apps. */
function Off({ app, room, accent, say }: { app: string | null; room: Room; accent: string; say: (text: string, failed?: boolean) => void }) {
  const theme = useTheme();
  const open = useAction('apps.open');
  // Never "now": once OBS runs, the card shows it instead of this.
  const { wanted, ask } = useWanted<string>(null, START_MS, say);
  if (app === null) return <Words room={room}>{room.width < 120 ? 'OBS is off' : "OBS isn't running on the PC"}</Words>;
  return (
    <Pressable
      onPress={() => {
        if (wanted === null) void ask(app, () => open(app));
      }}
      accessibilityRole="button"
      accessibilityLabel="Open OBS on the PC"
      accessibilityState={{ busy: wanted !== null }}
      style={({ pressed }) => [styles.button, { width: Math.min(room.width, 200), height: Math.min(room.height, 56) }, (pressed || wanted !== null) && styles.pressed]}>
      <Plate color={accent} faint />
      <Text style={[styles.label, styles.centered, { color: theme.text, fontSize: 13, lineHeight: lineOf(13) }]} numberOfLines={room.height >= 48 ? 2 : 1} allowFontScaling={false}>
        {wanted !== null ? 'Starting OBS…' : 'Open OBS'}
      </Text>
    </Pressable>
  );
}

/** What to do on the PC is too long for a small card: there it says only where. */
const setupText = (message: string, room: Room) => (room.width * room.height >= 160 * 70 ? message : 'Set up OBS on the PC');

function Words({ room, color, children }: { room: Room; color?: string; children: string }) {
  const theme = useTheme();
  return (
    <Text
      accessibilityLiveRegion="polite"
      style={[styles.message, { color: color ?? theme.muted }]}
      numberOfLines={Math.max(1, Math.floor(room.height / lineOf(MESSAGE_FONT)))}
      allowFontScaling={false}>
      {children}
    </Text>
  );
}

/** The ground of a button. Its color changes with what it says, so it stays a view of its own (Android would redraw it square). */
function Plate({ color, faint, framed = false }: { color: string; faint: boolean; framed?: boolean }) {
  return (
    <>
      <View collapsable={false} style={[StyleSheet.absoluteFill, styles.plate, { backgroundColor: color, opacity: faint ? 0.22 : 0.6 }]} />
      <View collapsable={false} style={[StyleSheet.absoluteFill, styles.plate, styles.frame, { borderColor: framed ? color : 'transparent' }]} />
    </>
  );
}

/** Recording: a dot in a ring, two bars when paused. The stream: a dot with waves at both sides. Filled while it runs. */
function Sign({ name, on, paused, size, color }: { name: OutputName; on: boolean; paused: boolean; size: number; color: string }) {
  const line = { stroke: color, strokeWidth: 2, strokeLinecap: 'round', fill: 'none' } as const;
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {name === 'record' ? (
        <>
          <Circle cx={12} cy={12} r={9.5} {...line} />
          {paused ? <Path d="M9.5 8.5v7 M14.5 8.5v7" {...line} /> : <Circle cx={12} cy={12} r={5} stroke={color} strokeWidth={on ? 1 : 2} fill={on ? color : 'none'} />}
        </>
      ) : (
        <>
          <Circle cx={12} cy={12} r={2.6} stroke={color} strokeWidth={on ? 1 : 2} fill={on ? color : 'none'} />
          <Path d="M7.8 7.8a6 6 0 0 0 0 8.4 M16.2 7.8a6 6 0 0 1 0 8.4 M4.6 4.6a10.5 10.5 0 0 0 0 14.8 M19.4 4.6a10.5 10.5 0 0 1 0 14.8" {...line} />
        </>
      )}
    </Svg>
  );
}

const styles = StyleSheet.create({
  body: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  old: { opacity: OLD_OPACITY },
  under: { opacity: UNDER_MESSAGE_OPACITY },
  parts: { gap: OBS_GAP, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row' },
  cells: { flexDirection: 'row', flexWrap: 'wrap', gap: OBS_GAP },
  sound: { flexDirection: 'row', gap: 4 },
  soundName: { flexShrink: 1 },
  button: { alignItems: 'center', justifyContent: 'center', padding: 4 },
  beside: { flexDirection: 'row', gap: 8 },
  pressed: { opacity: 0.55 },
  plate: { borderRadius: 10 },
  frame: { borderWidth: 1.5 },
  wordsBeside: { flexShrink: 1 },
  wordsUnder: { alignSelf: 'stretch', marginTop: 4 },
  label: { fontWeight: '500' },
  time: { fontWeight: '700', fontVariant: ['tabular-nums'] },
  scene: { fontWeight: '500', textAlign: 'center', paddingHorizontal: 2 },
  centered: { textAlign: 'center' },
  message: { textAlign: 'center', fontSize: MESSAGE_FONT, lineHeight: lineOf(MESSAGE_FONT) },
});
