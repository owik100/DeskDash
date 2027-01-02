/**
 * Where the channel widget puts its parts on a card of any size. The name, the service, the number and its word are
 * placed as the parts of a rate (lib/rates/rate-card.ts); the views and the videos go where room is left: under them, or
 * beside the number on a low card. No React here: tested under Node (channel.test.ts).
 */
import { PART_GAP, SIDE_GAP, lineOf, rateCard, rateLineOf, widthOf, type RateCard, type Room } from '../rates/rate-card.ts';

export interface ChannelTexts {
  name: string;
  /** "YouTube": always said where there is room, as its rules want. */
  service: string;
  /** Its icon stands before its name; without one, a dot. */
  icon: boolean;
  /** How many channels the widget changes between: a dot for each after the service. */
  channels: number;
  followers: string;
  /** "subscribers". */
  word: string;
  stats: readonly string[];
}

export interface ServiceLine {
  /** Its name after the icon; the icon alone says it on a narrow card. */
  named: boolean;
  /** One for each channel, or 0. */
  dots: number;
}

export interface ChannelCard extends RateCard {
  /** What there is room for in the line of the service. */
  service: ServiceLine;
  /** The lines of the rest, top to bottom; empty: no room or nothing to say. */
  more: { at: 'under' | 'beside'; lines: readonly string[] };
}

/** The largest text of a card (rateCard): what fits in it fits in the smaller ones. */
const MAX_TEXT = 14;

/** Text as wide as the line of the service is drawn: two dots take a little more than its icon. */
export function serviceText({ service, icon }: Pick<ChannelTexts, 'service' | 'icon'>, { named, dots }: ServiceLine): string {
  return [icon ? '●●' : '●', named && service, dots > 0 && '●'.repeat(dots)].filter(Boolean).join(' ');
}

function serviceLine(texts: ChannelTexts, width: number): ServiceLine {
  const all = texts.channels > 1 ? texts.channels : 0;
  const lines = [all, 0].flatMap(dots => [{ named: true, dots }, { named: false, dots }]).filter(line => line.named || texts.icon);
  return lines.find(line => widthOf(serviceText(texts, line), MAX_TEXT) <= width) ?? lines[lines.length - 1];
}

export function channelCard(room: Room, texts: ChannelTexts): ChannelCard {
  const service = serviceLine(texts, room.width);
  const card = rateCard(room, { pair: texts.name, rate: texts.followers, change: serviceText(texts, service), notes: [texts.word] }, false);
  const line = lineOf(card.text);
  const number = rateLineOf(card.rate);
  const rest = room.height - number - line * [card.pair, card.change === 'under', card.note !== undefined].filter(Boolean).length;
  const fitting = (lines: readonly string[], width: number, height: number) => lines.filter(text => widthOf(text, card.text) <= width).slice(0, Math.max(0, Math.floor(height / line)));

  const all = texts.stats.join(' · ');
  const under = fitting(texts.stats.length > 1 && widthOf(all, card.text) <= card.width ? [all] : texts.stats, card.width, rest - PART_GAP);
  if (under.length > 0) return { ...card, service, more: { at: 'under', lines: under } };
  const beside = card.note === undefined ? [texts.word, ...texts.stats] : texts.stats;
  return { ...card, service, more: { at: 'beside', lines: fitting(beside, card.width - widthOf(texts.followers, card.rate) - SIDE_GAP, number) } };
}
