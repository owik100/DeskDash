// Metro as Expo sets it up, plus two things. The web simulation's server stays out of every build but the simulation's
// (EXPO_PUBLIC_SIMULATION=1, scripts/build-simulation.mjs). Metro bundles a module once it is imported, even where it
// never runs, so in the app, its /preview and anything else, lib/demo/browser-server.ts (and the simulated server it
// brings in) is swapped for a stub. And the app's config is a part of the cache's key: the web builds have it written into
// their code (expo-constants), which Metro would go on taking from its cache, with an old version at the bottom of the app.
const { createHash } = require('crypto');
const fs = require('fs');
const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// The two variables are what app.config.ts reads.
const appConfig = [
  ...['app.json', 'app.config.ts'].map(file => fs.readFileSync(path.resolve(__dirname, file), 'utf8')),
  process.env.EXPO_PUBLIC_SIMULATION,
  process.env.EXPO_PUBLIC_BROWSER,
];
config.cacheVersion = `${config.cacheVersion ?? ''}:${createHash('sha256').update(JSON.stringify(appConfig)).digest('hex')}`;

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
