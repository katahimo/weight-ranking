import React, { useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  Download,
  Sparkles,
  Trash2,
  Trophy,
  Upload,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type { ItemCategory, RankEvent, RankedEntry } from '../types';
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
  selectedEntryId: string | null;
  latestEvent: RankEvent | null;
  onSelectEntry: (entryId: string) => void;
  onRemoveEntry: (entryId: string) => void;
  onExport: () => void;
  onImport: (file: File) => void;
  onClearAll: () => void;
}

const STAIR_COLORS = [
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

export const RankingBoard: React.FC<RankingBoardProps> = ({
  entries,
  activeScope,
  onChangeScope,
  selectedEntryId,
  latestEvent,
  onSelectEntry,
  onRemoveEntry,
  onExport,
  onImport,
  onClearAll,
}) => {
  const [viewMode, setViewMode] = useState<'ranking' | 'stairs'>('ranking');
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

  // Compute min/max log10 for proportional staircase bar lengths
  const logValues = visibleEntries.map((e) => getLog10Weight(e.item.weight));
  const minLog = logValues.length > 0 ? Math.min(-1, ...logValues) : -1;
  const maxLog = logValues.length > 0 ? Math.max(4, ...logValues) : 4;
  const logSpan = Math.max(1, maxLog - minLog);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onImport(file);
    }
    e.target.value = '';
  };

  const boardTitleRuby =
    activeScope === 'all'
      ? '総合{そうごう} ランキング'
      : `${CATEGORY_RUBY_LABELS[activeScope] ?? activeScope} ランキング`;

  return (
    <aside className="rounded-2xl border-2 border-[#E2D5B9] bg-white flex flex-col overflow-hidden h-full min-h-[520px]">
      {/* Header, View Mode Segmented Switch & Category Scope Filter */}
      <div className="p-4 border-b border-[#EDE3CC] bg-[#FFFBF2] flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Trophy className="w-5 h-5 text-[#E8731A] shrink-0" />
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
                    ? 'bg-[#E8731A] border-[#E8731A] text-white'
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

        {/* Interactive segmented control: Ranking vs Staircase Chart */}
        <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#F3EAD5]">
          <button
            type="button"
            onClick={() => setViewMode('ranking')}
            className={`inline-flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-lg text-xs sm:text-sm font-bold transition-colors cursor-pointer whitespace-nowrap ${
              viewMode === 'ranking'
                ? 'bg-white text-[#2A2A2A] shadow-xs'
                : 'text-[#6B6257] hover:text-[#2A2A2A]'
            }`}
          >
            <Trophy className="w-4 h-4 shrink-0" />
            <span>ランキング</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('stairs')}
            className={`inline-flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-lg text-xs sm:text-sm font-bold transition-colors cursor-pointer whitespace-nowrap ${
              viewMode === 'stairs'
                ? 'bg-white text-[#2A2A2A] shadow-xs'
                : 'text-[#6B6257] hover:text-[#2A2A2A]'
            }`}
          >
            <BarChart3 className="w-4 h-4 shrink-0" />
            <span>
              <RubyText text="重{おも}さのかいだん" />
            </span>
          </button>
        </div>
      </div>

      {/* Ranking / Staircase Body */}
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
                <RubyText text="ことばを 入{い}れると、重{おも}いじゅんに ならんでいくよ！" />
              ) : (
                <RubyText text="この 分野{ぶんや}の ものを しらべると、ここに ランキングが できるよ！" />
              )}
            </p>
          </div>
        ) : viewMode === 'ranking' ? (
          <ul className="space-y-2">
            <AnimatePresence initial={false}>
              {visibleEntries.map((entry, idx) => {
                const rank = idx + 1;
                const isSelected = entry.entryId === selectedEntryId;
                const isJustAdded = latestEvent?.entryId === entry.entryId;
                const rankBadgeColor =
                  rank === 1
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
                    animate={{
                      opacity: 1,
                      x: 0,
                      scale: 1,
                    }}
                    exit={{ opacity: 0, scale: 0.9 }}
                    transition={{
                      layout: { type: 'spring', stiffness: 420, damping: 32 },
                      duration: 0.25,
                    }}
                    className={`group relative rounded-xl border-2 transition-colors ${
                      isSelected
                        ? 'border-[#E8731A] bg-[#FFF8E8]'
                        : isJustAdded
                          ? 'border-[#F0A35E] bg-[#FFFBF2]'
                          : 'border-[#EFE6D2] bg-white hover:border-[#DECFA8]'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 p-2.5 pr-9">
                      <button
                        type="button"
                        onClick={() => onSelectEntry(entry.entryId)}
                        className="flex-1 flex items-center gap-2.5 min-w-0 text-left cursor-pointer"
                      >
                        <span
                          className={`font-num w-8 h-8 rounded-lg flex items-center justify-center font-extrabold text-sm shrink-0 ${rankBadgeColor}`}
                        >
                          {rank}
                        </span>
                        <span className="text-2xl shrink-0" aria-hidden="true">
                          {entry.item.emoji}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="font-bold text-sm lg:text-base text-[#2A2A2A] truncate">
                            <RubyText text={entry.item.name} />
                          </div>
                          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-[#6B6257]">
                            <span className="font-num font-bold text-[#D23A44]">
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
                      </button>

                      <button
                        type="button"
                        onClick={() => onRemoveEntry(entry.entryId)}
                        aria-label={`${entry.item.plainName}をランキングから消す`}
                        className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-[#9A8F7E] hover:text-[#D23A44] hover:bg-[#FDF0F0] transition-colors cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </motion.li>
                );
              })}
            </AnimatePresence>
          </ul>
        ) : (
          /* Staircase Logarithmic Bar Chart View (mirrors attached HTML's 重さのかいだん) */
          <div className="space-y-2.5 py-1">
            <p className="text-xs text-[#6B6257] px-1">
              <RubyText text="けた数{すう}（0のかず）の ちがいを グラフで くらべよう" />
            </p>
            {[...visibleEntries].reverse().map((entry, idx) => {
              const logVal = getLog10Weight(entry.item.weight);
              const pct = Math.max(8, Math.min(100, Math.round(((logVal - minLog) / logSpan) * 100)));
              const barColor = STAIR_COLORS[idx % STAIR_COLORS.length];
              const isSelected = entry.entryId === selectedEntryId;
              return (
                <button
                  key={entry.entryId}
                  type="button"
                  onClick={() => onSelectEntry(entry.entryId)}
                  className={`w-full text-left p-2 rounded-xl border transition-colors cursor-pointer ${
                    isSelected
                      ? 'border-[#E8731A] bg-[#FFF8E8]'
                      : 'border-transparent hover:bg-[#FFFBF2]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs font-bold mb-1">
                    <span className="flex items-center gap-1.5 truncate text-[#2A2A2A]">
                      <span aria-hidden="true">{entry.item.emoji}</span>
                      <span className="truncate">{entry.item.plainName}</span>
                    </span>
                    <span className="font-num text-[#6B6257] whitespace-nowrap shrink-0">
                      {formatWeightCompactPlain(entry.item.weight)}
                    </span>
                  </div>
                  <div className="w-full h-3.5 bg-[#F3EAD5] rounded-r-md overflow-hidden">
                    <motion.div
                      initial={{ scaleX: 0 }}
                      animate={{ scaleX: 1 }}
                      transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
                      style={{
                        width: `${pct}%`,
                        backgroundColor: barColor,
                        transformOrigin: 'left center',
                      }}
                      className="h-full rounded-r-md"
                    />
                  </div>
                </button>
              );
            })}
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
