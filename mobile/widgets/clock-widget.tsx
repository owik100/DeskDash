import { memo } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { ClockDial } from '@/components/charts/clock-dial';
import { useNow } from '@/hooks/use-now';
import { useTheme } from '@/hooks/use-theme-preference';
import { useWidgetShape } from '@/hooks/use-widget-style';
import { DIAL_GAP, dialLayout, type ClockFace } from '@/lib/clock-dial';
import { clockLayout, clockLines, clockText, zoneCity, zonedTime, type DateFormat } from '@/lib/clock-text';
import { optionBoolean, optionString } from '@/lib/protocol/widget-kinds';
import { DETAILS_FROM, DETAILS_HEIGHT, widgetDetails, widgetTitle } from '@/lib/widget-logic';
import { WidgetCard, cardInner } from '@/widgets/widget-card';
import { DetailsLine } from '@/widgets/widget-details';
import { widgetAccent, type WidgetProps } from '@/widgets/widget-props';

/** The extra data shows only when the time keeps at least this much height above it. */
const TIME_WITH_DETAILS = 28;

/**
 * kind "clock": the device's time, or the time in another city, in digits or on a dial (option face), as big as the
 * card allows, with the date when there is room. Needs nothing from the PC; extra data of it can go at the bottom.
 * Options: lib/protocol/widget-kinds.ts; texts and sizes: lib/clock-text.ts and lib/clock-dial.ts.
 */
export const ClockWidget = memo(function ClockWidget({ widget, width, height }: WidgetProps) {
  const theme = useTheme();
  const { numberWeight } = useWidgetShape();
  const seconds = optionBoolean(widget, 'seconds') ?? false;
  const format = optionString(widget, 'format') === '12h' ? '12h' : '24h';
  const face = (optionString(widget, 'face') ?? 'digital') as ClockFace;
  const zone = optionString(widget, 'zone');
  const now = useNow(seconds ? 'second' : 'minute');

  const time = zonedTime(now, zone);
  const text = time && clockText(time, format, seconds);
  const dateFormat = optionBoolean(widget, 'date') === false ? undefined : (optionString(widget, 'dateFormat') as DateFormat);
  const lines = clockLines(time, zoneCity(zone), dateFormat);
  const title = widgetTitle(widget.title);
  const accent = widgetAccent(widget, theme);
  const inner = cardInner(width, height, title !== undefined);
  const details = widgetDetails(widget);
  const showDetails = details.length > 0 && inner.width >= DETAILS_FROM && inner.height - DETAILS_HEIGHT >= TIME_WITH_DETAILS;
  const room = { width: inner.width, height: inner.height - (showDetails ? DETAILS_HEIGHT : 0) };
  const spoken = ['Time', text?.time ?? 'unknown', text?.suffix, lines[0]].filter(Boolean).join(' ');

  if (face !== 'digital') {
    const dial = dialLayout(room, lines);
    return (
      <WidgetCard title={title} accent={accent} width={width} height={height}>
        <View style={[styles.body, dial.beside ? styles.beside : styles.under]} accessible accessibilityLabel={spoken}>
          <ClockDial face={face} size={dial.size} time={time} seconds={seconds} format={format} color={accent} theme={theme} />
          {dial.line !== undefined && <DateLine text={dial.line} size={dial.lineSize} color={theme.muted} />}
        </View>
        {showDetails && <DetailsLine widget={widget} keys={details} mainKey={undefined} width={inner.width} />}
      </WidgetCard>
    );
  }

  const look = clockLayout(room, { format, seconds, lines });

  return (
    <WidgetCard title={title} accent={accent} width={width} height={height}>
      <View style={styles.body} accessible accessibilityLabel={spoken}>
        <View style={styles.time}>
          <Text
            style={[styles.digits, { color: accent, fontWeight: numberWeight, fontSize: look.size, lineHeight: look.height }]}
            numberOfLines={1}
            allowFontScaling={false}>
            {text?.time ?? '—'}
          </Text>
          {text?.suffix && (
            <Text style={[styles.suffix, { color: theme.muted, fontSize: look.suffixSize }]} allowFontScaling={false}>
              {text.suffix}
            </Text>
          )}
        </View>
        {look.line !== undefined && <DateLine text={look.line} size={look.lineSize} color={theme.muted} />}
      </View>
      {showDetails && <DetailsLine widget={widget} keys={details} mainKey={undefined} width={inner.width} />}
    </WidgetCard>
  );
});

function DateLine({ text, size, color }: { text: string; size: number; color: string }) {
  return (
    <Text style={{ color, fontSize: size }} numberOfLines={1} allowFontScaling={false}>
      {text}
    </Text>
  );
}

const styles = StyleSheet.create({
  body: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  under: { gap: DIAL_GAP.under },
  beside: { flexDirection: 'row', gap: DIAL_GAP.beside },
  time: { flexDirection: 'row', alignItems: 'baseline', gap: 3 },
  digits: { fontVariant: ['tabular-nums'] },
  suffix: { fontWeight: '600' },
});
