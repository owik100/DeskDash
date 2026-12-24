import { airKeyOf } from '../air/air.ts';
import type { JsonValue } from '../protocol/types';

/**
 * The weather of the demo: made up from the time and the place, in the shape the server sends (DeskDash.Core
 * WeatherReport). Nothing is asked on the internet. Warmer by day, another sky every few hours, snow only where it is cold.
 */

export interface DemoCity {
  name: string;
  region?: string;
  country: string;
  /** The key of its weather, as the server's place search gives it. */
  key: string;
  zone: string;
}

/** The cities the simulated editor finds. */
export const DEMO_CITIES: readonly DemoCity[] = [
  { name: 'London', region: 'England', country: 'United Kingdom', key: 'weather.n51-51_w0-13.report', zone: 'Europe/London' },
  { name: 'London', region: 'Ontario', country: 'Canada', key: 'weather.n42-98_w81-23.report', zone: 'America/Toronto' },
  { name: 'New York', region: 'New York', country: 'United States', key: 'weather.n40-71_w74-01.report', zone: 'America/New_York' },
  { name: 'Tokyo', region: 'Tokyo', country: 'Japan', key: 'weather.n35-69_e139-69.report', zone: 'Asia/Tokyo' },
  { name: 'Sydney', region: 'New South Wales', country: 'Australia', key: 'weather.s33-87_e151-21.report', zone: 'Australia/Sydney' },
  { name: 'Kraków', region: 'Lesser Poland', country: 'Poland', key: 'weather.n50-06_e19-94.report', zone: 'Europe/Warsaw' },
  { name: 'Warsaw', region: 'Mazovia', country: 'Poland', key: 'weather.n52-23_e21-01.report', zone: 'Europe/Warsaw' },
];

const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** The cities whose name starts with the text; none for less than two letters, as from the server. */
export function findDemoCities(name: string): DemoCity[] {
  const text = plain(name.trim());
  return text.length < 2 ? [] : DEMO_CITIES.filter(city => plain(city.name).startsWith(text));
}

const HOUR = 3600;
const DAY = 24 * HOUR;
/** WMO codes: partly cloudy, clear, overcast, drizzle, rain, showers, mostly clear, thunderstorm, snow, fog. */
const CODES = [2, 0, 3, 53, 63, 80, 1, 95, 73, 45];
const SNOW = 73;
/** What falls instead of snow when it is warmer than this (°C): light rain. */
const SNOW_UP_TO = 1;
const LIGHT_RAIN = 61;

const KEY = /^weather\.([ns])(\d{1,2})-(\d\d)_([ew])(\d{1,3})-(\d\d)\.report$/;

const AIR_KEY = /^air\.[ns]\d{1,2}-\d\d_[ew]\d{1,3}-\d\d\.report$/;

/** The weather at second `t` for a key of a place; undefined for any other key. The same for 15 minutes, as the real one. */
export function demoWeather(key: string, t: number): JsonValue | undefined {
  const place = KEY.exec(key);
  if (!place) return undefined;
  const latitude = Number(`${place[2]}.${place[3]}`);
  const longitude = Number(`${place[5]}.${place[6]}`) * (place[4] === 'w' ? -1 : 1);
  const at = Math.floor(t / 900) * 900;
  // The sun's time at the place: close enough to its clocks.
  const ahead = Math.round(longitude / 15) * HOUR;
  const mean = 26 - latitude / 3.5;

  const temperature = (when: number) => round(mean + 5 * Math.cos((((when + ahead) / HOUR - 14) / 24) * 2 * Math.PI) + 2 * Math.sin(when / DAY));
  const day = (when: number) => {
    const hour = (((when + ahead) % DAY) + DAY) % DAY;
    return hour >= 6 * HOUR && hour < 20 * HOUR;
  };
  const code = (step: number, temp: number) => {
    const sky = CODES[(step + Math.round(Math.abs(longitude))) % CODES.length];
    return sky === SNOW && temp > SNOW_UP_TO ? LIGHT_RAIN : sky;
  };
  const codeAt = (when: number) => code(Math.floor(when / (3 * HOUR)), temperature(when));
  const chance = (c: number) => (c >= 50 ? 80 : c === 3 || c === 45 ? 30 : 5);

  const hour = Math.floor(at / HOUR) * HOUR;
  const today = Math.floor((at + ahead) / DAY);
  return {
    at,
    zone: DEMO_CITIES.find(city => city.key === key)?.zone ?? 'UTC',
    temp: temperature(at),
    feels: round(temperature(at) - 1.6),
    humidity: 64,
    wind: 14,
    windFrom: 240,
    code: codeAt(hour),
    day: day(at),
    hours: Array.from({ length: 24 }, (_, i) => hour + i * HOUR).map(when => ({
      at: when,
      temp: temperature(when),
      code: codeAt(when),
      day: day(when),
      chance: chance(codeAt(when)),
    })),
    days: Array.from({ length: 7 }, (_, i) => today + i).map(date => {
      const midnight = date * DAY - ahead;
      const max = temperature(midnight + 14 * HOUR);
      const sky = code(date, max);
      return {
        date: new Date(date * DAY * 1000).toISOString().slice(0, 10),
        code: sky,
        max,
        min: temperature(midnight + 2 * HOUR),
        chance: chance(sky),
        sunrise: midnight + 6 * HOUR,
        sunset: midnight + 20 * HOUR,
      };
    }),
  };
}

/** The air at second `t` for its key of a place, as the server's AirReport: worse in the morning and the evening, from clean to poor. */
export function demoAir(key: string, t: number): JsonValue | undefined {
  const city = DEMO_CITIES.find(c => airKeyOf(c.key) === key);
  if (!city && !AIR_KEY.test(key)) return undefined;
  const shift = [...key].reduce((sum, c) => sum + c.charCodeAt(0), 0);
  const index = (when: number) => {
    const hour = when / HOUR + shift;
    return Math.round(38 + 20 * Math.sin((hour / 12) * Math.PI) + 12 * Math.sin((hour / 6) * Math.PI) + 4 * Math.sin(hour * 1.3));
  };
  const at = Math.floor(t / 1800) * 1800;
  const now = Math.floor(at / HOUR) * HOUR;
  return {
    at,
    zone: city?.zone ?? 'UTC',
    index: index(now),
    pm25: round(index(now) * 0.36),
    pm10: round(index(now) * 0.55),
    hours: Array.from({ length: 24 }, (_, i) => ({ at: now + i * HOUR, index: index(now + i * HOUR) })),
  };
}

const round = (n: number) => Math.round(n * 10) / 10;
