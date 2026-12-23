import { memo } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Ring } from '@/components/charts/ring';
import { Pulse } from '@/components/pulse';
import type { ThemeTokens } from '@/constants/theme';
import { useNow } from '@/hooks/use-now';
import { useTheme } from '@/hooks/use-theme-preference';
import { useWidgetShape } from '@/hooks/use-widget-style';
import { WAITING_FOR_PC, useWaitingFor } from '@/lib/desk-provider';
import { NO_LIMITS, awaitedLimits, fullest, limitLevel, limitTexts, problemText, readPlanLimits, type LimitText } from '@/lib/plan-limits/limits';
import { BAR_GAP, LIMIT_GAP, MARK, MARK_GAP, TEXT_GAP, limitsCard, lineOf, type BarsCard, type LimitsLook, type NestedCard, type RingsCard } from '@/lib/plan-limits/limits-card';
import { planServiceOf } from '@/lib/plan-limits/services';
import { optionBoolean, optionString } from '@/lib/protocol/widget-kinds';
import { useData } from '@/lib/use-data';
import { DETAILS_FROM, DETAILS_HEIGHT, widgetDetails, widgetTitle } from '@/lib/widget-logic';
import { WidgetCard, cardInner } from '@/widgets/widget-card';
import { DetailsLine } from '@/widgets/widget-details';
import { widgetAccent, type WidgetProps } from '@/widgets/widget-props';

/** Rings in one another: each fainter than the one around it, so they are told apart in the same color. */
const SHADES: Readonly<Record<number, readonly number[]>> = { 2: [1, 0.6], 3: [1, 0.7, 0.45] };
/** The extra data shows only when the limits keep at least this much height above it. */
const REST_WITH_DETAILS = 60;

/**
 * kinds "claude", "codex" and "opencode": how much of each limit of the user's plan is used and when it starts again, as
 * bars, rings, or rings in one another. A plan has one to three (a free Codex, Claude, OpenCode Go). The PC asks the service's
 * own program every five minutes; the time left counts down here. Until the first answer the limits are there, empty and
 * pulsing. Options: lib/protocol/widget-kinds.ts; texts:
 * lib/plan-limits/limits.ts; sizes: lib/plan-limits/limits-card.ts.
 */
export const PlanLimitsWidget = memo(function PlanLimitsWidget({ widget, width, height }: WidgetProps) {
  const theme = useTheme();
  const key = widget.bind.value;
  const value = useData(key);
  const now = useNow('minute').getTime();
  const waitingFor = useWaitingFor();
  const limits = readPlanLimits(value?.v);
  const accent = widgetAccent(widget, theme);
  const title = widgetTitle(widget.title);
  const inner = cardInner(width, height, title !== undefined);
  const details = widgetDetails(widget);
  const showDetails = details.length > 0 && inner.width >= DETAILS_FROM && inner.height - DETAILS_HEIGHT >= REST_WITH_DETAILS;
  const room = { width: inner.width, height: inner.height - (showDetails ? DETAILS_HEIGHT : 0) };

  const service = planServiceOf(key) ?? 'claude';
  const shown = (limits ? limitTexts(limits, now) : awaitedLimits(service)).map(limit => ({
    ...limit,
    color: levelColor(limitLevel(widget, limit.used), theme) ?? accent,
  }));
  const look = optionString(widget, 'look') as LimitsLook;
  const card = limitsCard(room, look, optionBoolean(widget, 'resets') !== false, shown.map(limit => limit.name));
  const missing = waitingFor === 'pc' ? WAITING_FOR_PC : undefined;
  const note = !limits ? missing : limits.problem ? problemText(limits.problem, service) : shown.length === 0 ? NO_LIMITS : undefined;

  return (
    <WidgetCard title={title} accent={accent} width={width} height={height}>
      {!note ? (
        <Pulse on={!limits} style={styles.fill}>
          <View
            style={[
              styles.body,
              (card.as === 'nested' ? card.legend : card.place) === 'beside' && styles.beside,
              { gap: card.gap },
              value?.stale && styles.stale,
            ]}>
            {card.as === 'nested' ? (
              <NestedRings card={card} limits={shown} />
            ) : (
              (card.as === 'bars' ? fullest(shown, card.count) : shown).map((limit, i) =>
                card.as === 'rings' ? <LimitRing key={i} card={card} limit={limit} /> : <LimitBar key={i} card={card} limit={limit} />,
              )
            )}
          </View>
        </Pulse>
      ) : (
        <View style={styles.body}>
          <Text style={[styles.note, { color: theme.muted }]} numberOfLines={3} allowFontScaling={false}>
            {note}
          </Text>
        </View>
      )}
      {showDetails && <DetailsLine widget={widget} keys={details} mainKey={key} width={inner.width} />}
    </WidgetCard>
  );
});

interface ShownLimit extends LimitText {
  color: string;
}

function levelColor(level: ReturnType<typeof limitLevel>, theme: ThemeTokens): string | undefined {
  return level && (level === 'critical' ? theme.critical : theme.warning);
}

/** "5h used 42%      reset 2h 10m" over a bar. */
function LimitBar({ card, limit }: { card: BarsCard; limit: ShownLimit }) {
  const theme = useTheme();
  const { color } = limit;
  const { numberWeight } = useWidgetShape();
  const small = { color: theme.muted, fontSize: card.text, lineHeight: lineOf(card.percent) };
  return (
    <View style={[styles.limit, { width: card.width, height: card.height }]} accessible accessibilityLabel={limit.spoken}>
      <View style={styles.line}>
        <Text style={[small, styles.strong]} numberOfLines={1} allowFontScaling={false}>
          {card.name === 'used' ? `${limit.name} used` : limit.name}
        </Text>
        <Text
          style={[styles.number, { color, fontWeight: numberWeight, fontSize: card.percent, lineHeight: lineOf(card.percent) }]}
          numberOfLines={1}
          allowFontScaling={false}>
          {limit.percent}
        </Text>
        {card.left !== 'none' && limit.left && (
          <Text style={[small, styles.number, styles.end]} numberOfLines={1} allowFontScaling={false}>
            {card.left === 'reset' ? `reset ${limit.left}` : limit.left}
          </Text>
        )}
      </View>
      {card.bar > 0 && (
        <View style={{ height: card.bar, borderRadius: card.bar / 2, backgroundColor: theme.track, overflow: 'hidden' }}>
          {limit.used !== null && limit.used > 0 && (
            <View style={{ width: `${limit.used}%`, minWidth: card.bar, height: card.bar, borderRadius: card.bar / 2, backgroundColor: color }} />
          )}
        </View>
      )}
    </View>
  );
}

function LimitRing({ card, limit }: { card: RingsCard; limit: ShownLimit }) {
  const theme = useTheme();
  const shape = useWidgetShape();
  return (
    <View style={[styles.ring, { width: card.width }]} accessible accessibilityLabel={limit.spoken}>
      <Ring
        size={card.ring}
        fraction={limit.used === null ? null : limit.used / 100}
        color={limit.color}
        track={theme.track}
        glow={shape.ring.glow ? theme.glow : 0}
        stroke={Math.min(card.stroke, shape.ring.stroke)}
        segments={shape.ring.segments}>
        <Text style={[styles.number, { color: theme.text, fontWeight: shape.numberWeight, fontSize: card.percent }]} allowFontScaling={false}>
          {limit.percent}
        </Text>
      </Ring>
      <Text
        style={[styles.number, styles.underRing, { color: theme.muted, fontSize: card.text, lineHeight: lineOf(card.text) }]}
        numberOfLines={1}
        allowFontScaling={false}>
        <Text style={styles.strong}>{limit.name}</Text>
        {card.left === 'after' && limit.left ? ` · ${limit.left}` : ''}
      </Text>
      {card.left === 'under' && (
        <Text style={[styles.number, { color: theme.muted, fontSize: card.text, lineHeight: lineOf(card.text) }]} numberOfLines={1} allowFontScaling={false}>
          {limit.left ?? ' '}
        </Text>
      )}
    </View>
  );
}

/** The shortest limit outside, the longest inside; each text has a mark in the shade of its ring. */
function NestedRings({ card, limits }: { card: NestedCard; limits: ShownLimit[] }) {
  const theme = useTheme();
  const shape = useWidgetShape();
  const inside = card.legend === 'inside';
  const shades = SHADES[limits.length];
  const small = { color: theme.muted, fontSize: card.text, lineHeight: lineOf(card.percent) };
  const texts = (
    <View style={inside ? styles.centered : { width: card.width, gap: card.legend === 'beside' ? LIMIT_GAP : 0 }}>
      {limits.map((limit, i) => (
        <View key={i} accessible accessibilityLabel={limit.spoken}>
          <View style={[styles.line, { gap: MARK_GAP }]}>
            {!inside && <View style={[styles.mark, { backgroundColor: limit.color, opacity: shades[i] }]} />}
            <Text style={[small, styles.strong]} allowFontScaling={false}>
              {limit.name}
            </Text>
            <Text
              style={[styles.number, { color: theme.text, fontWeight: shape.numberWeight, fontSize: card.percent, lineHeight: lineOf(card.percent) }]}
              allowFontScaling={false}>
              {limit.percent}
            </Text>
            {card.left === 'after' && limit.left && (
              <Text style={[small, styles.number]} numberOfLines={1} allowFontScaling={false}>
                · {limit.left}
              </Text>
            )}
          </View>
          {card.left === 'under' && (
            <Text style={[styles.number, styles.underName, { color: theme.muted }]} numberOfLines={1} allowFontScaling={false}>
              {limit.left ?? ' '}
            </Text>
          )}
        </View>
      ))}
    </View>
  );
  const common = { track: theme.track, glow: 0, stroke: card.stroke, segments: shape.ring.segments };
  return (
    <>
      <View style={[styles.centered, { width: card.sizes[0], height: card.sizes[0] }]}>
        {limits.map((limit, i) => (
          <View key={i} style={[StyleSheet.absoluteFill, styles.centered, { opacity: shades[i] }]}>
            <Ring {...common} size={card.sizes[i]} fraction={limit.used === null ? null : limit.used / 100} color={limit.color} />
          </View>
        ))}
        {inside && texts}
      </View>
      {!inside && texts}
    </>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  body: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  beside: { flexDirection: 'row' },
  centered: { alignItems: 'center', justifyContent: 'center' },
  mark: { width: MARK, height: MARK, borderRadius: MARK / 2 },
  underName: { marginLeft: MARK + MARK_GAP, fontSize: 11, lineHeight: lineOf(11) },
  stale: { opacity: 0.45 },
  note: { textAlign: 'center', fontSize: 11, lineHeight: lineOf(11) },
  limit: { justifyContent: 'center', gap: BAR_GAP },
  line: { flexDirection: 'row', alignItems: 'center', gap: TEXT_GAP },
  number: { fontVariant: ['tabular-nums'] },
  strong: { fontWeight: '600' },
  underRing: { marginTop: 2 },
  end: { flex: 1, textAlign: 'right' },
  ring: { alignItems: 'center' },
});
