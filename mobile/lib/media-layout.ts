/**
 * What a "Now playing" card shows at its size, and how big: the controls always, then, while there is room, the
 * title, the artist, the source app, the progress bar, the volume and the album, in that order. No React here:
 * tested under Node (media-layout.test.ts) on real card sizes.
 */

export interface MediaLayout {
  /**
   * play: only play/pause (a small card); beside: the text left, the controls right (wide and low); stack: the text
   * over the controls.
   */
  mode: 'play' | 'beside' | 'stack';
  /** The previous and next buttons' size (px); play/pause is playSize(button). */
  button: number;
  /** Lines of text: 0 none, 1 the title, 2 and the artist, 3 and the album. */
  lines: 0 | 1 | 2 | 3;
  titleSize: number;
  /** The source app's name at the top. */
  source: boolean;
  /** A progress bar with the times, for a track with a length. */
  progress: boolean;
  /** buttons: − and + at the right of the controls; slider: a row of its own. */
  volume: 'none' | 'buttons' | 'slider';
}

export interface MediaLayoutWants {
  /** The track has a length (the app reports its time). */
  timed: boolean;
  /** The widget has a volume to set (bind.volume and bind.setVolume). */
  volume: boolean;
  /** The source is to be shown (option). */
  source: boolean;
}

export const PLAY_SCALE = 1.25;
export const MEDIA_GAP = 4;
/** Gap between the buttons of the controls row. */
export const CONTROLS_GAP = 6;
export const SOURCE_HEIGHT = 14;
export const ARTIST_HEIGHT = 16;
export const ALBUM_HEIGHT = 15;
/** The bar (3 px) and the times under it. */
export const PROGRESS_HEIGHT = 18;
/** As the slider's touch area. */
export const SLIDER_HEIGHT = 44;
/** The volume − and + buttons, as a share of the controls' size. */
export const VOLUME_SCALE = 0.65;
/** The volume's number between − and +. */
export const VOLUME_NUMBER_WIDTH = 28;

const MIN_BUTTON = 26;
const MAX_BUTTON = 48;
/** Narrower than this, the text has no room beside the controls. */
const MIN_TEXT_BESIDE = 90;
/** Lower than this (px), the card is a row high. */
const LOW_BELOW = 100;
/** The slider needs this much width to be of use. */
const MIN_SLIDER_WIDTH = 180;

export function titleHeight(size: number): number {
  return Math.round(size * 1.3);
}

/** The play/pause button's size for prev and next of this size. */
export function playSize(button: number): number {
  return Math.floor(button * PLAY_SCALE);
}

/** The width of prev, play and next with their gaps. */
export function controlsWidth(button: number): number {
  return 2 * button + playSize(button) + 2 * CONTROLS_GAP;
}

/** The width of the volume's −, number and +. */
export function volumeButtonsWidth(button: number): number {
  return 2 * Math.round(button * VOLUME_SCALE) + VOLUME_NUMBER_WIDTH;
}

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

/** The layout for the room inside the card (cardInner), in px. */
export function mediaLayout(width: number, height: number, wants: MediaLayoutWants): MediaLayout {
  const none = { lines: 0, titleSize: 13, source: false, progress: false, volume: 'none' } as const;
  const playOnly = (): MediaLayout => ({
    ...none,
    mode: 'play',
    button: Math.floor(clamp(Math.min(width, height) / PLAY_SCALE, 16, MAX_BUTTON)),
  });

  if (width < controlsWidth(MIN_BUTTON) || height < playSize(MIN_BUTTON)) return playOnly();

  // Wide and low (a row high): the text beside the controls.
  const besideButton = Math.round(clamp((height / PLAY_SCALE) * 0.8, MIN_BUTTON, 40));
  const besideText = width - controlsWidth(besideButton) - 12;
  if (height < LOW_BELOW && besideText >= MIN_TEXT_BESIDE) {
    const lines = height >= titleHeight(14) + ARTIST_HEIGHT ? 2 : 1;
    return { ...none, mode: 'beside', button: besideButton, lines, titleSize: 14 };
  }

  const titleSize = width >= 300 && height >= 200 ? 18 : width >= 200 ? 15 : 13;
  // Low: the controls take what the title leaves; else about a quarter of the height, so the text has room.
  const byWidth = (width - 2 * CONTROLS_GAP) / (2 + PLAY_SCALE);
  const byHeight = height < LOW_BELOW ? (height - titleHeight(13) - MEDIA_GAP) / PLAY_SCALE : height * 0.28;
  const stackButton = Math.floor(clamp(Math.min(byHeight, byWidth), MIN_BUTTON, MAX_BUTTON));
  let rest = height - playSize(stackButton);
  const fits = (need: number) => {
    if (rest < need + MEDIA_GAP) return false;
    rest -= need + MEDIA_GAP;
    return true;
  };

  let lines: MediaLayout['lines'] = 0;
  if (fits(titleHeight(titleSize))) lines = 1;
  if (lines === 1 && fits(ARTIST_HEIGHT)) lines = 2;
  const source = wants.source && lines === 2 && fits(SOURCE_HEIGHT);
  const progress = wants.timed && lines >= 1 && fits(PROGRESS_HEIGHT);
  let volume: MediaLayout['volume'] = 'none';
  if (wants.volume && lines >= 1) {
    if (width >= MIN_SLIDER_WIDTH && fits(SLIDER_HEIGHT)) volume = 'slider';
    else if (width >= controlsWidth(stackButton) + 2 * (volumeButtonsWidth(stackButton) + CONTROLS_GAP)) volume = 'buttons';
  }
  if (lines === 2 && fits(ALBUM_HEIGHT)) lines = 3;

  return { mode: 'stack', button: stackButton, lines, titleSize, source, progress, volume };
}
