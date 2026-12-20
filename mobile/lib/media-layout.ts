/**
 * What a "Now playing" card shows at its size, and how big: the controls always, then, while there is room, the
 * title, the artist, the source app, the progress bar and the album, in that order. The volume goes beside the
 * controls (a slider or − and +), so it takes no height and the controls stay at the bottom. No React here:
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
  /** At the right of the controls: − and +, or a slider (sliderBesideWidth wide; the row then controlsRowHeight high). */
  volume: 'none' | 'buttons' | 'slider';
  /** What the text sizes and line heights are multiplied by: the phone's text size (textScale). */
  textScale: number;
}

export interface MediaLayoutWants {
  /** The track has a length (the app reports its time). */
  timed: boolean;
  /** The widget has a volume to set (bind.volume and bind.setVolume). */
  volume: boolean;
  /** The volume's look on a card with room for the slider (option volumeAs); left out: slider. */
  volumeAs?: 'slider' | 'buttons';
  /** The source is to be shown (option). */
  source: boolean;
  /** The phone's text size setting (1 normal; useWindowDimensions().fontScale); left out: 1. */
  fontScale?: number;
}

/** The phone's text size is followed this far up: bigger text would leave the card no room. */
export const MAX_TEXT_SCALE = 1.3;
const MIN_TEXT_SCALE = 0.85;

/** The phone's text size setting, kept to what the card can take. */
export function textScale(fontScale = 1): number {
  return Number.isFinite(fontScale) ? Math.min(MAX_TEXT_SCALE, Math.max(MIN_TEXT_SCALE, fontScale)) : 1;
}

/** A text size or line height at the text scale, in whole px. */
export function scaled(size: number, scale: number): number {
  return Math.ceil(size * scale);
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
/** As the slider's touch area: the controls beside it are at least this high. */
export const SLIDER_HEIGHT = 44;
/** The volume − and + buttons, as a share of the controls' size. */
export const VOLUME_SCALE = 0.65;
/** The volume's number between − and +, and after the slider. */
export const VOLUME_NUMBER_WIDTH = 28;
/** The speaker before − and +. */
export const VOLUME_BUTTONS_ICON = 14;
/** The speaker before the volume slider. */
export const VOLUME_ICON = 18;

const MIN_BUTTON = 26;
const MAX_BUTTON = 48;
/** Narrower than this, the text has no room beside the controls. */
export const MIN_TEXT_BESIDE = 90;
/** Between the text and the controls in beside mode. */
export const BESIDE_GAP = 12;
/** Lower than this (px), the card is a row high. */
const LOW_BELOW = 100;
/** The slider beside the controls, with its speaker and number, needs this much width to be of use. */
const MIN_SLIDER_BESIDE = 150;
/** A longer slider is no easier to use: on a wide card the controls get the rest, in its middle. */
const MAX_SLIDER_BESIDE = 240;
/** The controls get this small to make room for − and + beside them, no smaller. */
const MIN_BUTTON_WITH_VOLUME = 32;
/** For the slider the controls get smaller only this far (big controls on a 4-column card). */
const MIN_BUTTON_WITH_SLIDER = 40;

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

/** The size of the volume's − and + for controls of this size. */
export function volumeButtonSize(button: number): number {
  return Math.round(button * VOLUME_SCALE);
}

/** The width of the volume's speaker, −, number and +. */
export function volumeButtonsWidth(button: number): number {
  return VOLUME_BUTTONS_ICON + 2 + 2 * volumeButtonSize(button) + VOLUME_NUMBER_WIDTH;
}

/** The room left at the right of controls of this size. */
function besideControls(width: number, button: number): number {
  return width - controlsWidth(button) - 2 * CONTROLS_GAP;
}

/** The volume slider's width (speaker, track, number) at the right of controls of this size. */
export function sliderBesideWidth(width: number, button: number): number {
  return Math.min(MAX_SLIDER_BESIDE, besideControls(width, button));
}

/** The height of the controls' row: the slider beside them takes its touch height. */
export function controlsRowHeight(layout: Pick<MediaLayout, 'button' | 'volume'>): number {
  return layout.volume === 'slider' ? Math.max(playSize(layout.button), SLIDER_HEIGHT) : playSize(layout.button);
}

/**
 * The volume beside the controls, and the controls' size: the slider wherever it has room (at any height), else
 * − and +; the controls get a little smaller when either needs it.
 */
function volumeBeside(
  width: number,
  button: number,
  as: MediaLayoutWants['volumeAs'],
  minFloor = MIN_BUTTON_WITH_VOLUME,
): { volume: MediaLayout['volume']; button: number } {
  if (as !== 'buttons') {
    for (let size = button; size >= Math.min(button, MIN_BUTTON_WITH_SLIDER); size--) {
      if (besideControls(width, size) >= MIN_SLIDER_BESIDE) return { volume: 'slider', button: size };
    }
  }
  for (let size = button; size >= Math.min(button, minFloor); size--) {
    if (width >= controlsWidth(size) + 2 * CONTROLS_GAP + volumeButtonsWidth(size)) return { volume: 'buttons', button: size };
  }
  return { volume: 'none', button };
}

/** The width the controls and the volume may take at the right of the text in beside mode (the text keeps its room). */
export function besideRightWidth(width: number): number {
  return width - MIN_TEXT_BESIDE - BESIDE_GAP;
}

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

/** Between the small cover and the rest. */
export const COVER_GAP = 10;
/** A smaller cover is not worth its room. */
const MIN_COVER = 40;
/** From this height to width, the cover goes on top (a tall or about square card), else at the left. */
const COVER_ON_TOP_FROM = 0.75;

export interface CoverSquare {
  /** The side of the square (px). */
  size: number;
  /** left: the square at the left, the rest beside it; top: the square on top, in the middle, the rest under it. */
  side: 'left' | 'top';
  /** The room left for mediaLayout. */
  restWidth: number;
  restHeight: number;
}

/**
 * Where the small square cover goes (option background "square"), or null when the card has no room for it beside
 * the controls; it then shows no cover. At the left on a wide card (about two fifths of its width, at most its
 * height, less when the controls need it), on top on a tall or about square one (under half its height).
 */
export function coverSquare(width: number, height: number): CoverSquare | null {
  const left = (): CoverSquare => {
    // On a narrow card a bit smaller, so that previous, play/pause and next keep their room.
    const size = Math.floor(Math.min(height, width * 0.42, width - COVER_GAP - controlsWidth(MIN_BUTTON)));
    return { size, side: 'left', restWidth: width - size - COVER_GAP, restHeight: height };
  };
  const top = (): CoverSquare => {
    const size = Math.floor(Math.min(width, height * 0.45));
    return { size, side: 'top', restWidth: width, restHeight: height - size - COVER_GAP };
  };
  // The rest has to keep previous, play/pause and next in a row.
  const fits = (cover: CoverSquare) =>
    cover.size >= MIN_COVER && cover.restWidth >= controlsWidth(MIN_BUTTON) && cover.restHeight >= playSize(MIN_BUTTON);
  const order = height >= width * COVER_ON_TOP_FROM ? [top(), left()] : [left(), top()];
  return order.find(fits) ?? null;
}

/** The layout for the room inside the card (cardInner), in px. */
export function mediaLayout(width: number, height: number, wants: MediaLayoutWants): MediaLayout {
  const s = textScale(wants.fontScale);
  const none = { lines: 0, titleSize: 13, source: false, progress: false, volume: 'none', textScale: s } as const;
  const playOnly = (): MediaLayout => ({
    ...none,
    mode: 'play',
    button: Math.floor(clamp(Math.min(width, height) / PLAY_SCALE, 16, MAX_BUTTON)),
  });

  if (width < controlsWidth(MIN_BUTTON) || height < playSize(MIN_BUTTON)) return playOnly();

  // Wide and low (a row high): the text beside the controls, the volume beside the controls too when it fits.
  const besideButton = Math.round(clamp((height / PLAY_SCALE) * 0.8, MIN_BUTTON, 40));
  const besideText = width - controlsWidth(besideButton) - BESIDE_GAP;
  if (height < LOW_BELOW && besideText >= MIN_TEXT_BESIDE) {
    const lines = height >= scaled(titleHeight(14) + ARTIST_HEIGHT, s) ? 2 : 1;
    const rightWidth = besideRightWidth(width);
    let besideVolume =
      wants.volume && rightWidth > 0
        ? volumeBeside(rightWidth, besideButton, wants.volumeAs, MIN_BUTTON)
        : { volume: 'none' as const, button: besideButton };
    if (besideVolume.volume === 'slider' && controlsRowHeight(besideVolume) > height) {
      besideVolume = volumeBeside(rightWidth, besideButton, 'buttons', MIN_BUTTON);
    }
    return { ...none, mode: 'beside', button: besideVolume.button, lines, titleSize: 14, volume: besideVolume.volume };
  }

  const preferredTitleSize = width >= 300 && height >= 200 ? 18 : width >= 200 ? 15 : 13;
  // Low: the controls take what the title leaves; else about a quarter of the height, so the text has room.
  const byWidth = (width - 2 * CONTROLS_GAP) / (2 + PLAY_SCALE);
  const byHeight = height < LOW_BELOW ? (height - scaled(titleHeight(13), s) - MEDIA_GAP) / PLAY_SCALE : height * 0.28;
  const fullButton = Math.floor(clamp(Math.min(byHeight, byWidth), MIN_BUTTON, MAX_BUTTON));
  const beside = wants.volume ? volumeBeside(width, fullButton, wants.volumeAs) : { volume: 'none' as const, button: fullButton };
  const stackWith = (titleSize: number, withVolume: boolean): MediaLayout => {
    const choice = withVolume ? beside : { volume: 'none' as const, button: fullButton };
    let rest = height - controlsRowHeight(choice);
    const fits = (need: number) => {
      if (rest < need + MEDIA_GAP) return false;
      rest -= need + MEDIA_GAP;
      return true;
    };

    let lines: MediaLayout['lines'] = 0;
    if (fits(scaled(titleHeight(titleSize), s))) lines = 1;
    if (lines === 1 && fits(scaled(ARTIST_HEIGHT, s))) lines = 2;
    // Only with the title: a card too small for it shows just the controls.
    const volume = lines >= 1 ? choice.volume : 'none';
    const source = wants.source && lines === 2 && fits(scaled(SOURCE_HEIGHT, s));
    const progress = wants.timed && lines >= 1 && fits(scaled(PROGRESS_HEIGHT, s));
    if (lines === 2 && fits(scaled(ALBUM_HEIGHT, s))) lines = 3;

    return { mode: 'stack', button: choice.button, lines, titleSize, source, progress, volume, textScale: s };
  };
  // A wider card raises the title size and may fit the volume beside the controls; if that would push the title
  // out, keep the title with the smaller size or without the volume instead of showing it on the narrower card only.
  const candidates: MediaLayout[] = [stackWith(preferredTitleSize, wants.volume)];
  if (preferredTitleSize !== 13) candidates.push(stackWith(13, wants.volume));
  if (wants.volume && beside.volume !== 'none') {
    candidates.push(stackWith(preferredTitleSize, false));
    if (preferredTitleSize !== 13) candidates.push(stackWith(13, false));
  }
  return candidates.find(layout => layout.lines >= 1) ?? candidates[0];
}
