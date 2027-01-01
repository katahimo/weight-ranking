import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowDownWideNarrow,
  ArrowUpNarrowWide,
  Download,
  Printer,
  Sparkles,
  Trash2,
  Trophy,
  Upload,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type { RankEvent, RankedEntry, RankingSortOrder } from '../types';
import {
  CATEGORY_LABELS,
  CATEGORY_ORDER,
  CATEGORY_RUBY_LABELS,
  CATEGORY_SHORT_LABELS,
} from '../data/defaultItems';
import {
  type RankingScope,
  entriesInScope,
  layoutDigits,
  rankingTitleRuby,
} from '../utils/rankingView';
import { formatWeightCompactRuby } from '../utils/weightMath';
import { counterOf } from '../data/counters';
import { DigitBar } from './DigitBar';
import { RubyText } from './RubyText';
import { ItemIcon } from './ItemIcon';

interface RankingBoardProps {
  entries: RankedEntry[];
  activeScope: RankingScope;
  onChangeScope: (scope: RankingScope) => void;
  sortOrder: RankingSortOrder;
  onChangeSortOrder: (order: RankingSortOrder) => void;
  selectedEntryId: string | null;
  latestEvent: RankEvent | null;
  onSelectEntry: (entryId: string) => void;
  onRemoveEntry: (entryId: string) => void;
  /** 印刷・書き出しの紙面を用意している間 true */
  isPreparingSheet: boolean;
  onPrint: () => void;
  onExport: () => void;
  onImport: (file: File) => void;
  /** 入れ替えの確認待ちのとき、読み込むファイルの件数 */
  pendingImportCount: number | null;
  onConfirmImport: () => void;
  onCancelImport: () => void;
  onClearAll: () => void;
}

const HEAVY_BAR_COLORS = [
  '#C8323C',
  '#E05A3A',
  '#245E4F',
  '#E9AA33',
  '#7BA82E',
  '#2E7A4E',
  '#1E8FB3',
  '#2A5D84',
  '#5B4BB8',
  '#8A3FA6',
];

const LIGHT_BAR_COLORS = [
  '#1E8FB3',
  '#2A5D84',
  '#2E7A4E',
  '#5B4BB8',
  '#7BA82E',
  '#8A3FA6',
  '#E9AA33',
  '#245E4F',
  '#E05A3A',
  '#C8323C',
];

export const RankingBoard: React.FC<RankingBoardProps> = ({
  entries,
  activeScope,
  onChangeScope,
  sortOrder,
  onChangeSortOrder,
  selectedEntryId,
  latestEvent,
  onSelectEntry,
  onRemoveEntry,
  isPreparingSheet,
  onPrint,
  onExport,
  onImport,
  pendingImportCount,
  onConfirmImport,
  onCancelImport,
  onClearAll,
}) => {
  const [confirmClear, setConfirmClear] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { all: entries.length };
    for (const cat of CATEGORY_ORDER) {
      counts[cat] = 0;
    }
    for (const entry of entries) {
      counts[entry.item.category] = (counts[entry.item.category] ?? 0) + 1;
    }
    return counts;
  }, [entries]);

  const visibleEntries = useMemo(
    () => entriesInScope(entries, activeScope),
    [entries, activeScope]
  );

  const { digitParts, maxInt, maxFrac } = useMemo(
    () => layoutDigits(visibleEntries, sortOrder),
    [visibleEntries, sortOrder]
  );

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onImport(file);
    }
    e.target.value = '';
  };

  const isLightestMode = sortOrder === 'lightest';
  const boardTitleRuby = rankingTitleRuby(activeScope, sortOrder);

  const barPalette = isLightestMode ? LIGHT_BAR_COLORS : HEAVY_BAR_COLORS;

  return (
    <aside className="rounded-2xl border-2 border-[#D5E0DB] bg-white flex flex-col overflow-hidden h-full min-h-[520px] fit:min-h-0">
      {/* Header, Sort Mode Switch & Category Scope Filter */}
      <div className="p-4 fit:py-3 border-b border-[#E3ECE7] bg-[#FAFCFB] flex flex-col gap-3 fit:gap-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Trophy
              className={`w-5 h-5 shrink-0 ${isLightestMode ? 'text-[#1E8FB3]' : 'text-[#245E4F]'}`}
            />
            <h2 className="text-base lg:text-lg font-extrabold text-[#1E2A26] truncate">
              <RubyText text={boardTitleRuby} />
            </h2>
          </div>
          <span className="font-num text-xs sm:text-sm font-bold text-[#55625D] whitespace-nowrap shrink-0">
            {activeScope === 'all'
              ? `${entries.length}こ`
              : `${visibleEntries.length} / ${entries.length}こ`}
          </span>
        </div>

        {/* Sort Order Switch: 大きい順 (重い順) vs 小さい順 (軽い順) */}
        <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#EAF1ED]">
          <button
            type="button"
            onClick={() => onChangeSortOrder('heaviest')}
            aria-pressed={sortOrder === 'heaviest'}
            className={`inline-flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-lg text-xs sm:text-sm font-bold transition-colors cursor-pointer whitespace-nowrap ${
              sortOrder === 'heaviest'
                ? 'bg-white text-[#C8323C] shadow-xs'
                : 'text-[#55625D] hover:text-[#1E2A26]'
            }`}
          >
            <ArrowDownWideNarrow className="w-4 h-4 shrink-0" />
            <span>
              <RubyText text="重{おも}い順{じゅん}" />
            </span>
          </button>
          <button
            type="button"
            onClick={() => onChangeSortOrder('lightest')}
            aria-pressed={sortOrder === 'lightest'}
            className={`inline-flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-lg text-xs sm:text-sm font-bold transition-colors cursor-pointer whitespace-nowrap ${
              sortOrder === 'lightest'
                ? 'bg-white text-[#1E8FB3] shadow-xs'
                : 'text-[#55625D] hover:text-[#1E2A26]'
            }`}
          >
            <ArrowUpNarrowWide className="w-4 h-4 shrink-0" />
            <span>
              <RubyText text="軽{かる}い順{じゅん}" />
            </span>
          </button>
        </div>

        {/* Category Scope Tabs: 総合 + 分野別 */}
        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="分野別ランキング切り替え">
          <button
            type="button"
            role="tab"
            aria-selected={activeScope === 'all'}
            onClick={() => onChangeScope('all')}
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer whitespace-nowrap ${
              activeScope === 'all'
                ? 'bg-[#1E2A26] border-[#1E2A26] text-white'
                : 'bg-white border-[#B7C8C1] text-[#1E2A26] hover:border-[#245E4F]'
            }`}
          >
            <span>総合</span>
            <span className="font-num opacity-80">{entries.length}</span>
          </button>

          {CATEGORY_ORDER.map((cat) => {
            const count = categoryCounts[cat] ?? 0;
            const isActive = activeScope === cat;
            return (
              <button
                key={cat}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => onChangeScope(cat)}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer whitespace-nowrap ${
                  isActive
                    ? isLightestMode
                      ? 'bg-[#1E8FB3] border-[#1E8FB3] text-white'
                      : 'bg-[#245E4F] border-[#245E4F] text-white'
                    : count > 0
                      ? 'bg-white border-[#B7C8C1] text-[#1E2A26] hover:border-[#245E4F]'
                      : 'bg-[#FAFCFB] border-[#E3ECE7] text-[#87938E] hover:text-[#55625D]'
                }`}
              >
                <span>{CATEGORY_SHORT_LABELS[cat]}</span>
                {count > 0 && <span className="font-num opacity-85">{count}</span>}
              </button>
            );
          })}
        </div>
      </div>

      {/* Unified Ranking + Staircase Bar Chart Body */}
      <div className="flex-1 overflow-y-auto p-3 max-h-[540px] fit:max-h-none fit:min-h-0">
        {visibleEntries.length === 0 ? (
          <div className="h-full min-h-[240px] flex flex-col items-center justify-center text-center px-5 py-8 text-[#55625D] gap-3">
            <div className="text-4xl" aria-hidden="true">⚖️</div>
            <p className="text-base font-bold text-[#1E2A26]">
              {activeScope === 'all' ? (
                <RubyText text="まだ なにも はいっていません" />
              ) : (
                <RubyText
                  text={`「${CATEGORY_RUBY_LABELS[activeScope]}」は まだ はいっていません`}
                />
              )}
            </p>
            <p className="text-sm leading-relaxed">
              {activeScope === 'all' ? (
                isLightestMode ? (
                  <RubyText text="ことばを 入{い}れると、軽{かる}いじゅんに グラフで ならんでいくよ！" />
                ) : (
                  <RubyText text="ことばを 入{い}れると、重{おも}いじゅんに グラフで ならんでいくよ！" />
                )
              ) : (
                <RubyText text="この 分野{ぶんや}の ものを しらべると、ここに ランキングが できるよ！" />
              )}
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            <p className="text-[11px] font-bold text-[#55625D] px-1">
              {isLightestMode ? (
                <RubyText text="軽{かる}いじゅん・左{ひだり}はしが 1g。小数点{しょうすうてん}の 右{みぎ}に 0が 多{おお}いほど 軽{かる}いよ（10g より 重{おも}いものは グラフなし）" />
              ) : (
                <RubyText text="重{おも}いじゅん・右{みぎ}はしが 1kg。左{ひだり}に 長{なが}いほど（0が 多{おお}いほど） 重{おも}いよ（1kg より 軽{かる}いものは グラフなし）" />
              )}
            </p>
            <ul className="space-y-2">
              <AnimatePresence initial={false}>
                {visibleEntries.map((entry, idx) => {
                  const rank = idx + 1;
                  const isSelected = entry.entryId === selectedEntryId;
                  const isJustAdded = latestEvent?.entryId === entry.entryId;
                  const parts = digitParts.get(entry.entryId) ?? null;
                  const barColor = barPalette[idx % barPalette.length];

                  const rankBadgeColor = isLightestMode
                    ? rank === 1
                      ? 'bg-[#1E8FB3] text-white'
                      : rank === 2
                        ? 'bg-[#2A5D84] text-white'
                        : rank === 3
                          ? 'bg-[#2E7A4E] text-white'
                          : 'bg-[#EAF1ED] text-[#55625D]'
                    : rank === 1
                      ? 'bg-[#C8323C] text-white'
                      : rank === 2
                        ? 'bg-[#245E4F] text-white'
                        : rank === 3
                          ? 'bg-[#2A5D84] text-white'
                          : 'bg-[#EAF1ED] text-[#55625D]';

                  return (
                    <motion.li
                      key={entry.entryId}
                      layout
                      initial={{ opacity: 0, x: 24, scale: 0.94 }}
                      animate={{ opacity: 1, x: 0, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.9 }}
                      transition={{
                        layout: { type: 'spring', stiffness: 420, damping: 32 },
                        duration: 0.25,
                      }}
                      className={`group relative rounded-xl border-2 transition-colors ${
                        isSelected
                          ? isLightestMode
                            ? 'border-[#1E8FB3] bg-[#F2FAFD]'
                            : 'border-[#245E4F] bg-[#F5F8F6]'
                          : isJustAdded
                            ? 'border-[#E9AA33] bg-[#FAFCFB]'
                            : 'border-[#EAF1ED] bg-white hover:border-[#B7C8C1]'
                      }`}
                    >
                      <div className="p-2.5 pr-9">
                        <button
                          type="button"
                          onClick={() => onSelectEntry(entry.entryId)}
                          className="w-full text-left cursor-pointer space-y-2"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className={`font-num w-7 h-7 rounded-lg flex items-center justify-center font-extrabold text-xs shrink-0 ${rankBadgeColor}`}
                            >
                              {rank}
                            </span>
                            <ItemIcon
                              itemId={entry.item.isEstimated ? undefined : entry.item.id}
                              imageUrl={entry.item.imageUrl}
                              queryName={entry.item.plainName}
                              emoji={entry.item.emoji}
                              className="w-12 h-12"
                              emojiClassName="text-3xl"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="font-bold text-sm text-[#1E2A26] truncate">
                                <RubyText text={entry.item.name} />
                              </div>
                              <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-[#55625D]">
                                <span
                                  className={`font-num font-extrabold ${
                                    isLightestMode ? 'text-[#1E8FB3]' : 'text-[#C8323C]'
                                  }`}
                                >
                                  <RubyText
                                    text={formatWeightCompactRuby(
                                      entry.item.weight,
                                      counterOf(entry.item)
                                    )}
                                  />
                                </span>
                                {activeScope === 'all' && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span className="text-[#87938E] font-medium">
                                      {CATEGORY_SHORT_LABELS[entry.item.category] ??
                                        CATEGORY_LABELS[entry.item.category]}
                                    </span>
                                  </>
                                )}
                                {entry.item.isEstimated && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span className="inline-flex items-center gap-0.5 text-[#2A5D84] font-bold">
                                      <Sparkles className="w-3 h-3" />
                                      AI推定
                                    </span>
                                  </>
                                )}
                              </div>
                            </div>
                          </div>

                          {/* 重さを 1 けた 1 マスで並べたグラフ。範囲外のものは出さない */}
                          {parts && (
                            <DigitBar
                              int={parts.int}
                              frac={parts.frac}
                              maxInt={maxInt}
                              maxFrac={maxFrac}
                              color={barColor}
                              anchor={isLightestMode ? 'left' : 'right'}
                            />
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => onRemoveEntry(entry.entryId)}
                          aria-label={`${entry.item.plainName}をランキングから消す`}
                          className="absolute right-2 top-2.5 p-1.5 rounded-lg text-[#87938E] hover:text-[#C8323C] hover:bg-[#FBEDEE] transition-colors cursor-pointer"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    </motion.li>
                  );
                })}
              </AnimatePresence>
            </ul>
          </div>
        )}
      </div>

      {/* Footer Actions: Export / Import / Clear */}
      <div className="p-3 border-t border-[#E3ECE7] bg-[#FAFCFB]">
        <input
          ref={fileInputRef}
          type="file"
          accept=".html,.htm,.json,text/html,application/json"
          onChange={handleFileChange}
          className="hidden"
          aria-label="ランキングファイルを読み込む"
        />

        {pendingImportCount !== null ? (
          <div
            role="alertdialog"
            aria-label="ランキングの入れ替えの確認"
            className="flex flex-col gap-2 bg-[#FDF3D8] border border-[#E9AA33] rounded-xl px-3 py-2.5"
          >
            <p className="text-xs font-bold leading-relaxed text-[#1E2A26]">
              いまの {entries.length}件は きえて、ファイルの {pendingImportCount}件に
              いれかわります。いいですか？
            </p>
            <div className="flex flex-wrap items-center justify-end gap-1.5">
              <button
                type="button"
                onClick={onExport}
                disabled={entries.length === 0 || isPreparingSheet}
                className="mr-auto inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-[#B7C8C1] text-xs font-bold text-[#1E2A26] hover:border-[#2A5D84] hover:text-[#2A5D84] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5 shrink-0" />
                <span>{isPreparingSheet ? '保存中…' : 'いまのを 保存'}</span>
              </button>
              <button
                type="button"
                autoFocus
                onClick={onCancelImport}
                className="px-2.5 py-1.5 rounded-lg bg-white border border-[#B7C8C1] text-xs font-bold text-[#1E2A26] hover:bg-[#F5F8F6] cursor-pointer whitespace-nowrap"
              >
                やめる
              </button>
              <button
                type="button"
                onClick={onConfirmImport}
                disabled={isPreparingSheet}
                className="px-2.5 py-1.5 rounded-lg bg-[#245E4F] text-xs font-bold text-white hover:bg-[#184237] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap"
              >
                いれかえる
              </button>
            </div>
          </div>
        ) : confirmClear ? (
          <div className="flex items-center justify-between gap-2 bg-[#FBEDEE] border border-[#EBC2C5] rounded-xl px-3 py-2">
            <span className="text-xs font-bold text-[#9E2530]">
              ぜんぶ けしますか？
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="px-2.5 py-1.5 rounded-lg bg-white border border-[#B7C8C1] text-xs font-bold text-[#1E2A26] hover:bg-[#F5F8F6] cursor-pointer whitespace-nowrap"
              >
                やめる
              </button>
              <button
                type="button"
                onClick={() => {
                  onClearAll();
                  setConfirmClear(false);
                }}
                className="px-2.5 py-1.5 rounded-lg bg-[#C8323C] text-xs font-bold text-white hover:bg-[#9E2530] cursor-pointer whitespace-nowrap"
              >
                けす
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2 fit:xl:grid-cols-4 fit:xl:gap-1.5">
            <button
              type="button"
              onClick={onPrint}
              disabled={visibleEntries.length === 0 || isPreparingSheet}
              className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2.5 fit:xl:px-1 rounded-xl bg-white border border-[#B7C8C1] text-xs font-bold text-[#1E2A26] hover:border-[#245E4F] hover:text-[#245E4F] disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5 shrink-0" />
              <span>印刷</span>
            </button>
            <button
              type="button"
              onClick={onExport}
              disabled={entries.length === 0 || isPreparingSheet}
              className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2.5 fit:xl:px-1 rounded-xl bg-white border border-[#B7C8C1] text-xs font-bold text-[#1E2A26] hover:border-[#2A5D84] hover:text-[#2A5D84] disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5 shrink-0" />
              <span>書き出し</span>
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2.5 fit:xl:px-1 rounded-xl bg-white border border-[#B7C8C1] text-xs font-bold text-[#1E2A26] hover:border-[#2E7A4E] hover:text-[#2E7A4E] transition-colors cursor-pointer whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5 shrink-0" />
              <span>読み込み</span>
            </button>
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              disabled={entries.length === 0}
              className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2.5 fit:xl:px-1 rounded-xl bg-white border border-[#B7C8C1] text-xs font-bold text-[#9E2530] hover:border-[#C8323C] hover:bg-[#FBEDEE] disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5 shrink-0" />
              <span>クリア</span>
            </button>
          </div>
        )}
      </div>
    </aside>
  );
};
