import type { ConfigContext, ExpoConfig } from 'expo/config';

/**
 * app.json as it is; for the web simulation's build (EXPO_PUBLIC_SIMULATION=1) the app is served at
 * /DeskDash/demo/phone on GitHub Pages, and for the browser client (EXPO_PUBLIC_BROWSER=1) at /app on the DeskDash server, instead of
 * /preview for the editor's phone preview.
 */
export default ({ config }: ConfigContext): ExpoConfig => {
  if (process.env.EXPO_PUBLIC_SIMULATION === '1') {
    return { ...config, experiments: { ...config.experiments, baseUrl: '/DeskDash/demo/phone' } } as ExpoConfig;
  }

  if (process.env.EXPO_PUBLIC_BROWSER === '1') {
    return { ...config, experiments: { ...config.experiments, baseUrl: '/app' } } as ExpoConfig;
  }

  return config as ExpoConfig;
};
