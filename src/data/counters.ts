import type { WeightItem } from '../types';

/** 数え方を指定しないときの既定値 */
export const DEFAULT_COUNTER = 'こ';

/**
 * 辞書の既定のもの(1g 未満で「何こ あつまると 1g」と出るもの)の数え方。ふりがな記法。
 * 保存済みの辞書やランキングにある古いデータにも効くよう、id で引く。
 */
const COUNTER_BY_ID: Record<string, string> = {
  e_coli_bacteria: '匹{ひき}',
  fairyfly: '匹{ひき}',
  cedar_pollen: 'つぶ',
  paramecium: '匹{ひき}',
  daphnia: '匹{ひき}',
  flea: '匹{ひき}',
  human_hair: '本{ほん}',
  fruit_fly: '匹{ひき}',
  mosquito: '匹{ひき}',
  ant: '匹{ひき}',
  rice_grain: 'つぶ',
  ladybug: '匹{ひき}',
  raindrop: 'つぶ',
  honeybee: '匹{ひき}',
  pillbug: '匹{ひき}',
  medaka: '匹{ひき}',
  butterfly: '匹{ひき}',
};

/** そのものの数え方(ふりがな記法)。「1万匹{ひき} あつまると 1g」のように使う */
export function counterOf(item: Pick<WeightItem, 'id' | 'counter'>): string {
  return item.counter?.trim() || COUNTER_BY_ID[item.id] || DEFAULT_COUNTER;
}
