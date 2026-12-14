import type { ConfigContext, ExpoConfig } from 'expo/config';

/**
 * app.json as it is; for the web simulation's build (EXPO_PUBLIC_SIMULATION=1) the app is served at /DeskDash/phone
 * on GitHub Pages instead of /preview on the server.
 */
export default ({ config }: ConfigContext): ExpoConfig => {
  if (process.env.EXPO_PUBLIC_SIMULATION !== '1') return config as ExpoConfig;
  return { ...config, experiments: { ...config.experiments, baseUrl: '/DeskDash/phone' } } as ExpoConfig;
};
