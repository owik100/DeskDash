import type { SimulatedServer } from './simulation.ts';

/**
 * Takes the place of browser-server.ts in every build but the web simulation's (metro.config.js), so the simulated
 * server isn't in the app. Nothing calls it there: SIMULATION is off.
 */
export function browserServer(): SimulatedServer {
  throw new Error('The web simulation is not part of this build.');
}
