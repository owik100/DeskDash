import { Platform } from 'react-native';

/**
 * The browser client build of the app (EXPO_PUBLIC_BROWSER=1, npm run build:app): served at /app on the DeskDash
 * server, paired with a short code, its token in an HttpOnly cookie. The preview build and the simulation leave it off.
 */
export const BROWSER_CLIENT = Platform.OS === 'web' && process.env.EXPO_PUBLIC_BROWSER === '1';
