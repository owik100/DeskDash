import type { PlanService } from '../plan-limits/services.ts';
import type { Catalog, CatalogKey, Dashboard, DashboardSummary, DataValue, JsonValue, WidgetStatus } from '../protocol/types';
import { demoMediaNow, initialMedia, type DemoMedia } from './demo-media.ts';
import { demoSessions } from './demo-sessions.ts';

/**
 * The demo: a dashboard on made-up readings, without a computer, to see the app before installing anything (and
 * for app store reviewers). Everything here stands in for what the server sends; DemoHub plays the server.
 */

/** The client's "server address" in the demo; nothing is fetched from it. */
export const DEMO_URL = 'demo://deskdash';
/** The server version Hello answers with. */
export const DEMO_SERVER = 'demo';

export const DEMO_DASHBOARD: Dashboard = {
  id: 'demo',
  name: 'Demo',
  profile: 'phone-portrait',
  columns: 4,
  rows: 8,
  head: [{ kind: 'clock' }, { kind: 'battery' }],
  pages: [
    // The first look: a little of everything. The simulation leaves out the music (SIMULATION_START in simulation.ts).
    {
      id: 'main',
      name: 'Main',
      widgets: [
        { id: 'main-cpu', kind: 'gauge', title: 'CPU', bind: { value: 'cpu.usage', detail1: 'cpu.temp' }, position: { row: 0, column: 0, rowSpan: 2, columnSpan: 2 }, config: { warning: 80, critical: 95 } },
        { id: 'main-gpu', kind: 'gauge', title: 'GPU', bind: { value: 'gpu.0.usage', detail1: 'gpu.0.temp' }, position: { row: 0, column: 2, rowSpan: 2, columnSpan: 2 }, config: { warning: 90, critical: 98 } },
        { id: 'main-media', kind: 'media', bind: { value: 'media.now' }, position: { row: 2, column: 0, rowSpan: 2, columnSpan: 4 } },
        { id: 'main-news', kind: 'feed', bind: { value: 'feed.00000000d002.items', feed2: 'feed.00000000d001.items' }, position: { row: 4, column: 0, rowSpan: 1, columnSpan: 4 }, config: { rotate: '15' } },
        { id: 'main-sessions', kind: 'sessions', bind: { value: 'ai.sessions' }, position: { row: 5, column: 0, rowSpan: 1, columnSpan: 4 }, config: { alert: 'none' } },
        { id: 'main-obs', kind: 'obs', bind: { value: 'obs.now' }, position: { row: 6, column: 0, rowSpan: 2, columnSpan: 2 } },
        { id: 'main-plans', kind: 'calendar', bind: { value: 'calendar.00000000c001.events', calendar2: 'calendar.00000000c002.events' }, position: { row: 6, column: 2, rowSpan: 2, columnSpan: 2 } },
      ],
    },
    {
      id: 'pc',
      name: 'PC',
      widgets: [
        {
          id: 'cpu',
          kind: 'gauge',
          title: 'CPU',
          bind: { value: 'cpu.usage' },
          position: { row: 0, column: 0, rowSpan: 2, columnSpan: 2 },
          config: { warning: 80, critical: 95 },
        },
        {
          id: 'cpu-temp',
          kind: 'value',
          title: 'CPU Temp',
          bind: { value: 'cpu.temp' },
          position: { row: 0, column: 2, rowSpan: 2, columnSpan: 2 },
          config: { warning: 80, critical: 90 },
        },
        {
          id: 'gpu',
          kind: 'gauge',
          title: 'GPU',
          bind: { value: 'gpu.0.usage' },
          position: { row: 2, column: 0, rowSpan: 2, columnSpan: 2 },
          config: { warning: 90, critical: 98 },
        },
        {
          id: 'gpu-temp',
          kind: 'value',
          title: 'GPU Temp',
          bind: { value: 'gpu.0.temp' },
          position: { row: 2, column: 2, rowSpan: 2, columnSpan: 2 },
          config: { warning: 80, critical: 90 },
        },
        {
          id: 'cpu-chart',
          kind: 'chart',
          title: 'CPU, last minute',
          bind: { value: 'cpu.usage' },
          position: { row: 4, column: 0, rowSpan: 2, columnSpan: 4 },
          config: { warning: 80, critical: 95, thresholds: true },
        },
        {
          id: 'ram',
          kind: 'gauge',
          title: 'RAM',
          bind: { value: 'ram.usage', detail1: 'ram.used' },
          position: { row: 6, column: 0, rowSpan: 2, columnSpan: 4 },
          config: { warning: 85, critical: 95 },
        },
      ],
    },
    {
      id: 'audio',
      name: 'Audio',
      widgets: [
        {
          id: 'volume',
          kind: 'slider',
          title: 'Volume',
          bind: { value: 'audio.volume', set: 'audio.setVolume' },
          position: { row: 0, column: 0, rowSpan: 2, columnSpan: 4 },
          config: { step: 2 },
        },
        {
          id: 'mute',
          kind: 'toggle',
          title: 'Sound',
          bind: { value: 'audio.muted', set: 'audio.setMute' },
          position: { row: 2, column: 0, rowSpan: 2, columnSpan: 2 },
          config: { onLabel: 'Muted', offLabel: 'On' },
        },
        {
          id: 'output',
          kind: 'select',
          title: 'Output',
          bind: { options: 'audio.devices', value: 'audio.device', set: 'audio.setDefaultDevice' },
          position: { row: 2, column: 2, rowSpan: 2, columnSpan: 2 },
        },
        {
          id: 'media',
          kind: 'media',
          bind: { value: 'media.now' },
          position: { row: 4, column: 0, rowSpan: 4, columnSpan: 4 },
        },
      ],
    },
    {
      id: 'time',
      name: 'Time',
      widgets: [
        {
          id: 'clock',
          kind: 'clock',
          bind: {},
          position: { row: 0, column: 0, rowSpan: 3, columnSpan: 4 },
          config: { face: 'numbers', seconds: true },
        },
        { id: 'timer', kind: 'timer', bind: {}, position: { row: 3, column: 0, rowSpan: 2, columnSpan: 2 } },
        { id: 'stopwatch', kind: 'stopwatch', bind: {}, position: { row: 3, column: 2, rowSpan: 2, columnSpan: 2 } },
        { id: 'pomodoro', kind: 'pomodoro', bind: {}, position: { row: 5, column: 0, rowSpan: 3, columnSpan: 2 } },
        {
          id: 'water',
          kind: 'reminder',
          bind: {},
          position: { row: 5, column: 2, rowSpan: 3, columnSpan: 2 },
          config: { text: 'Drink water', picture: 'glass', goal: 8 },
        },
      ],
    },
    {
      id: 'weather',
      name: 'Online',
      widgets: [
        {
          id: 'weather-london',
          kind: 'weather',
          bind: { value: 'weather.n51-51_w0-13.report' },
          position: { row: 0, column: 0, rowSpan: 3, columnSpan: 4 },
          config: { place: 'London' },
        },
        {
          id: 'weather-new-york',
          kind: 'weather',
          bind: { value: 'weather.n40-71_w74-01.report' },
          position: { row: 3, column: 0, rowSpan: 2, columnSpan: 2 },
          config: { place: 'New York' },
        },
        {
          id: 'air-london',
          kind: 'air',
          bind: { value: 'air.n51-51_w0-13.report' },
          position: { row: 3, column: 2, rowSpan: 2, columnSpan: 2 },
          config: { place: 'London' },
        },
        {
          id: 'claude',
          kind: 'claude',
          title: 'Claude used',
          bind: { value: 'claude.limits' },
          position: { row: 5, column: 0, rowSpan: 1, columnSpan: 4 },
        },
        {
          id: 'codex',
          kind: 'codex',
          title: 'Codex used',
          bind: { value: 'codex.limits' },
          position: { row: 6, column: 0, rowSpan: 2, columnSpan: 2 },
          config: { look: 'rings' },
        },
        {
          id: 'opencode',
          kind: 'opencode',
          title: 'OpenCode used',
          bind: { value: 'opencode.limits' },
          position: { row: 6, column: 2, rowSpan: 2, columnSpan: 2 },
          config: { look: 'nested' },
        },
      ],
    },
    {
      id: 'rates',
      name: 'Rates',
      widgets: [
        { id: 'bitcoin', kind: 'rate', bind: { value: 'crypto.bitcoin_usd.rate' }, position: { row: 0, column: 0, rowSpan: 3, columnSpan: 4 }, config: { span: '1y' } },
        { id: 'euro', kind: 'rate', bind: { value: 'currency.eur_usd.rate' }, position: { row: 3, column: 0, rowSpan: 2, columnSpan: 2 } },
        { id: 'pound', kind: 'rate', bind: { value: 'currency.gbp_usd.rate' }, position: { row: 3, column: 2, rowSpan: 2, columnSpan: 2 } },
        { id: 'ethereum', kind: 'rate', bind: { value: 'crypto.ethereum_usd.rate' }, position: { row: 5, column: 0, rowSpan: 1, columnSpan: 4 } },
        { id: 'solana', kind: 'rate', bind: { value: 'crypto.solana_usd.rate' }, position: { row: 6, column: 0, rowSpan: 1, columnSpan: 2 } },
        { id: 'dogecoin', kind: 'rate', bind: { value: 'crypto.dogecoin_usd.rate' }, position: { row: 6, column: 2, rowSpan: 1, columnSpan: 2 } },
        { id: 'yen', kind: 'rate', bind: { value: 'currency.usd_jpy.rate' }, position: { row: 7, column: 0, rowSpan: 1, columnSpan: 2 } },
        { id: 'franc', kind: 'rate', bind: { value: 'currency.eur_chf.rate' }, position: { row: 7, column: 2, rowSpan: 1, columnSpan: 1 } },
        { id: 'zloty', kind: 'rate', bind: { value: 'currency.eur_pln.rate' }, position: { row: 7, column: 3, rowSpan: 1, columnSpan: 1 } },
      ],
    },
    {
      id: 'news',
      name: 'News',
      widgets: [
        { id: 'news-daily', kind: 'feed', bind: { value: 'feed.00000000d001.items', feed2: 'feed.00000000d002.items', feed3: 'feed.00000000d003.items' }, position: { row: 0, column: 0, rowSpan: 4, columnSpan: 4 } },
        { id: 'news-tech', kind: 'feed', bind: { value: 'feed.00000000d002.items' }, position: { row: 4, column: 0, rowSpan: 3, columnSpan: 2 }, config: { accent: 'sky' } },
        { id: 'news-releases', kind: 'feed', bind: { value: 'feed.00000000d003.items' }, position: { row: 4, column: 2, rowSpan: 3, columnSpan: 2 }, config: { accent: 'violet' } },
        { id: 'news-headline', kind: 'feed', bind: { value: 'feed.00000000d002.items', feed2: 'feed.00000000d001.items' }, position: { row: 7, column: 0, rowSpan: 1, columnSpan: 4 }, config: { rotate: '15' } },
      ],
    },
    {
      id: 'calendar',
      name: 'Calendar',
      widgets: [
        { id: 'plans', kind: 'calendar', bind: { value: 'calendar.00000000c001.events', calendar2: 'calendar.00000000c002.events', calendar3: 'calendar.00000000c003.events' }, position: { row: 0, column: 0, rowSpan: 4, columnSpan: 4 } },
        { id: 'plans-work', kind: 'calendar', title: 'Work', bind: { value: 'calendar.00000000c002.events' }, position: { row: 4, column: 0, rowSpan: 3, columnSpan: 2 }, config: { accent: 'rose', look: 'month' } },
        { id: 'plans-home', kind: 'calendar', title: 'Home', bind: { value: 'calendar.00000000c001.events' }, position: { row: 4, column: 2, rowSpan: 3, columnSpan: 2 } },
        { id: 'plans-next', kind: 'calendar', bind: { value: 'calendar.00000000c001.events', calendar2: 'calendar.00000000c002.events' }, position: { row: 7, column: 0, rowSpan: 1, columnSpan: 4 }, config: { look: 'week' } },
      ],
    },
    {
      id: 'apps',
      name: 'Apps',
      widgets: [
        { id: 'apps-all', kind: 'apps', bind: { value: 'apps.list' }, position: { row: 0, column: 0, rowSpan: 3, columnSpan: 4 }, config: { apps: ['demo-1', 'demo-2', 'demo-3', 'demo-4', 'demo-5', 'demo-6', 'demo-7', 'demo-8'] } },
        { id: 'apps-work', kind: 'apps', title: 'Work', bind: { value: 'apps.list' }, position: { row: 3, column: 0, rowSpan: 2, columnSpan: 2 }, config: { apps: ['demo-3', 'demo-1', 'demo-4', 'demo-5'] } },
        { id: 'apps-photos', kind: 'apps', bind: { value: 'apps.list' }, position: { row: 3, column: 2, rowSpan: 2, columnSpan: 2 }, config: { apps: ['demo-7'] } },
        { id: 'apps-music', kind: 'apps', bind: { value: 'apps.list' }, position: { row: 5, column: 0, rowSpan: 1, columnSpan: 2 }, config: { apps: ['demo-2'] } },
        { id: 'apps-page', kind: 'apps', bind: { value: 'apps.list' }, position: { row: 5, column: 2, rowSpan: 1, columnSpan: 1 }, config: { apps: ['demo-8'] } },
        { id: 'apps-calculator', kind: 'apps', bind: { value: 'apps.list' }, position: { row: 5, column: 3, rowSpan: 1, columnSpan: 1 }, config: { apps: ['demo-6'], names: false } },
      ],
    },
    {
      id: 'shortcuts',
      name: 'Shortcuts',
      widgets: [
        { id: 'keys-edit', kind: 'shortcuts', title: 'Editing', bind: { value: 'shortcuts.list' }, position: { row: 0, column: 0, rowSpan: 3, columnSpan: 4 }, config: { shortcuts: ['demo-k1', 'demo-k2', 'demo-k3', 'demo-k4', 'demo-k5', 'demo-k6'] } },
        { id: 'keys-call', kind: 'shortcuts', title: 'Call', bind: { value: 'shortcuts.list' }, position: { row: 3, column: 0, rowSpan: 2, columnSpan: 2 }, config: { accent: 'rose', shortcuts: ['demo-k9', 'demo-k10'] } },
        { id: 'keys-screenshot', kind: 'shortcuts', bind: { value: 'shortcuts.list' }, position: { row: 3, column: 2, rowSpan: 2, columnSpan: 2 }, config: { accent: 'jade', shortcuts: ['demo-k7'] } },
        { id: 'keys-desktop', kind: 'shortcuts', bind: { value: 'shortcuts.list' }, position: { row: 5, column: 0, rowSpan: 1, columnSpan: 2 }, config: { accent: 'violet', shortcuts: ['demo-k8'] } },
        { id: 'keys-run', kind: 'shortcuts', bind: { value: 'shortcuts.list' }, position: { row: 5, column: 2, rowSpan: 1, columnSpan: 1 }, config: { shortcuts: ['demo-k11'] } },
        { id: 'keys-copy', kind: 'shortcuts', bind: { value: 'shortcuts.list' }, position: { row: 5, column: 3, rowSpan: 1, columnSpan: 1 }, config: { shortcuts: ['demo-k2'], names: false } },
      ],
    },
    {
      id: 'obs',
      name: 'OBS',
      widgets: [
        { id: 'obs-all', kind: 'obs', title: 'OBS', bind: { value: 'obs.now' }, position: { row: 0, column: 0, rowSpan: 3, columnSpan: 4 } },
        { id: 'obs-square', kind: 'obs', bind: { value: 'obs.now' }, position: { row: 3, column: 0, rowSpan: 2, columnSpan: 2 } },
        { id: 'obs-buttons', kind: 'obs', bind: { value: 'obs.now' }, position: { row: 3, column: 2, rowSpan: 1, columnSpan: 2 }, config: { scenes: false } },
        { id: 'obs-record', kind: 'obs', bind: { value: 'obs.now' }, position: { row: 4, column: 2, rowSpan: 1, columnSpan: 1 }, config: { shows: 'record', holdRecord: true } },
        { id: 'obs-mic', kind: 'obs', bind: { value: 'obs.now' }, position: { row: 4, column: 3, rowSpan: 1, columnSpan: 1 }, config: { shows: 'none', scenes: false } },
      ],
    },
    {
      id: 'ai',
      name: 'AI sessions',
      widgets: [
        { id: 'sessions-all', kind: 'sessions', title: 'AI sessions', bind: { value: 'ai.sessions' }, position: { row: 0, column: 0, rowSpan: 3, columnSpan: 4 }, config: { alert: 'none' } },
        { id: 'sessions-square', kind: 'sessions', bind: { value: 'ai.sessions' }, position: { row: 3, column: 0, rowSpan: 2, columnSpan: 2 }, config: { label: 'folder', alert: 'none' } },
        { id: 'sessions-line', kind: 'sessions', bind: { value: 'ai.sessions' }, position: { row: 3, column: 2, rowSpan: 1, columnSpan: 2 }, config: { idle: false, alert: 'none' } },
        { id: 'sessions-count', kind: 'sessions', bind: { value: 'ai.sessions' }, position: { row: 4, column: 2, rowSpan: 1, columnSpan: 1 }, config: { alert: 'none' } },
      ],
    },
    {
      id: 'net',
      name: 'Network',
      widgets: [
        {
          id: 'network',
          kind: 'chart',
          title: 'Network',
          bind: { value: 'net.down', detail1: 'net.up' },
          position: { row: 0, column: 0, rowSpan: 2, columnSpan: 4 },
        },
        {
          id: 'ping',
          kind: 'value',
          title: 'Ping',
          bind: { value: 'net.ping.time', detail1: 'net.ping.loss' },
          config: { warning: 80, critical: 150, chart: true },
          position: { row: 2, column: 0, rowSpan: 2, columnSpan: 2 },
        },
      ],
    },
  ],
};

export const DEMO_SUMMARY: DashboardSummary = {
  id: DEMO_DASHBOARD.id,
  name: DEMO_DASHBOARD.name,
  profile: DEMO_DASHBOARD.profile,
  pages: DEMO_DASHBOARD.pages.length,
};

const reading = (key: string, description: string, unit: string, precision = 0): CatalogKey => ({
  key,
  type: 'number',
  description,
  unit,
  precision,
  cost: 'cheap',
  state: 'available',
});

export const DEMO_CATALOG: Catalog = {
  platform: 'demo',
  keys: [
    reading('cpu.usage', 'Total CPU usage', '%'),
    reading('cpu.temp', 'CPU temperature', '°C'),
    reading('cpu.power', 'Power drawn by the CPU package', 'W'),
    reading('cpu.fan', "Speed of the CPU cooler's fan", 'rpm'),
    reading('ram.usage', 'Memory in use', '%'),
    { ...reading('ram.used', 'Memory in use', 'B'), maxKey: 'ram.total' },
    { ...reading('ram.total', 'All memory', 'B'), constant: true },
    { key: 'gpu.0.name', type: 'string', description: 'Name of the first GPU', cost: 'cheap', state: 'available' },
    reading('gpu.0.usage', 'First GPU usage', '%'),
    reading('gpu.0.temp', 'First GPU temperature', '°C'),
    reading('gpu.0.memory.usage', 'Video memory in use on the first GPU', '%'),
    { ...reading('gpu.0.memory.used', 'Video memory in use on the first GPU', 'B'), maxKey: 'gpu.0.memory.total' },
    { ...reading('gpu.0.memory.total', 'Video memory of the first GPU', 'B'), constant: true },
    reading('gpu.0.power', 'Power drawn by the first GPU', 'W'),
    reading('gpu.0.fan.rpm', 'Fan speed of the first GPU (0 while the fans stop on a cool card)', 'rpm'),
    reading('gpu.0.fan.percent', 'How fast the fan of the first GPU is set to run', '%'),
    reading('net.down', 'Download speed of the network', 'bit/s'),
    reading('net.up', 'Upload speed of the network', 'bit/s'),
    { key: 'net.adapter', type: 'string', description: 'The network card the speed is measured on', cost: 'cheap', state: 'available' },
    { ...reading('net.ping.time', 'Time a ping takes to the host and back', 'ms'), cost: 'onDemand' },
    { ...reading('net.ping.loss', 'Share of the pings in the last minute that got no answer', '%'), cost: 'onDemand' },
    { key: 'net.ping.host', type: 'string', description: 'The host that is pinged (Settings, Network)', cost: 'onDemand', state: 'available' },
    reading('disk.c.usage', 'Space in use on C: (Windows)', '%'),
    { ...reading('disk.c.used', 'Space in use on C: (Windows)', 'B'), maxKey: 'disk.c.total' },
    reading('disk.c.free', 'Free space on C: (Windows)', 'B'),
    { ...reading('disk.c.total', 'Size of C: (Windows)', 'B'), constant: true },
    { key: 'disk.c.name', type: 'string', description: 'Name of drive C:', cost: 'cheap', state: 'available' },
    reading('disk.c.read', 'Read speed of C: (Windows)', 'B/s'),
    reading('disk.c.write', 'Write speed of C: (Windows)', 'B/s'),
    reading('disk.c.active', 'Active time of C: (Windows): how much of the time it is busy, as in Task Manager', '%'),
    {
      key: 'ai.sessions',
      type: 'object',
      description: 'The open sessions of Claude Code, Codex and OpenCode on the PC: which wait for you, which work and which are idle. Needs one of them on the PC',
      cost: 'onDemand',
      state: 'available',
    },
    {
      key: 'claude.limits',
      type: 'object',
      description:
        'The limits of your Claude plan, 5 hours and 7 days: how much is used and when each starts again. Needs Claude Code on the PC, signed in',
      cost: 'onDemand',
      state: 'available',
    },
    { ...reading('claude.5h.used', 'How much of the 5-hour limit of your Claude plan is used. Needs Claude Code on the PC, signed in', '%'), cost: 'onDemand' },
    { ...reading('claude.7d.used', 'How much of the 7-day limit of your Claude plan is used. Needs Claude Code on the PC, signed in', '%'), cost: 'onDemand' },
    {
      key: 'codex.limits',
      type: 'object',
      description:
        'The limits of your Codex plan, 5 hours and 7 days, or 30 days on the free one: how much is used and when each starts again. Needs the Codex CLI on the PC, signed in with ChatGPT',
      cost: 'onDemand',
      state: 'available',
    },
    { ...reading('codex.5h.used', 'How much of the 5-hour limit of your Codex plan is used. Needs the Codex CLI on the PC, signed in with ChatGPT', '%'), cost: 'onDemand' },
    { ...reading('codex.7d.used', 'How much of the 7-day limit of your Codex plan is used. Needs the Codex CLI on the PC, signed in with ChatGPT', '%'), cost: 'onDemand' },
    {
      key: 'opencode.limits',
      type: 'object',
      description:
        'The limits of your OpenCode Go plan, 5 hours, 7 days and a month: how much is used and when each starts again. Needs OpenCode 2.2 or newer on the PC, signed in to OpenCode Go',
      cost: 'onDemand',
      state: 'available',
    },
    { ...reading('opencode.5h.used', 'How much of the 5-hour limit of your OpenCode Go plan is used. Needs OpenCode 2.2 or newer on the PC, signed in to OpenCode Go', '%'), cost: 'onDemand' },
    { ...reading('opencode.7d.used', 'How much of the 7-day limit of your OpenCode Go plan is used. Needs OpenCode 2.2 or newer on the PC, signed in to OpenCode Go', '%'), cost: 'onDemand' },
    { ...reading('opencode.30d.used', 'How much of the monthly limit of your OpenCode Go plan is used. Needs OpenCode 2.2 or newer on the PC, signed in to OpenCode Go', '%'), cost: 'onDemand' },
    { ...reading('system.uptime', "Time since the computer started, as Task Manager's Up time", 's'), cost: 'cheap' },
    reading('battery.level', "Charge of the computer's battery", '%'),
    { key: 'battery.plugged', type: 'bool', description: 'Whether the computer is plugged in (on mains power)', cost: 'cheap', state: 'available' },
    reading('battery.remaining', 'Time left on battery, as Windows estimates it; none while plugged in', 's'),
    { ...reading('audio.volume', 'Volume of the default output device', '%'), setBy: 'audio.setVolume' },
    { key: 'audio.muted', type: 'bool', description: 'Whether the default output device is muted', setBy: 'audio.setMute', cost: 'cheap', state: 'available' },
    {
      key: 'audio.device',
      type: 'object',
      description: 'Default output device: { id, name }',
      setBy: 'audio.setDefaultDevice',
      choicesKey: 'audio.devices',
      cost: 'cheap',
      state: 'available',
    },
    { key: 'audio.devices', type: 'list', description: 'Output devices: [{ id, name }]', cost: 'cheap', state: 'available' },
    { ...reading('mic.volume', 'Volume of the default microphone', '%'), setBy: 'mic.setVolume' },
    { key: 'mic.muted', type: 'bool', description: 'Whether the microphone is muted: the default one and the one for calls, when that is another', setBy: 'mic.setMute', cost: 'cheap', state: 'available' },
    {
      key: 'mic.device',
      type: 'object',
      description: 'Default microphone: { id, name }',
      setBy: 'mic.setDefaultDevice',
      choicesKey: 'mic.devices',
      cost: 'cheap',
      state: 'available',
    },
    { key: 'mic.devices', type: 'list', description: 'Active microphones: [{ id, name }]', cost: 'cheap', state: 'available' },
    {
      key: 'media.now',
      type: 'object',
      description:
        'What plays now: { title, artist, album, source: { id, name }, sources: [{ id, name, playing }], auto, playing, canPlayPause, canPrev, canNext, canSeek, art, color, position, duration, volume }; ' +
        'sources are the apps there are (media.setSource picks one), auto: none is picked, the one that last started playing is shown; ' +
        "art is the cover's id for /api/media/art/{id}, color its main color as #rrggbb (null without a cover), " +
        'position and duration are seconds (null when the app reports no time), ' +
        "canSeek: media.seek works; volume is the app's own 0-100 (media.setVolume; null when Windows has none for it); null when nothing plays",
      cost: 'onDemand',
      state: 'available',
    },
  ],
  actions: [
    { id: 'audio.setVolume', description: 'Set the volume of the default output device', value: { type: 'number', min: 0, max: 100 }, state: 'available' },
    { id: 'audio.setMute', description: 'Mute or unmute the default output device', value: { type: 'bool' }, state: 'available' },
    { id: 'audio.toggleMute', description: 'Mute or unmute the default output device', state: 'available' },
    { id: 'audio.setDefaultDevice', description: 'Make a device the default output', value: { type: 'string' }, state: 'available' },
    { id: 'mic.setVolume', description: 'Set the volume of the default microphone', value: { type: 'number', min: 0, max: 100 }, state: 'available' },
    { id: 'mic.setMute', description: 'Mute or unmute the default microphone', value: { type: 'bool' }, state: 'available' },
    { id: 'mic.toggleMute', description: 'Mute or unmute the default microphone', state: 'available' },
    { id: 'mic.setDefaultDevice', description: 'Make a microphone the default', value: { type: 'string' }, state: 'available' },
    { id: 'media.playPause', description: 'Play or pause what plays now (media.now)', state: 'available' },
    { id: 'media.next', description: 'Skip to the next track of what plays now', state: 'available' },
    { id: 'media.prev', description: 'Go back to the previous track of what plays now', state: 'available' },
    {
      id: 'media.seek',
      description: "Go to a place in the track that plays now, in seconds from its start, when media.now's canSeek is true",
      value: { type: 'number', min: 0 },
      state: 'available',
    },
    {
      id: 'media.setSource',
      description: 'Show and control this app in media.now: the id of one of its sources, or "auto" for the one that last started playing',
      value: { type: 'string' },
      state: 'available',
    },
    {
      id: 'media.setVolume',
      description: "Set the own volume of the app that plays now (media.now's volume), 0 to 100",
      value: { type: 'number', min: 0, max: 100 },
      state: 'available',
    },
    { id: 'apps.open', description: 'Open an app or a web page on the PC: the id of one added in the panel; an app that runs already comes to the front', value: { type: 'string' }, state: 'available' },
    { id: 'shortcuts.press', description: 'Press a keyboard shortcut on the PC: the id of one added in the panel; the window in front gets it', value: { type: 'string' }, state: 'available' },
    { id: 'obs.setStream', description: 'Start (true) or stop (false) the stream in OBS', value: { type: 'bool' }, state: 'available' },
    { id: 'obs.setRecord', description: 'Start (true) or stop (false) the recording in OBS', value: { type: 'bool' }, state: 'available' },
    { id: 'obs.setPause', description: 'Pause (true) the recording in OBS or go on with it (false)', value: { type: 'bool' }, state: 'available' },
    { id: 'obs.setMute', description: "Mute a source of sound in OBS or let it be heard: { name, muted }, a name of obs.now's sounds", value: { type: 'object' }, state: 'available' },
    { id: 'obs.setScene', description: 'Put a scene on air in OBS, by its name (obs.now has them)', value: { type: 'string' }, state: 'available' },
  ],
};

export interface DemoAudio {
  volume: number;
  muted: boolean;
  /** Id of the default output, one of DEMO_DEVICES. */
  device: string;
  mic: DemoMicrophone;
  /** The music player (demo-media.ts). */
  media: DemoMedia;
}

export interface DemoMicrophone {
  volume: number;
  muted: boolean;
  /** Id of the default microphone, one of DEMO_MICROPHONES. */
  device: string;
}

export const DEMO_DEVICES = [
  { id: 'speakers', name: 'Speakers' },
  { id: 'headphones', name: 'Headphones' },
  { id: 'monitor', name: 'Monitor (HDMI)' },
] as const;

export const DEMO_MICROPHONES = [
  { id: 'desk-mic', name: 'Desk microphone' },
  { id: 'headset', name: 'Headset microphone' },
] as const;

export const initialAudio = (): DemoAudio => ({
  volume: 40,
  muted: false,
  device: 'speakers',
  mic: { volume: 70, muted: false, device: 'desk-mic' },
  media: initialMedia(),
});

const RAM_TOTAL = 32 * 1024 ** 3;
const GPU_MEMORY = 8 * 1024 ** 3;

/** Video memory in use at a GPU usage (%): 1.5 GB for the screen, up to about 6 GB under full load. */
function gpuMemory(usage: number): number {
  return Math.round(1.5 * 1024 ** 3 + (usage / 100) * 4.5 * 1024 ** 3);
}

/** Below this GPU usage (%) the demo card's fan stops, as most cards' fans do while they are cool. */
const FAN_FROM = 35;

/** Power and fan of the demo GPU at a usage (%): about 12 W idle, more with the load; the fan from FAN_FROM up. */
function demoGpuCooling(usage: number): Record<string, JsonValue> {
  const spinning = usage >= FAN_FROM;
  return {
    'gpu.0.power': Math.round(12 + usage * 1.7),
    'gpu.0.fan.rpm': spinning ? Math.round(1000 + (usage - FAN_FROM) * 35) : 0,
    'gpu.0.fan.percent': spinning ? Math.round(30 + (usage - FAN_FROM)) : 0,
  };
}

/** Keys with a reading every second: the ones with a last minute of history. */
export const DEMO_HISTORY_KEYS = ['cpu.usage', 'cpu.temp', 'cpu.power', 'cpu.fan', 'gpu.0.usage', 'gpu.0.temp', 'gpu.0.memory.usage', 'gpu.0.memory.used', 'gpu.0.power', 'gpu.0.fan.rpm', 'gpu.0.fan.percent', 'ram.usage', 'ram.used', 'net.down', 'net.up', 'net.ping.time', 'disk.c.active', 'disk.c.read', 'disk.c.write'];

/**
 * The download speed at second `t`: about 2 Mb/s with some wobble, and a burst of about 80 Mb/s from second 30 to 40 of
 * every minute (like the fake platform), so the Network chart has something to show.
 */
function networkDown(t: number): number {
  const second = ((t % 60) + 60) % 60;
  const burst = second >= 30 && second < 40 ? 78_000_000 + 4_000_000 * Math.sin(t / 1.3) : 0;
  return Math.round(clamp(2_000_000 + 700_000 * Math.sin(t / 4.1) + 300_000 * Math.sin(t / 1.1), 0, Infinity) + burst);
}

/** Drive C: of 1 TB, three quarters full and filling slowly; busy in bursts of reading every 40 s. */
function demoDisk(t: number): Record<string, JsonValue> {
  const free = Math.round(DISK_TOTAL * (0.25 - 0.01 * ((t / 600) % 1)));
  const burst = Math.max(0, Math.sin((2 * Math.PI * t) / 40));
  return {
    'disk.c.usage': Math.round(((DISK_TOTAL - free) * 1000) / DISK_TOTAL) / 10,
    'disk.c.used': DISK_TOTAL - free,
    'disk.c.free': free,
    'disk.c.total': DISK_TOTAL,
    'disk.c.name': 'Windows',
    'disk.c.read': Math.round(burst * 180 * 1024 * 1024),
    'disk.c.write': Math.round((0.5 + 0.5 * Math.sin(t / 3.7)) * 12 * 1024 * 1024),
    'disk.c.active': Math.round(3 + burst * 70),
  };
}

const DISK_TOTAL = 1000 * 1024 ** 3;

/** Up for 3 days and 4 hours, counting on; a laptop battery running down from 80% to 21% every two hours, unplugged. */
function demoSystem(t: number): Record<string, JsonValue> {
  const level = Math.round(80 - ((t / 120) % 60));
  return {
    'system.uptime': Math.floor(((3 * 24 + 4) * 3600 + (t % 86_400)) / 60) * 60,
    'battery.level': level,
    'battery.plugged': false,
    'battery.remaining': level * 3 * 60,
  };
}

/**
 * Every demo value at second `t` (Unix seconds). A function of the time only, so the last minute (History) and the
 * readings that follow it are one line. CPU climbs above its warning level for a few seconds every 45 s, so the
 * colors of the levels show too.
 */
export function demoValues(t: number, audio: DemoAudio): Record<string, JsonValue> {
  const cpu = cpuUsage(t);
  const gpu = clamp(38 + 22 * Math.sin(t / 13) + 6 * Math.sin(t / 2.9), 1, 100);
  const ram = 47 + 4 * Math.sin(t / 40) + 1.5 * Math.sin(t / 7);
  const device = DEMO_DEVICES.find(d => d.id === audio.device) ?? DEMO_DEVICES[0];
  const mic = DEMO_MICROPHONES.find(d => d.id === audio.mic.device) ?? DEMO_MICROPHONES[0];
  return {
    'cpu.usage': Math.round(cpu),
    // The temperature follows the load a little later.
    'cpu.temp': Math.round(46 + 0.42 * cpuUsage(t - 2)),
    // About 9 W idle, near 100 W under full load.
    'cpu.power': Math.round(9 + 0.95 * cpu),
    // The cooler's fan follows the load a few seconds later: about 700 rpm idle, 1550 at full load.
    'cpu.fan': Math.round(700 + 9 * cpuUsage(t - 3)),
    'ram.usage': Math.round(ram),
    'ram.used': Math.round((RAM_TOTAL * ram) / 100),
    'ram.total': RAM_TOTAL,
    'gpu.0.name': 'Demo GPU',
    'gpu.0.usage': Math.round(gpu),
    'gpu.0.temp': Math.round(48 + 0.3 * gpu),
    // Video memory: 1.5 GB for the screen, and more as the GPU gets busier.
    'gpu.0.memory.usage': Math.round((gpuMemory(gpu) * 100) / GPU_MEMORY),
    'gpu.0.memory.used': gpuMemory(gpu),
    'gpu.0.memory.total': GPU_MEMORY,
    ...demoGpuCooling(gpu),
    'net.down': networkDown(t),
    'net.up': Math.round(clamp(320_000 + 120_000 * Math.sin(t / 5.3) + 60_000 * Math.sin(t / 1.7), 0, Infinity)),
    'net.adapter': 'Ethernet',
    ...demoPing(t),
    ...demoDisk(t),
    ...demoSystem(t),
    'ai.sessions': demoSessions(t),
    ...demoLimits('claude', t),
    ...demoLimits('codex', t, 50 * 3600),
    ...demoLimits('opencode', t, 101 * 3600, true),
    'audio.volume': audio.volume,
    'audio.muted': audio.muted,
    'audio.device': { id: device.id, name: device.name },
    'audio.devices': DEMO_DEVICES.map(d => ({ id: d.id, name: d.name })),
    'mic.volume': audio.mic.volume,
    'mic.muted': audio.mic.muted,
    'mic.device': { id: mic.id, name: mic.name },
    'mic.devices': DEMO_MICROPHONES.map(d => ({ id: d.id, name: d.name })),
    'media.now': demoMediaNow(audio.media, t),
  };
}

/**
 * The ping at second `t`: about 20 ms that wanders by a few, and about 120 ms from second 30 to 33 of every minute
 * (like the fake platform), with one ping in the last minute lost from then on, so the chart and the levels show.
 */
function demoPing(t: number): Record<string, JsonValue> {
  const second = ((t % 60) + 60) % 60;
  const slow = second >= 30 && second < 33;
  return {
    'net.ping.time': Math.round(slow ? 118 + 4 * Math.sin(t) : 20 + 3 * Math.sin(t / 7) + 1.5 * Math.sin(t * 1.3)),
    'net.ping.loss': second >= 33 && second < 50 ? 2 : 0,
    'net.ping.host': '1.1.1.1',
  };
}

/**
 * The limits of an AI plan: both grow until they start again (like the fake platform), read every five minutes. `ahead`:
 * how many seconds this service's time is ahead, so that two do not show the same.
 */
function demoLimits(service: PlanService, t: number, ahead = 0, monthly = false): Record<string, JsonValue> {
  const at = Math.floor(t / 300) * 300;
  const limit = (length: number, from: number, to: number) => {
    const passed = (at + ahead) % length;
    return { minutes: length / 60, used: Math.round(from + ((to - from) * passed) / length), resetsAt: at - passed + length };
  };
  const [fiveHour, sevenDay, month] = [limit(5 * 3600, 5, 90), limit(7 * 86_400, 10, 70), limit(30 * 86_400, 5, 60)];
  return {
    [`${service}.limits`]: { windows: [fiveHour, sevenDay, ...(monthly ? [month] : [])], problem: null },
    [`${service}.5h.used`]: fiveHour.used,
    [`${service}.7d.used`]: sevenDay.used,
    ...(monthly && { [`${service}.30d.used`]: month.used }),
  };
}

/** Seconds of every 45 at which CPU is busy (a build, a game loading). */
const BUSY_FROM = 34;
const BUSY_FOR = 9;

function cpuUsage(t: number): number {
  const second = ((t % 45) + 45) % 45;
  const calm = 22 + 10 * Math.sin(t / 7) + 6 * Math.sin(t / 2.3);
  if (second < BUSY_FROM || second >= BUSY_FROM + BUSY_FOR) return clamp(calm, 1, 100);
  // Up to about 90 and back: above the warning level, below the critical one.
  const busy = Math.sin((Math.PI * (second - BUSY_FROM + 0.5)) / BUSY_FOR);
  return clamp(calm + (90 - calm) * busy, 1, 100);
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

interface Levels {
  ref: string;
  warning?: number;
  critical?: number;
}

/** The widgets' levels by key, as the server collects them from every dashboard (WidgetLevelsIndex). */
export type LevelsIndex = Map<string, Levels[]>;

export function levelsOf(dashboards: Dashboard[]): LevelsIndex {
  const map: LevelsIndex = new Map();
  for (const dashboard of dashboards) {
    for (const page of dashboard.pages) {
      for (const widget of page.widgets) {
        const key = widget.bind.value;
        const warning = widget.config?.warning;
        const critical = widget.config?.critical;
        if (!key || (typeof warning !== 'number' && typeof critical !== 'number')) continue;
        const list = map.get(key) ?? [];
        list.push({
          ref: `${dashboard.id}/${widget.id}`,
          warning: typeof warning === 'number' ? warning : undefined,
          critical: typeof critical === 'number' ? critical : undefined,
        });
        map.set(key, list);
      }
    }
  }
  return map;
}

const LEVELS = levelsOf([DEMO_DASHBOARD]);

/** A value as the server sends it: with the widgets at warning or critical (DataValue.Status: at or above a level). */
export function demoDataValue(key: string, value: JsonValue, index: LevelsIndex = LEVELS): DataValue {
  const levels = index.get(key);
  if (!levels || typeof value !== 'number') return { v: value };
  const w: Record<string, WidgetStatus> = {};
  for (const level of levels) {
    if (level.critical !== undefined && value >= level.critical) w[level.ref] = 'critical';
    else if (level.warning !== undefined && value >= level.warning) w[level.ref] = 'warning';
  }
  return Object.keys(w).length > 0 ? { v: value, w } : { v: value };
}
