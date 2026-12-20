import { memo, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Image, PanResponder, Pressable, StyleSheet, Text, View, useWindowDimensions, type TextStyle } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

import { useTheme } from '@/hooks/use-theme-preference';
import { useWidgetShape } from '@/hooks/use-widget-style';
import { useCatalogAction } from '@/lib/catalog';
import { coverCard, coverShade } from '@/lib/cover-colors';
import { useDeskClient } from '@/lib/desk-provider';
import {
  SEEK_NEAR,
  mediaArtUri,
  readMediaNow,
  seekSeconds,
  shownPosition,
  sourceChoices,
  trackTime,
  volumeOwner,
  type MediaNow,
} from '@/lib/media';
import {
  ALBUM_HEIGHT,
  ARTIST_HEIGHT,
  CONTROLS_GAP,
  COVER_GAP,
  MEDIA_GAP,
  PROGRESS_HEIGHT,
  SOURCE_HEIGHT,
  VOLUME_BUTTONS_ICON,
  VOLUME_ICON,
  VOLUME_NUMBER_WIDTH,
  besideRightWidth,
  coverSquare,
  sliderBesideWidth,
  mediaLayout,
  playSize,
  scaled,
  volumeButtonSize,
  titleHeight,
  type MediaLayout,
} from '@/lib/media-layout';
import { optionBoolean, optionNumber, optionString } from '@/lib/protocol/widget-kinds';
import { useData } from '@/lib/use-data';
import { REPEAT_AFTER_MS, REPEAT_EVERY_MS, stepValue, throttle, widgetName, widgetTitle } from '@/lib/widget-logic';
import { PlaceholderWidget } from '@/widgets/placeholder-widget';
import { OptionSheet } from '@/widgets/select-widget';
import { SliderTrack } from '@/widgets/slider-widget';
import { ON_IMAGE_MUTED, ON_IMAGE_TEXT, WidgetCard, cardInner } from '@/widgets/widget-card';
import { useOptimistic, useWidgetAction } from '@/widgets/widget-hooks';
import { widgetAccent, type WidgetProps } from '@/widgets/widget-props';

/** Letters over a cover get a soft dark shadow, so they read on a light one too. */
const ON_ART_SHADOW: TextStyle = { textShadowColor: 'rgba(0, 0, 0, 0.6)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 3 };
/** The artist and the other small text over a cover: lighter than ON_IMAGE_MUTED, as it is small. */
const ON_ART_SECOND = 'rgba(255, 255, 255, 0.88)';

/**
 * The PC's volume, for a card with volumeOf "pc" or an app without its own; no binds. The app's own volume is
 * media.now's, set by APP_VOLUME. The volumeAs option turns either off.
 */
const MEDIA_VOLUME = { valueKey: 'audio.volume', setId: 'audio.setVolume' } as const;
const APP_VOLUME = 'media.setVolume';
const SET_SOURCE = 'media.setSource';

/** After a tap play/pause shows the new state this long, unless the PC confirms sooner. */
const HOLD_MS = 1500;
/** How often the volume goes to the PC while dragging, as the slider's. */
const SEND_EVERY_MS = 100;
const BLUR_RADIUS = 18;
/** At least this dark at the top of a cover under a title. */
const TITLE_SCRIM = 0.65;
/** A new track's color fades in over the last one's this long. */
const COLOR_FADE_MS = 300;

/**
 * kind "media" ("Now playing"): what plays on the PC, its cover as the background or a small square, with
 * play/pause, previous and next; the bigger the card, the more it shows (lib/media-layout.ts). Binds and options:
 * lib/protocol/widget-kinds.ts.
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
  /** Over a cover: a shadow under the letters. */
  shadow?: TextStyle;
  /** An error under the title; left out: the theme's critical color. */
  error?: string;
  /** The text scale of the layout: the phone's text size, kept to what the card takes. */
  scale: number;
}

/**
 * A text's size and line height at the layout's text scale. The text itself does not scale (allowFontScaling false):
 * the layout has already made room for this size, so a big text setting cannot push lines over each other.
 */
function sized(look: Look, fontSize: number, lineHeight: number): TextStyle {
  return { fontSize: scaled(fontSize, look.scale), lineHeight: scaled(lineHeight, look.scale) };
}

function Media({ widget, width, height, valueKey }: WidgetProps & { valueKey: string }) {
  const theme = useTheme();
  const client = useDeskClient();
  const { fontScale } = useWindowDimensions();
  const value = useData(valueKey);
  const now = readMediaNow(value?.v);
  const accent = widgetAccent(widget, theme);

  const background = optionString(widget, 'background') ?? 'art';
  const volumeOption = optionString(widget, 'volumeAs');
  const volumeAs = volumeOption === 'buttons' ? 'buttons' : 'slider';
  // One tap of the volume's − or +.
  const volumeStep = optionNumber(widget, 'volumeStep') ?? 1;
  const showSource = optionBoolean(widget, 'source') ?? true;
  // The cover's color (read on the PC), when the widget takes it; none without a cover: then the accent.
  const colorFromCover = optionBoolean(widget, 'coverColor') ?? true;
  const coverColor = colorFromCover ? (now?.color ?? null) : null;
  const cardColor = colorFromCover ? (coverColor ?? accent) : null;
  const volumeOf = optionString(widget, 'volumeOf') === 'pc' ? 'pc' : 'app';
  const volumeAction = useCatalogAction(MEDIA_VOLUME.setId);
  const appVolumeAction = useCatalogAction(APP_VOLUME);
  const owner =
    volumeOption === 'off' ? null : volumeOwner(now, volumeOf, appVolumeAction?.state === 'available', volumeAction?.state === 'available');
  const title = widgetTitle(widget.title);
  const inner = cardInner(width, height, title !== undefined);
  // The small square cover takes its part of the card; the rest is laid out as a card of its own.
  const square = background === 'square' ? coverSquare(inner.width, inner.height) : null;
  const room = square ? { width: square.restWidth, height: square.restHeight } : inner;
  const layout = mediaLayout(room.width, room.height, {
    timed: now?.duration != null,
    volume: owner !== null,
    source: showSource,
    fontScale,
    volumeAs,
  });

  // A cover that does not load (an old id after a server restart) leaves the plain card.
  const artUri = (background === 'art' || background === 'blurred' || square) && client && now ? mediaArtUri(client.url, now.art) : undefined;
  const [brokenArt, setBrokenArt] = useState<string | undefined>(undefined);
  const artLoads = artUri !== undefined && artUri !== brokenArt;
  // The text and the controls over the cover (as the background).
  const onArt = artLoads && !square;
  // Over the cover the color tints the shade under the text; else the card is in the color, darkened for white
  // controls: the player looks the same in the light and the dark theme, as it does in the editor's preview.
  const shade = coverColor !== null && onArt ? (coverShade(coverColor) ?? undefined) : undefined;
  const card = cardColor !== null && !onArt ? coverCard(cardColor, 'dark') : null;
  const look: Look = onArt
    ? {
        text: ON_IMAGE_TEXT,
        muted: ON_ART_SECOND,
        icon: ON_IMAGE_TEXT,
        disc: '#ffffff',
        discIcon: '#111111',
        fill: '#ffffff',
        track: 'rgba(255, 255, 255, 0.35)',
        shadow: ON_ART_SHADOW,
        scale: layout.textScale,
      }
    : card
      ? { text: card.text, muted: card.muted, icon: card.text, disc: card.text, discIcon: card.background, fill: card.text, track: card.track, error: card.text, scale: layout.textScale }
      : { text: theme.text, muted: theme.muted, icon: theme.text, disc: accent, discIcon: theme.card, fill: accent, track: theme.track, scale: layout.textScale };

  const playPause = useWidgetAction('media.playPause');
  const next = useWidgetAction('media.next');
  const prev = useWidgetAction('media.prev');
  const seekAction = useWidgetAction('media.seek');
  // Seeking needs the app to offer it and a server that knows media.seek (0.3.0 on).
  const seekInfo = useCatalogAction('media.seek');
  const seek = now?.canSeek && seekInfo?.state === 'available' ? (seconds: number) => void seekAction.run(seconds) : undefined;
  // The apps to choose from, when there is more than one and the PC lets the card choose (0.3.0 on).
  const setSource = useWidgetAction(SET_SOURCE);
  const setSourceInfo = useCatalogAction(SET_SOURCE);
  const choices = now && setSourceInfo?.state === 'available' ? sourceChoices(now) : null;
  const [picking, setPicking] = useState(false);
  const error = playPause.error ?? next.error ?? prev.error ?? seekAction.error ?? setSource.error;
  const { shown: playing, hold, release } = useOptimistic(now?.playing ?? null, HOLD_MS);
  const toggle = async () => {
    if (playing === null) return;
    hold(!playing);
    if (!(await playPause.run())) release();
  };

  const volume = layout.volume !== 'none' && owner ? { owner, appValue: now?.volume ?? null, step: volumeStep } : undefined;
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

  const body = (
    <MediaBody
      layout={layout}
      now={now}
      look={look}
      error={error}
      controls={controls}
      onArt={onArt}
      width={room.width}
      volume={volume}
      seek={seek}
      onPickSource={choices ? () => setPicking(true) : undefined}
    />
  );

  return (
    <>
      <WidgetCard
        title={title}
        accent={card ? card.text : accent}
        width={width}
        height={height}
        badge={value?.stale ? 'stale' : undefined}
        onImage={onArt}
        ink={card ? { muted: card.muted, line: card.line } : undefined}
        background={
          onArt ? (
            <Cover
              uri={artUri}
              blurred={background === 'blurred'}
              mode={layout.mode}
              titled={title !== undefined}
              shade={shade}
              width={width}
              height={height}
              onError={() => setBrokenArt(artUri)}
            />
          ) : card ? (
            <ColorFill color={card.background} />
          ) : (
            <Tint color={accent} />
          )
        }>
        <View style={[styles.body, value?.stale && styles.stale]} accessibilityLabel={widgetName(widget.title, valueKey)}>
          {square ? (
            <View style={square.side === 'left' ? styles.squareLeft : styles.squareTop}>
              <SquareCover size={square.size} uri={artLoads ? artUri : undefined} color={card ? card.text : accent} onError={() => setBrokenArt(artUri)} />
              <View style={{ width: square.restWidth, height: square.restHeight }}>{body}</View>
            </View>
          ) : (
            body
          )}
        </View>
      </WidgetCard>
      {picking && choices && (
        <OptionSheet
          title="App playing"
          options={choices.options}
          selected={choices.selected}
          accent={accent}
          onChoose={option => {
            setPicking(false);
            void setSource.run(option.id);
          }}
          onClose={() => setPicking(false)}
        />
      )}
    </>
  );
}

/** The card's content in the room of the layout: the whole card, or what the small cover leaves. */
function MediaBody({
  layout,
  now,
  look,
  error,
  controls,
  onArt,
  width,
  volume,
  seek,
  onPickSource,
}: {
  layout: MediaLayout;
  now: MediaNow | null;
  look: Look;
  error: string | null;
  controls: ReactNode;
  onArt: boolean;
  width: number;
  volume: VolumeSource | undefined;
  /** Goes to a place in the track; undefined when the app does not let it. */
  seek: ((seconds: number) => void) | undefined;
  /** Opens the list of apps to choose from; undefined when there is nothing to choose. */
  onPickSource: (() => void) | undefined;
}) {
  const sourceText = (
    <Text
      style={[styles.source, sized(look, 10, SOURCE_HEIGHT), look.shadow, { color: onArt ? ON_IMAGE_MUTED : look.muted }, onPickSource && styles.sourcePickable]}
      numberOfLines={1}
      allowFontScaling={false}>
      {now?.source.name ?? ''}
    </Text>
  );
  const stackControls = (
    <View style={[styles.controlsRow, layout.lines > 0 && { marginTop: MEDIA_GAP }]}>
      {layout.volume !== 'none' && volume ? (
        <>
          {/* The controls in the middle of what the volume leaves; the volume at the right. */}
          <View style={styles.controlsBeside}>{controls}</View>
          <Volume
            kind={layout.volume}
            {...volume}
            button={layout.button}
            width={layout.volume === 'slider' ? sliderBesideWidth(width, layout.button) : width}
            look={look}
          />
        </>
      ) : (
        controls
      )}
    </View>
  );
  return (
    <>
      {layout.mode === 'play' && <View style={styles.center}>{controls}</View>}
      {layout.mode === 'beside' && (
        <View style={styles.beside}>
          <TrackText now={now} layout={layout} look={look} error={error} />
          {layout.volume !== 'none' && volume ? (
            <View style={styles.besideControls}>
              {controls}
              <Volume
                kind={layout.volume}
                {...volume}
                button={layout.button}
                width={layout.volume === 'slider' ? sliderBesideWidth(besideRightWidth(width), layout.button) : width}
                look={look}
              />
            </View>
          ) : (
            controls
          )}
        </View>
      )}
      {layout.mode === 'stack' && (
        <View style={[styles.stack, now === null && styles.stackEmpty]}>
          {now === null ? (
            <>
              {/* Nothing playing: the text in the middle of the room above the controls, instead of just over them. */}
              <View style={styles.emptyCenter}>
                {layout.lines > 0 && (
                  <Text
                    style={[styles.title, sized(look, layout.titleSize, titleHeight(layout.titleSize)), look.shadow, styles.nothing, { color: look.muted }]}
                    numberOfLines={1}
                    allowFontScaling={false}>
                    Nothing playing
                  </Text>
                )}
              </View>
              {stackControls}
            </>
          ) : (
            <>
              {layout.source && onPickSource ? (
                <Pressable
                  onPress={onPickSource}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel={`Playing in ${now.source.name}. Choose the app`}
                  style={({ pressed }) => [styles.sourceRow, pressed && styles.pressed]}>
                  {sourceText}
                  <Icon name="down" size={scaled(10, look.scale)} color={onArt ? ON_IMAGE_MUTED : look.muted} />
                </Pressable>
              ) : layout.source ? (
                sourceText
              ) : (
                <View />
              )}
              <View>
                <TrackText now={now} layout={layout} look={look} error={error} />
                {layout.progress && now.duration != null && (
                  <Progress position={now.position ?? 0} duration={now.duration} look={look} onSeek={seek} />
                )}
                {stackControls}
              </View>
            </>
          )}
        </View>
      )}
    </>
  );
}

/** The small square cover; without one (none, or it does not load), a square of the accent with a note. */
function SquareCover({ size, uri, color, onError }: { size: number; uri: string | undefined; color: string; onError: () => void }) {
  const radius = Math.max(6, Math.round(size * 0.08));
  if (uri === undefined) {
    return (
      <View style={[styles.squareEmpty, { width: size, height: size, borderRadius: radius }]}>
        <View style={[StyleSheet.absoluteFill, { backgroundColor: color, opacity: 0.18, borderRadius: radius }]} />
        <Icon name="note" size={size * 0.42} color={color} />
      </View>
    );
  }
  return (
    <Image
      source={{ uri }}
      style={{ width: size, height: size, borderRadius: radius }}
      resizeMode="cover"
      onError={onError}
      accessibilityIgnoresInvertColors
    />
  );
}

/**
 * The cover over the whole card, darkened where the text is: in a stack a little at the top (the app's name) and much
 * at the bottom (title, artist, controls); beside the controls from the left (the text); only play/pause, evenly.
 */
const SCRIMS: Record<MediaLayout['mode'], { x2: string; y2: string; stops: readonly [number, number][] }> = {
  stack: { x2: '0', y2: '1', stops: [[0, 0.5], [0.3, 0.2], [0.5, 0.35], [1, 0.88]] },
  beside: { x2: '1', y2: '0', stops: [[0, 0.82], [0.55, 0.6], [1, 0.45]] },
  play: { x2: '0', y2: '1', stops: [[0, 0.3], [1, 0.45]] },
};

function Cover({
  uri,
  blurred,
  mode,
  titled,
  shade,
  width,
  height,
  onError,
}: {
  uri: string;
  blurred: boolean;
  mode: MediaLayout['mode'];
  titled: boolean;
  /** The scrim's color (the cover's, made dark); left out: black. */
  shade: string | undefined;
  /** The card's size: the scrim is drawn at it in px. */
  width: number;
  height: number;
  onError: () => void;
}) {
  const base = SCRIMS[mode];
  // A title at the top: darker there too (a top-to-bottom scrim; beside, the left is dark already).
  const scrim = titled && base.y2 === '1' ? { ...base, stops: base.stops.map(([at, opacity]) => [at, at === 0 ? Math.max(opacity, TITLE_SCRIM) : opacity] as [number, number]) } : base;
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
      {/*
        In px and drawn anew at each size (key): with "100%" Android kept the scrim of the card's old size when the
        card was resized, a darker box at its top left.
      */}
      <Svg key={`${width}x${height}`} style={StyleSheet.absoluteFill} width={width} height={height}>
        <Defs>
          <LinearGradient id={scrimId} x1="0" y1="0" x2={scrim.x2} y2={scrim.y2}>
            {scrim.stops.map(([offset, opacity]) => (
              <Stop key={offset} offset={String(offset)} stopColor={shade ?? '#000000'} stopOpacity={opacity} />
            ))}
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width={width} height={height} fill={`url(#${scrimId})`} />
      </Svg>
    </>
  );
}

/** The card in the cover's color; a new track's color fades in over the last one's. */
function ColorFill({ color }: { color: string }) {
  const [colors, setColors] = useState({ before: color, now: color });
  if (colors.now !== color) setColors({ before: colors.now, now: color });
  return (
    <>
      <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.before }]} />
      <Animated.View key={colors.now} entering={FadeIn.duration(COLOR_FADE_MS)} style={[StyleSheet.absoluteFill, { backgroundColor: colors.now }]} />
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
        style={[styles.title, sized(look, layout.titleSize, titleHeight(layout.titleSize)), look.shadow, now === null ? [styles.nothing, { color: look.muted }] : { color: look.text }]}
        numberOfLines={1}
        allowFontScaling={false}>
        {title}
      </Text>
      {layout.lines >= 2 && second && (
        <Text
          style={[styles.artist, sized(look, 12, ARTIST_HEIGHT), look.shadow, { color: error ? (look.error ?? theme.critical) : look.muted }]}
          numberOfLines={1}
          allowFontScaling={false}>
          {second}
        </Text>
      )}
      {layout.lines >= 3 && now?.album && !error && (
        <Text style={[styles.album, sized(look, 11, ALBUM_HEIGHT), look.shadow, { color: look.muted }]} numberOfLines={1} allowFontScaling={false}>
          {now.album}
        </Text>
      )}
    </View>
  );
}

/** How long the bar waits for the PC to report the place it was sent to, before it shows the PC's place again. */
const SEEK_HOLD_MS = 3000;
/** The dot at the end of a bar that can be dragged, and while it is dragged. */
const SEEK_DOT = 9;
const SEEK_DOT_DRAGGED = 14;
/** The bar takes touches a bit above and under it too: it is thin. */
const SEEK_SLOP = { top: 12, bottom: 6, left: 6, right: 6 };

/**
 * How far the track is, with the times. When the app lets it (onSeek), a dot at its end and a touch or a drag on it
 * goes to that place, sent when the finger lifts; the bar stays there until the PC reports it.
 */
function Progress({ position, duration, look, onSeek }: { position: number; duration: number; look: Look; onSeek?: (seconds: number) => void }) {
  const [drag, setDrag] = useState<number | null>(null);
  const [sent, setSent] = useState<number | null>(null);
  const width = useRef(0);
  const latest = useRef({ duration, onSeek });
  useLayoutEffect(() => {
    latest.current = { duration, onSeek };
  });

  // The PC got there (or did not, in time): its place again.
  useEffect(() => {
    if (sent === null) return;
    if (Math.abs(position - sent) <= SEEK_NEAR) {
      setSent(null);
      return;
    }
    const timer = setTimeout(() => setSent(null), SEEK_HOLD_MS);
    return () => clearTimeout(timer);
  }, [position, sent]);

  const responder = useMemo(() => {
    const at = (x: number) => seekSeconds(x, width.current, latest.current.duration);
    let last = 0;
    // Where the bar starts on the screen: the move is read from the page, as the finger may leave the bar.
    let origin = 0;
    return PanResponder.create({
      onStartShouldSetPanResponder: () => latest.current.onSeek !== undefined,
      onMoveShouldSetPanResponder: () => latest.current.onSeek !== undefined,
      onPanResponderTerminationRequest: () => false,
      onShouldBlockNativeResponder: () => true,
      onPanResponderGrant: event => {
        // locationX is relative to the bar: its children take no touches.
        origin = event.nativeEvent.pageX - event.nativeEvent.locationX;
        last = at(event.nativeEvent.locationX);
        setDrag(last);
      },
      onPanResponderMove: (_event, gesture) => {
        last = at(gesture.moveX - origin);
        setDrag(last);
      },
      onPanResponderRelease: () => {
        latest.current.onSeek?.(last);
        setSent(last);
        setDrag(null);
      },
      onPanResponderTerminate: () => setDrag(null),
    });
  }, []);

  const shown = shownPosition(position, drag, sent);
  const share = duration > 0 ? Math.min(1, shown / duration) : 0;
  const dot = drag !== null ? SEEK_DOT_DRAGGED : SEEK_DOT;
  return (
    <View
      style={[styles.progress, { height: scaled(PROGRESS_HEIGHT, look.scale) }]}
      accessibilityLabel={`${trackTime(shown)} of ${trackTime(duration)}`}
      hitSlop={onSeek ? SEEK_SLOP : undefined}
      onLayout={event => {
        width.current = event.nativeEvent.layout.width;
      }}
      {...(onSeek ? responder.panHandlers : {})}>
      <View pointerEvents="none" style={[styles.bar, { backgroundColor: look.track }]}>
        <View style={[styles.barFill, { width: `${share * 100}%`, backgroundColor: look.fill }]} />
      </View>
      {onSeek && (
        <View
          pointerEvents="none"
          style={[
            styles.seekDot,
            { width: dot, height: dot, borderRadius: dot / 2, top: 2 + 1.5 - dot / 2, left: `${share * 100}%`, marginLeft: -dot / 2, backgroundColor: look.fill },
          ]}
        />
      )}
      <View pointerEvents="none" style={styles.times}>
        <Text style={[styles.time, sized(look, 10, 12), look.shadow, { color: look.muted }]} allowFontScaling={false}>
          {trackTime(shown)}
        </Text>
        <Text style={[styles.time, sized(look, 10, 12), look.shadow, { color: look.muted }]} allowFontScaling={false}>
          {trackTime(duration)}
        </Text>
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
  dimmed = !enabled,
  onPress,
  onPressIn,
  onPressOut,
  children,
}: {
  size: number;
  label: string;
  enabled: boolean;
  /** Drawn faded, e.g. − and + at the end of the volume's range; still pressable, so letting go counts. */
  dimmed?: boolean;
  onPress?: () => void;
  onPressIn?: () => void;
  onPressOut?: () => void;
  children: ReactNode;
}) {
  return (
    <Pressable
      onPress={enabled ? onPress : undefined}
      onPressIn={enabled ? onPressIn : undefined}
      onPressOut={enabled ? onPressOut : undefined}
      disabled={!enabled}
      cancelable={onPressIn === undefined}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !enabled }}
      hitSlop={4}
      style={({ pressed }) => [styles.button, { width: size, height: size, opacity: dimmed ? 0.35 : pressed ? 0.6 : 1 }]}>
      {children}
    </Pressable>
  );
}

type IconName = 'play' | 'pause' | 'prev' | 'next' | 'minus' | 'plus' | 'note' | 'down';

/** Flat icons on a 24 grid: filled triangles and bars with rounded corners. */
function Icon({ name, size, color }: { name: IconName; size: number; color: string }) {
  const paths: Record<IconName, string> = {
    play: 'M8 5.6v12.8c0 .8.9 1.3 1.6.8l9.6-6.4c.6-.4.6-1.2 0-1.6L9.6 4.8C8.9 4.3 8 4.8 8 5.6z',
    pause: 'M6.5 5h3.5v14H6.5zM14 5h3.5v14H14z',
    prev: 'M6 5h2.5v14H6zM19 6.2v11.6c0 .8-.9 1.3-1.6.8l-7.9-5.8c-.6-.4-.6-1.2 0-1.6l7.9-5.8c.7-.5 1.6 0 1.6.8z',
    next: 'M15.5 5H18v14h-2.5zM5 6.2v11.6c0 .8.9 1.3 1.6.8l7.9-5.8c.6-.4.6-1.2 0-1.6L6.6 5.4C5.9 4.9 5 5.4 5 6.2z',
    minus: 'M5 10.8h14v2.4H5z',
    plus: 'M5 10.8h14v2.4H5zM10.8 5h2.4v14h-2.4z',
    note: 'M9 6.2v9.4a2.8 2.8 0 1 0 2 2.7V9.6l7-1.6v5.6a2.8 2.8 0 1 0 2 2.7V3.6z',
    down: 'M5.6 8.5h12.8c.9 0 1.3 1 .7 1.7l-6.4 6.6c-.4.4-1 .4-1.4 0l-6.4-6.6c-.6-.7-.2-1.7.7-1.7z',
  };
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d={paths[name]} fill={color} strokeLinejoin="round" />
    </Svg>
  );
}

/** Whose volume the card shows and the app's own (media.now's), with the step of − and +. */
interface VolumeSource {
  owner: 'app' | 'pc';
  appValue: number | null;
  step: number;
}

/**
 * The volume (the app's own, or the PC's: VolumeSource), after a speaker: − 40 + (each tap by the step), or a slider
 * with the number.
 */
function Volume({
  kind,
  owner,
  appValue,
  step,
  button,
  width,
  look,
}: VolumeSource & {
  kind: 'buttons' | 'slider';
  button: number;
  width: number;
  look: Look;
}) {
  const shape = useWidgetShape();
  const pcValue = useData(owner === 'pc' ? MEDIA_VOLUME.valueKey : undefined);
  const setId = owner === 'pc' ? MEDIA_VOLUME.setId : APP_VOLUME;
  const actionInfo = useCatalogAction(setId);
  const { run } = useWidgetAction(setId);
  const min = actionInfo?.value?.min ?? 0;
  const max = actionInfo?.value?.max ?? 100;
  const server = owner === 'pc' ? (typeof pcValue?.v === 'number' ? pcValue.v : null) : appValue;
  const whose = owner === 'pc' ? 'PC volume' : 'App volume';
  const { shown, hold } = useOptimistic(server, HOLD_MS);
  const [drag, setDrag] = useState<number | null>(null);
  // While − or + is held, the taps decide; values from the PC wait (no jumping back and forth).
  const [pressing, setPressing] = useState<number | null>(null);
  const current = drag ?? pressing ?? shown;
  const send = useMemo(() => throttle<number>(v => void run(v), SEND_EVERY_MS), [run]);
  // The timers read the newest value from here; moved: whether the taps changed it since the button went down.
  const latest = useRef(current);
  useLayoutEffect(() => {
    latest.current = current;
  });
  const moved = useRef(false);
  const timers = useRef<{ after?: ReturnType<typeof setTimeout>; every?: ReturnType<typeof setInterval> }>({});
  const stopRepeat = () => {
    clearTimeout(timers.current.after);
    clearInterval(timers.current.every);
    timers.current = {};
  };
  // A new sender (the action changed) or the card going: what is waiting still goes to the PC.
  useEffect(() => () => send.flush(), [send]);
  useEffect(() => () => stopRepeat(), []);

  const number = (
    <Text style={[styles.volumeNumber, look.shadow, { color: look.muted }]} numberOfLines={1} allowFontScaling={false}>
      {current === null ? '—' : Math.round(current)}
    </Text>
  );

  if (kind === 'slider') {
    // A speaker before it and the number after it, so it reads as the volume (and not as the track's time).
    return (
      <View style={styles.volume}>
        <Speaker size={VOLUME_ICON} color={look.muted} />
        <View style={{ width: SLIDER_SIDE_GAP }} />
        <SliderTrack
          value={current}
          min={min}
          max={max}
          step={1}
          width={width - VOLUME_ICON - SLIDER_SIDE_GAP - VOLUME_NUMBER_WIDTH}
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
        {number}
      </View>
    );
  }

  const size = volumeButtonSize(button);
  const move = (direction: 1 | -1) => {
    if (latest.current === null) return;
    const next = stepValue(latest.current, direction, step, min, max);
    if (next === latest.current) return;
    latest.current = next;
    moved.current = true;
    setPressing(next);
    send(next);
  };
  const press = (direction: 1 | -1) => {
    stopRepeat();
    move(direction);
    // Held down, it keeps going after a moment, like fast taps, until the finger lifts or the range's end.
    timers.current.after = setTimeout(() => {
      timers.current.every = setInterval(() => move(direction), REPEAT_EVERY_MS);
    }, REPEAT_AFTER_MS);
  };
  const release = () => {
    stopRepeat();
    send.flush();
    if (moved.current && latest.current !== null) hold(latest.current);
    moved.current = false;
    setPressing(null);
  };
  const canPress = current !== null;
  return (
    <View style={styles.volume}>
      <Speaker size={VOLUME_BUTTONS_ICON} color={look.muted} />
      <View style={{ width: 2 }} />
      <ControlButton
        size={size}
        label={`${whose} down`}
        enabled={canPress}
        dimmed={!canPress || current <= min}
        onPressIn={() => press(-1)}
        onPressOut={release}>
        <Icon name="minus" size={size * 0.6} color={look.icon} />
      </ControlButton>
      {number}
      <ControlButton
        size={size}
        label={`${whose} up`}
        enabled={canPress}
        dimmed={!canPress || current >= max}
        onPressIn={() => press(1)}
        onPressOut={release}>
        <Icon name="plus" size={size * 0.6} color={look.icon} />
      </ControlButton>
    </View>
  );
}

/** Between the speaker and the slider. */
const SLIDER_SIDE_GAP = 4;

/** A speaker with one wave, stroked: the volume slider's sign. */
function Speaker({ size, color }: { size: number; color: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessibilityElementsHidden importantForAccessibility="no">
      <Path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill={color} />
      <Path d="M15.5 9a4.5 4.5 0 0 1 0 6 M18 6.5a8 8 0 0 1 0 11" stroke={color} strokeWidth={1.8} strokeLinecap="round" fill="none" />
    </Svg>
  );
}

const styles = StyleSheet.create({
  body: { flex: 1 },
  // "Nothing playing" in the middle of its line.
  nothing: { textAlign: 'center' },
  squareLeft: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: COVER_GAP },
  squareTop: { flex: 1, alignItems: 'center', gap: COVER_GAP },
  squareEmpty: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  stale: { opacity: 0.45 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  beside: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 },
  besideControls: { flexDirection: 'row', alignItems: 'center', gap: 2 * CONTROLS_GAP },
  besideText: { flex: 1 },
  stack: { flex: 1, justifyContent: 'space-between' },
  stackEmpty: { justifyContent: 'flex-start' },
  emptyCenter: { flex: 1, justifyContent: 'center' },
  source: { fontWeight: '600', letterSpacing: 1, textTransform: 'uppercase' },
  // The app's name with a ▾: touch it to choose another app.
  sourceRow: { flexDirection: 'row', alignItems: 'center', gap: 3, alignSelf: 'flex-start', maxWidth: '100%' },
  sourcePickable: { flexShrink: 1 },
  pressed: { opacity: 0.6 },
  title: { fontWeight: '700' },
  artist: { fontWeight: '500' },
  album: {},
  progress: { marginTop: MEDIA_GAP, justifyContent: 'space-between', paddingTop: 2 },
  bar: { height: 3, borderRadius: 1.5, overflow: 'hidden' },
  barFill: { height: 3 },
  seekDot: { position: 'absolute' },
  times: { flexDirection: 'row', justifyContent: 'space-between' },
  time: { fontVariant: ['tabular-nums'] },
  controlsRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 2 * CONTROLS_GAP },
  controlsBeside: { flex: 1, alignItems: 'center' },
  controls: { flexDirection: 'row', alignItems: 'center', gap: CONTROLS_GAP },
  button: { alignItems: 'center', justifyContent: 'center' },
  disc: { alignItems: 'center', justifyContent: 'center' },
  volume: { flexDirection: 'row', alignItems: 'center' },
  volumeNumber: { width: VOLUME_NUMBER_WIDTH, textAlign: 'center', fontSize: 11, fontWeight: '600', fontVariant: ['tabular-nums'] },
});
