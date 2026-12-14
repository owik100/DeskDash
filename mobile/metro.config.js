// Metro as Expo sets it up, plus one thing: the web simulation's server stays out of every build but the simulation's
// (EXPO_PUBLIC_SIMULATION=1, scripts/build-simulation.mjs). Metro bundles a module once it is imported, even where it
// never runs, so in the app, its /preview and anything else, lib/demo/browser-server.ts (and the simulated server it
// brings in) is swapped for a stub.
const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

if (process.env.EXPO_PUBLIC_SIMULATION !== '1') {
  const real = path.resolve(__dirname, 'lib/demo/browser-server.ts');
  const stub = path.resolve(__dirname, 'lib/demo/browser-server.stub.ts');
  const upstream = config.resolver.resolveRequest;
  config.resolver.resolveRequest = (context, moduleName, platform) => {
    const resolved = (upstream ?? context.resolveRequest)(context, moduleName, platform);
    return resolved.type === 'sourceFile' && path.resolve(resolved.filePath) === real ? { type: 'sourceFile', filePath: stub } : resolved;
  };
}

module.exports = config;
