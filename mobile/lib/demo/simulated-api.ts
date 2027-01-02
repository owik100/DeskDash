import { PROTOCOL_VERSION } from '../protocol/client.ts';
import type { Dashboard, DashboardSummary, DataValue } from '../protocol/types';
import { DEMO_CATALOG, demoValues } from './demo-data.ts';
import { demoAppImage } from './demo-app-pictures.ts';
import { DEMO_APPS, demoApps } from './demo-apps.ts';
import { DEMO_CALENDARS, demoCalendar } from './demo-calendars.ts';
import { DEMO_CHANNELS, demoChannel } from './demo-channels.ts';
import { DEMO_FEEDS, demoFeed } from './demo-feeds.ts';
import { DEMO_SHORTCUTS, demoShortcuts } from './demo-shortcuts.ts';
import { DEMO_COINS, DEMO_CURRENCIES, demoRate } from './demo-rates.ts';
import { demoObs } from './demo-obs.ts';
import { DEMO_CITIES, demoAir, demoWeather, findDemoCities } from './demo-weather.ts';
import type { SimulatedServer } from './simulation.ts';

/**
 * The admin panel's HTTP API, answered by the simulated server (web simulation). Only what the panel asks for on the
 * pages the simulation shows (Status, Dashboards, Editor); anything else is a 404. The shapes are those of
 * web/admin/src/admin-types.ts (the server's AdminModels.cs).
 */

export interface SimulatedAnswer {
  status: number;
  body?: unknown;
  /** A word for the visitor about what the real server would have done (shown by the panel). */
  notice?: string;
}

export interface SimulatedApiOptions {
  /** Shown on the Status page as "<version> (simulation)". */
  version: string;
  /** The time in ms; Date.now by default. */
  now?: () => number;
  /** When the simulated server started, in ms; the first call's time by default. */
  startedAt?: number;
}

const PHONE_ID = 'demo-phone';
const PHONE_NAME = 'Demo phone';
/** Made-up addresses in a home network, as a real server shows them. */
const NETWORK = 'https://192.168.1.20:5268';
const PHONE_ADDRESS = '192.168.1.31';
const OPEN_NOTICE = 'Opening folders works in DeskDash on your PC. Here, the dashboards are kept in your browser.';
const CITIES_NOTICE = `DeskDash on your PC finds any city. The simulation knows only ${[...new Set(DEMO_CITIES.map(city => city.name))].join(', ')}, with made-up weather.`;
const FEEDS_NOTE = 'The simulation reads no sites: it has only its own made-up feeds. DeskDash on your PC takes any address.';
const CHANNELS_NOTE = 'The simulation does not ask YouTube or Twitch: it has only its own made-up channels. DeskDash on your PC takes any channel.';
const CALENDARS_NOTE = 'The simulation reads no calendars: it has only its own made-up ones. DeskDash on your PC takes any iCal address.';
const APPS_NOTE = 'The simulation opens nothing: it has only its own made-up apps. DeskDash on your PC takes any program or web page.';
const SHORTCUTS_NOTE = 'The simulation presses nothing: it has only its own shortcuts. DeskDash on your PC takes any keys.';
const OBS_NOTE = 'The simulation has only a made-up OBS. DeskDash on your PC connects to the real one.';
const CLAUDE_NOTE = 'The simulation has no Claude Code. DeskDash on your PC adds itself to the real one.';
const NOT_FOUND: SimulatedAnswer = { status: 404, body: { error: 'Not part of the simulation.' } };
const FEATURES = ['cpuUsage', 'cpuTemperature', 'ramUsage', 'gpuUsage', 'gpuTemperature', 'audioVolume', 'audioOutputSwitch', 'network', 'disks', 'gpuMemory', 'gpuPower', 'gpuFan', 'cpuPower', 'cpuFan', 'battery', 'microphone', 'media'];
let firstCall: number | undefined;

export function simulatedAnswer(server: SimulatedServer, method: string, path: string, body: unknown, options: SimulatedApiOptions): SimulatedAnswer {
  const now = options.now?.() ?? Date.now();
  const startedAt = options.startedAt ?? (firstCall ??= now);
  const url = new URL(path, 'http://simulation');
  const parts = url.pathname.split('/').filter(Boolean).map(decodeURIComponent);
  const route = `${method.toUpperCase()} /${parts.join('/')}`;
  const id = parts[parts.length - 1];

  if (route === 'GET /api/catalog') return ok(DEMO_CATALOG);
  if (route === 'GET /api/data') return ok({ values: data(url.searchParams.get('keys') ?? '', now, server) });
  if (route === 'GET /api/dashboards') return ok(server.dashboards().map(summary));
  if (method === 'GET' && parts.length === 3 && parts[0] === 'api' && parts[1] === 'dashboards') {
    const dashboard = server.dashboard(id);
    if (!dashboard) return noDashboard(id);
    server.setPhoneDashboard(id);
    return ok(dashboard);
  }
  if (route === 'GET /api/admin/dashboards') {
    const dashboards = server.dashboards().map(d => ({ ...summary(d), file: `${d.id}.json` }));
    return ok({ dashboards, problems: [], folder: 'Simulation (this browser)' });
  }
  if (parts.length === 4 && parts[0] === 'api' && parts[1] === 'admin' && parts[2] === 'dashboards' && id !== 'folder') {
    if (method === 'PUT') return put(server, id, body);
    if (method === 'DELETE') return server.remove(id) ? { status: 204 } : noDashboard(id);
  }
  if (route === 'GET /api/admin/status') return ok(status(server, options.version, startedAt, now));
  if (route === 'GET /api/admin/devices') {
    const device = {
      id: PHONE_ID,
      name: PHONE_NAME,
      dashboardId: server.phoneDashboardId(),
      pairedAt: new Date(startedAt).toISOString(),
      connected: true,
      address: PHONE_ADDRESS,
      app: options.version,
      protocol: PROTOCOL_VERSION,
      strongActions: true,
      answersAgents: false,
      approvesAgents: false,
      // No PC to move the mouse of: the touchpad says what it would do.
      controlsMouse: true,
    };
    return ok({ devices: [device], file: 'devices.json' });
  }
  if (route === 'GET /api/admin/weather/places') {
    const found = findDemoCities(url.searchParams.get('name') ?? '').map(({ name, region, country, key }) => ({ name, region, country, key }));
    return found.length > 0 ? ok(found) : { ...ok(found), notice: CITIES_NOTICE };
  }
  if (route === 'GET /api/admin/rates/currencies') return ok(DEMO_CURRENCIES);
  if (route === 'GET /api/admin/rates/coins') return ok(DEMO_COINS);
  if (route === 'GET /api/admin/feeds') return ok(DEMO_FEEDS.map(({ id, name, url, key }) => ({ id, name, url, key })));
  if (route === 'POST /api/admin/feeds') return { status: 502, body: { error: FEEDS_NOTE } };
  if (method === 'DELETE' && parts.length === 4 && parts[1] === 'admin' && parts[2] === 'feeds') return { status: 409, body: { error: 'The feeds of the simulation stay.' } };
  if (route === 'GET /api/admin/channels/youtube' || route === 'GET /api/admin/channels/twitch') return ok(DEMO_CHANNELS.filter(c => c.service === parts[3]).map(({ id, name, service, key }) => ({ id, name, service, key })));
  if (route === 'POST /api/admin/channels/youtube' || route === 'POST /api/admin/channels/twitch') return { status: 502, body: { error: CHANNELS_NOTE } };
  if (method === 'DELETE' && parts.length === 5 && parts[1] === 'admin' && parts[2] === 'channels') return { status: 409, body: { error: 'The channels of the simulation stay.' } };
  if (route === 'GET /api/admin/youtube') return ok({ hasKey: true });
  if (route === 'PUT /api/admin/youtube') return { status: 502, body: { error: CHANNELS_NOTE } };
  if (route === 'GET /api/admin/twitch') return ok({ connected: true, code: null, url: null, problem: null });
  if (route === 'POST /api/admin/twitch' || route === 'DELETE /api/admin/twitch') return { status: 502, body: { error: CHANNELS_NOTE } };
  if (route === 'GET /api/admin/calendars') return ok(DEMO_CALENDARS.map(({ id, name, host, key }) => ({ id, name, host, key, lost: false })));
  if (route === 'POST /api/admin/calendars') return { status: 502, body: { error: CALENDARS_NOTE } };
  if (method === 'DELETE' && parts.length === 4 && parts[1] === 'admin' && parts[2] === 'calendars') return { status: 409, body: { error: 'The calendars of the simulation stay.' } };
  if (route === 'GET /api/admin/apps') {
    return ok(DEMO_APPS.map(({ id, name, kind, picture }) => ({ id, name, icon: demoAppImage(picture), kind: kind === 'web' ? 'web' : 'startMenu', target: kind === 'web' ? 'https://example.com/' : name, takesArguments: false, ownIcon: false, missing: false })));
  }
  if (route === 'GET /api/admin/apps/installed') return ok([]);
  if (route === 'POST /api/admin/apps') return { status: 502, body: { error: APPS_NOTE } };
  if (route === 'GET /api/admin/shortcuts') return ok(DEMO_SHORTCUTS.map(({ icon, ...s }) => (icon ? { ...s, icon } : s)));
  if (route === 'POST /api/admin/shortcuts') return { status: 502, body: { error: SHORTCUTS_NOTE } };
  if ((method === 'PUT' || method === 'DELETE') && parts.length === 4 && parts[1] === 'admin' && parts[2] === 'shortcuts') return { status: 409, body: { error: 'The shortcuts of the simulation stay as they are.' } };
  if (route === 'GET /api/admin/obs') return ok({ port: 4455, hasPassword: true, state: 'ready' });
  if (route === 'GET /api/admin/claude') return ok({ state: 'off', file: 'settings.json' });
  if (route === 'PUT /api/admin/claude') return { status: 502, body: { error: CLAUDE_NOTE } };
  if (route === 'PUT /api/admin/obs') return { status: 502, body: { error: OBS_NOTE } };
  if ((method === 'PUT' || method === 'DELETE') && parts.length >= 4 && parts[1] === 'admin' && parts[2] === 'apps') return { status: 409, body: { error: 'The apps of the simulation stay as they are.' } };
  if (route === 'POST /api/admin/viewer-token') return ok({ token: 'demo' });
  // "Open the folder" buttons: nothing to open in a browser.
  if (method === 'POST' && parts[parts.length - 1] === 'open') return { status: 204, notice: OPEN_NOTICE };
  return NOT_FOUND;
}

const ok = (body: unknown): SimulatedAnswer => ({ status: 200, body });

const noDashboard = (id: string): SimulatedAnswer => ({ status: 404, body: { error: `No dashboard with id '${id}'.` } });

const summary = (dashboard: Dashboard): DashboardSummary => ({
  id: dashboard.id,
  name: dashboard.name,
  profile: dashboard.profile,
  pages: dashboard.pages.length,
});

function put(server: SimulatedServer, id: string, body: unknown): SimulatedAnswer {
  const problems = (list: string[]): SimulatedAnswer => ({ status: 400, body: { error: 'The dashboard has problems; nothing was saved.', problems: list } });
  const dashboard = body as Dashboard | null;
  if (dashboard?.id !== id) return problems([`id: '${String(dashboard?.id)}' is not the id in the address ('${id}').`]);
  const result = server.save(dashboard);
  if ('problems' in result) return problems(result.problems);
  server.setPhoneDashboard(id);
  return ok({ id, file: `${id}.json`, created: result.created });
}

/** The values of the keys asked for: names, or a prefix ending in '*', separated by commas. */
function data(keys: string, now: number, server: SimulatedServer): Record<string, DataValue> {
  const all = demoValues(Math.floor(now / 1000), server.audio());
  const wanted = keys.split(',').map(key => key.trim()).filter(Boolean);
  const values: Record<string, DataValue> = {};
  for (const [key, value] of Object.entries(all)) {
    if (wanted.some(w => (w.endsWith('*') ? key.startsWith(w.slice(0, -1)) : key === w))) values[key] = { v: value };
  }
  for (const key of wanted) {
    const online = demoWeather(key, Math.floor(now / 1000)) ?? demoAir(key, Math.floor(now / 1000)) ?? demoRate(key, Math.floor(now / 1000)) ?? demoFeed(key, Math.floor(now / 1000)) ?? demoChannel(key, Math.floor(now / 1000)) ?? demoCalendar(key, Math.floor(now / 1000)) ?? demoApps(key) ?? demoShortcuts(key) ?? demoObs(key, Math.floor(now / 1000));
    if (online !== undefined) values[key] = { v: online };
  }
  return values;
}

function status(server: SimulatedServer, version: string, startedAt: number, now: number) {
  return {
    version: `${version} (simulation)`,
    startedAt: new Date(startedAt).toISOString(),
    uptimeSeconds: Math.max(0, Math.floor((now - startedAt) / 1000)),
    platform: 'simulation',
    elevated: false,
    dataFolder: 'This browser',
    listening: [],
    local: [],
    network: [NETWORK],
    devices: [{ deviceId: PHONE_ID, device: PHONE_NAME, address: PHONE_ADDRESS, connectedAt: new Date(startedAt).toISOString(), app: version, protocol: PROTOCOL_VERSION }],
    features: FEATURES.map(feature => ({ feature, state: 'available' })),
    dashboards: { count: server.dashboards().length, problems: [] },
    usb: { state: 'off', port: 0, adb: null, message: null, devices: [], manualCommand: '' },
    protocol: PROTOCOL_VERSION,
    minProtocol: PROTOCOL_VERSION,
    // The demo has no certificate: nothing leaves the browser.
    encryption: { fingerprint: '', checkCode: '', securePort: null, devHttp: false },
  };
}
