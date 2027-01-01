import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Download, Eye, EyeOff, Maximize2, Minimize2, SlidersHorizontal, Volume2, VolumeX } from 'lucide-react';
import { AiModelSettingsModal } from './components/AiModelSettingsModal';
import { BigNumbersModal } from './components/BigNumbersModal';
import { DictionaryManager } from './components/DictionaryManager';
import { ItemStage } from './components/ItemStage';
import { RankingBoard } from './components/RankingBoard';
import type { RankingSheetProps } from './components/RankingSheet';
import { RubyText } from './components/RubyText';
import { SearchBar } from './components/SearchBar';
import { DEFAULT_WEIGHT_ITEMS } from './data/defaultItems';
import type {
  ItemCategory,
  RankCelebrationType,
  RankEvent,
  RankedEntry,
  RankingSortOrder,
  WeightItem,
  WeightValue,
} from './types';
import {
  playHeavierSound,
  playNewRecordFanfare,
  playRevealSound,
} from './utils/sound';
import { embedImages } from './utils/embedImages';
import { downloadRankingHtml, parseRankingFile, printRanking } from './utils/rankingFile';
import { type RankingScope, entriesInScope } from './utils/rankingView';
import { syncStoredDictionary, syncStoredRanking } from './utils/syncDefaults';
import { fetchFreeItemImage, type FreeItemImage } from './utils/wikiImage';
import { BLOCKED_FRIENDLY_MESSAGE, checkLocalSafety } from './utils/safetyFilter';
import {
  compareWeights,
  findClosestInDictionary,
  normalizeJapaneseQuery,
  parseWeightFromString,
  stripRuby,
} from './utils/weightMath';
import {
  AiError,
  type AiEstimatePayload,
  type AiSettings,
  PROVIDER_LABELS,
  apiKeyOf,
  estimateWeight,
  loadAiSettings,
  modelOf,
  saveAiSettings,
} from './ai';
import { takePasscodeFromHash } from './ai/passcodeLink';
import { COMMERCE_DISCLOSURE_URL, USAGE_FEE_PAGE_URL } from './components/UsageFeeSection';

const STORAGE_DICT_KEY = 'omosa_classroom_dictionary_v13';
const STORAGE_RANKING_KEY = 'omosa_classroom_ranking_v1';

function loadStoredDictionary(): WeightItem[] {
  try {
    const raw = localStorage.getItem(STORAGE_DICT_KEY);
    if (!raw) return DEFAULT_WEIGHT_ITEMS;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return syncStoredDictionary(parsed);
    }
  } catch {
    // Fallback to defaults
  }
  return DEFAULT_WEIGHT_ITEMS;
}

function loadStoredRanking(): RankedEntry[] {
  try {
    const raw = localStorage.getItem(STORAGE_RANKING_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return syncStoredRanking(parsed);
    }
  } catch {
    // Fallback to empty
  }
  return [];
}

const VALID_CATEGORIES = new Set<ItemCategory>([
  'everyday',
  'animal',
  'fictional',
  'vehicle',
  'building',
  'nature',
  'space',
]);

function aiPayloadToWeightItem(
  payload: AiEstimatePayload,
  originalQuery: string,
  freeImage?: FreeItemImage | null
): WeightItem {
  const weight = parseWeightFromString(payload.weightKgString || '1');

  let category: ItemCategory = VALID_CATEGORIES.has(payload.category as ItemCategory)
    ? (payload.category as ItemCategory)
    : 'everyday';
  const isSpace =
    Boolean(payload.isSpace) || (weight.mode === 'integer' && (weight.digits ?? 0) >= 20);
  if (category === 'space' && !isSpace) {
    category = 'everyday';
  }

  const nameWithRuby = payload.nameWithRuby?.trim() || originalQuery;
  const plainName = payload.plainName?.trim() || stripRuby(nameWithRuby);

  return {
    id: `ai-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: nameWithRuby,
    plainName,
    aliases: originalQuery !== plainName ? [originalQuery] : [],
    sub: payload.subWithRuby?.trim() || `${nameWithRuby}の おおよその 重{おも}さ`,
    emoji: payload.emoji?.trim() || '⚖️',
    imageUrl: freeImage?.imageUrl,
    imageAttributionUrl: freeImage?.pageUrl,
    category,
    weight,
    space: isSpace,
    comparisonText: payload.comparisonWithRuby?.trim() || undefined,
    counter: payload.counterWithRuby?.trim() || undefined,
    source: payload.sourceName
      ? `${payload.fromSharedCache ? 'みんなの重さキャッシュ' : 'AI検索推定'}（${payload.sourceName}）`
      : payload.fromSharedCache
        ? 'みんなの重さキャッシュ（AI推定・参考値）'
        : 'AIによる独自推定（参考値）',
    sourceUrl: payload.sourceUrl || undefined,
    isEstimated: true,
    estimateReason: payload.estimateReason?.trim() || undefined,
  };
}

export default function App() {
  const [activeTab, setActiveTab] = useState<'lesson' | 'dictionary'>('lesson');
  const [dictionary, setDictionary] = useState<WeightItem[]>(loadStoredDictionary);
  const [ranking, setRanking] = useState<RankedEntry[]>(loadStoredRanking);
  const [rankingScope, setRankingScope] = useState<RankingScope>('all');
  const [sortOrder, setSortOrder] = useState<RankingSortOrder>('heaviest');
  const [selectedEntryId, setSelectedEntryId] = useState<string | null>(() => {
    const initial = loadStoredRanking();
    return initial[0]?.entryId ?? null;
  });

  const [isGuessMode, setIsGuessMode] = useState(false);
  const [isRevealed, setIsRevealed] = useState(true);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [showBigNumbers, setShowBigNumbers] = useState(false);
  const [showAiSettings, setShowAiSettings] = useState(false);
  const [aiSettings, setAiSettings] = useState<AiSettings>(loadAiSettings);
  const [isFullscreen, setIsFullscreen] = useState(false);

  /** 読み込んだファイルの中身。今のランキングと入れ替えてよいか確認している間だけ入る */
  const [pendingImport, setPendingImport] = useState<RankedEntry[] | null>(null);
  const [isPreparingSheet, setIsPreparingSheet] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [loadingQuery, setLoadingQuery] = useState('');
  const [lastFailedQuery, setLastFailedQuery] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [noticeMessage, setNoticeMessage] = useState<string | null>(null);
  const [latestEvent, setLatestEvent] = useState<RankEvent | null>(null);

  const prevAddedWeightRef = useRef<WeightValue | null>(null);
  const pendingSoundTypeRef = useRef<RankCelebrationType | null>(null);

  // Persist dictionary & ranking locally
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_DICT_KEY, JSON.stringify(dictionary));
    } catch {
      // Ignore storage quota issues
    }
  }, [dictionary]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_RANKING_KEY, JSON.stringify(ranking));
    } catch {
      // Ignore storage quota issues
    }
  }, [ranking]);

  useEffect(() => {
    saveAiSettings(aiSettings);
  }, [aiSettings]);

  // Fullscreen listener
  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const flashNotice = useCallback((msg: string) => {
    setNoticeMessage(msg);
    window.setTimeout(() => {
      setNoticeMessage((prev) => (prev === msg ? null : prev));
    }, 3600);
  }, []);

  // QR用リンク(#pass=...)で開いたら、あいことばを設定に取り込む
  useEffect(() => {
    const applyPasscodeLink = () => {
      const passcode = takePasscodeFromHash();
      if (!passcode) return;
      setAiSettings((prev) => ({ ...prev, passcode }));
      flashNotice('あいことばを せっていしました。');
    };
    applyPasscodeLink();
    window.addEventListener('hashchange', applyPasscodeLink);
    return () => window.removeEventListener('hashchange', applyPasscodeLink);
  }, [flashNotice]);

  const triggerEventSound = useCallback(
    (type: RankCelebrationType) => {
      if (type === 'new-record' || type === 'category-record') {
        playNewRecordFanfare(soundEnabled);
      } else if (type === 'heavier-than-prev' || type === 'lighter-than-prev') {
        playHeavierSound(soundEnabled);
      } else {
        playRevealSound(soundEnabled);
      }
    },
    [soundEnabled]
  );

  // Ranking sorted according to current direction (heaviest-first or lightest-first)
  const sortedRanking = useMemo(() => {
    const copy = [...ranking];
    copy.sort((a, b) =>
      sortOrder === 'heaviest'
        ? compareWeights(b.item.weight, a.item.weight)
        : compareWeights(a.item.weight, b.item.weight)
    );
    return copy;
  }, [ranking, sortOrder]);

  // Add item into ranking sorted according to current mode
  const addItemToRanking = useCallback(
    (item: WeightItem, askedQuery: string) => {
      // Check if same item is already in ranking
      const existing = ranking.find(
        (e) =>
          e.item.id === item.id ||
          normalizeJapaneseQuery(e.item.plainName) === normalizeJapaneseQuery(item.plainName)
      );
      if (existing) {
        setSelectedEntryId(existing.entryId);
        setIsRevealed(true);
        setLatestEvent(null);
        flashNotice(`「${item.plainName}」は すでに ランキングに はいっています！`);
        playRevealSound(soundEnabled);
        return;
      }

      const prevTop = sortedRanking[0]?.item.weight ?? null;
      const prevCategoryEntries = sortedRanking.filter((e) => e.item.category === item.category);
      const prevCategoryTop = prevCategoryEntries[0]?.item.weight ?? null;
      const prevAdded = prevAddedWeightRef.current;

      const newEntry: RankedEntry = {
        entryId: `entry-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        item,
        addedAt: Date.now(),
        askedQuery,
      };

      const nextRanking = [...ranking, newEntry].sort((a, b) =>
        compareWeights(b.item.weight, a.item.weight)
      );
      const nextSortedForOrder = [...nextRanking].sort((a, b) =>
        sortOrder === 'heaviest'
          ? compareWeights(b.item.weight, a.item.weight)
          : compareWeights(a.item.weight, b.item.weight)
      );
      const newRank = nextSortedForOrder.findIndex((e) => e.entryId === newEntry.entryId) + 1;
      const nextCategoryRanking = nextSortedForOrder.filter(
        (e) => e.item.category === item.category
      );
      const newCategoryRank =
        nextCategoryRanking.findIndex((e) => e.entryId === newEntry.entryId) + 1;

      const isBetterThan = (candidate: WeightValue, target: WeightValue) =>
        sortOrder === 'heaviest'
          ? compareWeights(candidate, target) > 0
          : compareWeights(candidate, target) < 0;

      let eventType: RankCelebrationType = 'ranked';
      if (ranking.length === 0) {
        eventType = 'first';
      } else if (prevTop && isBetterThan(item.weight, prevTop)) {
        eventType = 'new-record';
      } else if (prevCategoryTop && isBetterThan(item.weight, prevCategoryTop)) {
        eventType = 'category-record';
      } else if (prevAdded && isBetterThan(item.weight, prevAdded)) {
        eventType = sortOrder === 'heaviest' ? 'heavier-than-prev' : 'lighter-than-prev';
      }

      prevAddedWeightRef.current = item.weight;
      setRanking(nextRanking);
      setSelectedEntryId(newEntry.entryId);
      setRankingScope((prevScope) =>
        prevScope === 'all' || prevScope === item.category ? prevScope : 'all'
      );
      setLatestEvent({
        entryId: newEntry.entryId,
        rank: newRank,
        total: nextSortedForOrder.length,
        categoryRank: newCategoryRank,
        categoryTotal: nextCategoryRanking.length,
        category: item.category,
        type: eventType,
        sortOrder,
        itemName: item.plainName,
        timestamp: Date.now(),
      });

      if (isGuessMode) {
        setIsRevealed(false);
        pendingSoundTypeRef.current = eventType;
      } else {
        setIsRevealed(true);
        pendingSoundTypeRef.current = null;
        triggerEventSound(eventType);
      }
    },
    [ranking, sortedRanking, sortOrder, isGuessMode, flashNotice, soundEnabled, triggerEventSound]
  );

  const handleSubmitQuery = useCallback(
    async (rawQuery: string) => {
      const query = rawQuery.trim();
      if (!query) return;

      setErrorMessage(null);
      setLastFailedQuery(null);

      // 0. 教育上の安全フィルタを最優先で実行（辞書の部分一致誤爆も防止）
      const safety = checkLocalSafety(query);
      if (!safety.allowed) {
        setErrorMessage(
          safety.reason === 'too-long'
            ? 'もう少し みじかい ことばで 入れてみてね。'
            : BLOCKED_FRIENDLY_MESSAGE
        );
        return;
      }

      // 1. Try exact or close match in preloaded / custom dictionary first (instant, cited)
      const matched = findClosestInDictionary(dictionary, query);
      if (matched) {
        if (
          matched.matchType === 'close' &&
          normalizeJapaneseQuery(query) !== normalizeJapaneseQuery(matched.item.plainName)
        ) {
          flashNotice(`「${query}」に近い「${matched.item.plainName}」を じしょから 表示しました！`);
        }
        addItemToRanking(matched.item, query);
        return;
      }

      // 2. 辞書にない語は AI(Gemini / Claude)でブラウザから直接推定する
      //    並行して Wikipedia / Wikimedia のフリー写真も自動検索する（失敗しても絵文字にフォールバック）
      setIsLoading(true);
      setLoadingQuery(query);
      try {
        const imagePromise = fetchFreeItemImage(query).catch(() => null);
        const estimate = await estimateWeight(aiSettings, query);
        let freeImage = await imagePromise;
        const resolvedPlainName = estimate.plainName?.trim() || stripRuby(estimate.nameWithRuby?.trim() || query);
        if (!freeImage && resolvedPlainName && resolvedPlainName !== query) {
          freeImage = await fetchFreeItemImage(resolvedPlainName).catch(() => null);
        }
        addItemToRanking(aiPayloadToWeightItem(estimate, query, freeImage), query);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : '通信エラーが おきました。もういちど ためしてください。';
        const retryable = !(err instanceof AiError) || err.retryable;
        setLastFailedQuery(retryable ? query : null);
        setErrorMessage(msg);
        if (err instanceof AiError && (err.kind === 'no-key' || err.kind === 'passcode' || err.kind === 'auth')) {
          setShowAiSettings(true);
        }
      } finally {
        setIsLoading(false);
        setLoadingQuery('');
      }
    },
    [dictionary, addItemToRanking, flashNotice, aiSettings]
  );

  const handleReveal = () => {
    setIsRevealed(true);
    if (pendingSoundTypeRef.current) {
      triggerEventSound(pendingSoundTypeRef.current);
      pendingSoundTypeRef.current = null;
    } else {
      playRevealSound(soundEnabled);
    }
  };

  const handleSelectEntry = (entryId: string) => {
    setSelectedEntryId(entryId);
    setIsRevealed(true);
  };

  const handleRemoveEntry = (entryId: string) => {
    const next = ranking.filter((e) => e.entryId !== entryId);
    setRanking(next);
    if (selectedEntryId === entryId) {
      setSelectedEntryId(next[0]?.entryId ?? null);
    }
  };

  const handleClearRanking = () => {
    setRanking([]);
    setSelectedEntryId(null);
    setLatestEvent(null);
    prevAddedWeightRef.current = null;
    flashNotice('ランキングを クリア しました。');
  };

  /** 画面と同じ並び・分野の紙面を用意する。画像の取得に時間がかかるので、その間はボタンを止める */
  const withRankingSheet = async (use: (sheet: RankingSheetProps) => void | Promise<void>) => {
    setIsPreparingSheet(true);
    setErrorMessage(null);
    try {
      const inScope = entriesInScope(sortedRanking, rankingScope);
      const scope = inScope.length > 0 ? rankingScope : 'all';
      const entries = inScope.length > 0 ? inScope : sortedRanking;
      const images = await embedImages(entries);
      await use({ entries, scope, sortOrder, images, date: new Date() });
    } catch {
      setErrorMessage('ランキングの 紙面を つくれませんでした。もういちど ためしてください。');
    } finally {
      setIsPreparingSheet(false);
    }
  };

  const handlePrintRanking = () => withRankingSheet(printRanking);

  const handleExportRanking = () =>
    withRankingSheet((sheet) => {
      downloadRankingHtml(sheet, ranking);
      flashNotice('ランキングを ファイルに 書き出しました！');
    });

  const replaceRanking = (entries: RankedEntry[]) => {
    setRanking(entries);
    setSelectedEntryId(entries[0].entryId);
    setIsRevealed(true);
    setLatestEvent(null);
    setPendingImport(null);
    flashNotice(`${entries.length}件の ランキングを 読み込みました！`);
  };

  const handleImportRanking = async (file: File) => {
    try {
      const sorted = syncStoredRanking(parseRankingFile(await file.text()));
      setErrorMessage(null);
      if (ranking.length > 0) {
        setPendingImport(sorted);
      } else {
        replaceRanking(sorted);
      }
    } catch (err: unknown) {
      setErrorMessage(
        err instanceof Error ? err.message : 'ファイルの 読み込みに しっぱいしました。'
      );
    }
  };

  // Dictionary CRUD handlers
  const handleSaveDictionaryItem = (item: WeightItem) => {
    setDictionary((prev) => {
      const idx = prev.findIndex((x) => x.id === item.id);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = item;
        return copy;
      }
      return [...prev, item];
    });
    // Also reflect edits in currently ranked items if same ID
    setRanking((prev) =>
      prev
        .map((entry) => (entry.item.id === item.id ? { ...entry, item } : entry))
        .sort((a, b) => compareWeights(b.item.weight, a.item.weight))
    );
    flashNotice(`「${item.plainName}」を じしょに 保存しました。`);
  };

  const handleDeleteDictionaryItem = (id: string) => {
    setDictionary((prev) => prev.filter((x) => x.id !== id));
    flashNotice('じしょから 削除しました。');
  };

  const handleResetDictionary = () => {
    setDictionary(DEFAULT_WEIGHT_ITEMS);
    flashNotice('じしょを 初期データに もどしました。');
  };

  const handleSaveEstimateToDict = (estimatedItem: WeightItem) => {
    const newItem: WeightItem = {
      ...estimatedItem,
      id: `saved-${Date.now()}`,
      source: estimatedItem.estimateReason
        ? `AI推定を登録（${estimatedItem.estimateReason}）`
        : 'AI推定よりじしょ登録',
      isCustom: true,
    };
    handleSaveDictionaryItem(newItem);
  };

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  };

  const selectedIndex = useMemo(
    () => sortedRanking.findIndex((e) => e.entryId === selectedEntryId),
    [sortedRanking, selectedEntryId]
  );
  const selectedEntry = selectedIndex >= 0 ? sortedRanking[selectedIndex] : null;
  const selectedRank = selectedIndex >= 0 ? selectedIndex + 1 : null;

  const { selectedCategoryRank, selectedCategoryTotal } = useMemo(() => {
    if (!selectedEntry) {
      return { selectedCategoryRank: null, selectedCategoryTotal: 0 };
    }
    const sameCat = sortedRanking.filter((e) => e.item.category === selectedEntry.item.category);
    const catIdx = sameCat.findIndex((e) => e.entryId === selectedEntry.entryId);
    return {
      selectedCategoryRank: catIdx >= 0 ? catIdx + 1 : null,
      selectedCategoryTotal: sameCat.length,
    };
  }, [sortedRanking, selectedEntry]);

  const isSelectedSavedInDict = useMemo(() => {
    if (!selectedEntry) return false;
    const norm = normalizeJapaneseQuery(selectedEntry.item.plainName);
    return dictionary.some((d) => normalizeJapaneseQuery(d.plainName) === norm);
  }, [selectedEntry, dictionary]);

  const fitToScreen = isFullscreen && activeTab === 'lesson';

  return (
    <div
      className={`min-h-screen text-[#1E2A26] flex flex-col fit:h-dvh fit:min-h-0 fit:overflow-hidden ${
        fitToScreen ? 'fit-screen' : ''
      }`}
    >
      {/* Top Bar Contract: 3 clean zones separated by gap-8 */}
      <header className="sticky top-0 z-40 bg-white/92 backdrop-blur-sm border-b border-[#D5E0DB]">
        <div className="max-w-[1380px] fit:max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-3 sm:gap-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('lesson')}
            className="text-lg sm:text-xl lg:text-2xl font-extrabold tracking-tight text-[#1E2A26] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RubyText text="ものとその重{おも}さ" />
          </button>

          {/* Zone 2: Clean single-line text navigation links */}
          <nav className="flex items-center gap-4 lg:gap-8 text-sm lg:text-base font-bold">
            <button
              type="button"
              onClick={() => setActiveTab('lesson')}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'lesson'
                  ? 'border-[#245E4F] text-[#1E2A26]'
                  : 'border-transparent text-[#55625D] hover:text-[#1E2A26]'
              }`}
            >
              ランキング
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('dictionary')}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'dictionary'
                  ? 'border-[#245E4F] text-[#1E2A26]'
                  : 'border-transparent text-[#55625D] hover:text-[#1E2A26]'
              }`}
            >
              データ管理
            </button>
            <button
              type="button"
              onClick={() => setShowBigNumbers(true)}
              className="py-1 border-b-2 border-transparent text-[#55625D] hover:text-[#1E2A26] transition-colors whitespace-nowrap shrink-0 cursor-pointer hidden sm:inline-block"
            >
              大きな数のなまえ
            </button>
            <a
              href="/worksheet/omosa-worksheet.pdf"
              download="重さしらべワークシート.pdf"
              className="hidden md:inline-flex items-center gap-1.5 py-1 border-b-2 border-transparent text-[#55625D] hover:text-[#1E2A26] transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
              ワークシート
            </a>
          </nav>

          {/* Zone 3: 1 primary action */}
          <div className="shrink-0">
            <button
              type="button"
              onClick={toggleFullscreen}
              aria-label={isFullscreen ? "全画面をもどす" : "全画面にする"}
              className="inline-flex items-center gap-2 px-3 sm:px-4 py-2 rounded-xl bg-[#1E2A26] hover:bg-[#2E3B36] text-white text-xs sm:text-sm font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isFullscreen ? (
                <>
                  <Minimize2 className="w-4 h-4 shrink-0" />
                  <span className="hidden sm:inline">もどす</span>
                </>
              ) : (
                <>
                  <Maximize2 className="w-4 h-4 shrink-0" />
                  <span className="hidden sm:inline">ぜんがめん</span>
                </>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="flex-1 max-w-[1380px] fit:max-w-[1600px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-5 lg:py-6 fit:py-3 flex flex-col gap-5 fit:gap-3 fit:min-h-0">
        {noticeMessage && (
          <div
            role="status"
            className="px-4 py-2.5 rounded-xl bg-[#E7F2EB] border border-[#BBDCC6] text-[#24623D] text-sm font-bold"
          >
            {noticeMessage}
          </div>
        )}

        {activeTab === 'lesson' ? (
          <>
            {/* Classroom Input & Toolbar Row */}
            <div className="flex flex-col lg:flex-row lg:items-start gap-3">
              <div className="flex-1 min-w-0">
                <SearchBar
                  onSubmitQuery={handleSubmitQuery}
                  isLoading={isLoading}
                  errorMessage={errorMessage}
                  onClearError={() => {
                    setErrorMessage(null);
                    setLastFailedQuery(null);
                  }}
                  onRetry={
                    lastFailedQuery ? () => handleSubmitQuery(lastFailedQuery) : undefined
                  }
                />
              </div>

              {/* Workspace Controls (Guess Mode + Sound) */}
              <div className="flex items-center gap-2 shrink-0 lg:pt-1.5">
                <button
                  type="button"
                  onClick={() => {
                    const next = !isGuessMode;
                    setIsGuessMode(next);
                    if (!next) setIsRevealed(true);
                  }}
                  aria-pressed={isGuessMode}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-3 rounded-xl border text-sm font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    isGuessMode
                      ? 'bg-[#2A5D84] border-[#2A5D84] text-white'
                      : 'bg-white border-[#B7C8C1] text-[#55625D] hover:text-[#1E2A26]'
                  }`}
                >
                  {isGuessMode ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  <span>よそうモード</span>
                </button>

                <button
                  type="button"
                  onClick={() => setSoundEnabled((prev) => !prev)}
                  aria-pressed={soundEnabled}
                  aria-label={soundEnabled ? '効果音をオフにする' : '効果音をオンにする'}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-3 rounded-xl border text-sm font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    soundEnabled
                      ? 'bg-white border-[#B7C8C1] text-[#1E2A26] hover:border-[#245E4F]'
                      : 'bg-[#EAF1ED] border-[#B7C8C1] text-[#87938E]'
                  }`}
                >
                  {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
                  <span>おと</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowAiSettings(true)}
                  title={`${PROVIDER_LABELS[aiSettings.provider]}: ${modelOf(aiSettings)}`}
                  aria-label="AI設定をひらく"
                  className={`inline-flex items-center gap-1.5 px-3.5 py-3 rounded-xl border text-sm font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    !apiKeyOf(aiSettings) && !aiSettings.passcode
                      ? 'bg-[#E4EFEA] border-[#245E4F] text-[#184237]'
                      : 'bg-white border-[#B7C8C1] text-[#55625D] hover:text-[#1E2A26] hover:border-[#245E4F]'
                  }`}
                >
                  <SlidersHorizontal className="w-4 h-4" />
                  <span>AIせってい</span>
                </button>
              </div>
            </div>

            {/* Two-Zone Classroom Sandbox Layout (65% Stage / 35% Ranking Board) */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch flex-1 fit:min-h-0 fit:grid-rows-[minmax(0,1fr)]">
              <div className="lg:col-span-8 flex flex-col fit:min-h-0">
                <ItemStage
                  fitToScreen={fitToScreen}
                  item={selectedEntry?.item ?? null}
                  rank={selectedRank}
                  totalRanked={sortedRanking.length}
                  categoryRank={selectedCategoryRank}
                  categoryTotal={selectedCategoryTotal}
                  sortOrder={sortOrder}
                  isGuessMode={isGuessMode}
                  isRevealed={isRevealed}
                  onReveal={handleReveal}
                  onQuickPick={handleSubmitQuery}
                  onSaveEstimateToDict={handleSaveEstimateToDict}
                  isSavedInDict={isSelectedSavedInDict}
                  latestEvent={
                    latestEvent && latestEvent.entryId === selectedEntryId
                      ? latestEvent
                      : null
                  }
                  isLoading={isLoading}
                  loadingQuery={loadingQuery}
                />
              </div>

              <div className="lg:col-span-4 flex flex-col fit:min-h-0">
                <RankingBoard
                  entries={sortedRanking}
                  activeScope={rankingScope}
                  onChangeScope={setRankingScope}
                  sortOrder={sortOrder}
                  onChangeSortOrder={setSortOrder}
                  selectedEntryId={selectedEntryId}
                  latestEvent={latestEvent}
                  onSelectEntry={handleSelectEntry}
                  onRemoveEntry={handleRemoveEntry}
                  isPreparingSheet={isPreparingSheet}
                  onPrint={handlePrintRanking}
                  onExport={handleExportRanking}
                  onImport={handleImportRanking}
                  pendingImportCount={pendingImport?.length ?? null}
                  onConfirmImport={() => pendingImport && replaceRanking(pendingImport)}
                  onCancelImport={() => setPendingImport(null)}
                  onClearAll={handleClearRanking}
                />
              </div>
            </div>
          </>
        ) : (
          <DictionaryManager
            items={dictionary}
            onSaveItem={handleSaveDictionaryItem}
            onDeleteItem={handleDeleteDictionaryItem}
            onResetDefaults={handleResetDictionary}
            onSendToStage={(item) => {
              setActiveTab('lesson');
              addItemToRanking(item, item.plainName);
            }}
          />
        )}
      </main>

      <footer className="max-w-[1380px] fit:max-w-[1600px] w-full mx-auto px-4 sm:px-6 lg:px-8 pb-6 pt-2 fit:pb-2 fit:pt-0 text-xs text-[#55625D] flex flex-wrap items-center justify-between gap-x-6 gap-y-1">
        <span>重さのデータは出典つきの辞書から表示します。辞書にないものは AI が推定します。</span>
        <span className="flex flex-wrap gap-x-4 gap-y-1">
          <a
            href={USAGE_FEE_PAGE_URL}
            className="font-bold text-[#245E4F] underline-offset-2 hover:underline"
          >
            検索AI利用料（先生・保護者の方へ）
          </a>
          <a
            href={COMMERCE_DISCLOSURE_URL}
            className="font-bold text-[#245E4F] underline-offset-2 hover:underline"
          >
            特定商取引法に基づく表記
          </a>
          <a
            href="https://yubisaki.katahimo.com/"
            className="font-bold text-[#245E4F] underline-offset-2 hover:underline"
          >
            ゆびさき理科室
          </a>
        </span>
      </footer>

      <BigNumbersModal
        open={showBigNumbers}
        onClose={() => setShowBigNumbers(false)}
      />

      <AiModelSettingsModal
        open={showAiSettings}
        onClose={() => setShowAiSettings(false)}
        settings={aiSettings}
        onSave={(next) => {
          setAiSettings(next);
          flashNotice('AI設定を保存しました。');
        }}
      />
    </div>
  );
}
