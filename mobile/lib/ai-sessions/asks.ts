/**
 * The questions Claude Code, Codex and OpenCode on the PC wait with, for a device allowed to answer them (GET /api/ai/asks): checked, and
 * what is chosen. No React here: tested under Node (asks.test.ts). Shown by components/agent-asks.tsx.
 */
import type { Dashboard, JsonValue } from '../protocol/types';
import { optionBoolean, optionString } from '../protocol/widget-kinds.ts';
import { SESSIONS_KEY } from './sessions.ts';

/** The data key that says when there is something to read: { ids }, never what is asked. */
export const ASKS_KEY = 'ai.asks';

export interface AskOption {
  label: string;
  description: string | null;
}

export interface AskQuestion {
  question: string;
  /** A word or two on what it is about. */
  header: string | null;
  /** More than one answer may be chosen. */
  multiple: boolean;
  options: AskOption[];
}

export interface AgentAsk {
  id: string;
  app: string;
  /** The session's id in ai.sessions. */
  session: string;
  folder: string | null;
  questions: AskQuestion[];
  /** What it wants to do, when it asks to be allowed: its one question takes ALLOW or DENY. */
  permission: AskPermission | null;
}

export interface AskPermission {
  /** All of it, such as the whole command. */
  what: string;
  why: string | null;
}

export const ALLOW = 'Allow';
export const DENY = 'Deny';

type JsonObject = { [key: string]: JsonValue };
const isObject = (value: JsonValue | undefined): value is JsonObject => value !== null && typeof value === 'object' && !Array.isArray(value);
const words = (value: JsonValue | undefined) => (typeof value === 'string' && value !== '' ? value : null);
const list = (value: JsonValue | undefined) => (Array.isArray(value) ? value : []);

/** The questions from the answer of the server; one this app could not show whole is left to the PC. */
export function readAsks(value: JsonValue | undefined): AgentAsk[] {
  return list(value).flatMap(ask => {
    if (!isObject(ask) || !words(ask.id)) return [];
    const questions = list(ask.questions).flatMap(one => {
      if (!isObject(one) || !words(one.question)) return [];
      const options = list(one.options).flatMap(option =>
        isObject(option) && words(option.label) ? [{ label: String(option.label), description: words(option.description) }] : [],
      );
      return options.length === 0 ? [] : [{ question: String(one.question), header: words(one.header), multiple: one.multiple === true, options }];
    });
    if (questions.length === 0 || questions.length !== list(ask.questions).length) return [];
    const wanted = isObject(ask.permission) ? ask.permission : null;
    const permission = wanted && words(wanted.what) ? { what: String(wanted.what), why: words(wanted.why) } : null;
    // Never a yes to something not shown.
    if (!permission && ask.permission !== undefined && ask.permission !== null) return [];
    if (permission && (questions.length > 1 || ![ALLOW, DENY].every(label => questions[0].options.some(option => option.label === label)))) return [];
    return [{ id: String(ask.id), app: words(ask.app) ?? '', session: words(ask.session) ?? '', folder: words(ask.folder), questions, permission }];
  });
}

/** The labels chosen, for each question. */
export type Chosen = readonly (readonly string[])[];

export const nothingChosen = (ask: Pick<AgentAsk, 'questions'>): Chosen => ask.questions.map(() => []);

/** After a tap on an answer: it instead of the other one, or, where more may be chosen, it as well or no more. */
export function choose(chosen: Chosen, index: number, { multiple, options }: AskQuestion, label: string): Chosen {
  return chosen.map((labels, i) => {
    if (i !== index) return labels;
    if (!multiple) return [label];
    const next = labels.includes(label) ? labels.filter(l => l !== label) : [...labels, label];
    // In the order they are listed, whatever the order of the taps.
    return options.map(option => option.label).filter(l => next.includes(l));
  });
}

/** How the questions come up, from the options of the AI sessions widgets. */
export interface AskLook {
  /** Small, over the top of the screen, instead of over the whole of it. */
  popup: boolean;
  sound: boolean;
}

/** One place for the whole dashboard, so a widget set otherwise than at first counts, on whatever page it is. */
export function askLookOf(dashboard: Pick<Dashboard, 'pages'>): AskLook {
  const widgets = dashboard.pages.flatMap(page => page.widgets).filter(widget => widget.bind.value === SESSIONS_KEY);
  return {
    popup: widgets.some(widget => optionString(widget, 'questions') === 'popup'),
    sound: !widgets.some(widget => optionBoolean(widget, 'questionSound') === false),
  };
}

/**
 * The sessions whose questions wait, also those put away: the messages about them would say the same
 * (widgets/session-watch.tsx), and a tap on one in the widget brings its question back.
 */
export interface ShownAsks {
  sessions(): ReadonlySet<string>;
  subscribe(listener: () => void): () => void;
  set(sessions: readonly string[]): void;
  /** Brings the question of a session back on screen. */
  open(session: string): void;
  onOpen(listener: (session: string) => void): () => void;
}

export function createShownAsks(): ShownAsks {
  let shown: ReadonlySet<string> = new Set();
  const listeners = new Set<() => void>();
  const openers = new Set<(session: string) => void>();
  return {
    open: session => openers.forEach(open => open(session)),
    onOpen(listener) {
      openers.add(listener);
      return () => {
        openers.delete(listener);
      };
    },
    sessions: () => shown,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    set(sessions) {
      if (sessions.length === shown.size && sessions.every(session => shown.has(session))) return;
      shown = new Set(sessions);
      listeners.forEach(listener => listener());
    },
  };
}

export const shownAsks = createShownAsks();

/** The look the open dashboard asks for; large and with a sound until one is open. */
let look: AskLook = { popup: false, sound: true };
const lookListeners = new Set<() => void>();
export const askLook = {
  get: () => look,
  subscribe(listener: () => void) {
    lookListeners.add(listener);
    return () => {
      lookListeners.delete(listener);
    };
  },
  set(next: AskLook) {
    if (next.popup === look.popup && next.sound === look.sound) return;
    look = next;
    lookListeners.forEach(listener => listener());
  },
};
