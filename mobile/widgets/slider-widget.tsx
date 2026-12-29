import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { PanResponder, StyleSheet, Text, View } from 'react-native';

import { useTheme } from '@/hooks/use-theme-preference';
import { useWidgetShape } from '@/hooks/use-widget-style';
import { useCatalogAction, useCatalogKey } from '@/lib/catalog';
import { useData } from '@/lib/use-data';
import { DETAILS_FROM, DETAILS_HEIGHT, formatNumber, sliderValue, throttle, widgetDetails, widgetTitle } from '@/lib/widget-logic';
import { PlaceholderWidget } from '@/widgets/placeholder-widget';
import { WidgetCard, cardInner } from '@/widgets/widget-card';
import { DetailsLine } from '@/widgets/widget-details';
import { useOptimistic, useStatusLook, useWidgetAction } from '@/widgets/widget-hooks';
import { optionNumber, optionString } from '@/lib/protocol/widget-kinds';
import { widgetAccent, type WidgetProps } from '@/widgets/widget-props';

/** How often a value goes to the PC while dragging: often enough to follow the finger, not a request per pixel. */
const SEND_EVERY_MS = 100;
/** After letting go, the slider stays where the finger left it this long, unless the PC confirms sooner. */
const HOLD_MS = 1500;
export const TOUCH_HEIGHT = 44;
const MAX_NUMBER = 40;
/** Under this the number does not fit above the track and only the track is shown. */
const MIN_NUMBER = 14;

/**
 * kind "slider": a number the user sets by dragging, e.g. the volume.
 * Binds and options: lib/protocol/widget-kinds.ts.
 */
export const SliderWidget = memo(function SliderWidget(props: WidgetProps) {
  const { value, set } = props.widget.bind;
  if (!value || !set) return <PlaceholderWidget {...props} note="needs bind.value and bind.set" />;
  return <Slider {...props} valueKey={value} setId={set} />;
});

function Slider({ widget, width, height, valueKey, setId }: WidgetProps & { valueKey: string; setId: string }) {
  const theme = useTheme();
  const shape = useWidgetShape();
  const value = useData(valueKey);
  const keyInfo = useCatalogKey(valueKey);
  const actionInfo = useCatalogAction(setId);
  const { run, error } = useWidgetAction(setId);

  // The action's range (the volume 0–100); not set per widget.
  const min = actionInfo?.value?.min ?? 0;
  const max = actionInfo?.value?.max ?? 100;
  const step = optionNumber(widget, 'step') ?? 1;
  const unit = optionString(widget, 'unit') ?? keyInfo?.unit ?? '';
  const accent = widgetAccent(widget, theme);
  const color = useStatusLook(value, widget, accent).color;

  const server = typeof value?.v === 'number' ? value.v : null;
  const { shown, hold } = useOptimistic(server, HOLD_MS);
  // While the finger is down, the finger decides; values from the PC wait (no jumping back and forth).
  const [drag, setDrag] = useState<number | null>(null);
  const current = drag ?? shown;

  const lastSent = useRef<number | null>(null);
  const send = useMemo(
    () =>
      throttle<number>(v => {
        if (v === lastSent.current) return;
        lastSent.current = v;
        void run(v);
      }, SEND_EVERY_MS),
    [run],
  );
  useEffect(() => () => send.cancel(), [send]);

  const title = widgetTitle(widget.title);
  const inner = cardInner(width, height, title !== undefined);
  // The extra data under the track, when the card is wide enough and the number still fits above it.
  const details = widgetDetails(widget);
  const showDetails =
    details.length > 0 && inner.width >= DETAILS_FROM && inner.height - TOUCH_HEIGHT - DETAILS_HEIGHT - 8 >= MIN_NUMBER;
  // Lower than a finger's touch, the track is in the middle of the card and its touch reaches over the edges.
  const low = inner.height < TOUCH_HEIGHT;
  const numberSize = Math.min(MAX_NUMBER, inner.height - TOUCH_HEIGHT - 4 - (showDetails ? DETAILS_HEIGHT + 4 : 0));

  return (
    <WidgetCard title={title} accent={accent} width={width} height={height}>
      <View style={[styles.body, low && styles.low]}>
        <View>
          {numberSize >= MIN_NUMBER && (
            <View style={styles.reading}>
              <Text style={[styles.number, { color: theme.text, fontWeight: shape.numberWeight, fontSize: numberSize }]}>
                {current === null ? '—' : formatNumber(current, keyInfo?.precision ?? 0)}
              </Text>
              {current !== null && unit !== '' && <Text style={[styles.unit, { color: theme.muted }]}>{unit}</Text>}
            </View>
          )}
          {error && (
            <Text style={[styles.error, { color: theme.critical }]} numberOfLines={2}>
              {error}
            </Text>
          )}
        </View>
        <View>
          <SliderTrack
            value={current}
            min={min}
            max={max}
            step={step}
            width={inner.width}
            color={color}
            track={theme.track}
            thumb={shape.slider.thumbOutline ? (theme.scheme === 'dark' ? theme.text : '#ffffff') : theme.text}
            thumbSize={shape.slider.thumb}
            trackSize={shape.slider.track}
            thumbOutline={shape.slider.thumbOutline}
            onStart={() => {
              lastSent.current = null;
            }}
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
          {showDetails && <DetailsLine widget={widget} keys={details} mainKey={valueKey} width={inner.width} />}
        </View>
      </View>
    </WidgetCard>
  );
}

export interface SliderTrackProps {
  value: number | null;
  min: number;
  max: number;
  step: number;
  width: number;
  color: string;
  track: string;
  thumb: string;
  /** Sizes by the widget style (px): the thumb's diameter, the track's height. */
  thumbSize: number;
  trackSize: number;
  /** The thumb with a ring in the accent color, or a plain disc. */
  thumbOutline: boolean;
  onStart: () => void;
  onChange: (value: number) => void;
  onEnd: (value: number) => void;
}

/**
 * The draggable track. Keeps the touch once it has it (also against the page swipe and the scroll view), and
 * reports only changes of the stepped value.
 */
export function SliderTrack(props: SliderTrackProps) {
  // The responder lives as long as the track; it reads the newest props from here.
  const latest = useRef(props);
  useLayoutEffect(() => {
    latest.current = props;
  });
  const origin = useRef(0);
  const lastValue = useRef(0);

  const responder = useMemo(() => {
    const at = (pageX: number) => {
      const p = latest.current;
      const share = (pageX - origin.current - p.thumbSize / 2) / Math.max(1, p.width - p.thumbSize);
      return sliderValue(share, p.min, p.max, p.step);
    };
    const end = () => latest.current.onEnd(lastValue.current);
    return PanResponder.create({
      onStartShouldSetPanResponder: () => latest.current.value !== null,
      onMoveShouldSetPanResponder: () => latest.current.value !== null,
      onPanResponderTerminationRequest: () => false,
      onShouldBlockNativeResponder: () => true,
      onPanResponderGrant: event => {
        // locationX is relative to the track: the children ignore touches (pointerEvents="none").
        origin.current = event.nativeEvent.pageX - event.nativeEvent.locationX;
        latest.current.onStart();
        lastValue.current = at(event.nativeEvent.pageX);
        latest.current.onChange(lastValue.current);
      },
      onPanResponderMove: (_event, gesture) => {
        const value = at(gesture.moveX);
        if (value !== lastValue.current) {
          lastValue.current = value;
          latest.current.onChange(value);
        }
      },
      onPanResponderRelease: end,
      onPanResponderTerminate: end,
    });
  }, []);

  const { value, min, max, width, color, track, thumb, thumbSize, trackSize, thumbOutline } = props;
  const share = value === null || max <= min ? 0 : Math.min(1, Math.max(0, (value - min) / (max - min)));
  const thumbLeft = share * (width - thumbSize);

  return (
    <View style={[styles.touch, { width }]} {...responder.panHandlers}>
      <View pointerEvents="none" style={[styles.track, { height: trackSize, borderRadius: trackSize / 2, backgroundColor: track }]}>
        <View style={{ height: trackSize, width: thumbLeft + thumbSize / 2, backgroundColor: color }} />
      </View>
      {value !== null && (
        <View
          pointerEvents="none"
          style={[
            styles.thumb,
            {
              left: thumbLeft,
              top: (TOUCH_HEIGHT - thumbSize) / 2,
              width: thumbSize,
              height: thumbSize,
              borderRadius: thumbSize / 2,
              borderWidth: thumbOutline ? 3 : 0,
              backgroundColor: thumb,
              borderColor: color,
            },
          ]}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  body: { flex: 1, justifyContent: 'space-between' },
  low: { justifyContent: 'center' },
  reading: { flexDirection: 'row', alignItems: 'baseline', gap: 3 },
  number: { fontWeight: '700', fontVariant: ['tabular-nums'], letterSpacing: -1 },
  unit: { fontSize: 16, fontWeight: '600' },
  error: { fontSize: 11, lineHeight: 15 },
  touch: { height: TOUCH_HEIGHT, justifyContent: 'center' },
  track: { overflow: 'hidden' },
  thumb: { position: 'absolute' },
});
