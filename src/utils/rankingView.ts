import { CATEGORY_RUBY_LABELS } from '../data/defaultItems';
import type { ItemCategory, RankedEntry, RankingSortOrder } from '../types';
import { type DigitParts, getGramFromOneDigits, getKgIntegerDigits } from './weightMath';

export type RankingScope = 'all' | ItemCategory;

export function entriesInScope(entries: RankedEntry[], scope: RankingScope): RankedEntry[] {
  return scope === 'all' ? entries : entries.filter((e) => e.item.category === scope);
}

export function rankingTitleRuby(scope: RankingScope, sortOrder: RankingSortOrder): string {
  if (scope !== 'all') return `${CATEGORY_RUBY_LABELS[scope] ?? scope} ランキング`;
  return sortOrder === 'lightest' ? '小{ちい}さいもの ランキング' : '大{おお}きいもの ランキング';
}

export interface DigitLayout {
  /** entryId ごとの数字。グラフの範囲外の行は null */
  digitParts: Map<string, DigitParts | null>;
  maxInt: number;
  maxFrac: number;
}

/**
 * 「0 の並び」グラフ: 各行の数字と、小数点をそろえるための最大けた数。
 * 重い順は 1kg の位を右端に、軽い順は 1g の位を左端にそろえる。
 */
export function layoutDigits(entries: RankedEntry[], sortOrder: RankingSortOrder): DigitLayout {
  const toParts = sortOrder === 'lightest' ? getGramFromOneDigits : getKgIntegerDigits;
  const digitParts = new Map(entries.map((e) => [e.entryId, toParts(e.item.weight)]));
  let maxInt = 1;
  let maxFrac = 0;
  for (const p of digitParts.values()) {
    if (!p) continue;
    maxInt = Math.max(maxInt, p.int.length);
    maxFrac = Math.max(maxFrac, p.frac.length);
  }
  return { digitParts, maxInt, maxFrac };
}
