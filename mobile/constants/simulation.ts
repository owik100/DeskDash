/**
 * The web simulation's build of the app (EXPO_PUBLIC_SIMULATION=1, scripts/build-simulation.mjs): the phone beside the
 * panel on the public page. It runs the demo on the simulated server in the browser (lib/demo/browser-server.ts),
 * shows the dashboard chosen in the panel, and never leaves the demo. Off in every other build.
 */
export const SIMULATION = process.env.EXPO_PUBLIC_SIMULATION === '1';
