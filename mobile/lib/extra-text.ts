import { SESSIONS_KEY, countText, readSessions } from './ai-sessions/sessions.ts';
import { readMediaNow } from './media.ts';
import { limitTexts, readPlanLimits } from './plan-limits/limits.ts';
import { PlanServices, isPlanLimitsKey, planServiceOf } from './plan-limits/services.ts';
import type { CatalogKey, DashboardWidget, DataValue } from './protocol/types';
import { detailPlaceOption, isWeatherKey } from './protocol/widget-kinds.ts';
import type { Sky } from './weather/pictures.ts';
import { degrees, readWeather, weatherOf } from './weather/report.ts';
import { detailLabel, detailText, type Rate } from './widget-logic.ts';

/** What plays on the PC (lib/media.ts). */
export const MEDIA_KEY = 'media.now';

/** A widget's extra data (bind detail1, detail2) in its shortest form: a label and a value. */
export interface ExtraText {
  /** Over the value, where each has its own line. */
  label: string;
  /** Before the value in one line, where room is short. */
  short: string;
  value: string;
  /** The weather's picture before the text, and what it says. */
  picture?: { sky: Sky; day: boolean; words: string };
}

/**
 * The extra data as text: of what plays its title and artist, of the weather the temperature with the picture of the
 * sky, under the city's name; of the limits of an AI plan the percentage of each; of the AI sessions how many wait, work and are idle; anything else as a label and its value
 * (lib/widget-logic.ts detailText).
 */
export function extraText(
  widget: DashboardWidget,
  key: string,
  mainKey: string | undefined,
  value: DataValue | undefined,
  info: Pick<CatalogKey, 'unit' | 'precision'> | undefined,
  rate?: Rate,
  /** The time in ms: a plan's limit that has started again since the last reading is not known. */
  now: number = Date.now(),
): ExtraText {
  if (key === MEDIA_KEY) {
    const playing = { label: 'NOW PLAYING', short: '♪' };
    if (value === undefined) return { ...playing, value: '—' };
    const now = readMediaNow(value.v);
    if (!now) return { ...playing, value: 'Nothing playing' };
    const track = [now.title || now.source.name, now.artist].filter(Boolean).join(' · ') || '—';
    return { ...(now.playing ? playing : { label: 'PAUSED', short: 'PAUSED' }), value: track };
  }

  if (isWeatherKey(key)) {
    const slot = Object.keys(widget.bind).find(name => widget.bind[name] === key && name.startsWith('detail'));
    const place = slot === undefined ? undefined : widget.config?.[detailPlaceOption(slot)];
    const label = (typeof place === 'string' && place.trim() ? place.trim() : 'Weather').toUpperCase();
    const report = readWeather(value?.v);
    const sky = report && weatherOf(report.code);
    return {
      label,
      short: label,
      value: degrees(report?.temp ?? null, widget.config?.degrees === 'f' ? 'f' : 'c'),
      ...(report && sky ? { picture: { sky: sky.sky, day: report.day, words: sky.text } } : {}),
    };
  }

  if (key === SESSIONS_KEY) {
    const read = readSessions(value?.v);
    return { label: 'AI SESSIONS', short: 'AI', value: read && !read.problem ? countText(read.sessions) : '—' };
  }

  const service = planServiceOf(key);
  if (service && isPlanLimitsKey(key)) {
    const limits = readPlanLimits(value?.v);
    const used = limits && !limits.problem ? limitTexts(limits, now).map(limit => `${limit.name} ${limit.percent}`).join(' · ') || '—' : '—';
    const name = PlanServices[service].name.toUpperCase();
    return { label: `${name} USED`, short: name, value: used };
  }

  const label = detailLabel(mainKey, key);
  return { label, short: label, value: detailText(value, info, rate, key) };
}
