import { Fragment, useState } from 'react';

import type { Catalog, CatalogKey, DashboardWidget, JsonValue } from '@protocol/types';
import { WidgetKinds, detailPlaceOption, findWidgetKind, isRateKey, isWeatherKey, widgetProblems, type BindSlot, type WidgetKind, type WidgetOption } from '@protocol/widget-kinds';

import { ColorPicker, Field, NumberField, NumbersField } from './fields';
import { KindPicture, TabIcon } from './icons';
import { MEDIA_KEY } from '../../../../mobile/lib/extra-text.ts';
import { SESSIONS_KEY } from '../../../../mobile/lib/ai-sessions/sessions.ts';
import { PlanServices, isPlanLimitsKey, planServiceOf } from '../../../../mobile/lib/plan-limits/services.ts';
import { dataRange, toOptions } from '../../../../mobile/lib/widget-logic.ts';
import { accentOf, useLiveValue } from './live';
import {
  LEVEL_OPTIONS,
  catalogBind,
  firstWeatherDetail,
  kindChoices,
  optionFor,
  optionShown,
  resetWidget,
  sameJson,
  setBind,
  setDetail,
  setOption,
  setPlace,
  setTitle,
  withoutLevels,
  type City,
  type NewWidget,
} from './model';
import { SetupNote } from '../components';
import { weatherKeyOf } from '../../../../mobile/lib/air/air.ts';
import { CityPicker } from './CityPicker';
import { DataPicker, type DataChoice } from './DataPicker';
import { AppsFields } from './AppsFields';
import { CalendarFields } from './CalendarFields';
import { TwitchChannelFields, YouTubeChannelFields } from './ChannelFields';
import { FeedFields } from './FeedFields';
import { RateFields } from './RateFields';
import { ShortcutsFields } from './ShortcutsFields';
import { TouchpadNote } from './TouchpadNote';
import { groupedKeys, startLevels, type KeyGroup } from './presets';
import { AnswerNote } from '../claude-fields';
import { ObsNote } from '../obs-fields';
import { SourceTab, type SourceSettings } from './SourceTab';
import { sourcesOf } from '../data-sources';


const STATE_NOTE = { available: '', needsSetup: ' (needs setup)', unsupported: ' (not on this PC)' } as const;

/**
 * The data some kind of widget can show (numbers, text, on/off, an object; lists not): the main data list offers all
 * of it, whatever the kind, and a kind that cannot show the chosen data gives way to one that can (model.ts changeData).
 */
const MAIN_TYPES: ReadonlySet<string> = new Set(
  WidgetKinds.flatMap(kind => kind.binds.flatMap(slot => (slot.name === 'value' && slot.target === 'key' ? slot.types : []))),
);

interface Props {
  widget: DashboardWidget;
  catalog: Catalog | undefined;
  /** Card names by index, for the headings of the data list ("GPU 0 · RTX 4060"). */
  gpuNames: Readonly<Record<string, string>>;
  /** The ready-made widget for its data, which "Reset widget" brings back. */
  start: NewWidget | undefined;
  /** The cities the dashboard shows, to choose from without a search; new extra weather starts with the first. */
  cities: readonly City[];
  /** The dashboard's widget style (basic, neon): the Auto color depends on it for data without an area. */
  style: string | undefined;
  /** The data source settings the Source tab edits: one form for the editor (EditorPage), see SourceTab. */
  sourceSettings: SourceSettings;
  onChange: (widget: DashboardWidget) => void;
  /** Turns the widget into another kind; returns why it cannot. */
  onKind: (kind: string) => string | undefined;
  /** Puts other main data in and fits the widget to it (kind, range, levels, extra data, title); returns why it cannot. */
  onData: (key: string) => string | undefined;
  onRemove: () => void;
}

/**
 * The options of the selected widget, saved in the dashboard: title, data, its kind's options, and its own warning
 * and critical levels (the server computes the status from them).
 */
/**
 * The groups of the options, one shown at a time; Look and Warnings only when the widget has such options, Source only
 * when its data has settings of its own (the ping's host, the network card…).
 */
type Tab = 'data' | 'look' | 'warnings' | 'source';

export function WidgetPanel({ widget, catalog, gpuNames, start, cities, style, sourceSettings, onChange, onKind, onData, onRemove }: Props) {
  // Kept while another widget is selected, so the same group of several widgets can be gone through.
  const [tab, setTab] = useState<Tab>('data');
  const kind = findWidgetKind(widget.kind);
  const problems = widgetProblems(widget);
  const kinds = kindChoices(widget, key => catalog?.keys.find(k => k.key === key));
  const [kindError, setKindError] = useState<{ id: string; text: string }>();
  const info = catalog?.keys.find(k => k.key === widget.bind.value);
  const shownDefault = (option: WidgetOption) => rangeDefault(widget, option, info);
  const reset = resetWidget(widget, start);

  // Options in two parts: the widget's look, then the optional warning levels section (a checkbox first).
  const visible = kind ? kind.options.filter(o => optionShown(o, widget, info)).map(o => optionFor(o, widget)) : [];
  // Which items of a list show (a choice's devices) right under the data, before the extra data; the rest after it.
  const isList = (o: WidgetOption) => o.type === 'hiddenItems' || o.type === 'pickedItems';
  const listOptions = visible.filter(isList);
  const dataOptions = visible.filter(o => o.data);
  const general = visible.filter(o => !LEVEL_OPTIONS.includes(o.name) && !isList(o) && !o.data);
  const levelOptions = visible.filter(o => LEVEL_OPTIONS.includes(o.name));
  const hasLevels = widget.config?.warning !== undefined || widget.config?.critical !== undefined;
  // Ticked with no level yet (fields still empty): open until the user leaves this widget.
  const [levelsOpenFor, setLevelsOpenFor] = useState<string>();
  const levelsOn = hasLevels || levelsOpenFor === widget.id;

  function toggleLevels(on: boolean) {
    if (!on) {
      setLevelsOpenFor(undefined);
      onChange(withoutLevels(widget));
      return;
    }
    setLevelsOpenFor(widget.id);
    const levels = widget.bind.value ? startLevels(widget.bind.value) : undefined;
    if (levels && !hasLevels) onChange(setOption(setOption(widget, 'warning', levels.warning), 'critical', levels.critical));
  }

  // Each option a row; the two numbers of a pair (a range, the levels) share one hint, under the second.
  const rows = (options: readonly WidgetOption[]) =>
    optionRows(options).map(row =>
      row.length === 1 ? (
        <OptionField
          key={row[0].name}
          option={row[0]}
          widget={widget}
          style={style}
          fallback={shownDefault(row[0])}
          onChange={value => onChange(setOption(widget, row[0].name, value))}
        />
      ) : (
        <Fragment key={row[0].name}>
          {row.map(option => (
            <OptionField
              key={option.name}
              option={option}
              widget={widget}
              style={style}
              fallback={shownDefault(option)}
              hideHint
              onChange={value => onChange(setOption(widget, option.name, value))}
            />
          ))}
          {pairHint(row) && <p className="option-note">{pairHint(row)}</p>}
        </Fragment>
      ),
    );

  // The settings of the data shown (any slot: the value, the extra data), not of the kind: a ping is the same in each.
  const sources = sourcesOf(Object.values(widget.bind));
  const tabs: { id: Tab; label: string }[] = [
    { id: 'data', label: 'Data' },
    // Next to Data: where the data comes from (the ping's host…) is what such a widget is set up with first.
    ...(sources.length > 0 ? [{ id: 'source' as const, label: 'Source' }] : []),
    ...(general.length > 0 ? [{ id: 'look' as const, label: 'Look' }] : []),
    ...(levelOptions.length > 0 ? [{ id: 'warnings' as const, label: 'Warnings' }] : []),
  ];
  const shownTab = tabs.some(t => t.id === tab) ? tab : 'data';

  return (
    <section className="card widget-panel" aria-label="The selected widget">
      <div className="widget-head">
        <div className="widget-title">
          <div className="grow">
            <div className="muted small-text">Selected widget</div>
            <div className="widget-name ellipsis">{widget.title || kind?.name || widget.kind}</div>
          </div>
          <button
            type="button"
            className="icon-button"
            disabled={sameJson(reset, widget)}
            aria-label="Reset widget"
            title="Reset widget: title and every option (color, range, chart, warning levels) as when it is added from the list; kind, data and place stay."
            onClick={() => onChange(reset)}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M3 12a9 9 0 1 0 3-6.7" />
              <path d="M3 4v5h5" />
            </svg>
          </button>
          <button type="button" className="icon-button danger-icon" aria-label="Remove widget" title="Remove widget (or press Delete)" onClick={onRemove}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />
            </svg>
          </button>
        </div>

        {kinds.length > 1 && (
          <KindTiles
            kinds={kinds}
            current={widget.kind}
            onPick={next => {
              const error = onKind(next);
              setKindError(error ? { id: widget.id, text: error } : undefined);
            }}
          />
        )}
        {kindError?.id === widget.id && <p className="field-error">{kindError.text}</p>}

        {tabs.length > 1 && (
          <div className="widget-tabs" role="tablist" aria-label="Options">
            {tabs.map(t => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={shownTab === t.id}
                className={shownTab === t.id ? 'on' : undefined}
                onClick={() => setTab(t.id)}>
                <TabIcon tab={t.id} />
                {t.label}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="widget-body" role="tabpanel">
        {shownTab === 'data' && (
          <>
            <Field label="Title">
              <input
                className="input"
                value={widget.title ?? ''}
                placeholder="No title"
                maxLength={100}
                onChange={event => onChange(setTitle(widget, event.target.value))}
              />
            </Field>

            {(widget.kind === 'weather' || widget.kind === 'air') && (
              <Field label="City" group>
                <CityPicker
                  name={typeof widget.config?.place === 'string' ? widget.config.place : undefined}
                  chosen={widget.bind.value !== undefined}
                  cities={cities.filter(c => c.key !== weatherKeyOf(widget.bind.value ?? ''))}
                  onPick={place => onChange(setPlace(widget, place))}
                />
                <WeatherSource air={widget.kind === 'air'} />
              </Field>
            )}
            {isRateKey(widget.bind.value) && (
              <RateFields widget={widget} onChange={onChange} />
            )}
            {widget.kind === 'apps' && <AppsFields key={widget.id} widget={widget} onChange={onChange} />}
            {widget.kind === 'shortcuts' && <ShortcutsFields key={widget.id} widget={widget} onChange={onChange} />}
            {widget.kind === 'touchpad' && <TouchpadNote />}
            {widget.kind === 'obs' && <ObsNote />}
            {widget.kind === 'sessions' && <AnswerNote />}
            {widget.kind === 'feed' && <FeedFields key={widget.id} widget={widget} onChange={onChange} />}
            {widget.kind === 'channel' && <YouTubeChannelFields key={widget.id} widget={widget} onChange={onChange} />}
            {widget.kind === 'twitch' && <TwitchChannelFields key={widget.id} widget={widget} onChange={onChange} />}
            {widget.kind === 'calendar' && <CalendarFields key={widget.id} widget={widget} onChange={onChange} />}
            {rows(dataOptions)}
            {kind?.binds.filter(slot => !setByCatalog(slot, widget, info) && !(slot.target === 'key' && slot.unlisted)).map(slot => (
              <Fragment key={slot.name}>
                {slot.name.startsWith('detail') && slot.target === 'key' ? (
                  <DetailField key={widget.id} slot={slot} widget={widget} catalog={catalog} gpuNames={gpuNames} cities={cities} onChange={onChange} />
                ) : (
                  <BindField
                    slot={slot}
                    widget={widget}
                    catalog={catalog}
                    gpuNames={gpuNames}
                    onChange={onChange}
                    onData={key => {
                      const error = onData(key);
                      setKindError(error ? { id: widget.id, text: error } : undefined);
                    }}
                  />
                )}
                {slot.name === 'value' && rows(listOptions)}
              </Fragment>
            ))}
            {!kind && <p className="option-note">A kind this panel does not know; the phone shows a placeholder.</p>}
          </>
        )}

        {shownTab === 'look' && rows(general)}

        {shownTab === 'warnings' && (
          <>
            <label className="field switch-row">
              <span className="field-label">
                Warning levels
                <span className="field-help">The card turns to the warning or critical color; at critical it can blink and play a sound on the device.</span>
              </span>
              <input type="checkbox" className="switch" checked={levelsOn} onChange={event => toggleLevels(event.target.checked)} />
            </label>
            {levelsOn ? rows(levelOptions) : <p className="option-note">Off: the card keeps its color whatever the value.</p>}
          </>
        )}

        {shownTab === 'source' && <SourceTab sources={sources} state={sourceSettings} />}
      </div>

      {problems.length > 0 && (
        <div className="widget-foot">
          <ul className="problem-list">
            {problems.map(text => (
              <li key={text}>{text}</li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

/** The kinds that show the same data, as tiles with a picture; the widget's own is marked. */
function KindTiles({ kinds, current, onPick }: { kinds: WidgetKind[]; current: string; onPick: (kind: string) => void }) {
  return (
    <div className="kind-row" title="The same data shown another way; title, data and colors stay.">
      <div className="kind-tiles" role="radiogroup" aria-label="Kind">
        {kinds.map(k => (
          <button
            key={k.kind}
            type="button"
            role="radio"
            aria-checked={k.kind === current}
            className={`kind-tile${k.kind === current ? ' on' : ''}`}
            title={k.description}
            onClick={() => k.kind !== current && onPick(k.kind)}>
            <KindPicture kind={k.kind} />
            <span>{k.name}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

/**
 * Whether the slot holds what the catalog gives for the data (catalogBind: the volume slider's action, the audio
 * output's list): it is filled in by itself and there is nothing to choose, so the panel does not show it. Anything
 * else stays visible.
 */
function setByCatalog(slot: BindSlot, widget: DashboardWidget, info: CatalogKey | undefined): boolean {
  const given = catalogBind(slot, info);
  return given !== undefined && widget.bind[slot.name] === given;
}

/** Where the weather or the air comes from, and what is sent for it. */
function WeatherSource({ air }: { air?: boolean }) {
  return (
    <span className="muted small">
      {air ? 'Air quality' : 'Weather data'} by{' '}
      <a href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer">
        Open-Meteo.com
      </a>{' '}
      (CC BY 4.0){air && ', from the Copernicus Atmosphere Monitoring Service'}, cities by GeoNames. Your PC sends it the name you type and the city's coordinates.
    </span>
  );
}

/** "Claude limits" for claude.limits, "AI sessions" for theirs; undefined for data shown by its key. */
function aiLabel(key: string): string | undefined {
  if (key === SESSIONS_KEY) return 'AI sessions';
  const service = planServiceOf(key);
  return service && isPlanLimitsKey(key) ? `${PlanServices[service].name} limits` : undefined;
}

/** The choice of the extra data list that stands for the weather, whatever the city: no data key looks like it. */
const WEATHER = '(weather)';

/**
 * Extra data: what the PC's catalog has, and the weather, which it does not list: its city is chosen under it, the one
 * the dashboard already shows to start with.
 */
function DetailField({
  slot,
  widget,
  catalog,
  gpuNames,
  cities,
  onChange,
}: {
  slot: Extract<BindSlot, { target: 'key' }>;
  widget: DashboardWidget;
  catalog: Catalog | undefined;
  gpuNames: Readonly<Record<string, string>>;
  cities: readonly City[];
  onChange: (widget: DashboardWidget) => void;
}) {
  // The weather is chosen but its city not yet: the widget has no such data until then.
  const [asking, setAsking] = useState(false);
  const current = widget.bind[slot.name];
  const main = widget.bind.value;
  const weather = isWeatherKey(current) || (asking && !current);
  const name = widget.config?.[detailPlaceOption(slot.name)];
  const bothWeather = isWeatherKey(widget.bind.detail1) && isWeatherKey(widget.bind.detail2);

  const groups: KeyGroup<DataChoice>[] = groupedKeys(
    (catalog?.keys ?? [])
      .filter(k => slot.types.includes(k.type) && k.key !== main)
      .map(k => ({
        key: k.key,
        note: STATE_NOTE[k.state] || undefined,
        ...(k.key === MEDIA_KEY
          ? { label: 'Now playing', description: 'The title and the artist of what plays on the PC (media player).' }
          : { label: aiLabel(k.key), description: k.description }),
      })),
    gpuNames,
    main,
  );
  const other = groups.findIndex(g => g.group === 'Other');
  groups.splice(other < 0 ? groups.length : other, 0, {
    group: 'Weather',
    keys: [{ key: WEATHER, label: 'Weather in a city', description: 'The temperature and the sky now in a city, from the internet.' }],
  });

  const value = weather ? WEATHER : (current ?? '');
  const chosen = groups.flatMap(g => g.keys).find(k => k.key === value);
  const setup = catalog?.keys.find(k => k.key === current && k.state === 'needsSetup');

  function pick(key: string) {
    // Not the city this weather widget shows itself.
    const city = cities.at(0);
    const start = key === WEATHER && city && city.key !== main ? city : undefined;
    setAsking(key === WEATHER && !start);
    if (start) onChange(setDetail(widget, slot.name, start.key, start.name));
    else onChange(setDetail(widget, slot.name, key === WEATHER || !key ? undefined : key));
  }

  return (
    <>
      <Field label={slot.label} hint={chosen?.description ?? slot.help}>
        <DataPicker
          value={value}
          groups={groups}
          empty="None"
          unknown={value && !chosen ? `${value} (not in the catalog)` : undefined}
          onPick={pick}
        />
      </Field>
      {weather && (
        <Field label={`${slot.label}: city`} group>
          <CityPicker
            name={typeof name === 'string' ? name : undefined}
            chosen={current !== undefined}
            cities={cities.filter(c => c.key !== current)}
            onPick={place => {
              setAsking(false);
              onChange(setDetail(widget, slot.name, place.key, place.name));
            }}
          />
          <WeatherSource />
        </Field>
      )}
      {/* One for both extra data, under the first that is the weather; a weather widget has it as its own option. */}
      {widget.kind !== 'weather' && firstWeatherDetail(widget) === slot.name && (
        <Field label={`${slot.label}: units`} hint={bothWeather ? 'For the weather in both extras.' : undefined}>
          <select
            className="input"
            value={widget.config?.degrees === 'f' ? 'f' : 'c'}
            onChange={event => onChange(setOption(widget, 'degrees', event.target.value === 'f' ? 'f' : undefined))}>
            <option value="c">°C</option>
            <option value="f">°F</option>
          </select>
        </Field>
      )}
      {setup && <SetupNote reason={setup.reason} steps={setup.steps} />}
    </>
  );
}

function BindField({
  slot,
  widget,
  catalog,
  gpuNames,
  onChange,
  onData,
}: {
  slot: BindSlot;
  widget: DashboardWidget;
  catalog: Catalog | undefined;
  gpuNames: Readonly<Record<string, string>>;
  onChange: (widget: DashboardWidget) => void;
  /** Other main data (bind.value): the widget fits itself to it. */
  onData: (key: string) => void;
}) {
  const current = widget.bind[slot.name] ?? '';
  const main = widget.bind.value;
  const isMain = slot.name === 'value' && slot.target === 'key';
  const choices =
    slot.target === 'key'
      ? (catalog?.keys ?? [])
          // The main data: anything a widget can show; extra data: what the slot takes, not the main data itself.
          .filter(k => (isMain ? MAIN_TYPES.has(k.type) : slot.types.includes(k.type) && k.key !== main))
          .map(k => ({ id: k.key, label: k.key, state: k.state, description: k.description }))
      : (catalog?.actions ?? [])
          .filter(a => (a.value?.type ?? 'none') === slot.value)
          .map(a => ({ id: a.id, label: a.id, state: a.state, description: a.description }));
  const known = choices.some(c => c.id === current);
  const chosen = choices.find(c => c.id === current);

  const setup = catalog?.keys.find(k => k.key === current && k.state === 'needsSetup');

  if (slot.target === 'key') {
    // Under their headings, with a search on top; extra data starts with the area of the main data.
    const groups = groupedKeys(
      choices.map(c => ({ key: c.id, note: STATE_NOTE[c.state] || undefined, description: c.description })),
      gpuNames,
      isMain ? undefined : main,
    );
    return (
      <>
        <Field label={slot.label} hint={chosen?.description ?? slot.help}>
          <DataPicker
            value={current}
            groups={groups}
            // "Choose…" only while required data is missing; optional extra data can be "None".
            empty={!slot.required ? 'None' : current ? undefined : 'Choose…'}
            unknown={!known && current ? `${current} (not in the catalog)` : undefined}
            invalid={slot.required && !current}
            onPick={target => {
              if (isMain && target) onData(target);
              else onChange(setBind(widget, slot.name, target || undefined));
            }}
          />
        </Field>
        {/* After the field, not in its <label>: a click here must not open the list. The catalog is read again when the
            server says it changed, so the note goes once the data works. */}
        {setup && <SetupNote reason={setup.reason} steps={setup.steps} />}
      </>
    );
  }

  return (
    <Field label={slot.label} hint={chosen?.description ?? slot.help}>
      <select
        className="input"
        value={current}
        aria-invalid={slot.required && !current}
        onChange={event => {
          const target = event.target.value;
          if (slot.name === 'value' && target) onData(target);
          else onChange(setBind(widget, slot.name, target || undefined));
        }}>
        {/* "Choose…" only while required data is missing; optional extra data can be "None". */}
        {(!slot.required || !current) && <option value="">{slot.required ? 'Choose…' : 'None'}</option>}
        {!known && current && <option value={current}>{current} (not in the catalog)</option>}
        {choices.map(c => (
          <option key={c.id} value={c.id}>
            {c.label}
            {STATE_NOTE[c.state]}
          </option>
        ))}
      </select>
    </Field>
  );
}

/**
 * What an empty chart range field means for the widget's data, shown in the field: a chart of percentages and
 * temperatures starts at 0–100 (lib/widget-logic.ts dataRange), as on the phone.
 */
function rangeDefault(widget: DashboardWidget, option: WidgetOption, info: CatalogKey | undefined): number | string | undefined {
  if (option.name !== 'min' && option.name !== 'max') return undefined;
  // Up to another value (ram.used up to ram.total): the gauge and the chart say which.
  if (info?.maxKey && (widget.kind === 'gauge' || widget.kind === 'chart')) return option.name === 'min' ? 0 : info.maxKey;
  const range = dataRange(info);
  if (!range || widget.kind !== 'chart') return undefined;
  return option.name === 'min' ? range.min : range.max;
}

/** Number options shown side by side: a range, and the warning and critical levels. */
const PAIRS: [string, string][] = [
  ['min', 'max'],
  ['warning', 'critical'],
];

/** The options in rows: the two numbers of a pair right after each other share one row, the rest one each. */
function optionRows(options: readonly WidgetOption[]): WidgetOption[][] {
  const rows: WidgetOption[][] = [];
  for (let i = 0; i < options.length; i++) {
    const option = options[i];
    const next = options[i + 1];
    const paired = PAIRS.some(([first, second]) => option.name === first && next?.name === second);
    if (paired && option.type === 'number' && next?.type === 'number') {
      rows.push([option, next]);
      i++;
    } else {
      rows.push([option]);
    }
  }
  return rows;
}

/** "Empty: around the readings." from an option's "otherwise". */
function emptyHint(option: WidgetOption): string | undefined {
  return option.otherwise ? `Empty: ${option.otherwise.charAt(0).toLowerCase()}${option.otherwise.slice(1)}.` : undefined;
}

/** The one hint under a range: the help of its first field, else what an empty field means. */
function pairHint(row: WidgetOption[]): string | undefined {
  return row[0].help ?? emptyHint(row[0]);
}

function OptionField({
  option,
  widget,
  style,
  hideHint,
  fallback,
  onChange,
}: {
  option: WidgetOption;
  widget: DashboardWidget;
  /** The dashboard's widget style, for the Auto color. */
  style: string | undefined;
  /** In a range row the hint is shown once under both fields. */
  hideHint?: boolean;
  /** For a number without its own default: what an empty field means for this widget, shown as the placeholder. */
  fallback?: number | string;
  onChange: (value: JsonValue | undefined) => void;
}) {
  const raw = widget.config?.[option.name];
  const otherwise = emptyHint(option);

  switch (option.type) {
    case 'color':
      return (
        <Field label={option.label} hint={option.help} group>
          <ColorPicker
            value={typeof raw === 'string' ? raw : undefined}
            onChange={onChange}
            defaultLabel="Auto"
            defaultColor={accentOf({ ...widget, config: undefined }, style)}
          />
        </Field>
      );
    case 'number':
      return (
        <Field label={option.label} hint={hideHint ? undefined : (option.help ?? otherwise)}>
          <NumberField
            value={typeof raw === 'number' ? raw : undefined}
            placeholder={String(fallback ?? option.default ?? option.empty ?? 'auto')}
            onChange={onChange}
          />
        </Field>
      );
    case 'text':
      return (
        <Field label={option.label} hint={option.help ?? otherwise}>
          <input
            className="input"
            value={typeof raw === 'string' ? raw : ''}
            placeholder={option.default ?? 'auto'}
            maxLength={option.maxLength}
            onChange={event => onChange(event.target.value || undefined)}
          />
        </Field>
      );
    case 'boolean':
      return (
        <label className="field switch-row">
          <span className="field-label">
            {option.label}
            {option.help && <span className="field-help">{option.help}</span>}
          </span>
          <input
            type="checkbox"
            className="switch"
            checked={typeof raw === 'boolean' ? raw : option.default}
            onChange={event => onChange(event.target.checked)}
          />
        </label>
      );
    case 'choice':
      return (
        <Field label={option.label} hint={option.help}>
          <select className="input" value={typeof raw === 'string' ? raw : option.default} onChange={event => onChange(event.target.value)}>
            {option.choices.map(c => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
        </Field>
      );
    case 'numbers':
      return (
        <Field label={option.label} hint={option.help} group>
          <NumbersField
            value={Array.isArray(raw) ? raw.filter((n): n is number => typeof n === 'number') : option.default}
            count={option.count}
            label={option.label}
            onChange={onChange}
          />
        </Field>
      );
    case 'hiddenItems':
      return <HiddenItemsField option={option} widget={widget} onChange={onChange} />;
    case 'pickedItems':
      return <PickedItemsField option={option} widget={widget} onChange={onChange} />;
    // The apps and the shortcuts: AppsFields and ShortcutsFields, under Data.
    case 'items':
      return null;
  }
}

/**
 * The items of the widget's list as it is now on the PC, each with a tick; exactly `count` of them are picked (a
 * swap's two). With that many ticked the others wait until one is unticked. A picked item that is gone now (headphones
 * unplugged) stays in the list as "not connected", so it can be unticked.
 */
function PickedItemsField({
  option,
  widget,
  onChange,
}: {
  option: Extract<WidgetOption, { type: 'pickedItems' }>;
  widget: DashboardWidget;
  onChange: (value: JsonValue | undefined) => void;
}) {
  const live = toOptions(useLiveValue(widget.bind[option.of])?.v);
  const raw = widget.config?.[option.name];
  const picked = Array.isArray(raw) ? raw.filter((id): id is string => typeof id === 'string') : [];
  const gone = picked.filter(id => !live.some(item => item.id === id)).map(id => ({ id, label: 'Not connected now' }));
  const items = [...live, ...gone];
  const full = picked.length >= option.count;

  function tick(id: string, on: boolean) {
    onChange(on ? [...picked, id] : picked.filter(p => p !== id));
  }

  return (
    <fieldset className="items-field">
      <legend>{option.label}</legend>
      {items.length === 0 ? (
        <p className="muted small">Nothing in the list right now (the PC sends it while the server runs).</p>
      ) : (
        items.map(item => {
          const on = picked.includes(item.id);
          return (
            <label key={item.id} className={`check${!on && full ? ' muted' : ''}`}>
              <input type="checkbox" checked={on} disabled={!on && full} onChange={event => tick(item.id, event.target.checked)} />
              <span>{item.label}</span>
            </label>
          );
        })
      )}
      {option.help && <p className="muted small">{option.help}</p>}
    </fieldset>
  );
}

/**
 * The items of the widget's list as it is now on the PC (e.g. the audio outputs), each with a tick: unticked ones the
 * phone leaves out (config.hide). Hidden items that are gone now stay hidden, in case they come back.
 */
function HiddenItemsField({
  option,
  widget,
  onChange,
}: {
  option: Extract<WidgetOption, { type: 'hiddenItems' }>;
  widget: DashboardWidget;
  onChange: (value: JsonValue | undefined) => void;
}) {
  const items = toOptions(useLiveValue(widget.bind[option.of])?.v);
  const raw = widget.config?.[option.name];
  const hidden = Array.isArray(raw) ? raw.filter((id): id is string => typeof id === 'string') : [];

  function tick(id: string, shown: boolean) {
    onChange(shown ? hidden.filter(h => h !== id) : [...hidden, id]);
  }

  return (
    <fieldset className="items-field">
      <legend>{option.label}</legend>
      {items.length === 0 ? (
        <p className="muted small">Nothing in the list right now (the PC sends it while the server runs).</p>
      ) : (
        items.map(item => (
          <label key={item.id} className="check">
            <input type="checkbox" checked={!hidden.includes(item.id)} onChange={event => tick(item.id, event.target.checked)} />
            <span>{item.label}</span>
          </label>
        ))
      )}
      {option.help && <p className="muted small">{option.help}</p>}
    </fieldset>
  );
}
