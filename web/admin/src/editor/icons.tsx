import { areaOf, type Area } from './presets';

/**
 * Small line icons of the areas in the widget list, drawn here (no icon library): 24 × 24, stroked in the text
 * color, so they follow the theme.
 */
const PATHS: Record<Area, string> = {
  // A chip with pins on every side.
  cpu: 'M7 7h10v10H7z M10 10h4v4h-4z M9 3v4 M15 3v4 M9 17v4 M15 17v4 M3 9h4 M3 15h4 M17 9h4 M17 15h4',
  // A graphics card: the board, its fan, the bracket.
  gpu: 'M3 6h18v11H3z M15 9.5h3 M15 13.5h3 M5 17v3 M9 8.5a3 3 0 1 0 0 6a3 3 0 1 0 0-6',
  // A memory module with its chips and contacts.
  memory: 'M3 7h18v9H3z M6 10h3v3H6z M10.5 10h3v3h-3z M15 10h3v3h-3z M6 16v2 M10 16v2 M14 16v2 M18 16v2',
  // A speaker with two waves.
  audio: 'M4 9h4l5-4v14l-5-4H4z M16.5 9a4 4 0 0 1 0 6 M19 6.5a7.5 7.5 0 0 1 0 11',
  // A microphone on its stand.
  microphone: 'M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3z M5 11a7 7 0 0 0 14 0 M12 18v3 M8 21h8',
  // Two notes on a beam: what plays.
  media: 'M9 18V5l11-2v13 M9 18a3 3 0 1 1-6 0a3 3 0 1 1 6 0 M20 16a3 3 0 1 1-6 0a3 3 0 1 1 6 0',
  // A window with an arrow going up out of it: opens on the PC.
  apps: 'M10 5H4v15h15v-6 M4 9h5 M14 4h6v6 M20 4l-9 9',
  // A keyboard.
  shortcuts: 'M5 6h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2z M7 10h.01 M10.3 10h.01 M13.7 10h.01 M17 10h.01 M8 14h8',
  // A mouse with its wheel.
  mouse: 'M12 3a6 6 0 0 1 6 6v6a6 6 0 0 1-12 0V9a6 6 0 0 1 6-6z M12 7v4',
  // A dot in a ring with waves at both sides: recording and on air.
  obs: 'M12 9.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0-5 M7.8 7.8a6 6 0 0 0 0 8.4 M16.2 7.8a6 6 0 0 1 0 8.4 M4.6 4.6a10.5 10.5 0 0 0 0 14.8 M19.4 4.6a10.5 10.5 0 0 1 0 14.8',
  // A window of a terminal with its prompt.
  sessions: 'M5 4.5h14a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-11a2 2 0 0 1 2-2z M7.5 9l3.5 3l-3.5 3 M13 15.5h4',
  // Download and upload: an arrow down beside an arrow up, as the speeds are shown (↓ ↑).
  network: 'M8 4v15 M4 15l4 4l4-4 M16 20V5 M12 9l4-4l4 4',
  // A drive: its case seen from the front, with the activity light and a slot.
  disk: 'M3 13h18v6H3z M3 13l3-8h12l3 8 M17 16h.01 M7 16h6',
  // A clock: the system, whose reading is how long it has been up.
  system: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18 M12 7v5l3 2',
  // A battery on its side with two bars of charge.
  battery: 'M3 8h15v8H3z M21 11v2 M6.5 11v2 M10 11v2',
  // A cloud with the sun behind it.
  weather: 'M7.5 20a4 4 0 0 1-.4-8a5.2 5.2 0 0 1 10-.6a4.3 4.3 0 0 1-.6 8.6z M12.5 5.5a3.6 3.6 0 0 1 6.4 3 M15.8 1.5v1 M21.5 4l-.8.6 M10.4 3.6l.8.7',
  // A line that goes up and down over its axis, with a coin: rates.
  rates: 'M3 3v18h18 M6.5 15.5l3.5-4l3 2.5l3-4 M18.5 4a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0-5',
  // A newspaper, folded, with its lines.
  news: 'M4 5h13v14H6a2 2 0 0 1-2-2z M17 9h3v8a2 2 0 0 1-2 2h-1 M7.5 9h6 M7.5 12.5h6 M7.5 16h3.5',
  // Two people: those who follow a channel.
  channels: 'M9 4.5a3.5 3.5 0 1 0 0 7a3.5 3.5 0 1 0 0-7 M2.5 19.5a6.5 6.5 0 0 1 13 0 M16 4.8a3.4 3.4 0 0 1 0 6.4 M18 13.7a6.4 6.4 0 0 1 3.5 5.8',
  // A page of a calendar with its rings and a day marked.
  calendar: 'M5 5h14a1.5 1.5 0 0 1 1.5 1.5v12A1.5 1.5 0 0 1 19 20H5a1.5 1.5 0 0 1-1.5-1.5v-12A1.5 1.5 0 0 1 5 5z M3.5 9.5h17 M8 3v4 M16 3v4 M13.5 13.5h3v3h-3z',
  // "Cl" on a tile: our own mark for the service, not its logo.
  claude: 'M7 2h10a5 5 0 0 1 5 5v10a5 5 0 0 1-5 5H7a5 5 0 0 1-5-5V7a5 5 0 0 1 5-5z M12.3 9.6A3.4 4 0 1 0 12.3 14.4 M16.6 7.5v9',
  // "Cx", drawn the same way.
  codex: 'M7 2h10a5 5 0 0 1 5 5v10a5 5 0 0 1-5 5H7a5 5 0 0 1-5-5V7a5 5 0 0 1 5-5z M11 9.6A3.2 4 0 1 0 11 14.4 M14.2 11.3l4 4.7 M18.2 11.3l-4 4.7',
  // "Oc", drawn the same way.
  opencode: 'M7 2h10a5 5 0 0 1 5 5v10a5 5 0 0 1-5 5H7a5 5 0 0 1-5-5V7a5 5 0 0 1 5-5z M8.7 8a3.2 4 0 1 0 0 8a3.2 4 0 1 0 0-8 M18 12A2.3 2.35 0 1 0 18 15.3',
  // An hourglass: clocks (System has the clock face).
  time: 'M6 3h12 M6 21h12 M7.5 3v3.5L12 12l4.5-5.5V3 M7.5 21v-3.5L12 12l4.5 5.5V21',
  // A bell.
  reminders: 'M6 17v-6a6 6 0 0 1 12 0v6l1.5 1.5h-15z M10.5 21h3',
  // Four squares: everything else.
  other: 'M4 4h6v6H4z M14 4h6v6h-6z M4 14h6v6H4z M14 14h6v6h-6z',
};

/** The icon of a heading in the widget list by its area (presets.ts areaOf): CPU, a GPU, Memory, Audio, Network, a drive, else. */
export function AreaIcon({ group }: { group: string }) {
  const name = areaOf(group);
  return (
    <svg
      className="area-icon"
      viewBox="0 0 24 24"
      width={16}
      height={16}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden>
      <path d={PATHS[name]} />
    </svg>
  );
}

/** Small line icons of the widget panel's tabs, drawn like the area icons. */
const TAB_PATHS = {
  // The data shown: a line over its axes.
  data: 'M4 4v16h16 M7.5 15l3.5-4l3 2.5l5-6',
  // Where the data comes from: a plug.
  source: 'M9 3v5 M15 3v5 M6 8h12v3a6 6 0 0 1-12 0z M12 17v4',
  // How it looks: a palette with its colors.
  look: 'M12 3a9 9 0 1 0 0 18c1 0 1.5-.7 1.5-1.5c0-.4-.2-.8-.4-1.1c-.3-.3-.4-.7-.4-1.1c0-.8.7-1.5 1.5-1.5H16a5 5 0 0 0 5-5c0-4.1-4-7.8-9-7.8z M7.5 11.5h.01 M9.5 7.5h.01 M14.5 7.5h.01',
  // Warning levels: a warning sign.
  warnings: 'M12 4l9 16H3z M12 10v4 M12 17h.01',
} as const;

export function TabIcon({ tab }: { tab: keyof typeof TAB_PATHS }) {
  return (
    <svg
      className="tab-icon"
      viewBox="0 0 24 24"
      width={14}
      height={14}
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden>
      <path d={TAB_PATHS[tab]} />
    </svg>
  );
}

/**
 * A small picture of how a widget kind looks, for the Kind tiles: a ring, a line chart, big digits, a switch, a
 * slider, − and + buttons, a list, a player. Colors come from CSS classes (kind-track, kind-accent...), as SVG attributes do not take CSS
 * variables.
 */
export function KindPicture({ kind }: { kind: string }) {
  return (
    <svg className="kind-picture" viewBox="0 0 48 32" width={48} height={32} fill="none" aria-hidden>
      {picture(kind)}
    </svg>
  );
}

function picture(kind: string) {
  switch (kind) {
    case 'gauge':
      return (
        <>
          <circle className="kind-track" cx={24} cy={16} r={11} strokeWidth={4} />
          {/* Two thirds of the ring from the top, clockwise. */}
          <path className="kind-accent" d="M24 5a11 11 0 1 1 -9.53 16.5" strokeWidth={4} strokeLinecap="round" />
        </>
      );
    case 'chart':
      return (
        <>
          <path className="kind-fill" d="M4 26L4 20L12 22L19 13L26 17L33 8L40 12L44 9L44 26Z" />
          <path
            className="kind-accent"
            d="M4 20L12 22L19 13L26 17L33 8L40 12L44 9"
            strokeWidth={2.5}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      );
    case 'value':
      return (
        <text className="kind-text" x={24} y={23} textAnchor="middle" fontSize={20} fontWeight={700}>
          42
        </text>
      );
    case 'toggle':
      return (
        <>
          <rect className="kind-solid" x={10} y={9} width={28} height={14} rx={7} />
          <circle className="kind-knob" cx={31} cy={16} r={5} />
        </>
      );
    case 'slider':
      return (
        <>
          <path className="kind-track" d="M6 16H42" strokeWidth={4} strokeLinecap="round" />
          <path className="kind-accent" d="M6 16H28" strokeWidth={4} strokeLinecap="round" />
          <circle className="kind-knob-line" cx={28} cy={16} r={5} strokeWidth={2} />
        </>
      );
    case 'buttons':
      return (
        <>
          <rect className="kind-track" x={3} y={8} width={14} height={16} rx={4} strokeWidth={2} />
          <path className="kind-accent" d="M7 16H13" strokeWidth={2.5} strokeLinecap="round" />
          <text className="kind-text" x={24} y={20} textAnchor="middle" fontSize={11} fontWeight={700}>
            42
          </text>
          <rect className="kind-track" x={31} y={8} width={14} height={16} rx={4} strokeWidth={2} />
          <path className="kind-accent" d="M35 16H41M38 13V19" strokeWidth={2.5} strokeLinecap="round" />
        </>
      );
    case 'select':
      return (
        <>
          <rect className="kind-track" x={6} y={7} width={36} height={18} rx={5} strokeWidth={2} />
          <path className="kind-accent" d="M12 16H28" strokeWidth={2.5} strokeLinecap="round" />
          <path className="kind-muted" d="M33 14l3 3l3-3" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
        </>
      );
    case 'swap':
      return (
        <>
          <path className="kind-accent" d="M10 12H36M31 7l5 5l-5 5" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" />
          <path className="kind-muted" d="M38 21H12M17 16l-5 5l5 5" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" />
        </>
      );
    case 'media':
      return (
        <>
          {/* The cover behind, previous, play and next over it. */}
          <rect className="kind-fill" x={4} y={3} width={40} height={26} rx={4} />
          <path className="kind-muted" d="M12 12.5v7M18 12.5l-4.5 3.5l4.5 3.5z" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
          <circle className="kind-solid" cx={24} cy={16} r={6.5} />
          <path className="kind-knob" d="M22.2 12.8v6.4l5-3.2z" />
          <path className="kind-muted" d="M36 12.5v7M30 12.5l4.5 3.5l-4.5 3.5z" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
        </>
      );
    case 'sessions':
      return (
        <>
          <path className="kind-track" d="M15 7H41M15 16H35M15 25H38" strokeWidth={4} strokeLinecap="round" />
          <circle className="kind-solid" cx={7} cy={7} r={3} />
          <circle className="kind-solid" cx={7} cy={16} r={3} />
          <circle className="kind-track" cx={7} cy={25} r={2.2} strokeWidth={1.6} />
        </>
      );
    case 'claude':
    case 'codex':
      return (
        <>
          <path className="kind-track" d="M7 11H41M7 21H41" strokeWidth={5} strokeLinecap="round" />
          <path className="kind-accent" d="M7 11H30M7 21H17" strokeWidth={5} strokeLinecap="round" />
        </>
      );
    case 'opencode':
      return (
        <>
          <path className="kind-track" d="M7 7H41M7 16H41M7 25H41" strokeWidth={4.5} strokeLinecap="round" />
          <path className="kind-accent" d="M7 7H30M7 16H17M7 25H22" strokeWidth={4.5} strokeLinecap="round" />
        </>
      );
    default:
      return <rect className="kind-track" x={10} y={6} width={28} height={20} rx={4} strokeWidth={2} strokeDasharray="3 3" />;
  }
}
