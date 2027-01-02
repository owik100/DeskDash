import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Platform, StyleSheet, Text, View, type GestureResponderEvent, type GestureResponderHandlers, type ViewStyle } from 'react-native';

import { useDemo } from '@/hooks/use-app-start';
import { useTheme } from '@/hooks/use-theme-preference';
import { usePageLive } from '@/lib/dashboard-context';
import { WAITING_FOR_PC, useDeskClient, useWaitingFor } from '@/lib/desk-provider';
import type { DeskClient } from '@/lib/protocol/client';
import type { MouseButton, MouseStep } from '@/lib/protocol/types';
import { optionBoolean, optionString } from '@/lib/protocol/widget-kinds';
import { lineOf } from '@/lib/rates/rate-card';
import { padLayout, stepText, zoneAt, type PadLayout } from '@/lib/touchpad/layout';
import { createPad } from '@/lib/touchpad/pad';
import { createMouseSender } from '@/lib/touchpad/sender';
import { useOwnDevice } from '@/lib/use-own-device';
import { widgetTitle } from '@/lib/widget-logic';
import { WidgetCard, cardInner } from '@/widgets/widget-card';
import { widgetAccent, type WidgetProps } from '@/widgets/widget-props';

const SPEEDS: Record<string, number> = { slow: 0.8, normal: 1.3, fast: 2.2 };
/** How long it says why Windows did not take something, and in the demo what was done. */
const SAID_MS = 4000;
const DEMO_SAID_MS = 1200;
const NOT_ALLOWED = 'Go to Devices in DeskDash on your PC and turn on Mouse under Permissions.';

const later = (ms: number, work: () => void) => {
  const timer = setTimeout(work, ms);
  return () => clearTimeout(timer);
};

/** What the pad needs of the card it is on, the newest of each. */
interface Card {
  client: DeskClient | null;
  layout: PadLayout;
  width: number;
  speed: number;
  reversed: boolean;
  demo: boolean;
}

/** The pad of a card: the handlers of its touches, which buttons are down and what there is to say. */
function usePad(card: Card) {
  const [down, setDown] = useState<readonly MouseButton[]>([]);
  const [said, setSaid] = useState<{ text: string; failed: boolean }>();
  const [used, setUsed] = useState(false);
  const latest = useRef(card);
  useLayoutEffect(() => {
    latest.current = card;
  });

  // One for as long as the card is there: made again in the middle of a touch, it would forget the button that is down.
  const { handlers, cancel } = useMemo(() => {
    let quiet: (() => void) | undefined;
    const say = (text: string, failed: boolean) => {
      quiet?.();
      quiet = later(failed ? SAID_MS : DEMO_SAID_MS, () => setSaid(undefined));
      setSaid(before => (before?.text === text && before.failed === failed ? before : { text, failed }));
    };
    const sender = createMouseSender({
      send: steps => latest.current.client?.mouse(steps) ?? Promise.resolve({ ok: false, code: 'notConnected', error: WAITING_FOR_PC }),
      onAnswer: result => {
        if (!result.ok) say(result.error ?? 'Failed', true);
      },
      after: later,
    });
    const onStep = (step: MouseStep) => {
      if (step.do === 'press') setDown(now => [...now, step.button]);
      if (step.do === 'release') setDown(now => now.filter(button => button !== step.button));
      const text = latest.current.demo ? stepText(step) : undefined;
      if (text) say(text, false);
      sender.push(step);
    };
    const pad = createPad({
      zoneAt: (x, y) => zoneAt(latest.current.layout, latest.current.width, x, y),
      get speed() {
        return latest.current.speed;
      },
      get reversed() {
        return latest.current.reversed;
      },
      onStep,
      after: later,
    });

    // Where the card is on the screen, from the finger that came first.
    let origin = { x: 0, y: 0 };
    const all = ({ nativeEvent }: GestureResponderEvent, ending = false) => {
      // Not every platform leaves out the finger that just left.
      const left = new Set(ending ? nativeEvent.changedTouches.map(t => t.identifier) : []);
      pad.touch(
        nativeEvent.touches.filter(t => !left.has(t.identifier)).map(t => ({ id: Number(t.identifier), x: t.pageX - origin.x, y: t.pageY - origin.y })),
        nativeEvent.timestamp,
      );
    };
    const handlers: GestureResponderHandlers = {
      onStartShouldSetResponder: () => true,
      // A swipe over the pad is not one between the pages.
      onResponderTerminationRequest: () => false,
      onResponderGrant: event => {
        const { pageX, pageY, locationX, locationY } = event.nativeEvent;
        // The parts of the pad take no touches (pointerEvents), so the location is on all of it.
        origin = { x: pageX - locationX, y: pageY - locationY };
        setUsed(true);
        all(event);
        // Nor does the list around it scroll (Android).
        return true;
      },
      onResponderStart: event => all(event),
      onResponderMove: event => all(event),
      onResponderEnd: event => all(event, true),
      // A finger beside the card does not keep a button down.
      onResponderRelease: event => pad.touch([], event.nativeEvent.timestamp),
      onResponderTerminate: () => pad.cancel(),
    };
    return { handlers, cancel: pad.cancel };
  }, []);

  useEffect(() => cancel, [cancel]);
  return { handlers, cancel, down, said, used };
}

/**
 * kind "touchpad": moves the pointer of the PC, clicks and scrolls (the hub's Mouse). Only for a device allowed it in the
 * panel; the card says so, and what Windows answers. What the fingers do: lib/touchpad/pad.ts; options:
 * lib/protocol/widget-kinds.ts.
 */
export const TouchpadWidget = memo(function TouchpadWidget({ widget, width, height }: WidgetProps) {
  const theme = useTheme();
  const client = useDeskClient();
  const demo = useDemo();
  const live = usePageLive();
  const waitingFor = useWaitingFor();
  const notAllowed = useOwnDevice()?.controlsMouse === false;
  const title = widgetTitle(widget.title);
  const accent = widgetAccent(widget, theme);
  const inner = cardInner(width, height, title !== undefined);
  const layout = padLayout(inner, optionBoolean(widget, 'buttons') !== false);
  const { handlers, cancel, down, said, used } = usePad({
    client,
    layout,
    width: inner.width,
    speed: SPEEDS[optionString(widget, 'speed') ?? ''] ?? SPEEDS.normal,
    reversed: optionBoolean(widget, 'reverseScroll') === true,
    demo,
  });
  const off = waitingFor === 'pc' || notAllowed;
  // Another page, or the panel turned it off: no button stays down.
  useEffect(() => {
    if (!live || off) cancel();
  }, [live, off, cancel]);

  const roomy = inner.width >= 200 && layout.padHeight >= 70;
  const text =
    waitingFor === 'pc' ? WAITING_FOR_PC : notAllowed ? NOT_ALLOWED : (said?.text ?? (used ? undefined : roomy ? 'Tap to click, two fingers to scroll' : 'Touchpad'));

  return (
    <WidgetCard title={title} accent={accent} width={width} height={height}>
      <View
        style={[styles.all, onWeb, { width: inner.width, height: inner.height }]}
        accessibilityLabel={`Touchpad for the mouse of the PC${off && text ? `. ${text}` : ''}`}
        {...(off ? undefined : handlers)}>
        <View pointerEvents="none" style={[styles.pad, { height: layout.padHeight, backgroundColor: theme.track }, off && styles.off]}>
          {text !== undefined && (
            <Text
              style={[styles.text, { color: said?.failed && !off ? theme.critical : theme.muted, fontSize: 11, lineHeight: lineOf(11) }]}
              numberOfLines={Math.max(1, Math.floor((layout.padHeight - 8) / lineOf(11)))}
              allowFontScaling={false}>
              {text}
            </Text>
          )}
        </View>
        {layout.buttons.map(({ button, left, width: wide }) => {
          const color = down.includes(button) ? accent : theme.muted;
          return (
            <View
              key={button}
              pointerEvents="none"
              style={[styles.button, { left, width: wide, height: layout.buttonHeight, backgroundColor: theme.track, borderColor: down.includes(button) ? accent : 'transparent' }, off && styles.off]}>
              {button === 'middle' ? (
                // The wheel.
                <View style={[styles.wheel, { backgroundColor: color }]} />
              ) : (
                <Text style={[styles.label, { color }]} numberOfLines={1} allowFontScaling={false}>
                  {button === 'left' ? 'Left' : 'Right'}
                </Text>
              )}
            </View>
          );
        })}
      </View>
    </WidgetCard>
  );
});

/** In a browser two fingers would zoom the page, and a drag would mark its text. */
const onWeb = Platform.OS === 'web' ? ({ touchAction: 'none', userSelect: 'none', cursor: 'default' } as unknown as ViewStyle) : undefined;

const styles = StyleSheet.create({
  all: { position: 'relative' },
  pad: { borderRadius: 10, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10 },
  off: { opacity: 0.6 },
  text: { textAlign: 'center' },
  button: { position: 'absolute', bottom: 0, borderRadius: 10, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  label: { fontSize: 12, lineHeight: 15, fontWeight: '600' },
  wheel: { width: 4, height: 14, borderRadius: 2 },
});
