import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Eye, EyeOff, Maximize2, Minimize2, SlidersHorizontal, Volume2, VolumeX } from 'lucide-react';
import { AiModelSettingsModal } from './components/AiModelSettingsModal';
import { BigNumbersModal } from './components/BigNumbersModal';
import { DictionaryManager } from './components/DictionaryManager';
import { ItemStage } from './components/ItemStage';
import { RankingBoard, type RankingScope } from './components/RankingBoard';
import { RubyText } from './components/RubyText';
import { SearchBar } from './components/SearchBar';
import { DEFAULT_WEIGHT_ITEMS } from './data/defaultItems';
import type {
  ItemCategory,
  RankCelebrationType,
  RankEvent,
  RankedEntry,
  RankingExportFile,
  RankingSortOrder,
  WeightItem,
  WeightValue,
} from './types';
import {
  playHeavierSound,
  playNewRecordFanfare,
  playRevealSound,
} from './utils/sound';
import {
  compareWeights,
  findClosestInDictionary,
  normalizeJapaneseQuery,
  parseWeightFromString,
  stripRuby,
} from './utils/weightMath';

const STORAGE_DICT_KEY = 'omosa_classroom_dictionary_v10';
const STORAGE_RANKING_KEY = 'omosa_classroom_ranking_v1';
const STORAGE_MODEL_KEY = 'omosa_ai_model_v1';
const DEFAULT_AI_MODEL = 'gemini-3.5-flash-lite';

function loadStoredModel(): string {
  try {
    const raw = localStorage.getItem(STORAGE_MODEL_KEY)?.trim();
    if (raw) return raw;
  } catch {
    // Fallback to default model
  }
  return DEFAULT_AI_MODEL;
}

interface AiEstimatePayload {
  nameWithRuby: string;
  plainName: string;
  subWithRuby: string;
  emoji: string;
  category: string;
  weightKgString: string;
  isSpace: boolean;
  comparisonWithRuby: string;
  estimateReason: string;
}

function loadStoredDictionary(): WeightItem[] {
  try {
    const raw = localStorage.getItem(STORAGE_DICT_KEY);
    if (!raw) return DEFAULT_WEIGHT_ITEMS;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed;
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
      const defaultsById = new Map(DEFAULT_WEIGHT_ITEMS.map((item) => [item.id, item]));
      return parsed.map((entry: RankedEntry) => {
        if (!entry?.item || entry.item.isEstimated || entry.item.isCustom) return entry;
        const latest = defaultsById.get(entry.item.id);
        return latest ? { ...entry, item: latest } : entry;
      });
    }
  } catch {
    // Fallback to empty
  }
  return [];
}

const VALID_CATEGORIES = new Set<ItemCategory>([
  'everyday',
  'animal',
  'vehicle',
  'building',
  'nature',
  'space',
]);

function aiPayloadToWeightItem(payload: AiEstimatePayload, originalQuery: string): WeightItem {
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
    category,
    weight,
    space: isSpace,
    comparisonText: payload.comparisonWithRuby?.trim() || undefined,
    source: 'AIによる独自推定（参考値）',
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
  const [selectedModel, setSelectedModel] = useState<string>(loadStoredModel);
  const [isFullscreen, setIsFullscreen] = useState(false);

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
    try {
      localStorage.setItem(STORAGE_MODEL_KEY, selectedModel);
    } catch {
      // Ignore storage quota issues
    }
  }, [selectedModel]);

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

      // 2. Fallback to server-side Gemini AI estimation
      setIsLoading(true);
      setLoadingQuery(query);
      try {
        const res = await fetch('/api/estimate-weight', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ query, model: selectedModel }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data?.error || '重さの推定に しっぱい しました。');
        }
        const estimatedItem = aiPayloadToWeightItem(data.estimate as AiEstimatePayload, query);
        addItemToRanking(estimatedItem, query);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : '通信エラーが おきました。もういちど ためしてください。';
        setLastFailedQuery(query);
        setErrorMessage(msg);
      } finally {
        setIsLoading(false);
        setLoadingQuery('');
      }
    },
    [dictionary, addItemToRanking, flashNotice, selectedModel]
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

  const handleExportRanking = () => {
    const payload: RankingExportFile = {
      version: 1,
      exportedAt: new Date().toISOString(),
      appName: 'ものとその重さ ランキング',
      entries: ranking,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const dateStr = new Date().toISOString().slice(0, 10);
    const a = document.createElement('a');
    a.href = url;
    a.download = `omosa-ranking-${dateStr}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    flashNotice('ランキングを ファイルに 書き出しました！');
  };

  const handleImportRanking = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        const rawEntries: RankedEntry[] = Array.isArray(parsed)
          ? parsed
          : Array.isArray(parsed?.entries)
            ? parsed.entries
            : null;
        if (!rawEntries) {
          throw new Error('ファイルの けいしきが ちがいます。');
        }
        const valid = rawEntries.filter(
          (e) => e && typeof e.entryId === 'string' && e.item && e.item.weight
        );
        if (valid.length === 0) {
          throw new Error('よみこめる ランキングデータが ありませんでした。');
        }
        const sorted = [...valid].sort((a, b) =>
          compareWeights(b.item.weight, a.item.weight)
        );
        setRanking(sorted);
        setSelectedEntryId(sorted[0].entryId);
        setIsRevealed(true);
        setLatestEvent(null);
        setErrorMessage(null);
        flashNotice(`${sorted.length}件の ランキングを 読み込みました！`);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'ファイルの 読み込みに しっぱいしました。';
        setErrorMessage(msg);
      }
    };
    reader.readAsText(file);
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

  return (
    <div className="min-h-screen bg-[#FFF8E8] text-[#2A2A2A] flex flex-col">
      {/* Top Bar Contract: 3 clean zones separated by gap-8 */}
      <header className="sticky top-0 z-40 bg-[#FFF8E8]/95 backdrop-blur-xs border-b border-[#E2D5B9]">
        <div className="max-w-[1380px] mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('lesson')}
            className="text-xl lg:text-2xl font-extrabold tracking-tight text-[#2A2A2A] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RubyText text="ものとその重{おも}さ" />
          </button>

          {/* Zone 2: Clean single-line text navigation links */}
          <nav className="flex items-center gap-6 sm:gap-8 text-sm lg:text-base font-bold">
            <button
              type="button"
              onClick={() => setActiveTab('lesson')}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'lesson'
                  ? 'border-[#E8731A] text-[#2A2A2A]'
                  : 'border-transparent text-[#6B6257] hover:text-[#2A2A2A]'
              }`}
            >
              ランキング
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('dictionary')}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'dictionary'
                  ? 'border-[#E8731A] text-[#2A2A2A]'
                  : 'border-transparent text-[#6B6257] hover:text-[#2A2A2A]'
              }`}
            >
              データ管理
            </button>
            <button
              type="button"
              onClick={() => setShowBigNumbers(true)}
              className="py-1 border-b-2 border-transparent text-[#6B6257] hover:text-[#2A2A2A] transition-colors whitespace-nowrap shrink-0 cursor-pointer hidden sm:inline-block"
            >
              大きな数のなまえ
            </button>
          </nav>

          {/* Zone 3: 1 primary action */}
          <div className="shrink-0">
            <button
              type="button"
              onClick={toggleFullscreen}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#2A2A2A] hover:bg-[#3F3A33] text-white text-xs sm:text-sm font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isFullscreen ? (
                <>
                  <Minimize2 className="w-4 h-4 shrink-0" />
                  <span>もどす</span>
                </>
              ) : (
                <>
                  <Maximize2 className="w-4 h-4 shrink-0" />
                  <span>ぜんがめん</span>
                </>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="flex-1 max-w-[1380px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-5 lg:py-6 flex flex-col gap-5">
        {noticeMessage && (
          <div
            role="status"
            className="px-4 py-2.5 rounded-xl bg-[#EEF8F1] border border-[#BFE3CA] text-[#1D733F] text-sm font-bold"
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
                      ? 'bg-[#2C6FC2] border-[#2C6FC2] text-white'
                      : 'bg-white border-[#DECFA8] text-[#6B6257] hover:text-[#2A2A2A]'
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
                      ? 'bg-white border-[#DECFA8] text-[#2A2A2A] hover:border-[#E8731A]'
                      : 'bg-[#F3EAD5] border-[#DECFA8] text-[#8C8170]'
                  }`}
                >
                  {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
                  <span>おと</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowAiSettings(true)}
                  title={`現在のAIモデル: ${selectedModel}`}
                  aria-label="AIモデル設定をひらく"
                  className={`inline-flex items-center gap-1.5 px-3.5 py-3 rounded-xl border text-sm font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    selectedModel !== DEFAULT_AI_MODEL
                      ? 'bg-[#FFF3E2] border-[#E8731A] text-[#C85A0A]'
                      : 'bg-white border-[#DECFA8] text-[#6B6257] hover:text-[#2A2A2A] hover:border-[#E8731A]'
                  }`}
                >
                  <SlidersHorizontal className="w-4 h-4" />
                  <span>AIモデル</span>
                </button>
              </div>
            </div>

            {/* Two-Zone Classroom Sandbox Layout (65% Stage / 35% Ranking Board) */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch flex-1">
              <div className="lg:col-span-8 flex flex-col">
                <ItemStage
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

              <div className="lg:col-span-4 flex flex-col">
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
                  onExport={handleExportRanking}
                  onImport={handleImportRanking}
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

      <BigNumbersModal
        open={showBigNumbers}
        onClose={() => setShowBigNumbers(false)}
      />

      <AiModelSettingsModal
        open={showAiSettings}
        onClose={() => setShowAiSettings(false)}
        selectedModel={selectedModel}
        defaultModel={DEFAULT_AI_MODEL}
        onSelectModel={(modelId) => {
          setSelectedModel(modelId);
          flashNotice(`AIモデルを「${modelId}」に設定しました。`);
        }}
      />
    </div>
  );
}
