import { Palette } from '../../constants/theme.ts';
import { APPS_KEY, MAX_WIDGET_APPS } from '../apps/apps.ts';
import { SHORTCUTS_KEY } from '../shortcuts/shortcuts.ts';
import { ClockFaces } from '../clock-dial.ts';
import { ClockZones, DEVICE_ZONE, DateFormats } from '../clock-text.ts';
import { SESSIONS_KEY } from '../ai-sessions/sessions.ts';
import { OBS_KEY } from '../obs/obs.ts';
import { Pictures } from '../timers/pictures.ts';
import type { CatalogAction, CatalogKey, DashboardWidget, JsonValue } from './types';

/**
 * What every widget kind is: the data it shows, the actions it runs, how small it can get and its own options.
 * One description per kind, shared by the phone (it reads options through it, so the defaults live here) and the
 * admin panel (the editor builds its forms from it). No React here: tested under Node (widget-kinds.test.ts).
 *
 * Options here are the widget's own and live in its "config" in the dashboard file, the warning and critical levels
 * too: the server reads those and sends each widget's status with the value.
 */

/** A slot of `bind`: the data key or the action a widget uses, e.g. a slider's `value` and `set`. */
export type BindSlot =
  | {
      name: string;
      label: string;
      target: 'key';
      /** Key types that fit. */
      types: readonly CatalogKey['type'][];
      required: boolean;
      /** For the editor, under the field while nothing is chosen. */
      help?: string;
      /** Its keys are not in the catalog (the weather of a place), so the editor has no list to choose it from. */
      unlisted?: boolean;
    }
  | {
      name: string;
      label: string;
      target: 'action';
      /** What value the action must take. */
      value: NonNullable<CatalogAction['value']>['type'];
      required: boolean;
      help?: string;
    };

interface OptionBase {
  /** Name in `config`. */
  name: string;
  label: string;
  help?: string;
  /** What the widget uses when the option has no default and is not set, e.g. "The data's unit". */
  otherwise?: string;
  /** Only for number data (levels, chart, sound): the editor hides it when the widget shows text or on/off. */
  numbersOnly?: boolean;
  /** Short text in the editor's empty field, e.g. "none"; "auto" when left out. */
  empty?: string;
  /** Shown only when the widget's main data has this unit, e.g. "bit/s" for the speed's unit. */
  forUnit?: string;
  /** What the widget shows rather than how (a clock's city): the editor puts it under Data, not under Look. */
  data?: boolean;
}

/** A palette name ("jade", fits both themes) or a #hex color. */
export interface ColorOption extends OptionBase {
  type: 'color';
  default?: string;
}

export interface NumberOption extends OptionBase {
  type: 'number';
  default?: number;
  min?: number;
  max?: number;
  /** Steps of the field in the editor; not checked. */
  step?: number;
  /** Greater than zero, e.g. a slider's step. */
  positive?: boolean;
}

export interface TextOption extends OptionBase {
  type: 'text';
  default?: string;
  maxLength: number;
}

export interface BooleanOption extends OptionBase {
  type: 'boolean';
  default: boolean;
}

export interface ChoiceOption extends OptionBase {
  type: 'choice';
  default: string;
  choices: readonly { value: string; label: string }[];
}

/**
 * Items of the widget's list the phone leaves out, by id (["{0.0.0.00000000}.{...}"]): unticked in the editor. Items
 * that come later (headphones plugged in) are shown.
 */
export interface HiddenItemsOption extends OptionBase {
  type: 'hiddenItems';
  /** None: everything shows. */
  default?: undefined;
  /** The bind slot of the list, e.g. a choice's "options". */
  of: string;
}

/** At most this many hidden items. */
export const MAX_HIDDEN_ITEMS = 100;

/** Exactly `count` items of the widget's list, by id, ticked in the editor: e.g. the two a swap switches between. */
export interface PickedItemsOption extends OptionBase {
  type: 'pickedItems';
  /** None: the widget asks for them. */
  default?: undefined;
  /** The bind slot of the list. */
  of: string;
  count: number;
}

/** Items chosen for the widget from a list the PC keeps, by id, in the order they are shown: its apps or shortcuts. The editor has a field of its own for them. */
export interface ItemsOption extends OptionBase {
  type: 'items';
  /** None: the widget asks for them. */
  default?: undefined;
  /** At most this many. */
  most: number;
}

/** A short list of numbers, at least one, each in its own field in the editor: e.g. a timer's ready times. */
export interface NumbersOption extends OptionBase {
  type: 'numbers';
  default: readonly number[];
  min: number;
  max: number;
  /** At most this many. */
  count: number;
}

export type WidgetOption =
  | ColorOption
  | NumberOption
  | TextOption
  | BooleanOption
  | ChoiceOption
  | HiddenItemsOption
  | PickedItemsOption
  | ItemsOption
  | NumbersOption;

/** Size in grid cells. */
export interface CellSize {
  columns: number;
  rows: number;
}

export interface WidgetKind {
  /** The `kind` in the dashboard file. */
  kind: string;
  name: string;
  description: string;
  binds: readonly BindSlot[];
  /** The smallest size it is still usable at (cells are about 85 × 65 px on a phone in both profiles). */
  minSize: CellSize;
  /** The size a new widget of this kind gets. */
  defaultSize: CellSize;
  options: readonly WidgetOption[];
  /**
   * It lives on the device and works with the PC off (a clock): no required data, only extra data of the PC if wanted.
   * No other kind turns into it, nor it into another.
   */
  device?: boolean;
  /** It shows how a number changes (a ring, a chart): not offered for steady data (see isSteady). */
  showsChange?: boolean;
  /**
   * Only for these data keys (its main slot, bind.value), e.g. media.now for "Now playing": a kind made for one value
   * of its own shape, not offered for other data of the same type. A * stands for any part: weather.*.report.
   */
  forKeys?: readonly string[];
}

/**
 * Extra data a widget shows in small text at the bottom of the card when it has room, e.g. the CPU temperature on a
 * CPU usage gauge (lib/widget-logic.ts widgetDetails).
 */
const details: readonly BindSlot[] = [
  {
    name: 'detail1',
    label: 'Extra 1',
    target: 'key',
    types: ['number', 'string', 'bool', 'object'],
    required: false,
    help: 'More data in small text at the bottom of the card, when it has room, e.g. the CPU temperature here.',
  },
  { name: 'detail2', label: 'Extra 2', target: 'key', types: ['number', 'string', 'bool', 'object'], required: false },
];

/**
 * Extra data that is the weather of a city needs two things the data does not say, kept in the widget's config next to
 * its options: the city's name, one for each slot ("detail1Place"), and °F instead of °C ("degrees": "f", the name of
 * the weather widget's own option). They are no options of the kind: the editor asks for them under the extra data.
 */
export const detailPlaceOption = (slot: string) => `${slot}Place`;

/** For a kind of the device: what the PC adds is only extra. */
const deviceDetails: readonly BindSlot[] = details.map(slot =>
  slot.name === 'detail1'
    ? { ...slot, help: 'Data of the PC in small text at the bottom of the card, when it has room, e.g. the CPU temperature. Empty while the PC is off.' }
    : slot,
);

/** The cheerful picture of a device widget; on until turned off (user's decision 2026-12-22). */
const art = (help: string) => ({ type: 'boolean', name: 'art', label: 'Show picture', help, default: true }) as const;

/** "09:00" and so on: the full hours of a day. */
const hours = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => `${String(from + i).padStart(2, '0')}:00`).map(value => ({ value, label: value }));

const accent: ColorOption = {
  type: 'color',
  name: 'accent',
  label: 'Accent',
  help: 'A palette color (fits the light and dark theme) or a #hex color.',
  otherwise: "The color of the data's area: CPU, GPU, RAM, audio, network, disks",
};

const deviceColor: ColorOption = { ...accent, label: 'Color', otherwise: "The dashboard style's own color" };

/**
 * The widget's own warning and critical levels. The server computes the status from them (higher is worse) and
 * sends it with the value; the widget shows it in the theme's colors.
 */
const warning: NumberOption = {
  type: 'number',
  name: 'warning',
  numbersOnly: true,
  empty: 'none',
  label: 'Warning from',
  help: 'The card turns to the warning color from the first value and to the critical color from the second; leave one empty to skip it.',
  otherwise: 'No warning',
};

const critical: NumberOption = {
  type: 'number',
  name: 'critical',
  label: 'Critical from',
  otherwise: 'No critical level',
  numbersOnly: true,
  empty: 'none',
};

const blink: BooleanOption = {
  type: 'boolean',
  name: 'blink',
  numbersOnly: true,
  label: 'Blink at critical',
  help: 'At warning the card only changes color. Phones set to reduce motion only show the frame.',
  default: true,
};

const sound: BooleanOption = {
  type: 'boolean',
  name: 'sound',
  numbersOnly: true,
  label: 'Sound at critical',
  help: 'The phone plays a sound when the value stays critical for the time below, and again every few seconds until it is not critical any more; the app has to be open.',
  default: false,
};

const soundAfter: NumberOption = {
  type: 'number',
  name: 'soundAfter',
  numbersOnly: true,
  label: 'Sound after (seconds)',
  help: 'How long the value has to stay critical before the first sound; 0: at once.',
  default: 15,
  min: 0,
  max: 3600,
  step: 1,
};

/** For a kind that shows one of several things at a time (widgets/use-rotation.ts). */
const rotate = (help: string): ChoiceOption => ({
  type: 'choice',
  name: 'rotate',
  label: 'Change by itself',
  help,
  default: 'off',
  // In seconds.
  choices: [
    { value: 'off', label: 'Off' },
    { value: '15', label: 'Every 15 s' },
    { value: '30', label: 'Every 30 s' },
    { value: '60', label: 'Every minute' },
    { value: '300', label: 'Every 5 min' },
  ],
});

/** A speed in bits (Mb/s, as the network card and the internet provider count) or in bytes (MB/s, as downloads show). */
const rate: ChoiceOption = {
  type: 'choice',
  name: 'rate',
  label: 'Speed in',
  default: 'bits',
  forUnit: 'bit/s',
  choices: [
    { value: 'bits', label: 'Mb/s (bits)' },
    { value: 'bytes', label: 'MB/s (bytes)' },
  ],
};

/** The small chart of a gauge and a value; each kind says where it goes. */
const chart: BooleanOption = {
  type: 'boolean',
  name: 'chart',
  label: 'Chart of the last minute',
  default: true,
};

/** What the widgets of the limits of an AI plan share: one kind for each service. `most`: how many limits its plans have. */
const planLimits = (most: 2 | 3): Pick<WidgetKind, 'binds' | 'minSize' | 'defaultSize' | 'options'> => ({
  binds: [{ name: 'value', label: 'Value', target: 'key', types: ['object'], required: true }, ...details],
  minSize: { columns: 1, rows: 1 },
  defaultSize: { columns: 2, rows: 2 },
  options: [
    deviceColor,
    {
      type: 'choice',
      name: 'look',
      label: 'Shown as',
      help:
        most === 2
          ? 'One ring in another: the shorter limit outside, the longer one inside. A plan with one limit has one ring. Rings need some room: a small card shows bars instead.'
          : 'Rings in one another: the shortest limit outside, the longest inside. Rings need some room: a small card shows bars instead, and the smallest only the two most used limits.',
      default: 'bars',
      choices: [
        { value: 'bars', label: 'Bars' },
        { value: 'rings', label: most === 2 ? 'Two rings' : 'Three rings' },
        { value: 'nested', label: most === 2 ? 'One ring in another' : 'Rings in one another' },
      ],
    },
    { type: 'boolean', name: 'resets', label: 'Time until reset', help: 'When each limit starts again from 0, where the card has room.', default: true },
    // Not the levels of a number (warning, critical): the server gives those to a widget's one value, here there are more.
    {
      type: 'number',
      name: 'warningAt',
      label: 'Warning color from (%)',
      help: 'Each limit on its own turns to the warning color from the first and to the critical color from the second; 100: only once it is used up.',
      default: 50,
      min: 1,
      max: 100,
      step: 1,
    },
    { type: 'number', name: 'criticalAt', label: 'Critical color from (%)', default: 80, min: 1, max: 100, step: 1 },
    {
      type: 'choice',
      name: 'alert',
      label: 'Message when reached',
      help: 'Comes up on whatever screen is open, once for each level until the limit starts again. Only while DeskDash is on screen, for every page of the open dashboard.',
      default: 'none',
      choices: [
        { value: 'none', label: 'Off' },
        { value: 'critical', label: 'At critical' },
        { value: 'warning', label: 'At warning and critical' },
      ],
    },
    // Not "sound": that is the one of the critical level of a number.
    { type: 'boolean', name: 'alertSound', label: 'Sound with the message', help: 'A short one, as for a reminder.', default: true },
  ],
});

export const WidgetKinds: readonly WidgetKind[] = [
  {
    kind: 'gauge',
    name: 'Gauge',
    showsChange: true,
    description: 'A number on a ring, e.g. CPU usage, with a chart of the last minute.',
    binds: [{ name: 'value', label: 'Value', target: 'key', types: ['number'], required: true }, ...details],
    minSize: { columns: 1, rows: 2 },
    defaultSize: { columns: 2, rows: 2 },
    options: [
      accent,
      {
        type: 'number',
        name: 'min',
        label: 'Empty at',
        help: 'The ring is empty at the first value and full at the second; the chart under it uses the same range. Left empty, data with a total fills up to it (memory in use up to all memory).',
        default: 0,
      },
      { type: 'number', name: 'max', label: 'Full at', default: 100 },
      { type: 'text', name: 'unit', label: 'Unit', maxLength: 8, otherwise: "The data's unit" },
      rate,
      { ...chart, help: "Under or beside the ring, when the card has room; it uses the ring's range." },
      warning,
      critical,
      blink,
      sound,
      soundAfter,
    ],
  },
  {
    kind: 'chart',
    name: 'Chart',
    showsChange: true,
    description: 'The course of a number over the last minute on the whole card, with the newest reading over it.',
    binds: [{ name: 'value', label: 'Value', target: 'key', types: ['number'], required: true }, ...details],
    minSize: { columns: 2, rows: 1 },
    defaultSize: { columns: 4, rows: 2 },
    options: [
      accent,
      { type: 'text', name: 'unit', label: 'Unit', maxLength: 8, otherwise: "The data's unit" },
      rate,
      { type: 'number', name: 'min', label: 'Chart from', otherwise: '0–100 for percentages and temperatures, 0 up to the total for memory, else around the readings' },
      { type: 'number', name: 'max', label: 'Chart to', otherwise: '0–100 for percentages and temperatures, 0 up to the total for memory, else around the readings' },
      {
        type: 'boolean',
        name: 'current',
        label: 'Current value',
        help: 'The number over the chart, with the lowest and highest reading when the card is wide.',
        default: true,
      },
      {
        type: 'boolean',
        name: 'thresholds',
        label: 'Warning lines',
        help: "Dashed lines at the warning and critical levels below. The chart's range stretches to show them, so the line of readings gets flatter.",
        default: false,
      },
      warning,
      critical,
      blink,
      sound,
      soundAfter,
    ],
  },
  {
    kind: 'value',
    name: 'Value',
    description: 'One value in big digits; for numbers, a chart of the last minute can go under it.',
    binds: [
      { name: 'value', label: 'Value', target: 'key', types: ['number', 'string', 'bool', 'object'], required: true },
      ...details,
    ],
    minSize: { columns: 1, rows: 1 },
    defaultSize: { columns: 2, rows: 1 },
    options: [
      accent,
      { type: 'text', name: 'unit', label: 'Unit', maxLength: 8, otherwise: "The data's unit" },
      rate,
      {
        ...chart,
        // Off unless turned on (user's decision 2026-12-11): the big number is what this kind is for.
        default: false,
        numbersOnly: true,
        help: 'Under the number, when the card has room: 0–100 for percentages and temperatures, else around the readings.',
      },
      warning,
      critical,
      blink,
      sound,
      soundAfter,
    ],
  },
  {
    kind: 'slider',
    name: 'Slider',
    description: "A number set by dragging, e.g. the volume, over the action's range.",
    binds: [
      { name: 'value', label: 'Value', target: 'key', types: ['number'], required: true },
      { name: 'set', label: 'Sets it', target: 'action', value: 'number', required: true },
      ...details,
    ],
    minSize: { columns: 2, rows: 2 },
    defaultSize: { columns: 4, rows: 2 },
    options: [
      accent,
      { type: 'number', name: 'step', label: 'Step', default: 1, positive: true },
      { type: 'text', name: 'unit', label: 'Unit', maxLength: 8, otherwise: "The data's unit" },
    ],
  },
  {
    kind: 'buttons',
    name: 'Buttons',
    description: "A number changed with − and + buttons, e.g. the volume: a tap moves it by the step, holding keeps going; within the action's range.",
    binds: [
      { name: 'value', label: 'Value', target: 'key', types: ['number'], required: true },
      { name: 'set', label: 'Sets it', target: 'action', value: 'number', required: true },
      ...details,
    ],
    minSize: { columns: 2, rows: 1 },
    defaultSize: { columns: 2, rows: 1 },
    options: [
      accent,
      { type: 'number', name: 'step', label: 'Step', default: 1, positive: true, help: 'How much one tap changes it.' },
      { type: 'text', name: 'unit', label: 'Unit', maxLength: 8, otherwise: "The data's unit" },
    ],
  },
  {
    kind: 'toggle',
    name: 'Switch',
    description: 'On or off, flipped by tapping the card, e.g. mute.',
    binds: [
      { name: 'value', label: 'State', target: 'key', types: ['bool'], required: true },
      { name: 'set', label: 'Sets it', target: 'action', value: 'bool', required: false },
      ...details,
    ],
    minSize: { columns: 1, rows: 1 },
    defaultSize: { columns: 2, rows: 1 },
    options: [
      accent,
      { type: 'text', name: 'onLabel', label: 'Text when on', default: 'On', maxLength: 16 },
      { type: 'text', name: 'offLabel', label: 'Text when off', default: 'Off', maxLength: 16 },
    ],
  },
  {
    kind: 'select',
    name: 'Choice',
    description: 'One choice from a list, e.g. the audio output; tapping the card opens the list.',
    binds: [
      { name: 'options', label: 'Choices', target: 'key', types: ['list'], required: true },
      { name: 'value', label: 'Current', target: 'key', types: ['object', 'string'], required: true },
      { name: 'set', label: 'Sets it', target: 'action', value: 'string', required: true },
      ...details,
    ],
    minSize: { columns: 2, rows: 1 },
    defaultSize: { columns: 2, rows: 2 },
    options: [
      accent,
      {
        type: 'hiddenItems',
        name: 'hide',
        of: 'options',
        label: 'Shown in the list',
        otherwise: 'Everything in the list',
        help: 'Untick what you never pick: the phone leaves it out. Devices that come later (headphones plugged in) show.',
      },
    ],
  },
  {
    kind: 'swap',
    name: 'Swap',
    description: 'Two items of a list, e.g. speakers and headphones: a tap on the card switches to the other one.',
    binds: [
      { name: 'options', label: 'Choices', target: 'key', types: ['list'], required: true },
      { name: 'value', label: 'Current', target: 'key', types: ['object', 'string'], required: true },
      { name: 'set', label: 'Sets it', target: 'action', value: 'string', required: true },
      ...details,
    ],
    minSize: { columns: 2, rows: 1 },
    defaultSize: { columns: 2, rows: 1 },
    options: [
      accent,
      {
        type: 'pickedItems',
        name: 'pair',
        of: 'options',
        count: 2,
        label: 'The two to swap',
        otherwise: 'None: the card asks for them',
        help: 'Tick exactly two: a tap on the card switches between them.',
      },
    ],
  },
  {
    kind: 'media',
    name: 'Now playing',
    forKeys: ['media.now'],
    description:
      "What plays on the PC, its cover as the background or a small square, with play/pause, previous and next, in the cover's color if you like. The bigger the card, the more it shows: the title, the artist, the app (touch it to choose another one), the time, the volume, the album.",
    // The volume needs no binds: the app's own (media.now's volume, set by media.setVolume) or the PC's (audio.volume,
    // set by audio.setVolume; MEDIA_VOLUME in media-widget.tsx), by the option volumeOf; the Volume option turns it off.
    binds: [{ name: 'value', label: 'Now playing', target: 'key', types: ['object'], required: true }],
    minSize: { columns: 1, rows: 1 },
    defaultSize: { columns: 4, rows: 2 },
    options: [
      accent,
      {
        type: 'boolean',
        name: 'coverColor',
        label: 'Color from cover',
        help: "The card takes the main color of the cover and changes with the track; over the cover, the shade under the text does. The text stays readable. Without a cover: the accent.",
        default: true,
      },
      {
        type: 'choice',
        name: 'background',
        label: 'Cover',
        help: 'The cover of what plays: over the whole card, darkened where the text is, or as a small square beside the text (on top on a tall card).',
        default: 'art',
        choices: [
          { value: 'art', label: 'Background' },
          { value: 'blurred', label: 'Blurred background' },
          { value: 'square', label: 'Small square' },
          { value: 'none', label: 'None' },
        ],
      },
      {
        type: 'boolean',
        name: 'source',
        label: 'App playing',
        help: 'Its name at the top of the card (Spotify, Edge...), when the card has room. With more than one app, touch it to choose which one the card shows and controls (on every device).',
        default: true,
      },
      {
        type: 'choice',
        name: 'volumeAs',
        label: 'Volume',
        help: 'At the right of the play buttons. Slider: on a card 4 columns wide or more, else − and + when they fit. Off: no volume on this widget.',
        default: 'slider',
        choices: [
          { value: 'slider', label: 'Slider' },
          { value: 'buttons', label: '− and +' },
          { value: 'off', label: 'Off' },
        ],
      },
      {
        type: 'choice',
        name: 'volumeOf',
        label: 'Volume of',
        help: "App playing: that app's own volume, as in Windows' volume mixer (the PC's while the app makes no sound). PC: the volume of the whole PC.",
        default: 'app',
        choices: [
          { value: 'app', label: 'App playing' },
          { value: 'pc', label: 'PC' },
        ],
      },
      {
        type: 'number',
        name: 'volumeStep',
        label: 'Volume step',
        help: 'How much one tap of − or + changes the volume.',
        default: 1,
        min: 1,
        max: 50,
        step: 1,
      },
    ],
  },
  {
    kind: 'weather',
    name: 'Weather',
    forKeys: ['weather.*.report'],
    description:
      'The weather in a city, from the internet. The bigger the card, the more it shows: the temperature, what the weather is, the next hours, the next days.',
    binds: [{ name: 'value', label: 'City', target: 'key', types: ['object'], required: true, unlisted: true }, ...details],
    minSize: { columns: 1, rows: 1 },
    defaultSize: { columns: 2, rows: 2 },
    options: [
      deviceColor,
      // The city's name for the card: the report has none. The editor sets it with the city.
      { type: 'text', name: 'place', data: true, label: 'City name', otherwise: 'No name on the card', maxLength: 60 },
      {
        type: 'choice',
        name: 'degrees',
        data: true,
        label: 'Units',
        default: 'c',
        choices: [
          { value: 'c', label: '°C, km/h' },
          { value: 'f', label: '°F, mph' },
        ],
      },
      { type: 'boolean', name: 'feels', data: true, label: 'Feels like', help: 'These four show on bigger cards, the first ones first.', default: true },
      { type: 'boolean', name: 'chance', data: true, label: 'Chance of rain or snow', default: true },
      { type: 'boolean', name: 'wind', data: true, label: 'Wind', default: true },
      { type: 'boolean', name: 'humidity', data: true, label: 'Humidity', default: true },
      art('The big one; the hours and days keep theirs. Off: more room for the temperature.'),
      {
        type: 'boolean',
        name: 'motion',
        label: 'Moving picture',
        help: 'Gently: turning rays, drifting clouds, falling rain. Devices set to reduce motion show it still.',
        default: true,
      },
      { type: 'boolean', name: 'hours', label: 'Next hours', help: 'When the card has room.', default: true },
      { type: 'boolean', name: 'days', label: 'Next days', help: 'When the card has room.', default: true },
    ],
  },
  {
    kind: 'air',
    name: 'Air quality',
    forKeys: ['air.*.report'],
    description:
      'How clean the air is in a city, by the European index, from the internet. The bigger the card, the more it shows: the level, the dust, the next hours.',
    binds: [{ name: 'value', label: 'City', target: 'key', types: ['object'], required: true, unlisted: true }, ...details],
    minSize: { columns: 1, rows: 1 },
    defaultSize: { columns: 2, rows: 2 },
    // No color to choose: the colors are those of the levels.
    options: [
      { type: 'text', name: 'place', data: true, label: 'City name', otherwise: 'No name on the card', maxLength: 60 },
      { type: 'boolean', name: 'dust', data: true, label: 'PM2.5 and PM10', help: 'Fine and coarser dust, when the card has room.', default: true },
      { type: 'boolean', name: 'hours', label: 'Next hours', help: 'A bar for each, in the color of its level, when the card has room.', default: true },
    ],
  },
  {
    kind: 'apps',
    name: 'Apps',
    forKeys: [APPS_KEY],
    description:
      'Buttons that open programs, files and web pages on the PC, each with its icon. A dot marks a program that runs; a tap brings it to the front. One button on a small card, up to twelve on a bigger one.',
    binds: [{ name: 'value', label: 'Apps', target: 'key', types: ['list'], required: true, unlisted: true }],
    minSize: { columns: 1, rows: 1 },
    defaultSize: { columns: 2, rows: 2 },
    options: [
      { ...accent, help: 'Of the dot on a program that runs.', otherwise: 'Green' },
      { type: 'items', name: 'apps', label: 'Apps', otherwise: 'None: the card asks for them', most: MAX_WIDGET_APPS },
      { type: 'boolean', name: 'names', label: 'Names', help: 'Under the icons or beside them, when the card has room.', default: true },
      { type: 'boolean', name: 'hold', label: 'Hold to open', help: 'A short tap opens nothing, so a program is not opened by accident.', default: false },
    ],
  },
  {
    kind: 'shortcuts',
    name: 'Shortcuts',
    forKeys: [SHORTCUTS_KEY],
    description:
      'Buttons that press keyboard shortcuts on the PC: cut, copy and paste, a screenshot, the next slide in PowerPoint, mute in a call or any keys you choose. The window in front on the PC gets them. One button on a small card, up to twelve on a bigger one.',
    binds: [{ name: 'value', label: 'Shortcuts', target: 'key', types: ['list'], required: true, unlisted: true }],
    minSize: { columns: 1, rows: 1 },
    defaultSize: { columns: 2, rows: 2 },
    options: [
      { ...accent, help: 'Of the icons.', otherwise: 'Blue' },
      { type: 'items', name: 'shortcuts', label: 'Shortcuts', otherwise: 'None: the card asks for them', most: MAX_WIDGET_APPS },
      { type: 'boolean', name: 'names', label: 'Names', help: 'Under the icons or beside them, when the card has room.', default: true },
      { type: 'boolean', name: 'hold', label: 'Hold to press', help: 'A short tap presses nothing, so no keys are pressed by accident.', default: false },
    ],
  },
  {
    kind: 'touchpad',
    name: 'Touchpad',
    description:
      "The PC's mouse under your finger: one finger moves the pointer, two scroll. A tap clicks, with two fingers the right button and with three the middle one; a tap and then a drag drags. Three buttons under it when the card has room. Each device has to be allowed it first: Devices → Permissions → Mouse.",
    binds: [],
    minSize: { columns: 2, rows: 1 },
    defaultSize: { columns: 4, rows: 3 },
    options: [
      { ...accent, help: 'Of a button that is down.' },
      {
        type: 'choice',
        name: 'speed',
        label: 'Pointer speed',
        help: 'A quick finger takes the pointer further than a slow one. The pointer speed in Windows counts too.',
        default: 'normal',
        choices: [
          { value: 'slow', label: 'Slow' },
          { value: 'normal', label: 'Normal' },
          { value: 'fast', label: 'Fast' },
        ],
      },
      { type: 'boolean', name: 'reverseScroll', label: 'Reverse scrolling', help: 'The page goes against your fingers, not with them: fingers down scroll down.', default: false },
      { type: 'boolean', name: 'buttons', label: 'Buttons', help: 'Left, middle and right under the pad, when the card has room.', default: true },
    ],
  },
  {
    kind: 'obs',
    name: 'OBS',
    forKeys: [OBS_KEY],
    description:
      'OBS Studio on the PC: whether it records and streams and for how long, buttons to start and stop both and to pause the recording, the scenes to put on air, and the microphones and other sounds to mute. The stream starts and stops only when you hold its button. The smallest card has one button, a bigger one the scenes and the sounds too.',
    binds: [{ name: 'value', label: 'OBS', target: 'key', types: ['object'], required: true, unlisted: true }],
    minSize: { columns: 1, rows: 1 },
    defaultSize: { columns: 4, rows: 2 },
    options: [
      { ...accent, help: 'Of what runs and of the scene on air.', otherwise: 'Red' },
      {
        type: 'choice',
        name: 'shows',
        label: 'Buttons',
        help: 'A card with room for one of them has the recording.',
        default: 'both',
        choices: [
          { value: 'both', label: 'Recording and stream' },
          { value: 'record', label: 'Recording' },
          { value: 'stream', label: 'Stream' },
          { value: 'none', label: 'None' },
        ],
      },
      { type: 'boolean', name: 'scenes', label: 'Scenes', help: 'When the card has room.', default: true },
      { type: 'boolean', name: 'sounds', label: 'Sounds to mute', help: 'Microphones first, when the card has room. Alone, without buttons and scenes, they fit on the smallest card too.', default: true },
      { type: 'boolean', name: 'holdRecord', label: 'Hold to record', help: 'A short tap neither starts, stops nor pauses the recording. The stream always has to be held.', default: false },
    ],
  },
  {
    kind: 'feed',
    name: 'News feed',
    forKeys: ['feed.*.items'],
    description:
      'The headlines of a news site, a blog or any other RSS or Atom feed, from the internet. A small card shows the newest one, a bigger one a list; a tap opens the article on the device or on the PC. Up to five feeds in one widget, changed by a tap or by themselves.',
    binds: [
      { name: 'value', label: 'Feed', target: 'key', types: ['object'], required: true, unlisted: true },
      // More feeds to change to (lib/feeds/feed.ts FEED_SLOTS).
      ...[2, 3, 4, 5].map((n): BindSlot => ({ name: `feed${n}`, label: `Feed ${n}`, target: 'key', types: ['object'], required: false, unlisted: true })),
    ],
    minSize: { columns: 1, rows: 1 },
    defaultSize: { columns: 4, rows: 3 },
    options: [
      deviceColor,
      rotate('To the next feed. A tap on the name of the feed changes it too.'),
      {
        type: 'choice',
        name: 'opens',
        label: 'Open articles',
        help: 'Where a tap on a headline opens it: in the browser of the device or of the PC.',
        default: 'device',
        choices: [
          { value: 'device', label: 'On the device' },
          { value: 'pc', label: 'On the PC' },
        ],
      },
      { type: 'boolean', name: 'source', label: "Feed's name", help: 'Over the headlines, when the card has room.', default: true },
      { type: 'boolean', name: 'age', label: 'Age', help: 'How long ago each was published.', default: true },
    ],
  },
  {
    kind: 'channel',
    name: 'YouTube channel',
    forKeys: ['channel.*.stats'],
    description:
      'How many people subscribe to a YouTube channel, yours or any other, from the internet. A bigger card also has its views and videos. Up to five channels in one widget, changed by a tap or by themselves. It needs your own free key from Google, once.',
    binds: [
      { name: 'value', label: 'Channel', target: 'key', types: ['object'], required: true, unlisted: true },
      // More channels to change to (lib/channels/channel.ts CHANNEL_SLOTS).
      ...[2, 3, 4, 5].map((n): BindSlot => ({ name: `channel${n}`, label: `Channel ${n}`, target: 'key', types: ['object'], required: false, unlisted: true })),
    ],
    minSize: { columns: 1, rows: 1 },
    defaultSize: { columns: 2, rows: 2 },
    options: [
      deviceColor,
      rotate('To the next channel. A tap on the card changes it too.'),
      { type: 'boolean', name: 'views', label: 'Views', help: 'Of all its videos, when the card has room.', default: true },
      { type: 'boolean', name: 'videos', label: 'Videos', help: 'How many it has, when the card has room.', default: true },
    ],
  },
  {
    kind: 'twitch',
    name: 'Twitch channel',
    forKeys: ['twitch.*.stats'],
    description:
      'How many people follow a Twitch channel, yours or any other, from the internet. Up to five channels in one widget, changed by a tap or by themselves. It needs your Twitch account connected, once.',
    binds: [
      { name: 'value', label: 'Channel', target: 'key', types: ['object'], required: true, unlisted: true },
      ...[2, 3, 4, 5].map((n): BindSlot => ({ name: `channel${n}`, label: `Channel ${n}`, target: 'key', types: ['object'], required: false, unlisted: true })),
    ],
    minSize: { columns: 1, rows: 1 },
    defaultSize: { columns: 2, rows: 2 },
    options: [deviceColor, rotate('To the next channel. A tap on the card changes it too.')],
  },
  {
    kind: 'calendar',
    name: 'Calendar',
    forKeys: ['calendar.*.events'],
    description:
      'What is planned in your calendar (Google, Outlook, iCloud or any other with an iCal address), from the internet. A small card shows the next event, a bigger one a list by days, the month or the week. Up to five calendars in one widget, each in its color. Without any it is a plain page of the month or the week.',
    binds: [
      { name: 'value', label: 'Calendar', target: 'key', types: ['object'], required: false, unlisted: true },
      // More calendars in the same list (lib/calendars/agenda.ts CALENDAR_SLOTS).
      ...[2, 3, 4, 5].map((n): BindSlot => ({ name: `calendar${n}`, label: `Calendar ${n}`, target: 'key', types: ['object'], required: false, unlisted: true })),
    ],
    minSize: { columns: 1, rows: 1 },
    defaultSize: { columns: 4, rows: 3 },
    options: [
      { ...deviceColor, help: 'With several calendars it is the color of the first; the others get colors that differ from it.' },
      {
        type: 'choice',
        name: 'look',
        label: 'Shown as',
        help: 'Month and Week have a dot on the days that have something, and what comes next where there is room; a tap on a day shows its plans, and the arrows go to other months or weeks. A card too small for them shows something shorter.',
        default: 'list',
        choices: [
          { value: 'list', label: 'List by days' },
          { value: 'month', label: 'Month' },
          { value: 'week', label: 'Week' },
        ],
      },
      {
        type: 'choice',
        name: 'weekStart',
        label: 'Week starts on',
        default: 'monday',
        choices: [
          { value: 'monday', label: 'Monday' },
          { value: 'sunday', label: 'Sunday' },
        ],
      },
      {
        type: 'choice',
        name: 'format',
        label: 'Time format',
        default: '24h',
        choices: [
          { value: '24h', label: '24-hour (14:30)' },
          { value: '12h', label: '12-hour (2:30 PM)' },
        ],
      },
      { type: 'boolean', name: 'where', label: 'Place', help: 'Where the event is, when the calendar says it and the card has room.', default: true },
    ],
  },
  {
    kind: 'rate',
    name: 'Rate',
    forKeys: ['currency.*.rate', 'crypto.*.rate'],
    description:
      'What a currency or a cryptocurrency costs in another currency, from the internet, and how it changed. The bigger the card, the more it shows: the day of the rate, a chart of the last days.',
    binds: [{ name: 'value', label: 'Pair', target: 'key', types: ['object'], required: true, unlisted: true }, ...details],
    minSize: { columns: 1, rows: 1 },
    defaultSize: { columns: 2, rows: 2 },
    options: [
      { ...deviceColor, label: 'Chart color' },
      {
        type: 'boolean',
        name: 'change',
        label: 'Change',
        help: 'In percent, up or down.',
        default: true,
      },
      { type: 'boolean', name: 'chart', label: 'Chart', help: 'When the card has room.', default: true },
      {
        type: 'choice',
        name: 'span',
        label: 'Chart shows',
        help: 'The last days up to now.',
        // 30 days of a currency, 7 of a cryptocurrency (lib/rates/span.ts); the editor names it so.
        default: 'auto',
        choices: [
          { value: 'auto', label: 'The usual' },
          { value: '1d', label: '24 hours' },
          { value: '7d', label: '7 days' },
          { value: '30d', label: '30 days' },
          { value: '90d', label: '90 days' },
          { value: '1y', label: '1 year' },
        ],
      },
      {
        type: 'choice',
        name: 'changeOver',
        label: 'Change over',
        help: 'The last day: since the previous working day for a currency, 24 hours for a cryptocurrency.',
        default: 'chart',
        choices: [
          { value: 'chart', label: 'Same as chart' },
          { value: 'day', label: 'Last day' },
        ],
      },
    ],
  },
  {
    kind: 'sessions',
    name: 'AI sessions',
    forKeys: [SESSIONS_KEY],
    description:
      'The open sessions of Claude Code, Codex and OpenCode on the PC: which wait for you, which work and which are idle, and for how long. The smallest card says how many, a bigger one lists them, the ones that wait first. Needs one of them on the PC.',
    binds: [{ name: 'value', label: 'Sessions', target: 'key', types: ['object'], required: true }],
    minSize: { columns: 1, rows: 1 },
    defaultSize: { columns: 4, rows: 2 },
    options: [
      { ...accent, help: 'Of the sessions that work. The ones that wait for you have the warning color.', otherwise: 'Green' },
      {
        type: 'choice',
        name: 'label',
        label: 'Called by',
        help: 'The name of a session says what it is about; the folder says less.',
        default: 'name',
        choices: [
          { value: 'name', label: 'Session name' },
          { value: 'folder', label: 'Folder only' },
        ],
      },
      { type: 'boolean', name: 'idle', label: 'Idle sessions', help: 'Those that are done or not asked anything yet.', default: true },
      {
        type: 'choice',
        name: 'alert',
        label: 'Message',
        help: 'A note with OK, on whatever screen is open. Only while DeskDash is on screen, for every page of the open dashboard. A question you can answer on the device comes up instead of it.',
        default: 'done',
        choices: [
          { value: 'none', label: 'Off' },
          { value: 'waiting', label: 'When one waits for me' },
          { value: 'done', label: 'When one waits or is done' },
        ],
      },
      { type: 'boolean', name: 'alertSound', label: 'Sound with the message', help: 'A short one, as for a reminder.', default: true },
      {
        type: 'choice',
        name: 'questions',
        label: 'Questions to answer',
        help: 'How a question, or a command to allow, comes up on a device that may answer it, on every page of the dashboard.',
        default: 'large',
        choices: [
          { value: 'large', label: 'Large card' },
          { value: 'popup', label: 'Small popup' },
        ],
      },
      { type: 'boolean', name: 'questionSound', label: 'Sound with a question', help: 'A short one, when it comes up.', default: true },
    ],
  },
  {
    kind: 'claude',
    name: 'Claude limits',
    forKeys: ['claude.limits'],
    description:
      'How much of the 5-hour and the 7-day limit of your Claude plan is used, and when each starts again. Needs Claude Code on the PC, signed in to a plan.',
    ...planLimits(2),
  },
  {
    kind: 'codex',
    name: 'Codex limits',
    forKeys: ['codex.limits'],
    description:
      'How much of the limits of your Codex plan is used (5 hours and 7 days, or 30 days on the free one), and when each starts again. Needs the Codex CLI on the PC, signed in with ChatGPT.',
    ...planLimits(2),
  },
  {
    kind: 'opencode',
    name: 'OpenCode limits',
    forKeys: ['opencode.limits'],
    description:
      'How much of the 5-hour, the 7-day and the monthly limit of your OpenCode Go plan is used, and when each starts again. Needs OpenCode 2.2 or newer on the PC, signed in to OpenCode Go.',
    ...planLimits(3),
  },
  {
    kind: 'clock',
    name: 'Clock',
    description: 'The time in big digits or on an analog dial, of the device or of another city, with the date under it. Works with the PC off.',
    device: true,
    binds: deviceDetails,
    minSize: { columns: 1, rows: 1 },
    defaultSize: { columns: 2, rows: 2 },
    options: [
      deviceColor,
      {
        type: 'choice',
        name: 'face',
        label: 'Clock face',
        default: 'digital',
        choices: ClockFaces,
      },
      {
        type: 'choice',
        name: 'format',
        label: 'Format',
        default: '24h',
        choices: [
          { value: '24h', label: '24-hour (14:32)' },
          { value: '12h', label: '12-hour (2:32 PM)' },
        ],
      },
      { type: 'boolean', name: 'seconds', label: 'Seconds', help: 'Digits get smaller to fit them; a dial gets a second hand.', default: false },
      { type: 'boolean', name: 'date', label: 'Date', help: 'Under the time (beside a dial on a wide card), when the card has room.', default: true },
      {
        type: 'choice',
        name: 'dateFormat',
        label: 'Date format',
        help: 'On a narrow card it is shortened, e.g. without the year.',
        default: 'day-month',
        choices: DateFormats,
      },
      {
        type: 'choice',
        name: 'zone',
        data: true,
        label: 'Time in',
        help: "For another city its name shows under the time. The clock follows summer time by itself.",
        default: DEVICE_ZONE,
        choices: [{ value: DEVICE_ZONE, label: "The device's time" }, ...ClockZones.map(z => ({ value: z.value, label: `${z.offset} · ${z.city}` }))],
      },
    ],
  },
  {
    kind: 'stopwatch',
    name: 'Stopwatch',
    description: 'Counts up, with pause and laps. It goes on when another page is open or the app is closed, and works with the PC off.',
    device: true,
    binds: deviceDetails,
    minSize: { columns: 1, rows: 1 },
    defaultSize: { columns: 2, rows: 2 },
    options: [
      deviceColor,
      art('A small stopwatch with a running hand, when the card has room for it.'),
      { type: 'boolean', name: 'tenths', label: 'Tenths of a second', help: 'Up to an hour.', default: true },
      {
        type: 'boolean',
        name: 'laps',
        label: 'Laps',
        help: 'The flag button marks a lap; the last ones show under the time on a tall card, beside it on a wide one.',
        default: true,
      },
    ],
  },
  {
    kind: 'timer',
    name: 'Timer',
    description: 'Counts down and rings on whatever page is open. It goes on when the app is closed, and works with the PC off.',
    device: true,
    binds: deviceDetails,
    minSize: { columns: 1, rows: 1 },
    defaultSize: { columns: 2, rows: 2 },
    options: [
      deviceColor,
      art('An hourglass that runs out with the time, when the card has room for it, also in the message at the end.'),
      {
        type: 'numbers',
        name: 'times',
        data: true,
        label: 'Ready times (minutes)',
        help: 'It starts with the first; the others are buttons on a tall or a wide card, else a tap on the time takes the next. − and + on the device change it too.',
        default: [5, 10, 15, 25],
        min: 0.25,
        max: 1440,
        count: 4,
      },
      {
        type: 'boolean',
        // Not "sound": that is the one of the critical level, which the editor hides without levels.
        name: 'ring',
        data: true,
        label: 'Sound',
        help: "When the time is up, for 30 seconds or until stopped; without it only a message shows. In the background it needs the app's Settings → Notifications (Android); in a browser the page has to be open.",
        default: true,
      },
    ],
  },
  {
    kind: 'pomodoro',
    name: 'Pomodoro',
    description: 'Rounds of focus with short breaks and a long one at the end. It goes on when another page is open or the app is closed, and works with the PC off.',
    device: true,
    binds: deviceDetails,
    minSize: { columns: 1, rows: 1 },
    defaultSize: { columns: 2, rows: 2 },
    options: [
      deviceColor,
      art('A tomato that rests in the breaks, also in the message at the end of each part.'),
      { type: 'number', name: 'focus', data: true, label: 'Focus (minutes)', default: 25, min: 0.25, max: 180 },
      { type: 'number', name: 'break', data: true, label: 'Break (minutes)', default: 5, min: 0.25, max: 180 },
      { type: 'number', name: 'long', data: true, label: 'Long break (minutes)', default: 15, min: 0.25, max: 180 },
      {
        type: 'number',
        name: 'rounds',
        data: true,
        label: 'Rounds',
        help: 'Of focus, before the long break. Changes of the times and rounds count from the next set.',
        default: 4,
        min: 1,
        max: 8,
        step: 1,
      },
      {
        type: 'boolean',
        name: 'auto',
        data: true,
        label: 'Go on by itself',
        help: 'The next break or focus starts at once, up to the end of the long break. Off: it waits for a tap.',
        default: false,
      },
      {
        type: 'boolean',
        // Not "sound": that is the one of the critical level, which the editor hides without levels.
        name: 'ring',
        data: true,
        label: 'Sound',
        help: "One, when a focus or a break ends; without it only a message shows. In the background it needs the app's Settings → Notifications (Android); in a browser the page has to be open.",
        default: true,
      },
    ],
  },
  {
    kind: 'reminder',
    name: 'Reminder',
    description: 'Reminds you of something every so many minutes, on whatever page is open, and counts how often you did it today. Only while DeskDash is on screen: in the background its time stands. Works with the PC off.',
    device: true,
    binds: deviceDetails,
    minSize: { columns: 1, rows: 1 },
    defaultSize: { columns: 2, rows: 2 },
    options: [
      deviceColor,
      art('The one chosen under Data, also in the message. Off: only the text.'),
      { type: 'text', name: 'text', data: true, label: 'Text', default: 'Reminder', maxLength: 40 },
      { type: 'choice', name: 'picture', data: true, label: 'Picture', default: 'bell', choices: Pictures },
      {
        type: 'number',
        name: 'every',
        data: true,
        label: 'Every (minutes)',
        help: 'Counted from the moment you tap Done, also when that is before the reminder.',
        default: 60,
        min: 0.25,
        max: 720,
      },
      {
        type: 'number',
        name: 'goal',
        data: true,
        label: 'Times a day',
        help: 'After so many it is quiet until the next day. 0: no goal, it only counts.',
        default: 0,
        min: 0,
        max: 99,
        step: 1,
      },
      {
        type: 'number',
        name: 'takes',
        data: true,
        label: 'Countdown (seconds)',
        help: 'For something that takes a while, e.g. 20 for stretching: the message counts down by itself when it comes, then marks it done and closes. 0: none.',
        default: 0,
        min: 0,
        max: 3600,
        step: 5,
      },
      { type: 'choice', name: 'from', data: true, label: 'From', default: '09:00', choices: hours(0, 23) },
      { type: 'choice', name: 'to', data: true, label: 'To', help: 'Up to the same hour or an earlier one: past midnight.', default: '17:00', choices: hours(1, 24) },
      {
        type: 'choice',
        name: 'days',
        data: true,
        label: 'Days',
        default: 'all',
        choices: [
          { value: 'all', label: 'Every day' },
          { value: 'weekdays', label: 'Monday to Friday' },
          { value: 'weekend', label: 'Saturday and Sunday' },
        ],
      },
      {
        type: 'boolean',
        name: 'ring',
        data: true,
        label: 'Sound',
        help: 'A short one; without it only a message shows.',
        default: true,
      },
    ],
  },
];

const byKind = new Map(WidgetKinds.map(k => [k.kind, k]));

/** The description of a kind; undefined for a kind this version does not know (shown as a placeholder). */
/**
 * Whether the data does not move by itself: it does not change while the server runs (ram.total), or it is a setting
 * the user changes (the volume, which an action sets). It gets no ring, chart or warning levels. Unknown data: false.
 */
export function isSteady(info: Pick<CatalogKey, 'constant' | 'setBy'> | undefined): boolean {
  return info?.constant === true || info?.setBy !== undefined;
}

/** Whether the kind is made for this data (forKeys). */
export function isMadeFor(kind: WidgetKind, key: string): boolean {
  return (kind.forKeys ?? []).some(pattern => {
    const [start, end] = pattern.split('*');
    return end === undefined ? key === pattern : key.startsWith(start) && key.endsWith(end) && key.length > start.length + end.length;
  });
}

/** Whether the data is the weather of a place, which the catalog does not list. */
export function isWeatherKey(key: string | undefined): boolean {
  return key !== undefined && isMadeFor(byKind.get('weather')!, key);
}

/** Whether the data is the air of a place. */
export function isAirKey(key: string | undefined): boolean {
  return key !== undefined && isMadeFor(byKind.get('air')!, key);
}

/** Whether the data is the rate of a currency or a coin, which the catalog does not list either. */
export function isRateKey(key: string | undefined): boolean {
  return key !== undefined && isMadeFor(byKind.get('rate')!, key);
}

/** Whether the data is the headlines of a news feed. */
export function isFeedKey(key: string | undefined): boolean {
  return key !== undefined && isMadeFor(byKind.get('feed')!, key);
}

/** Whether the data is the followers of a channel, on YouTube or Twitch. */
export function isChannelKey(key: string | undefined): boolean {
  return key !== undefined && (isMadeFor(byKind.get('channel')!, key) || isMadeFor(byKind.get('twitch')!, key));
}

/** Whether the data is the events of a calendar. */
export function isCalendarKey(key: string | undefined): boolean {
  return key !== undefined && isMadeFor(byKind.get('calendar')!, key);
}

export function findWidgetKind(kind: string): WidgetKind | undefined {
  return byKind.get(kind);
}

const HEX_COLOR = /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

export function isPaletteName(value: string): value is keyof typeof Palette {
  return Object.prototype.hasOwnProperty.call(Palette, value);
}

/** A color a widget option can hold: a palette name or #hex. */
export function isWidgetColor(value: unknown): value is string {
  return typeof value === 'string' && (isPaletteName(value) || HEX_COLOR.test(value));
}

/** Why a value does not fit the option; undefined when it fits. */
export function optionProblem(option: WidgetOption, value: JsonValue): string | undefined {
  switch (option.type) {
    case 'color':
      return isWidgetColor(value) ? undefined : 'a palette color or a #hex color';
    case 'number':
      if (typeof value !== 'number' || !Number.isFinite(value)) return 'a number';
      if (option.positive && value <= 0) return 'greater than 0';
      if (option.min !== undefined && value < option.min) return `at least ${option.min}`;
      if (option.max !== undefined && value > option.max) return `at most ${option.max}`;
      return undefined;
    case 'text':
      if (typeof value !== 'string') return 'text';
      return value.length > option.maxLength ? `at most ${option.maxLength} characters` : undefined;
    case 'boolean':
      return typeof value === 'boolean' ? undefined : 'true or false';
    case 'choice':
      return option.choices.some(c => c.value === value)
        ? undefined
        : `one of ${option.choices.map(c => c.value).join(', ')}`;
    case 'hiddenItems':
      if (!Array.isArray(value) || !value.every(id => typeof id === 'string')) return 'a list of ids';
      return value.length > MAX_HIDDEN_ITEMS ? `at most ${MAX_HIDDEN_ITEMS} items` : undefined;
    case 'pickedItems':
      if (!Array.isArray(value) || !value.every(id => typeof id === 'string')) return 'a list of ids';
      return value.length === option.count && new Set(value).size === option.count
        ? undefined
        : `exactly ${option.count} different items`;
    case 'items':
      if (!Array.isArray(value) || !value.every(id => typeof id === 'string')) return 'a list of ids';
      return value.length > 0 && value.length <= option.most && new Set(value).size === value.length ? undefined : `1 to ${option.most} different items`;
    case 'numbers':
      if (!Array.isArray(value) || value.length === 0 || value.length > option.count) return `1 to ${option.count} numbers`;
      return value.every(n => typeof n === 'number' && n >= option.min && n <= option.max) ? undefined : `numbers from ${option.min} to ${option.max}`;
  }
}

/**
 * The value of one option of a widget: its config when that fits the option, else the option's default. Undefined
 * when neither gives one; the widget then works it out itself (see `otherwise`), e.g. from the catalog.
 */
export function readOption(widget: DashboardWidget, name: string): JsonValue | undefined {
  const option = findWidgetKind(widget.kind)?.options.find(o => o.name === name);
  const value = widget.config?.[name];
  if (!option) return undefined;
  if (value !== undefined && optionProblem(option, value) === undefined) return value;
  return option.type === 'numbers' ? [...option.default] : option.default;
}

export function optionNumber(widget: DashboardWidget, name: string): number | undefined {
  const value = readOption(widget, name);
  return typeof value === 'number' ? value : undefined;
}

/** The ids of an option of type hiddenItems, pickedItems or items; empty when none or when they do not fit the option. */
export function optionIds(widget: DashboardWidget, name: string): string[] {
  const value = readOption(widget, name);
  return Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string') : [];
}

/** The numbers of an option of type numbers. */
export function optionNumbers(widget: DashboardWidget, name: string): number[] {
  const value = readOption(widget, name);
  return Array.isArray(value) ? value.filter((n): n is number => typeof n === 'number') : [];
}

export function optionString(widget: DashboardWidget, name: string): string | undefined {
  const value = readOption(widget, name);
  return typeof value === 'string' ? value : undefined;
}

export function optionBoolean(widget: DashboardWidget, name: string): boolean | undefined {
  const value = readOption(widget, name);
  return typeof value === 'boolean' ? value : undefined;
}

/**
 * What is wrong with a widget for its kind, as short sentences for the editor: missing binds, options that do not
 * fit, a size under the minimum, two options that contradict each other. Options the kind does not have are kept
 * and not reported (a newer app may know them). An unknown kind has no problems here; the phone shows it as a
 * placeholder.
 */
export function widgetProblems(widget: DashboardWidget): string[] {
  const kind = findWidgetKind(widget.kind);
  if (!kind) return [];
  const problems: string[] = [];

  for (const slot of kind.binds) {
    if (slot.required && !widget.bind[slot.name]) {
      problems.push(`${slot.label}: choose ${slot.target === 'action' ? 'the action' : slot.unlisted ? 'one' : 'the data'}.`);
    }
  }

  for (const option of kind.options) {
    const value = widget.config?.[option.name];
    if (value === undefined && option.type === 'pickedItems') problems.push(`${option.label}: tick ${option.count}.`);
    if (value === undefined && option.type === 'items') problems.push(`${option.label}: choose at least one.`);
    if (value === undefined) continue;
    const problem = optionProblem(option, value);
    if (problem) problems.push(`${option.label}: must be ${problem}.`);
  }

  const minOption = kind.options.find(o => o.name === 'min');
  const maxOption = kind.options.find(o => o.name === 'max');
  const min = optionNumber(widget, 'min');
  const max = optionNumber(widget, 'max');
  if (minOption && maxOption && min !== undefined && max !== undefined && min >= max) {
    problems.push(`${minOption.label} must be less than ${maxOption.label.toLowerCase()}.`);
  }

  const warningLevel = optionNumber(widget, 'warning');
  const criticalLevel = optionNumber(widget, 'critical');
  if (warningLevel !== undefined && criticalLevel !== undefined && warningLevel > criticalLevel) {
    problems.push('Warning from must not be above critical from.');
  }

  const p = widget.position;
  if (p && (p.columnSpan < kind.minSize.columns || p.rowSpan < kind.minSize.rows)) {
    const { columns, rows } = kind.minSize;
    problems.push(`Size: at least ${columns} × ${rows} cells (columns × rows), now ${p.columnSpan} × ${p.rowSpan}.`);
  }

  return problems;
}
