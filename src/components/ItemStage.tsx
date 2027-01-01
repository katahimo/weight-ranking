import React from 'react';
import { BookOpen, BookmarkPlus, Check, ExternalLink, Eye, Search, Sparkles, Trophy } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import type { RankEvent, RankingSortOrder, WeightItem } from '../types';
import { counterOf } from '../data/counters';
import { CATEGORY_RUBY_LABELS, CATEGORY_SHORT_LABELS } from '../data/defaultItems';
import {
  buildGoogleSearchUrl,
  describeWeightDisplay,
  getWeightDigitStats,
} from '../utils/weightMath';
import { FitContent } from './FitContent';
import { NumberGrid } from './NumberGrid';
import { RubyText } from './RubyText';
import { ItemIcon } from './ItemIcon';

interface ItemStageProps {
  item: WeightItem | null;
  rank: number | null;
  totalRanked: number;
  categoryRank: number | null;
  categoryTotal: number;
  sortOrder: RankingSortOrder;
  isGuessMode: boolean;
  isRevealed: boolean;
  onReveal: () => void;
  onQuickPick: (query: string) => void;
  onSaveEstimateToDict?: (item: WeightItem) => void;
  isSavedInDict: boolean;
  latestEvent: RankEvent | null;
  isLoading: boolean;
  loadingQuery: string;
  /** 全画面モードで、枠の高さに中身を収めるか */
  fitToScreen: boolean;
}

const CONFETTI_COLORS = ['#245E4F', '#C8323C', '#2A5D84', '#2E7A4E', '#F5B82E', '#9333EA'];

export const ItemStage: React.FC<ItemStageProps> = ({
  item,
  rank,
  totalRanked,
  categoryRank,
  categoryTotal,
  sortOrder,
  isGuessMode,
  isRevealed,
  onReveal,
  onQuickPick,
  onSaveEstimateToDict,
  isSavedInDict,
  latestEvent,
  isLoading,
  loadingQuery,
  fitToScreen,
}) => {
  const showCelebration =
    latestEvent &&
    item &&
    isRevealed &&
    (latestEvent.type === 'new-record' ||
      latestEvent.type === 'category-record' ||
      latestEvent.type === 'heavier-than-prev' ||
      latestEvent.type === 'lighter-than-prev');

  // Loading state while AI estimates an unknown word
  if (isLoading) {
    return (
      <section className="rounded-2xl border-2 border-[#D5E0DB] bg-white p-8 lg:p-12 min-h-[520px] fit:min-h-0 fit:flex-1 fit:overflow-y-auto flex flex-col items-center justify-center text-center gap-6">
        <div className="w-20 h-20 rounded-full border-4 border-[#245E4F]/25 border-t-[#245E4F] animate-spin" />
        <div className="space-y-2">
          <h2 className="text-2xl lg:text-3xl font-bold text-[#1E2A26]">
            「{loadingQuery}」の <RubyText text="重{おも}さを しらべています…" />
          </h2>
          <p className="text-base text-[#55625D]">
            <RubyText text="じしょに ないので、AIが おおよその 重{おも}さを 計算{けいさん}しています" />
          </p>
        </div>
      </section>
    );
  }

  // Empty classroom welcome screen modeled after the attached HTML's intro & 1kg milk carton slides
  if (!item) {
    return (
      <section className="rounded-2xl border-2 border-[#D5E0DB] bg-white p-7 lg:p-10 fit:px-6 fit:py-4 min-h-[520px] fit:min-h-0 fit:flex-1 fit:overflow-y-auto flex flex-col justify-between gap-8 fit:gap-4">
        <div className="space-y-4">
          <p className="text-sm font-bold text-[#245E4F] tracking-wide">
            <RubyText text="小学校{しょうがっこう} 低学年{ていがくねん}むけ 重{おも}さ教材{きょうざい}" />
          </p>
          <h2 className="text-3xl lg:text-5xl font-extrabold text-[#1E2A26] leading-tight text-balance">
            <RubyText text="いろいろな ものの 重{おも}さを しらべよう！" />
          </h2>
          <p className="text-lg lg:text-xl text-[#55625D] leading-relaxed max-w-2xl">
            <RubyText text="マイクで 話{はな}したり、ことばを 入{い}れたりすると、kg（キログラム）の 4マス表{ひょう}で 重{おも}さが わかるよ。どんどん 入{い}れて ランキングを つくろう！" />
          </p>
        </div>

        {/* 1kg reference callout with verified public stats */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div className="rounded-xl bg-white border border-[#D5E0DB] p-5 flex items-center gap-5">
            <ItemIcon itemId="milk" emoji="🥛" shadow="md" className="w-24 h-24 lg:w-28 lg:h-28" emojiClassName="text-7xl" />
            <div>
              <div className="text-sm font-bold text-[#55625D]">
                <RubyText text="1kgの めやす（食品成分表{しょくひんせいぶんひょう}より）" />
              </div>
              <div className="text-xl lg:text-2xl font-extrabold text-[#1E2A26] mt-0.5 break-keep">
                <RubyText text="1Lの 牛乳{ぎゅうにゅう}パック 1本{ぽん}" />
              </div>
              <div className="font-num text-2xl font-extrabold text-[#C8323C] mt-1">
                <RubyText text="やく 1.06 kg" />
              </div>
            </div>
          </div>

          <div className="rounded-xl bg-white border border-[#D5E0DB] p-5 flex items-center gap-5">
            <ItemIcon itemId="child" emoji="🧒" shadow="md" className="w-24 h-24 lg:w-28 lg:h-28" emojiClassName="text-7xl" />
            <div>
              <div className="text-sm font-bold text-[#55625D]">
                <RubyText text="小学{しょうがく}1年生{ねんせい}の平均{へいきん}（文部科学省{もんぶかがくしょう}）" />
              </div>
              <div className="text-xl lg:text-2xl font-extrabold text-[#1E2A26] mt-0.5 break-keep">
                <RubyText text="牛乳{ぎゅうにゅう}パック やく 20本{ぽん}ぶん" />
              </div>
              <div className="font-num text-2xl font-extrabold text-[#2A5D84] mt-1">
                <RubyText text="やく 21.5 kg" />
              </div>
            </div>
          </div>
        </div>

        {/* Non-spoiling baseline start action */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-[#D5E0DB]">
          <p className="text-sm lg:text-base font-bold text-[#55625D]">
            <RubyText text="うえの らんに 自由{じゆう}に ことばを 入{い}れて スタートしよう！" />
          </p>
          <button
            type="button"
            onClick={() => onQuickPick('牛乳パック')}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white border border-[#B7C8C1] text-[#1E2A26] font-bold text-sm lg:text-base hover:border-[#245E4F] hover:bg-[#E4EFEA] active:scale-[0.98] transition-all cursor-pointer whitespace-nowrap"
          >
            <ItemIcon itemId="milk" emoji="🥛" className="w-6 h-6" emojiClassName="text-xl" />
            <span>
              <RubyText text="まずは「牛乳{ぎゅうにゅう}パック」を 入{い}れてみる" />
            </span>
          </button>
        </div>
      </section>
    );
  }

  const isSpace = Boolean(item.space);
  const counter = counterOf(item);
  const display = describeWeightDisplay(item.weight, counter);
  const stats = getWeightDigitStats(item.weight);
  const showAnswer = !isGuessMode || isRevealed;
  const isLightestMode = sortOrder === 'lightest';

  // Comparison icon sizing (matching attached HTML)
  const cmpCount = Math.min(100, item.comparisonCount ?? 0);
  const cmpIconSizeClass =
    cmpCount <= 10
      ? 'w-14 h-14 lg:w-16 lg:h-16'
      : cmpCount <= 30
        ? 'w-10 h-10'
        : cmpCount <= 60
          ? 'w-7 h-7'
          : 'w-6 h-6';
  const cmpEmojiSizeClass =
    cmpCount <= 10
      ? 'text-5xl'
      : cmpCount <= 30
        ? 'text-3xl'
        : cmpCount <= 60
          ? 'text-2xl'
          : 'text-xl';

  return (
    <motion.section
      key={`${item.id}-${latestEvent?.timestamp ?? 'view'}`}
      initial={{ opacity: 0.7, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
      className={`rounded-2xl border-2 overflow-hidden relative p-6 lg:p-9 fit:px-6 fit:py-4 min-h-[520px] fit:min-h-0 fit:flex-1 fit:overflow-y-auto flex flex-col transition-colors duration-300 ${
        isSpace
          ? 'space-stage border-[#3A4A80]'
          : 'bg-white border-[#D5E0DB] text-[#1E2A26]'
      }`}
    >
      {/* Confetti Celebration Layer on New #1 or Heavier Record */}
      <AnimatePresence>
        {showCelebration && latestEvent && (
          <div
            key={`confetti-${latestEvent.timestamp}`}
            className="pointer-events-none absolute inset-0 overflow-hidden z-20"
            aria-hidden="true"
          >
            {Array.from({ length: latestEvent.type === 'new-record' ? 28 : 14 }).map((_, idx) => {
              const left = `${(idx * 37 + 7) % 94}%`;
              const color = CONFETTI_COLORS[idx % CONFETTI_COLORS.length];
              const delay = `${(idx % 7) * 55}ms`;
              const dur = `${1.4 + (idx % 5) * 0.25}s`;
              return (
                <span
                  key={idx}
                  className="confetti-piece absolute top-0 w-3 h-3 rounded-[2px]"
                  style={{
                    left,
                    backgroundColor: color,
                    animationDelay: delay,
                    ['--dur' as string]: dur,
                  }}
                />
              );
            })}
          </div>
        )}
      </AnimatePresence>

      <FitContent
        enabled={fitToScreen}
        className="grow shrink-0 flex flex-col justify-between gap-6 fit:gap-3"
      >
        {/* Top Item Header (mirrors attached HTML .item .head) */}
        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex flex-col sm:flex-row items-center gap-4 sm:gap-5 lg:gap-7 min-w-0">
            <div
              className={`w-40 h-40 lg:w-52 lg:h-52 fit:size-[clamp(8rem,18dvh,13rem)] rounded-3xl flex items-center justify-center p-2 lg:p-3 shrink-0 border-2 ${
                isSpace
                  ? 'bg-[#1B2650] border-[#4A5E9E]'
                  : 'bg-white border-[#D5E0DB]'
              }`}
              aria-hidden="true"
            >
              <ItemIcon
                itemId={item.isEstimated ? undefined : item.id}
                imageUrl={item.imageUrl}
                queryName={item.plainName}
                emoji={item.emoji}
                shadow={isSpace ? 'none' : 'lg'}
                className="w-full h-full"
                emojiClassName="text-7xl lg:text-9xl"
              />
            </div>
            <div className="min-w-0 w-full sm:w-auto">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm font-bold">
                {rank !== null && showAnswer && (
                  <span
                    className={`inline-flex items-center gap-1.5 ${
                      rank === 1
                        ? isSpace
                          ? 'text-[#FFC94D]'
                          : isLightestMode
                            ? 'text-[#1E8FB3]'
                            : 'text-[#C8323C]'
                        : isSpace
                          ? 'text-[#F2C45E]'
                          : isLightestMode
                            ? 'text-[#2A5D84]'
                            : 'text-[#245E4F]'
                    }`}
                  >
                    {rank === 1 && <Trophy className="w-4 h-4 shrink-0" />}
                    <RubyText
                      text={
                        isLightestMode
                          ? `軽{かる}い順{じゅん} 第{だい}${rank}位{い}`
                          : `総合{そうごう} 第{だい}${rank}位{い}`
                      }
                    />
                    <span className="opacity-70 font-normal">（{totalRanked}こ中）</span>
                  </span>
                )}
                {categoryRank !== null && showAnswer && (
                  <>
                    <span className="opacity-40" aria-hidden="true">·</span>
                    <span
                      className={`inline-flex items-center gap-1 ${
                        categoryRank === 1
                          ? isSpace
                            ? 'text-[#FFC94D]'
                            : isLightestMode
                              ? 'text-[#1E8FB3]'
                              : 'text-[#184237]'
                          : isSpace
                            ? 'text-[#AEB8DA]'
                            : 'text-[#55625D]'
                      }`}
                    >
                      <RubyText
                        text={`${CATEGORY_RUBY_LABELS[item.category] ?? item.category} 第{だい}${categoryRank}位{い}`}
                      />
                      <span className="opacity-70 font-normal">（{categoryTotal}こ中）</span>
                    </span>
                  </>
                )}
                {rank !== null && showAnswer && (
                  <span className="opacity-40" aria-hidden="true">·</span>
                )}
                {item.isEstimated ? (
                  <span
                    className={`inline-flex items-center gap-1 font-bold ${
                      isSpace ? 'text-[#86C8FF]' : 'text-[#2A5D84]'
                    }`}
                  >
                    <Sparkles className="w-4 h-4 shrink-0" />
                    <RubyText text="AIによる 推定{すいてい}" />
                  </span>
                ) : (
                  <span
                    className={`inline-flex items-center gap-1 font-bold ${
                      isSpace ? 'text-[#8EE0A6]' : 'text-[#2E7A4E]'
                    }`}
                  >
                    <BookOpen className="w-4 h-4 shrink-0" />
                    <RubyText text="じしょデータ" />
                  </span>
                )}
              </div>

              <h2 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold leading-snug mt-1 break-words">
                <RubyText text={item.name} />
              </h2>
              <p
                className={`text-base lg:text-xl mt-1 leading-relaxed ${
                  isSpace ? 'text-[#AEB8DA]' : 'text-[#55625D]'
                }`}
              >
                <RubyText text={item.sub} />
              </p>
            </div>
          </div>

          {/* Celebration callout when New Overall #1, Category #1, or Heavier/Lighter than previous */}
          {showCelebration && latestEvent && (
            <motion.div
              initial={{ scale: 0.8, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ type: 'spring', stiffness: 360, damping: 20 }}
              className={`shrink-0 rounded-xl px-4 py-3 border-2 text-center ${
                latestEvent.type === 'new-record'
                  ? isSpace
                    ? 'bg-[#FFC94D]/15 border-[#FFC94D] text-[#FFC94D]'
                    : latestEvent.sortOrder === 'lightest'
                      ? 'bg-[#1E8FB3] border-[#157291] text-white'
                      : 'bg-[#C8323C] border-[#9E2530] text-white'
                  : latestEvent.type === 'category-record'
                    ? isSpace
                      ? 'bg-[#8EE0A6]/15 border-[#8EE0A6] text-[#8EE0A6]'
                      : 'bg-[#2E7A4E] border-[#24623D] text-white'
                    : isSpace
                      ? 'bg-[#86C8FF]/15 border-[#86C8FF] text-[#86C8FF]'
                      : latestEvent.sortOrder === 'lightest'
                        ? 'bg-[#2A5D84] border-[#1F5498] text-white'
                        : 'bg-[#245E4F] border-[#184237] text-white'
              }`}
            >
              <div className="text-lg lg:text-xl font-extrabold whitespace-nowrap">
                {latestEvent.type === 'new-record' ? (
                  latestEvent.sortOrder === 'lightest' ? (
                    <RubyText text="いちばん 軽{かる}い 1位{い} たんじょう！" />
                  ) : (
                    <RubyText text="総合{そうごう} 新{しん}1位{い} たんじょう！" />
                  )
                ) : latestEvent.type === 'category-record' ? (
                  latestEvent.sortOrder === 'lightest' ? (
                    <RubyText
                      text={`${CATEGORY_SHORT_LABELS[latestEvent.category] ?? ''} 軽{かる}い順{じゅん} 1位{い}！`}
                    />
                  ) : (
                    <RubyText
                      text={`${CATEGORY_SHORT_LABELS[latestEvent.category] ?? ''} 新{しん}1位{い} たんじょう！`}
                    />
                  )
                ) : latestEvent.type === 'lighter-than-prev' ? (
                  <RubyText text="まえより 軽{かる}い！" />
                ) : (
                  <RubyText text="まえより 重{おも}い！" />
                )}
              </div>
              <div className="text-xs font-bold opacity-90 mt-0.5 whitespace-nowrap">
                {latestEvent.type === 'category-record' ? (
                  <RubyText
                    text={`全体{ぜんたい} 第{だい}${latestEvent.rank}位{い} / 分野{ぶんや} 第{だい}${latestEvent.categoryRank}位{い}`}
                  />
                ) : (
                  <RubyText text={`全体{ぜんたい} 第{だい}${latestEvent.rank}位{い}に 更新{こうしん}`} />
                )}
              </div>
            </motion.div>
          )}
        </div>

        {/* Main Weight Reveal Area */}
        <div className="relative z-10 flex-1 flex flex-col items-center justify-center py-2 fit:py-0">
          {!showAnswer ? (
            <div className="flex flex-col items-center justify-center text-center gap-6 py-8">
              <p
                className={`text-3xl lg:text-5xl font-extrabold leading-relaxed ${
                  isSpace ? 'text-[#86C8FF]' : 'text-[#2A5D84]'
                }`}
              >
                <RubyText text="なんkgかな？ よそうしよう！" />
              </p>
              <button
                type="button"
                onClick={onReveal}
                className="inline-flex items-center gap-3 px-8 py-4 rounded-2xl bg-[#245E4F] hover:bg-[#184237] text-white text-2xl font-extrabold shadow-sm active:scale-[0.98] transition-all cursor-pointer whitespace-nowrap"
              >
                <Eye className="w-7 h-7" />
                <span>
                  <RubyText text="こたえを みる" />
                </span>
              </button>
            </div>
          ) : (
            <div className="w-full flex flex-col items-center gap-5 fit:gap-3">
              {/* 4-cell Place Value Number Grid: 算数ノートの 1 ページとして方眼の上に置く */}
              <div className={isSpace ? 'w-full flex justify-center' : 'notebook-page fit:py-3.5! w-full flex justify-center'}>
                <NumberGrid
                  counter={counter}
                  weight={item.weight}
                  space={isSpace}
                  animateKey={`${item.id}-${latestEvent?.timestamp ?? 'static'}`}
                />
              </div>

              {/* Giant Japanese Reading */}
              <div className="text-center">
                <div
                  className={`text-4xl sm:text-5xl lg:text-6xl font-extrabold leading-tight break-words ${
                    isSpace ? 'text-[#FFC94D]' : 'text-[#C8323C] redpen-answer'
                  }`}
                >
                  {display.count ? (
                    <>
                      {display.count.approx && (
                        <span className="text-2xl sm:text-3xl lg:text-4xl mr-2">やく</span>
                      )}
                      <RubyText text={display.readingRuby} />
                      <span className="text-2xl sm:text-3xl lg:text-4xl ml-1">
                        <RubyText text={counter} /> あつまると <span className="font-num">1g</span>
                      </span>
                    </>
                  ) : (
                    <>
                      <RubyText text={display.readingRuby} />
                      <span className="font-num text-3xl sm:text-4xl lg:text-5xl ml-2">
                        {display.unit}
                      </span>
                    </>
                  )}
                </div>
                {display.subHelperRuby && (
                  <div
                    className={`text-lg lg:text-xl font-bold mt-1.5 ${
                      isSpace ? 'text-[#86C8FF]' : 'text-[#2A5D84]'
                    }`}
                  >
                    （<RubyText text={display.subHelperRuby} />）
                  </div>
                )}
              </div>

              {/* Unboxed Digit & Worksheet Info Line */}
              <div
                className={`flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-base lg:text-lg font-bold ${
                  isSpace ? 'text-[#AEB8DA]' : 'text-[#55625D]'
                }`}
              >
                {stats.isSubOneGram ? (
                  <>
                    <span>
                      <span className={isSpace ? 'text-[#F2C45E]' : 'text-[#245E4F]'}>
                        <RubyText text="あつめる 数{かず}は " />
                        <b className="font-num text-xl">{stats.integerDigits}</b>
  けた
                      </span>
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      <RubyText text="1gより ずっと 軽{かる}いよ" />
                    </span>
                  </>
                ) : stats.isSubOneKg ? (
                  <>
                    <span>
                      <span className={isSpace ? 'text-[#F2C45E]' : 'text-[#245E4F]'}>
                        0が <b className="font-num text-xl">{stats.zeroCount}</b>こ
                      </span>
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      <RubyText text="1kgより 軽{かる}いよ（gで あらわしたよ）" />
                    </span>
                  </>
                ) : (
                  <>
                    <span>
                      <span className={isSpace ? 'text-[#F2C45E]' : 'text-[#245E4F]'}>
                        0が <b className="font-num text-xl">{stats.zeroCount}</b>こ
                      </span>
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      <RubyText
                        text={`ワークシートは ${stats.integerDigits}ばんの マスから 書{か}く（${stats.integerDigits}けた）`}
                      />
                    </span>
                  </>
                )}
              </div>

              {/* Comparison Block (mirrors attached HTML .cmp) */}
              {item.comparisonText && (
                <div className="w-full pt-3 fit:pt-0 flex flex-col items-center gap-2.5 text-center">
                  <div
                    className={`text-xl lg:text-2xl font-extrabold leading-relaxed ${
                      isSpace ? 'text-[#8EE0A6]' : 'text-[#2E7A4E]'
                    }`}
                  >
                    <RubyText text={item.comparisonText} />
                  </div>
                  {item.comparisonIcon && cmpCount > 0 && (
                    <div
                      className="flex flex-wrap justify-center gap-1.5 max-w-3xl fit:max-w-full leading-none"
                      aria-hidden="true"
                    >
                      {Array.from({ length: cmpCount }).map((_, idx) => (
                        <ItemIcon
                          key={idx}
                          emoji={item.comparisonIcon!}
                          shadow={isSpace ? 'none' : 'sm'}
                          className={cmpIconSizeClass}
                          emojiClassName={cmpEmojiSizeClass}
                        />
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Bottom Source / Estimation Provenance Bar */}
        <div
          className={`relative z-10 pt-4 fit:pt-3 border-t flex flex-wrap items-center justify-between gap-3 text-sm ${
            isSpace ? 'border-[#2E3C70] text-[#AEB8DA]' : 'border-[#D5E0DB] text-[#55625D]'
          }`}
        >
          {item.isEstimated ? (
            <div className="flex flex-col gap-0.5 min-w-0 flex-1">
              <div className={`font-bold flex items-center gap-1.5 ${isSpace ? 'text-[#86C8FF]' : 'text-[#2A5D84]'}`}>
                <Sparkles className="w-4 h-4 shrink-0" />
                <span>
                  <RubyText text="AIによる 独自推定{どくじすいてい}（おおよその 重{おも}さです）" />
                </span>
              </div>
              {item.estimateReason && (
                <p className="text-xs opacity-90">{item.estimateReason}</p>
              )}
              {item.imageUrl && item.imageAttributionUrl && (
                <div className="pt-0.5">
                  <a
                    href={item.imageAttributionUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`inline-flex items-center gap-1 text-xs underline underline-offset-2 transition-colors ${
                      isSpace
                        ? 'text-[#86C8FF] hover:text-white'
                        : 'text-[#55625D] hover:text-[#2A5D84]'
                    }`}
                  >
                    <span>写真出典: Wikipedia</span>
                    <ExternalLink className="w-3 h-3 shrink-0" />
                  </a>
                </div>
              )}
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <BookOpen className="w-4 h-4 shrink-0 opacity-80" />
                <span>
                  <strong className="font-bold">出典:</strong> {item.source}
                </span>
              </div>
              {item.sourceUrl && /^https?:\/\//i.test(item.sourceUrl) && (
                <a
                  href={item.sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`inline-flex items-center gap-1 text-xs font-bold underline underline-offset-2 whitespace-nowrap shrink-0 transition-colors ${
                    isSpace
                      ? 'text-[#86C8FF] hover:text-white'
                      : 'text-[#2A5D84] hover:text-[#1D4F91]'
                  }`}
                >
                  <span>出典URL</span>
                  <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                </a>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <a
              href={buildGoogleSearchUrl(item.plainName)}
              target="_blank"
              rel="noopener noreferrer"
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors whitespace-nowrap shrink-0 ${
                isSpace
                  ? 'bg-[#1B2650] border-[#4A5E9E] text-[#86C8FF] hover:bg-[#25346B] hover:text-white'
                  : 'bg-white border-[#B7C8C1] text-[#1E2A26] hover:border-[#2A5D84] hover:text-[#2A5D84]'
              }`}
            >
              <Search className="w-3.5 h-3.5 shrink-0" />
              <span>Google検索</span>
              <ExternalLink className="w-3 h-3 shrink-0 opacity-75" />
            </a>

            {item.isEstimated && onSaveEstimateToDict && (
              <button
                type="button"
                disabled={isSavedInDict}
                onClick={() => onSaveEstimateToDict(item)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isSavedInDict
                    ? isSpace
                      ? 'bg-[#2E7A4E]/25 text-[#8EE0A6] cursor-default'
                      : 'bg-[#2E7A4E]/15 text-[#2E7A4E] cursor-default'
                    : isSpace
                      ? 'bg-[#2A5D84] hover:bg-[#3A82DB] text-white'
                      : 'bg-white border border-[#2A5D84] text-[#2A5D84] hover:bg-[#2A5D84] hover:text-white'
                }`}
              >
                {isSavedInDict ? (
                  <>
                    <Check className="w-4 h-4" />
                    <span>じしょに とうろくずみ</span>
                  </>
                ) : (
                  <>
                    <BookmarkPlus className="w-4 h-4" />
                    <span>このデータを じしょに ついか</span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      </FitContent>
    </motion.section>
  );
};
