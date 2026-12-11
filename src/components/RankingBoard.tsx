import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowDownWideNarrow,
  ArrowUpNarrowWide,
  Download,
  Sparkles,
  Trash2,
  Trophy,
  Upload,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type { ItemCategory, RankEvent, RankedEntry, RankingSortOrder } from '../types';
import {
  CATEGORY_LABELS,
  CATEGORY_ORDER,
  CATEGORY_RUBY_LABELS,
  CATEGORY_SHORT_LABELS,
} from '../data/defaultItems';
import {
  formatWeightCompactPlain,
  getLog10Weight,
} from '../utils/weightMath';
import { RubyText } from './RubyText';

export type RankingScope = 'all' | ItemCategory;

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
  onExport: () => void;
  onImport: (file: File) => void;
  onClearAll: () => void;
}

const HEAVY_BAR_COLORS = [
  '#D23A44',
  '#E05A3A',
  '#E8731A',
  '#F2A33A',
  '#7BA82E',
  '#22874A',
  '#1E8FB3',
  '#2C6FC2',
  '#5B4BB8',
  '#8A3FA6',
];

const LIGHT_BAR_COLORS = [
  '#1E8FB3',
  '#2C6FC2',
  '#22874A',
  '#5B4BB8',
  '#7BA82E',
  '#8A3FA6',
  '#F2A33A',
  '#E8731A',
  '#E05A3A',
  '#D23A44',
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
  onExport,
  onImport,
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

  const visibleEntries = useMemo(() => {
    if (activeScope === 'all') return entries;
    return entries.filter((e) => e.item.category === activeScope);
  }, [entries, activeScope]);

  // Compute min/max log10 for the integrated staircase bar graph
  const { minLog, maxLog, logSpan } = useMemo(() => {
    if (visibleEntries.length === 0) {
      return { minLog: -1, maxLog: 4, logSpan: 5 };
    }
    const vals = visibleEntries.map((e) => getLog10Weight(e.item.weight));
    const min = Math.min(...vals);
    const max = Math.max(...vals);
    return { minLog: min, maxLog: max, logSpan: max - min };
  }, [visibleEntries]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onImport(file);
    }
    e.target.value = '';
  };

  const isLightestMode = sortOrder === 'lightest';
  const boardTitleRuby =
    activeScope === 'all'
      ? isLightestMode
        ? '小{ちい}さいもの ランキング'
        : '大{おお}きいもの ランキング'
      : `${CATEGORY_RUBY_LABELS[activeScope] ?? activeScope} ランキング`;

  const barPalette = isLightestMode ? LIGHT_BAR_COLORS : HEAVY_BAR_COLORS;

  return (
    <aside className="rounded-2xl border-2 border-[#E2D5B9] bg-white flex flex-col overflow-hidden h-full min-h-[520px]">
      {/* Header, Sort Mode Switch & Category Scope Filter */}
      <div className="p-4 border-b border-[#EDE3CC] bg-[#FFFBF2] flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Trophy
              className={`w-5 h-5 shrink-0 ${isLightestMode ? 'text-[#1E8FB3]' : 'text-[#E8731A]'}`}
            />
            <h2 className="text-base lg:text-lg font-extrabold text-[#2A2A2A] truncate">
              <RubyText text={boardTitleRuby} />
            </h2>
          </div>
          <span className="font-num text-xs sm:text-sm font-bold text-[#6B6257] whitespace-nowrap shrink-0">
            {activeScope === 'all'
              ? `${entries.length}こ`
              : `${visibleEntries.length} / ${entries.length}こ`}
          </span>
        </div>

        {/* Sort Order Switch: 大きい順 (重い順) vs 小さい順 (軽い順) */}
        <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#F3EAD5]">
          <button
            type="button"
            onClick={() => onChangeSortOrder('heaviest')}
            aria-pressed={sortOrder === 'heaviest'}
            className={`inline-flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-lg text-xs sm:text-sm font-bold transition-colors cursor-pointer whitespace-nowrap ${
              sortOrder === 'heaviest'
                ? 'bg-white text-[#D23A44] shadow-xs'
                : 'text-[#6B6257] hover:text-[#2A2A2A]'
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
                : 'text-[#6B6257] hover:text-[#2A2A2A]'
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
                ? 'bg-[#2A2A2A] border-[#2A2A2A] text-white'
                : 'bg-white border-[#DECFA8] text-[#2A2A2A] hover:border-[#E8731A]'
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
                      : 'bg-[#E8731A] border-[#E8731A] text-white'
                    : count > 0
                      ? 'bg-white border-[#DECFA8] text-[#2A2A2A] hover:border-[#E8731A]'
                      : 'bg-[#FAF4E6] border-[#EDE3CC] text-[#9A8F7E] hover:text-[#6B6257]'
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
      <div className="flex-1 overflow-y-auto p-3 max-h-[540px]">
        {visibleEntries.length === 0 ? (
          <div className="h-full min-h-[240px] flex flex-col items-center justify-center text-center px-5 py-8 text-[#6B6257] gap-3">
            <div className="text-4xl" aria-hidden="true">⚖️</div>
            <p className="text-base font-bold text-[#2A2A2A]">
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
            <p className="text-[11px] font-bold text-[#6B6257] px-1">
              {isLightestMode ? (
                <RubyText text="軽{かる}いじゅん・グラフが 短{みじか}いほど 軽{かる}いよ（けた数{すう}くらべ）" />
              ) : (
                <RubyText text="重{おも}いじゅん・グラフが 長{なが}いほど 重{おも}いよ（けた数{すう}くらべ）" />
              )}
            </p>
            <ul className="space-y-2">
              <AnimatePresence initial={false}>
                {visibleEntries.map((entry, idx) => {
                  const rank = idx + 1;
                  const isSelected = entry.entryId === selectedEntryId;
                  const isJustAdded = latestEvent?.entryId === entry.entryId;
                  const logVal = getLog10Weight(entry.item.weight);
                  const pct =
                    visibleEntries.length === 1 || logSpan < 1e-6
                      ? 72
                      : Math.max(8, Math.min(100, Math.round(8 + ((logVal - minLog) / logSpan) * 92)));
                  const barColor = barPalette[idx % barPalette.length];

                  const rankBadgeColor = isLightestMode
                    ? rank === 1
                      ? 'bg-[#1E8FB3] text-white'
                      : rank === 2
                        ? 'bg-[#2C6FC2] text-white'
                        : rank === 3
                          ? 'bg-[#22874A] text-white'
                          : 'bg-[#F3EAD5] text-[#6B6257]'
                    : rank === 1
                      ? 'bg-[#D23A44] text-white'
                      : rank === 2
                        ? 'bg-[#E8731A] text-white'
                        : rank === 3
                          ? 'bg-[#2C6FC2] text-white'
                          : 'bg-[#F3EAD5] text-[#6B6257]';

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
                            : 'border-[#E8731A] bg-[#FFF8E8]'
                          : isJustAdded
                            ? 'border-[#F0A35E] bg-[#FFFBF2]'
                            : 'border-[#EFE6D2] bg-white hover:border-[#DECFA8]'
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
                            <span className="text-xl shrink-0" aria-hidden="true">
                              {entry.item.emoji}
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="font-bold text-sm text-[#2A2A2A] truncate">
                                <RubyText text={entry.item.name} />
                              </div>
                              <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-[#6B6257]">
                                <span
                                  className={`font-num font-extrabold ${
                                    isLightestMode ? 'text-[#1E8FB3]' : 'text-[#D23A44]'
                                  }`}
                                >
                                  {formatWeightCompactPlain(entry.item.weight)}
                                </span>
                                {activeScope === 'all' && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span className="text-[#8C8170] font-medium">
                                      {CATEGORY_SHORT_LABELS[entry.item.category] ??
                                        CATEGORY_LABELS[entry.item.category]}
                                    </span>
                                  </>
                                )}
                                {entry.item.isEstimated && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span className="inline-flex items-center gap-0.5 text-[#2C6FC2] font-bold">
                                      <Sparkles className="w-3 h-3" />
                                      AI推定
                                    </span>
                                  </>
                                )}
                              </div>
                            </div>
                          </div>

                          {/* Integrated Staircase Weight Bar */}
                          <div className="w-full h-2.5 bg-[#F3EAD5] rounded-r-md overflow-hidden">
                            <motion.div
                              layout
                              initial={{ scaleX: 0 }}
                              animate={{ scaleX: 1, width: `${pct}%` }}
                              transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
                              style={{
                                backgroundColor: barColor,
                                transformOrigin: 'left center',
                              }}
                              className="h-full rounded-r-md"
                            />
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={() => onRemoveEntry(entry.entryId)}
                          aria-label={`${entry.item.plainName}をランキングから消す`}
                          className="absolute right-2 top-2.5 p-1.5 rounded-lg text-[#9A8F7E] hover:text-[#D23A44] hover:bg-[#FDF0F0] transition-colors cursor-pointer"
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
      <div className="p-3 border-t border-[#EDE3CC] bg-[#FFFBF2]">
        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json"
          onChange={handleFileChange}
          className="hidden"
          aria-label="ランキングファイルを読み込む"
        />

        {confirmClear ? (
          <div className="flex items-center justify-between gap-2 bg-[#FDF0F0] border border-[#EBC2C5] rounded-xl px-3 py-2">
            <span className="text-xs font-bold text-[#B22630]">
              ぜんぶ けしますか？
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="px-2.5 py-1.5 rounded-lg bg-white border border-[#DECFA8] text-xs font-bold text-[#2A2A2A] hover:bg-[#FFF8E8] cursor-pointer whitespace-nowrap"
              >
                やめる
              </button>
              <button
                type="button"
                onClick={() => {
                  onClearAll();
                  setConfirmClear(false);
                }}
                className="px-2.5 py-1.5 rounded-lg bg-[#D23A44] text-xs font-bold text-white hover:bg-[#B22630] cursor-pointer whitespace-nowrap"
              >
                けす
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={onExport}
              disabled={entries.length === 0}
              className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2.5 rounded-xl bg-white border border-[#DECFA8] text-xs font-bold text-[#2A2A2A] hover:border-[#2C6FC2] hover:text-[#2C6FC2] disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5 shrink-0" />
              <span>書き出し</span>
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2.5 rounded-xl bg-white border border-[#DECFA8] text-xs font-bold text-[#2A2A2A] hover:border-[#22874A] hover:text-[#22874A] transition-colors cursor-pointer whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5 shrink-0" />
              <span>読み込み</span>
            </button>
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              disabled={entries.length === 0}
              className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2.5 rounded-xl bg-white border border-[#DECFA8] text-xs font-bold text-[#B22630] hover:border-[#D23A44] hover:bg-[#FDF0F0] disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer whitespace-nowrap"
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
