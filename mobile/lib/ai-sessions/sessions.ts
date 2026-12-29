/**
 * The open sessions of AI coding programs on the PC (DeskDash.Core AgentSessionsProvider, the data key ai.sessions),
 * checked, their texts, and how a card of any size shows them. No React here: tested under Node (sessions.test.ts).
 */
import { ageText } from '../feeds/feed.ts';
import { obsTime } from '../obs/obs.ts';
import type { JsonValue } from '../protocol/types';
import { lineOf, widthOf, type Room } from '../rates/rate-card.ts';

/** The data key with all of them. */
export const SESSIONS_KEY = 'ai.sessions';

/** The most important first, as the server sorts them. */
export const STATES = ['waiting', 'working', 'idle'] as const;
export type SessionState = (typeof STATES)[number];

export interface AiSession {
  id: string;
  /** The program: "claude", "codex" or "opencode". */
  app: string;
  /** What it is about; null: the program gave it no name. */
  name: string | null;
  /** The last part of the folder it works in. */
  folder: string | null;
  state: SessionState;
  /** What a waiting one needs, when known. */
  need: 'permission' | 'answer' | null;
  /** When it came to this state, in ms; null: not known. */
  since: number | null;
}

export interface AiSessions {
  sessions: AiSession[];
  /** Why there are none to know of. */
  problem: 'notInstalled' | 'outdated' | 'noAnswer' | null;
}

type JsonObject = { [key: string]: JsonValue };
const isObject = (value: JsonValue | undefined): value is JsonObject => value !== null && typeof value === 'object' && !Array.isArray(value);
const words = (value: JsonValue | undefined) => (typeof value === 'string' && value !== '' ? value : null);

/**
 * The sessions from a data value; null when there is none yet or it is none this app knows. Their times are the PC's,
 * moved by `shift` ms (client.clockShift) to this device's clock.
 */
export function readSessions(value: JsonValue | undefined, shift = 0): AiSessions | null {
  if (!isObject(value) || !Array.isArray(value.sessions)) return null;
  const { problem } = value;
  return {
    sessions: value.sessions.flatMap(session => {
      if (!isObject(session) || typeof session.id !== 'string') return [];
      const { id, need, since } = session;
      return [
        {
          id,
          app: words(session.app) ?? '',
          name: words(session.name),
          folder: words(session.folder),
          state: STATES.find(state => state === session.state) ?? 'idle',
          need: need === 'permission' || need === 'answer' ? need : null,
          since: typeof since === 'number' && Number.isFinite(since) ? since * 1000 + shift : null,
        },
      ];
    }),
    problem: problem === 'notInstalled' || problem === 'outdated' || problem === 'noAnswer' ? problem : null,
  };
}

const APPS: Readonly<Record<string, string>> = { claude: 'Claude Code', codex: 'Codex', opencode: 'OpenCode' };
/** The name of the program. */
export const appName = (session: Pick<AiSession, 'app'>) => APPS[session.app] ?? 'AI';

/** What a session is called; folderOnly: never by its name, which may say what it is about. */
export const sessionName = (session: AiSession, folderOnly: boolean) => (folderOnly ? null : session.name) ?? session.folder ?? appName(session);

const SHORT: Readonly<Record<SessionState, string>> = { waiting: 'Waiting', working: 'Working', idle: 'Idle' };

export function stateText(session: Pick<AiSession, 'state' | 'need'>): string {
  if (session.state !== 'waiting') return SHORT[session.state];
  return session.need === 'permission' ? 'Needs permission' : session.need === 'answer' ? 'Has a question' : 'Waiting for you';
}

export const PROBLEMS: Readonly<Record<NonNullable<AiSessions['problem']>, string>> = {
  notInstalled: 'Needs Claude Code, Codex or OpenCode on the PC',
  outdated: 'Update Claude Code on the PC',
  noAnswer: 'No answer on the PC yet',
};

export interface StateCount {
  state: SessionState;
  count: number;
}

/** How many sessions are in each state that any is in, the most important first. */
export const countStates = (sessions: readonly AiSession[]): StateCount[] =>
  STATES.map(state => ({ state, count: sessions.filter(session => session.state === state).length })).filter(({ count }) => count > 0);

/** "1 waiting · 2 working", in one line. */
export const countText = (sessions: readonly AiSession[]) =>
  countStates(sessions)
    .map(({ state, count }) => `${count} ${state}`)
    .join(' · ') || 'None open';

export interface SessionRow {
  session: AiSession;
  name: string;
  /** In a line under the name; empty: no such line. */
  under: string;
  /** At the right of the name; empty: nothing. ANSWER where its question can be answered here. */
  right: string;
}

export type SessionsCard =
  /** How many are in the most important state, and under it the other states there is room for. */
  | { look: 'count'; font: number; small: number; main: StateCount; others: StateCount[] }
  /** The sessions there is room for; more: how many are left out, said in the last line. */
  | { look: 'list'; font: number; small: number; rows: SessionRow[]; rightWidth: number; more: number };

export const DOT = 8;
export const DOT_GAP = 8;
export const RIGHT_GAP = 10;
export const ROW_GAP = 6;

const MIN_FONT = 12;
const MAX_FONT = 15;
const MIN_SMALL = 11;
const LIST_FROM = 110;
/** From this width on the time stands at the right of a name, from the second one the state too. */
const TIME_FROM = 150;
const STATE_FROM = 240;

/** What a tap on a session does whose question this device may answer. */
export const ANSWER = 'Answer';
const NONE: ReadonlySet<string> = new Set();

const between = (min: number, n: number, max: number) => Math.floor(Math.min(max, Math.max(min, n)));
const smallOf = (font: number) => Math.max(MIN_SMALL, font - 2);
const fits = (height: number, row: number) => Math.max(0, Math.floor((height + ROW_GAP) / (row + ROW_GAP)));

/**
 * What a card of this size shows of the sessions (at least one): a list, each with its state in words when all fit so, else
 * a line for each; on a small card only how many there are. A bigger card never shows fewer (tested). `asked`: the ids of
 * those whose question can be answered from here.
 */
export function sessionsCard({ width, height }: Room, sessions: readonly AiSession[], folderOnly: boolean, now: number, asked: ReadonlySet<string> = NONE): SessionsCard {
  const count = sessions.length;
  const lines = fits(height, lineOf(MIN_FONT));
  const top = between(MIN_FONT, width * 0.043, MAX_FONT);
  // Which program it is only where there is more than one.
  const mixed = new Set(sessions.map(({ app }) => app)).size > 1;
  if (width >= LIST_FROM && lines >= Math.min(2, count)) {
    for (let font = top; font >= MIN_FONT; font--) {
      if (fits(height, lineOf(font) + lineOf(smallOf(font))) < count) continue;
      const rows = sessions.map(session => {
        const name = sessionName(session, folderOnly);
        const folder = session.folder !== null && session.folder !== name ? session.folder : '';
        return { session, name, under: [stateText(session), timeOf(session, now), mixed && appName(session) !== name ? appName(session) : '', folder].filter(Boolean).join(' · '), right: asked.has(session.id) ? ANSWER : '' };
      });
      return { look: 'list', font, small: smallOf(font), rows, rightWidth: rightOf(rows, smallOf(font)), more: 0 };
    }
    let font = top;
    while (font > MIN_FONT && fits(height, lineOf(font)) < Math.min(lines, count)) font--;
    const small = smallOf(font);
    const shown = count <= lines ? count : lines - 1;
    const rows = sessions.slice(0, shown).map(session => {
      const time = timeOf(session, now);
      const right = width >= STATE_FROM ? [asked.has(session.id) ? ANSWER : SHORT[session.state], time].filter(Boolean).join(' · ') : width >= TIME_FROM ? time : '';
      return { session, name: sessionName(session, folderOnly), under: '', right };
    });
    return { look: 'list', font, small, rows, rightWidth: rightOf(rows, small), more: count - shown };
  }

  const [main, ...others] = countStates(sessions);
  const font = between(18, Math.min(height * 0.42, width * 0.5), 46);
  const small = between(MIN_SMALL, Math.min(height * 0.22, width * 0.14), 14);
  const left = Math.floor((height - lineOf(font) - lineOf(small)) / lineOf(MIN_SMALL));
  return { look: 'count', font, small, main, others: others.slice(0, Math.max(0, left)) };
}

/** The width of the widest text at the right. */
const rightOf = (rows: readonly SessionRow[], font: number) => Math.ceil(Math.max(...rows.map(row => widthOf(row.right, font))));

/** Whether its time runs by the second: while it works or waits, not when idle. */
export const timeRuns = (session: Pick<AiSession, 'state' | 'since'>) => session.state !== 'idle' && session.since !== null;

/** How long it has been so: "0:42", "12:05", "1:02:09" while it works or waits, "now", "5 min" when idle; empty when not known. */
export function timeOf(session: Pick<AiSession, 'state' | 'since'>, now: number): string {
  if (session.since === null || !timeRuns(session)) return ageText(session.since, now);
  // The two clocks are never quite the same: not less than none.
  return obsTime(Math.max(0, Math.floor((now - session.since) / 1000)));
}
