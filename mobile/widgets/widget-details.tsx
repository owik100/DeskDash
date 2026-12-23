import { StyleSheet, Text, View } from 'react-native';

import { SkyPicture } from '@/components/picture';
import { useTheme } from '@/hooks/use-theme-preference';
import { useCatalogKey } from '@/lib/catalog';
import { MEDIA_KEY, extraText, type ExtraText } from '@/lib/extra-text';
import type { DashboardWidget } from '@/lib/protocol/types';
import { useData } from '@/lib/use-data';
import { SIDE_LINE, SIDE_ROW_GAP } from '@/lib/gauge-layout';
import { DETAILS_HEIGHT, type Rate } from '@/lib/widget-logic';

/**
 * The widget's extra data (bind detail1, detail2) in one line of small text, e.g. "TEMP 54°C · USED 12.4 GB". The
 * widget decides whether there is room (DETAILS_HEIGHT, DETAILS_FROM in lib/widget-logic.ts). Speeds come in the
 * widget's own unit (rate: Mb/s or MB/s), like its main number. Next to what plays, whose title can be long, the other data keeps
 * its room and the title is cut.
 */
export function DetailsLine({
  widget,
  keys,
  mainKey,
  width,
  rate,
}: {
  widget: DashboardWidget;
  keys: readonly string[];
  mainKey: string | undefined;
  width: number;
  rate?: Rate;
}) {
  const besideMedia = keys.includes(MEDIA_KEY);
  return (
    <View style={[styles.line, { width, height: DETAILS_HEIGHT }]}>
      {keys.map(key => (
        <Detail key={key} widget={widget} dataKey={key} mainKey={mainKey} rate={rate} keep={besideMedia && key !== MEDIA_KEY} />
      ))}
    </View>
  );
}

/**
 * The same extra data in a column, for the room beside a gauge's ring: each a label over its value ("USED" / "6.1 GB")
 * when stacked, else "USED 6.1 GB" in one line. Each line SIDE_LINE high (lib/gauge-layout.ts decides what fits).
 */
export function DetailsColumn({
  widget,
  keys,
  mainKey,
  width,
  stacked,
  rate,
}: {
  widget: DashboardWidget;
  keys: readonly string[];
  mainKey: string | undefined;
  width: number;
  stacked: boolean;
  rate?: Rate;
}) {
  return (
    <View style={[styles.column, { width }]}>
      {keys.map(key =>
        stacked ? (
          <StackedDetail key={key} widget={widget} dataKey={key} mainKey={mainKey} rate={rate} />
        ) : (
          <Detail key={key} widget={widget} dataKey={key} mainKey={mainKey} rate={rate} />
        ),
      )}
    </View>
  );
}

interface DetailProps {
  widget: DashboardWidget;
  dataKey: string;
  mainKey: string | undefined;
  rate?: Rate;
}

function StackedDetail({ widget, dataKey, mainKey, rate }: DetailProps) {
  const theme = useTheme();
  const value = useData(dataKey);
  const info = useCatalogKey(dataKey);
  const extra = extraText(widget, dataKey, mainKey, value, info, rate);

  return (
    <View style={value?.stale && styles.stale}>
      <Text style={[styles.item, { color: theme.muted }]} numberOfLines={1}>
        {extra.label}
      </Text>
      <View style={styles.pictured}>
        {extra.picture && <WeatherPicture picture={extra.picture} />}
        <Text style={[styles.item, styles.value, { color: theme.text }]} numberOfLines={1}>
          {extra.value}
        </Text>
      </View>
    </View>
  );
}

/** In one line; `keep`: at its full width as long as something is left for the other one. */
function Detail({ widget, dataKey, mainKey, rate, keep }: DetailProps & { keep?: boolean }) {
  const theme = useTheme();
  const value = useData(dataKey);
  const info = useCatalogKey(dataKey);
  const extra = extraText(widget, dataKey, mainKey, value, info, rate);
  const stale = value?.stale && styles.stale;

  if (extra.picture) {
    // The city's name is cut when the room is short, never the temperature.
    return (
      <View style={[styles.pictured, styles.shrinks, keep && styles.keeps, stale]}>
        <WeatherPicture picture={extra.picture} />
        <Text style={[styles.item, { color: theme.muted }]} numberOfLines={1}>
          {extra.short}
        </Text>
        <Text style={[styles.item, styles.value, styles.whole, { color: theme.text }]} numberOfLines={1}>
          {extra.value}
        </Text>
      </View>
    );
  }

  return (
    <Text style={[styles.item, { color: theme.muted }, keep && styles.keeps, stale]} numberOfLines={1}>
      {extra.short} <Text style={[styles.value, { color: theme.text }]}>{extra.value}</Text>
    </Text>
  );
}

function WeatherPicture({ picture }: { picture: NonNullable<ExtraText['picture']> }) {
  return (
    <View accessible accessibilityLabel={picture.words}>
      <SkyPicture sky={picture.sky} day={picture.day} size={SIDE_LINE} />
    </View>
  );
}

const styles = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'flex-end', gap: 12, overflow: 'hidden' },
  item: { flexShrink: 1, fontSize: 11, lineHeight: SIDE_LINE, fontWeight: '600', letterSpacing: 0.3 },
  column: { justifyContent: 'center', gap: SIDE_ROW_GAP, overflow: 'hidden' },
  value: { fontWeight: '700', fontVariant: ['tabular-nums'], letterSpacing: 0 },
  pictured: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  shrinks: { flexShrink: 1 },
  keeps: { flexShrink: 0, maxWidth: '60%' },
  whole: { flexShrink: 0 },
  stale: { opacity: 0.45 },
});
