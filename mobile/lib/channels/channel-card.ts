/**
 * Where the channel widget puts its parts on a card of any size. The name, the service, the number and its word are
 * placed as the parts of a rate (lib/rates/rate-card.ts); the views and the videos go where room is left: under them, or
 * beside the number on a low card. No React here: tested under Node (channel.test.ts).
 */
import { PART_GAP, SIDE_GAP, lineOf, rateCard, rateLineOf, widthOf, type RateCard, type Room } from '../rates/rate-card.ts';

export interface ChannelTexts {
  name: string;
  /** With its dot, "● YouTube": always said where there is room, as its rules want. */
  service: string;
  followers: string;
  /** "subscribers". */
  word: string;
  stats: readonly string[];
}

export interface ChannelCard extends RateCard {
  /** The lines of the rest, top to bottom; empty: no room or nothing to say. */
  more: { at: 'under' | 'beside'; lines: readonly string[] };
}

export function channelCard(room: Room, texts: ChannelTexts): ChannelCard {
  const card = rateCard(room, { pair: texts.name, rate: texts.followers, change: texts.service, notes: [texts.word] }, false);
  const line = lineOf(card.text);
  const number = rateLineOf(card.rate);
  const rest = room.height - number - line * [card.pair, card.change === 'under', card.note !== undefined].filter(Boolean).length;
  const fitting = (lines: readonly string[], width: number, height: number) => lines.filter(text => widthOf(text, card.text) <= width).slice(0, Math.max(0, Math.floor(height / line)));

  const all = texts.stats.join(' · ');
  const under = fitting(texts.stats.length > 1 && widthOf(all, card.text) <= card.width ? [all] : texts.stats, card.width, rest - PART_GAP);
  if (under.length > 0) return { ...card, more: { at: 'under', lines: under } };
  const beside = card.note === undefined ? [texts.word, ...texts.stats] : texts.stats;
  return { ...card, more: { at: 'beside', lines: fitting(beside, card.width - widthOf(texts.followers, card.rate) - SIDE_GAP, number) } };
}
