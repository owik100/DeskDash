import { memo, useEffect, useId, useMemo, useState, type ReactNode } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

import { useTheme } from '@/hooks/use-theme-preference';
import { useWidgetShape } from '@/hooks/use-widget-style';
import { useCatalogAction } from '@/lib/catalog';
import { useDeskClient } from '@/lib/desk-provider';
import { mediaArtUri, readMediaNow, trackTime, type MediaNow } from '@/lib/media';
import {
  ALBUM_HEIGHT,
  ARTIST_HEIGHT,
  CONTROLS_GAP,
  MEDIA_GAP,
  PROGRESS_HEIGHT,
  SOURCE_HEIGHT,
  VOLUME_NUMBER_WIDTH,
  VOLUME_SCALE,
  mediaLayout,
  playSize,
  titleHeight,
  volumeButtonsWidth,
  type MediaLayout,
} from '@/lib/media-layout';
import { optionBoolean, optionString } from '@/lib/protocol/widget-kinds';
import { useData } from '@/lib/use-data';
import { stepValue, throttle, widgetName, widgetTitle } from '@/lib/widget-logic';
import { PlaceholderWidget } from '@/widgets/placeholder-widget';
import { SliderTrack } from '@/widgets/slider-widget';
import { ON_IMAGE_MUTED, ON_IMAGE_TEXT, WidgetCard, cardInner } from '@/widgets/widget-card';
import { useOptimistic, useWidgetAction } from '@/widgets/widget-hooks';
import { widgetAccent, type WidgetProps } from '@/widgets/widget-props';

/** After a tap play/pause shows the new state this long, unless the PC confirms sooner. */
const HOLD_MS = 1500;
/** How often the volume goes to the PC while dragging, as the slider's. */
const SEND_EVERY_MS = 100;
/** One tap of the volume's − or +. */
const VOLUME_STEP = 5;
const BLUR_RADIUS = 18;

/**
 * kind "media" ("Now playing"): what plays on the PC, its cover as the background, with play/pause, previous and
 * next; the bigger the card, the more it shows (lib/media-layout.ts). Binds and options: lib/protocol/widget-kinds.ts.
 */
export const MediaWidget = memo(function MediaWidget(props: WidgetProps) {
  const key = props.widget.bind.value;
  if (!key) return <PlaceholderWidget {...props} note="bind.value is missing" />;
  return <Media {...props} valueKey={key} />;
});

interface Look {
  text: string;
  muted: string;
  /** prev and next. */
  icon: string;
  /** The play/pause disc and its icon. */
  disc: string;
  discIcon: string;
  /** The progress bar and the volume. */
  fill: string;
  track: string;
}

function Media({ widget, width, height, valueKey }: WidgetProps & { valueKey: string }) {
  const theme = useTheme();
  const client = useDeskClient();
  const value = useData(valueKey);
  const now = readMediaNow(value?.v);
  const accent = widgetAccent(widget, theme);

  const background = optionString(widget, 'background') ?? 'art';
  const showSource = optionBoolean(widget, 'source') ?? true;
  const volumeKey = widget.bind.volume;
  const setVolumeId = widget.bind.setVolume;
  const title = widgetTitle(widget.title);
  const inner = cardInner(width, height, title !== undefined);
  const layout = mediaLayout(inner.width, inner.height, {
    timed: now?.duration != null,
    volume: volumeKey !== undefined && setVolumeId !== undefined,
    source: showSource,
  });

  // A cover that does not load (an old id after a server restart) leaves the plain card.
  const artUri = background !== 'none' && client && now ? mediaArtUri(client.url, now.art) : undefined;
  const [brokenArt, setBrokenArt] = useState<string | undefined>(undefined);
  const onArt = artUri !== undefined && artUri !== brokenArt;
  const look: Look = onArt
    ? { text: ON_IMAGE_TEXT, muted: ON_IMAGE_MUTED, icon: ON_IMAGE_TEXT, disc: '#ffffff', discIcon: '#111111', fill: '#ffffff', track: 'rgba(255, 255, 255, 0.3)' }
    : { text: theme.text, muted: theme.muted, icon: theme.text, disc: accent, discIcon: theme.card, fill: accent, track: theme.track };

  const playPause = useWidgetAction('media.playPause');
  const next = useWidgetAction('media.next');
  const prev = useWidgetAction('media.prev');
  const error = playPause.error ?? next.error ?? prev.error;
  const { shown: playing, hold, release } = useOptimistic(now?.playing ?? null, HOLD_MS);
  const toggle = async () => {
    if (playing === null) return;
    hold(!playing);
    if (!(await playPause.run())) release();
  };

  const controls = (
    <Controls
      button={layout.button}
      mode={layout.mode}
      now={now}
      playing={playing === true}
      look={look}
      onPrev={() => void prev.run()}
      onToggle={() => void toggle()}
      onNext={() => void next.run()}
    />
  );

  return (
    <WidgetCard
      title={title}
      accent={accent}
      width={width}
      height={height}
      badge={value?.stale ? 'stale' : undefined}
      background={onArt ? <Cover uri={artUri} blurred={background === 'blurred'} onError={() => setBrokenArt(artUri)} /> : <Tint color={accent} />}>
      <View style={[styles.body, value?.stale && styles.stale]} accessibilityLabel={widgetName(widget.title, valueKey)}>
        {layout.mode === 'play' && <View style={styles.center}>{controls}</View>}
        {layout.mode === 'beside' && (
          <View style={styles.beside}>
            <TrackText now={now} layout={layout} look={look} error={error} />
            {controls}
          </View>
        )}
        {layout.mode === 'stack' && (
          <View style={styles.stack}>
            {layout.source ? (
              <Text style={[styles.source, { color: look.muted }]} numberOfLines={1}>
                {now?.source.name ?? ''}
              </Text>
            ) : (
              <View />
            )}
            <View>
              <TrackText now={now} layout={layout} look={look} error={error} />
              {layout.progress && now?.duration != null && (
                <Progress position={now.position ?? 0} duration={now.duration} look={look} />
              )}
              <View
                style={[
                  styles.controlsRow,
                  layout.volume === 'buttons' && styles.controlsWithVolume,
                  layout.lines > 0 && { marginTop: MEDIA_GAP },
                ]}>
                {layout.volume === 'buttons' ? (
                  <>
                    <View style={{ width: volumeButtonsWidth(layout.button) }} />
                    {controls}
                    <Volume
                      kind="buttons"
                      valueKey={volumeKey!}
                      setId={setVolumeId!}
                      button={layout.button}
                      width={inner.width}
                      look={look}
                    />
                  </>
                ) : (
                  controls
                )}
              </View>
              {layout.volume === 'slider' && (
                <View style={{ marginTop: MEDIA_GAP }}>
                  <Volume kind="slider" valueKey={volumeKey!} setId={setVolumeId!} button={layout.button} width={inner.width} look={look} />
                </View>
              )}
            </View>
          </View>
        )}
      </View>
    </WidgetCard>
  );
}

/** The cover over the whole card, darkened at the top (the app's name) and more at the bottom (the text). */
function Cover({ uri, blurred, onError }: { uri: string; blurred: boolean; onError: () => void }) {
  // SVG ids are global in the document on the web; useId gives ":r1:", which url(#...) does not accept.
  const scrimId = `scrim${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  return (
    <>
      <Image
        source={{ uri }}
        style={StyleSheet.absoluteFill}
        resizeMode="cover"
        blurRadius={blurred ? BLUR_RADIUS : 0}
        onError={onError}
        accessibilityIgnoresInvertColors
      />
      <Svg style={StyleSheet.absoluteFill} width="100%" height="100%">
        <Defs>
          <LinearGradient id={scrimId} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#000000" stopOpacity={0.4} />
            <Stop offset="0.35" stopColor="#000000" stopOpacity={0.15} />
            <Stop offset="1" stopColor="#000000" stopOpacity={0.78} />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${scrimId})`} />
      </Svg>
    </>
  );
}

/** No cover: a light wash of the accent, so the card still reads as the player. */
function Tint({ color }: { color: string }) {
  return <View style={[StyleSheet.absoluteFill, { backgroundColor: color, opacity: 0.1 }]} />;
}

function TrackText({ now, layout, look, error }: { now: MediaNow | null; layout: MediaLayout; look: Look; error: string | null }) {
  const theme = useTheme();
  if (layout.lines === 0) return null;
  // An app that gives no title (some web players): its name instead.
  const title = now === null ? 'Nothing playing' : now.title || now.source.name || 'Playing';
  const second = error ?? now?.artist ?? (layout.mode === 'beside' ? now?.source.name : undefined);
  return (
    <View style={layout.mode === 'beside' ? styles.besideText : undefined}>
      <Text
        style={[
          styles.title,
          { color: now === null ? look.muted : look.text, fontSize: layout.titleSize, lineHeight: titleHeight(layout.titleSize) },
        ]}
        numberOfLines={1}>
        {title}
      </Text>
      {layout.lines >= 2 && second && (
        <Text style={[styles.artist, { color: error ? theme.critical : look.muted }]} numberOfLines={1}>
          {second}
        </Text>
      )}
      {layout.lines >= 3 && now?.album && !error && (
        <Text style={[styles.album, { color: look.muted }]} numberOfLines={1}>
          {now.album}
        </Text>
      )}
    </View>
  );
}

function Progress({ position, duration, look }: { position: number; duration: number; look: Look }) {
  const share = duration > 0 ? Math.min(1, position / duration) : 0;
  return (
    <View style={styles.progress} accessibilityLabel={`${trackTime(position)} of ${trackTime(duration)}`}>
      <View style={[styles.bar, { backgroundColor: look.track }]}>
        <View style={[styles.barFill, { width: `${share * 100}%`, backgroundColor: look.fill }]} />
      </View>
      <View style={styles.times}>
        <Text style={[styles.time, { color: look.muted }]}>{trackTime(position)}</Text>
        <Text style={[styles.time, { color: look.muted }]}>{trackTime(duration)}</Text>
      </View>
    </View>
  );
}

interface ControlsProps {
  button: number;
  mode: MediaLayout['mode'];
  now: MediaNow | null;
  playing: boolean;
  look: Look;
  onPrev: () => void;
  onToggle: () => void;
  onNext: () => void;
}

/** Previous, play/pause and next; only play/pause on a small card. What the app does not offer is dimmed. */
function Controls({ button, mode, now, playing, look, onPrev, onToggle, onNext }: ControlsProps) {
  const disc = playSize(button);
  const play = (
    <ControlButton size={disc} label={playing ? 'Pause' : 'Play'} enabled={now?.canPlayPause === true} onPress={onToggle}>
      <View style={[styles.disc, { width: disc, height: disc, borderRadius: disc / 2, backgroundColor: look.disc }]}>
        <Icon name={playing ? 'pause' : 'play'} size={disc * 0.5} color={look.discIcon} />
      </View>
    </ControlButton>
  );
  if (mode === 'play') return play;
  return (
    <View style={styles.controls}>
      <ControlButton size={button} label="Previous track" enabled={now?.canPrev === true} onPress={onPrev}>
        <Icon name="prev" size={button * 0.62} color={look.icon} />
      </ControlButton>
      {play}
      <ControlButton size={button} label="Next track" enabled={now?.canNext === true} onPress={onNext}>
        <Icon name="next" size={button * 0.62} color={look.icon} />
      </ControlButton>
    </View>
  );
}

function ControlButton({
  size,
  label,
  enabled,
  onPress,
  children,
}: {
  size: number;
  label: string;
  enabled: boolean;
  onPress: () => void;
  children: ReactNode;
}) {
  return (
    <Pressable
      onPress={enabled ? onPress : undefined}
      disabled={!enabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !enabled }}
      hitSlop={4}
      style={({ pressed }) => [styles.button, { width: size, height: size, opacity: !enabled ? 0.35 : pressed ? 0.6 : 1 }]}>
      {children}
    </Pressable>
  );
}

type IconName = 'play' | 'pause' | 'prev' | 'next' | 'minus' | 'plus';

/** Flat icons on a 24 grid: filled triangles and bars with rounded corners. */
function Icon({ name, size, color }: { name: IconName; size: number; color: string }) {
  const paths: Record<IconName, string> = {
    play: 'M8 5.6v12.8c0 .8.9 1.3 1.6.8l9.6-6.4c.6-.4.6-1.2 0-1.6L9.6 4.8C8.9 4.3 8 4.8 8 5.6z',
    pause: 'M6.5 5h3.5v14H6.5zM14 5h3.5v14H14z',
    prev: 'M6 5h2.5v14H6zM19 6.2v11.6c0 .8-.9 1.3-1.6.8l-7.9-5.8c-.6-.4-.6-1.2 0-1.6l7.9-5.8c.7-.5 1.6 0 1.6.8z',
    next: 'M15.5 5H18v14h-2.5zM5 6.2v11.6c0 .8.9 1.3 1.6.8l7.9-5.8c.6-.4.6-1.2 0-1.6L6.6 5.4C5.9 4.9 5 5.4 5 6.2z',
    minus: 'M5 10.8h14v2.4H5z',
    plus: 'M5 10.8h14v2.4H5zM10.8 5h2.4v14h-2.4z',
  };
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d={paths[name]} fill={color} strokeLinejoin="round" />
    </Svg>
  );
}

/** The volume (bind.volume, set by bind.setVolume): − 40 + at the right of the controls, or a slider. */
function Volume({
  kind,
  valueKey,
  setId,
  button,
  width,
  look,
}: {
  kind: 'buttons' | 'slider';
  valueKey: string;
  setId: string;
  button: number;
  width: number;
  look: Look;
}) {
  const shape = useWidgetShape();
  const value = useData(valueKey);
  const actionInfo = useCatalogAction(setId);
  const { run } = useWidgetAction(setId);
  const min = actionInfo?.value?.min ?? 0;
  const max = actionInfo?.value?.max ?? 100;
  const server = typeof value?.v === 'number' ? value.v : null;
  const { shown, hold } = useOptimistic(server, HOLD_MS);
  const [drag, setDrag] = useState<number | null>(null);
  const current = drag ?? shown;
  const send = useMemo(() => throttle<number>(v => void run(v), SEND_EVERY_MS), [run]);
  useEffect(() => () => send.flush(), [send]);

  if (kind === 'slider') {
    return (
      <SliderTrack
        value={current}
        min={min}
        max={max}
        step={1}
        width={width}
        color={look.fill}
        track={look.track}
        thumb={look.fill}
        thumbSize={shape.slider.thumb}
        trackSize={shape.slider.track}
        thumbOutline={false}
        onStart={() => {}}
        onChange={v => {
          setDrag(v);
          send(v);
        }}
        onEnd={v => {
          send(v);
          send.flush();
          hold(v);
          setDrag(null);
        }}
      />
    );
  }

  const size = Math.round(button * VOLUME_SCALE);
  const tap = (direction: 1 | -1) => {
    if (current === null) return;
    const next = stepValue(current, direction, VOLUME_STEP, min, max);
    if (next === current) return;
    hold(next);
    void run(next);
  };
  return (
    <View style={styles.volume}>
      <ControlButton size={size} label="Volume down" enabled={current !== null && current > min} onPress={() => tap(-1)}>
        <Icon name="minus" size={size * 0.6} color={look.icon} />
      </ControlButton>
      <Text style={[styles.volumeNumber, { color: look.muted }]} numberOfLines={1}>
        {current === null ? '—' : Math.round(current)}
      </Text>
      <ControlButton size={size} label="Volume up" enabled={current !== null && current < max} onPress={() => tap(1)}>
        <Icon name="plus" size={size * 0.6} color={look.icon} />
      </ControlButton>
    </View>
  );
}

const styles = StyleSheet.create({
  body: { flex: 1 },
  stale: { opacity: 0.45 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  beside: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 },
  besideText: { flex: 1 },
  stack: { flex: 1, justifyContent: 'space-between' },
  source: { fontSize: 10, lineHeight: SOURCE_HEIGHT, fontWeight: '600', letterSpacing: 1, textTransform: 'uppercase' },
  title: { fontWeight: '700' },
  artist: { fontSize: 12, lineHeight: ARTIST_HEIGHT, fontWeight: '500' },
  album: { fontSize: 11, lineHeight: ALBUM_HEIGHT },
  progress: { height: PROGRESS_HEIGHT, marginTop: MEDIA_GAP, justifyContent: 'space-between', paddingTop: 2 },
  bar: { height: 3, borderRadius: 1.5, overflow: 'hidden' },
  barFill: { height: 3 },
  times: { flexDirection: 'row', justifyContent: 'space-between' },
  time: { fontSize: 10, lineHeight: 12, fontVariant: ['tabular-nums'] },
  controlsRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  // The volume at the right and as much room at the left, so the controls stay in the middle.
  controlsWithVolume: { justifyContent: 'space-between' },
  controls: { flexDirection: 'row', alignItems: 'center', gap: CONTROLS_GAP },
  button: { alignItems: 'center', justifyContent: 'center' },
  disc: { alignItems: 'center', justifyContent: 'center' },
  volume: { flexDirection: 'row', alignItems: 'center' },
  volumeNumber: { width: VOLUME_NUMBER_WIDTH, textAlign: 'center', fontSize: 11, fontWeight: '600', fontVariant: ['tabular-nums'] },
});
