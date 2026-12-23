import { DEFAULT_WEIGHT_ITEMS } from '../data/defaultItems';
import type { RankedEntry, WeightItem } from '../types';
import { compareWeights, normalizeJapaneseQuery } from './weightMath';

const defaultsById = new Map<string, WeightItem>(
  DEFAULT_WEIGHT_ITEMS.map((item) => [item.id, item])
);

const defaultsByNormalizedTerm = (() => {
  const map = new Map<string, WeightItem>();
  // plainName を優先して登録
  for (const item of DEFAULT_WEIGHT_ITEMS) {
    const key = normalizeJapaneseQuery(item.plainName);
    if (key && !map.has(key)) map.set(key, item);
  }
  // 続いて aliases を登録
  for (const item of DEFAULT_WEIGHT_ITEMS) {
    for (const alias of item.aliases) {
      const key = normalizeJapaneseQuery(alias);
      if (key && !map.has(key)) map.set(key, item);
    }
  }
  return map;
})();

/**
 * 既存のアイテムが最新の公式辞書（DEFAULT_WEIGHT_ITEMS）に昇格・更新されている場合、
 * 最新の公式アイテムを返す。ユーザーが手動作成した非AIカスタム項目は上書きしない。
 */
export function findLatestDefaultItem(item: WeightItem, askedQuery?: string): WeightItem | null {
  if (!item) return null;

  // 通常の公式辞書アイテムは ID で最新化
  if (!item.isEstimated && !item.isCustom) {
    return defaultsById.get(item.id) ?? null;
  }

  // AI推定アイテム（共有キャッシュ由来・じしょ保存済みを含む）が公式辞書へ昇格していれば自動置換
  if (item.isEstimated) {
    const candidates = [item.plainName, askedQuery, ...(item.aliases ?? [])];
    for (const candidate of candidates) {
      if (!candidate) continue;
      const key = normalizeJapaneseQuery(candidate);
      if (!key) continue;
      const official = defaultsByNormalizedTerm.get(key);
      if (official) return official;
    }
  }

  return null;
}

/**
 * localStorage に保存された辞書データを最新の公式辞書と自動マージする。
 * - 新しく追加された公式アイテムを自動反映
 * - 既存の公式アイテムの出典・重さ・別名を最新化（ユーザーが手動編集したものを除く）
 * - 公式辞書に昇格した AI 推定アイテムを公式版へ自動差し替え
 */
export function syncStoredDictionary(stored: WeightItem[]): WeightItem[] {
  const merged = new Map<string, WeightItem>(
    DEFAULT_WEIGHT_ITEMS.map((item) => [item.id, item])
  );

  for (const item of stored) {
    if (!item?.id) continue;

    // ユーザーが手動で編集・追加した非AIアイテムはそのまま維持
    if (item.isCustom && !item.isEstimated) {
      merged.set(item.id, item);
      continue;
    }

    // AI推定アイテムは、公式辞書に昇格済みなら公式版に統合（重複削除）、未昇格のカスタム保存のみ残す
    if (item.isEstimated) {
      const promoted = findLatestDefaultItem(item);
      if (!promoted && item.isCustom) {
        merged.set(item.id, item);
      }
    }
  }

  return [...merged.values()].sort((a, b) => compareWeights(a.weight, b.weight));
}

/**
 * localStorage や読み込みファイルのランキング内のアイテムを最新の公式辞書へ自動更新する。
 * 公式辞書に昇格した AI 推定アイテムも出典・画像つきの公式版へ自動で入れ替える。
 */
export function syncStoredRanking(entries: RankedEntry[]): RankedEntry[] {
  const seenItemIds = new Set<string>();
  const upgraded: RankedEntry[] = [];

  for (const entry of entries) {
    if (!entry?.item) continue;
    const latest = findLatestDefaultItem(entry.item, entry.askedQuery);
    const nextItem = latest ?? entry.item;

    // 昇格の結果、同じ公式アイテムが重複した場合は先にある方を残す
    if (seenItemIds.has(nextItem.id)) continue;
    seenItemIds.add(nextItem.id);

    upgraded.push(latest ? { ...entry, item: latest } : entry);
  }

  return upgraded.sort((a, b) => compareWeights(b.item.weight, a.item.weight));
}
