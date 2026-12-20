import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Cloud,
  Edit3,
  ExternalLink,
  KeyRound,
  Lock,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import {
  deleteSharedEstimate,
  listSharedEstimates,
  type SharedEstimateRecord,
} from '../ai/serverClient';
import { counterOf } from '../data/counters';
import { CATEGORY_LABELS } from '../data/defaultItems';
import type { ItemCategory, WeightItem, WeightValue } from '../types';
import {
  buildGoogleSearchUrl,
  compareWeights,
  formatWeightCompactPlain,
  normalizeJapaneseQuery,
  parseWeightFromString,
  stripRuby,
} from '../utils/weightMath';
import { NumberGrid } from './NumberGrid';
import { RubyText } from './RubyText';
import { ItemIcon } from './ItemIcon';

interface DictionaryManagerProps {
  items: WeightItem[];
  onSaveItem: (item: WeightItem) => void;
  onDeleteItem: (id: string) => void;
  onResetDefaults: () => void;
  onSendToStage: (item: WeightItem) => void;
}

const EMOJI_PRESETS = [
  '🍎', '🥛', '🎒', '🧒', '🐶', '🐱', '🐘', '🐋', '🦖', '🚗',
  '🚒', '🚄', '✈️', '🚢', '🗼', '🏫', '🗻', '🌕', '🌍', '☀️',
  '🌌', '⚽', '🎹', '🍉', '🐜', '🚀', '🤖', '📦',
];

interface EditorFormState {
  id: string;
  name: string;
  aliasesText: string;
  sub: string;
  emoji: string;
  category: ItemCategory;
  weightInputMode: 'simple' | 'large';
  simpleKg: string;
  mantissa: string;
  digits: string;
  space: boolean;
  comparisonText: string;
  counter: string;
  source: string;
  sourceUrl: string;
  isEstimated: boolean;
}

function itemToForm(item: WeightItem): EditorFormState {
  const isLarge =
    item.weight.mode === 'integer' && (item.weight.digits ?? 1) >= 8;
  let simpleKg = '1';
  if (item.weight.mode === 'decimal') {
    simpleKg = String(item.weight.decimalKg ?? 1);
  } else if (!isLarge) {
    const m = item.weight.mantissa ?? '1';
    const d = Math.max(m.length, item.weight.digits ?? m.length);
    simpleKg = m + '0'.repeat(d - m.length);
  }
  return {
    id: item.id,
    name: item.name,
    aliasesText: item.aliases.join(', '),
    sub: item.sub,
    emoji: item.emoji,
    category: item.category,
    weightInputMode: isLarge ? 'large' : 'simple',
    simpleKg,
    mantissa: item.weight.mantissa ?? '1',
    digits: String(item.weight.digits ?? 9),
    space: Boolean(item.space),
    comparisonText: item.comparisonText ?? '',
    counter: item.counter ?? '',
    source: item.source,
    sourceUrl: item.sourceUrl ?? '',
    isEstimated: item.isEstimated,
  };
}

function createEmptyForm(): EditorFormState {
  return {
    id: `custom-${Date.now()}`,
    name: '',
    aliasesText: '',
    sub: '',
    emoji: '📦',
    category: 'everyday',
    weightInputMode: 'simple',
    simpleKg: '10',
    mantissa: '1',
    digits: '10',
    space: false,
    comparisonText: '',
    counter: '',
    source: '先生・クラスで登録',
    sourceUrl: '',
    isEstimated: false,
  };
}

function buildWeightFromForm(form: EditorFormState): WeightValue {
  if (form.weightInputMode === 'large') {
    const cleanM = form.mantissa.replace(/[^0-9]/g, '').replace(/^0+/, '') || '1';
    const parsedD = parseInt(form.digits, 10);
    const digits = Math.max(cleanM.length, Math.min(72, Number.isFinite(parsedD) ? parsedD : cleanM.length));
    return { mode: 'integer', mantissa: cleanM, digits };
  }
  const raw = form.simpleKg.trim();
  const num = Number(raw);
  if (!raw || !Number.isFinite(num) || num <= 0) {
    return { mode: 'integer', mantissa: '1', digits: 1 };
  }
  return parseWeightFromString(raw);
}

export const DictionaryManager: React.FC<DictionaryManagerProps> = ({
  items,
  onSaveItem,
  onDeleteItem,
  onResetDefaults,
  onSendToStage,
}) => {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [viewMode, setViewMode] = useState<'local' | 'shared'>('local');
  const [editingForm, setEditingForm] = useState<EditorFormState | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null);

  // Firestore 共有キャッシュ一覧 & 簡易管理者モード
  const [sharedItems, setSharedItems] = useState<SharedEstimateRecord[]>([]);
  const [sharedLoading, setSharedLoading] = useState(false);
  const [sharedError, setSharedError] = useState<string | null>(null);
  const [adminConfigured, setAdminConfigured] = useState(false);
  const [adminUnlocked, setAdminUnlocked] = useState(false);
  const [adminInput, setAdminInput] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [adminStatusMsg, setAdminStatusMsg] = useState<string | null>(null);
  const [deletingSharedKey, setDeletingSharedKey] = useState<string | null>(null);

  const loadSharedCache = useCallback(async () => {
    setSharedLoading(true);
    setSharedError(null);
    try {
      const res = await listSharedEstimates();
      setSharedItems(res.items);
      setAdminConfigured(res.adminConfigured);
    } catch (e) {
      setSharedError(e instanceof Error ? e.message : '共有キャッシュを読み込めませんでした。');
    } finally {
      setSharedLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSharedCache();
  }, [loadSharedCache]);

  const filteredSharedItems = useMemo(() => {
    const norm = normalizeJapaneseQuery(search);
    return [...sharedItems]
      .filter((rec) => {
        if (categoryFilter !== 'all' && rec.estimate.category !== categoryFilter) {
          return false;
        }
        if (!norm) return true;
        const fields = [rec.query, rec.estimate.plainName, rec.sourceName || ''];
        return fields.some((f) => normalizeJapaneseQuery(f).includes(norm));
      })
      .sort((a, b) =>
        compareWeights(
          parseWeightFromString(a.estimate.weightKgString || '1'),
          parseWeightFromString(b.estimate.weightKgString || '1')
        )
      );
  }, [sharedItems, search, categoryFilter]);

  const handleUnlockAdmin = (e: React.FormEvent) => {
    e.preventDefault();
    const pw = adminInput.trim();
    if (!pw) return;
    setAdminPassword(pw);
    setAdminUnlocked(true);
    setAdminStatusMsg(null);
  };

  const handleLockAdmin = () => {
    setAdminUnlocked(false);
    setAdminPassword('');
    setAdminInput('');
    setAdminStatusMsg(null);
  };

  const handleDeleteShared = async (key: string) => {
    setDeletingSharedKey(key);
    setAdminStatusMsg(null);
    const res = await deleteSharedEstimate(key, adminPassword);
    setDeletingSharedKey(null);
    if (res.ok) {
      setSharedItems((prev) => prev.filter((r) => r.key !== key));
      setAdminStatusMsg('共有キャッシュを削除しました。');
    } else {
      setAdminStatusMsg(res.message);
      if (res.message.includes('パスワード')) {
        setAdminUnlocked(false);
      }
    }
  };

  const sharedRecordToWeightItem = (rec: SharedEstimateRecord): WeightItem => {
    const est = rec.estimate;
    const weight = parseWeightFromString(est.weightKgString || '1');
    return {
      id: `shared-${rec.key}`,
      name: est.nameWithRuby || rec.query,
      plainName: est.plainName || rec.query,
      aliases: rec.query !== est.plainName ? [rec.query] : [],
      sub: est.subWithRuby || '',
      emoji: est.emoji || '⚖️',
      category: est.category,
      weight,
      space: Boolean(est.isSpace),
      comparisonText: est.comparisonWithRuby || undefined,
      counter: est.counterWithRuby || undefined,
      source: rec.sourceName
        ? `みんなの重さキャッシュ（${rec.sourceName}）`
        : 'みんなの重さキャッシュ（AI推定・参考値）',
      sourceUrl: rec.sourceUrl || undefined,
      isEstimated: true,
      estimateReason: est.estimateReason || undefined,
    };
  };

  const filteredItems = useMemo(() => {
    const norm = normalizeJapaneseQuery(search);
    return [...items]
      .filter((item) => {
        if (categoryFilter !== 'all' && item.category !== categoryFilter) {
          return false;
        }
        if (!norm) return true;
        const fields = [item.plainName, item.source, ...item.aliases];
        return fields.some((f) => normalizeJapaneseQuery(f).includes(norm));
      })
      .sort((a, b) => compareWeights(a.weight, b.weight));
  }, [items, search, categoryFilter]);

  const previewWeight = useMemo(() => {
    if (!editingForm) return null;
    return buildWeightFromForm(editingForm);
  }, [editingForm]);

  const openAdd = () => {
    setFormError(null);
    setIsNew(true);
    setEditingForm(createEmptyForm());
  };

  const openEdit = (item: WeightItem) => {
    setFormError(null);
    setIsNew(false);
    setEditingForm(itemToForm(item));
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingForm) return;
    const trimmedName = editingForm.name.trim();
    if (!trimmedName) {
      setFormError('なまえを にゅうりょく してください。');
      return;
    }
    const plainName = stripRuby(trimmedName);
    const weight = buildWeightFromForm(editingForm);
    const aliases = editingForm.aliasesText
      .split(/[,、，\n]/)
      .map((s) => s.trim())
      .filter(Boolean);

    const saved: WeightItem = {
      id: editingForm.id,
      name: trimmedName,
      plainName,
      aliases,
      sub: editingForm.sub.trim() || `${trimmedName}の 重{おも}さ`,
      emoji: editingForm.emoji.trim() || '📦',
      category: editingForm.category,
      weight,
      space: editingForm.space,
      comparisonText: editingForm.comparisonText.trim() || undefined,
      counter: editingForm.counter.trim() || undefined,
      source: editingForm.source.trim() || '先生・クラスで登録',
      sourceUrl: /^https?:\/\//i.test(editingForm.sourceUrl.trim())
        ? editingForm.sourceUrl.trim()
        : undefined,
      isEstimated: editingForm.isEstimated,
      isCustom: true,
    };

    onSaveItem(saved);
    setEditingForm(null);
  };

  return (
    <section className="space-y-6">
      {/* Top Action & Filter Bar */}
      <div className="bg-white border-2 border-[#D5E0DB] rounded-2xl p-5 flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-2xl font-extrabold text-[#1E2A26]">
              <RubyText text="保持{ほじ}データ（じしょ）の 閲覧{えつらん}・編集{へんしゅう}・追加{ついか}" />
            </h2>
            <p className="text-sm text-[#55625D] mt-1">
              とうろくされている {items.length}件のデータは、AI推定をつかわずに 出典つきで すぐ表示されます。
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {confirmReset ? (
              <div className="flex items-center gap-2 bg-[#FBEDEE] border border-[#EBC2C5] rounded-xl px-3 py-2">
                <span className="text-xs font-bold text-[#9E2530]">初期データにもどしますか？</span>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="px-2.5 py-1 rounded-lg bg-white border border-[#B7C8C1] text-xs font-bold cursor-pointer"
                >
                  やめる
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onResetDefaults();
                    setConfirmReset(false);
                  }}
                  className="px-2.5 py-1 rounded-lg bg-[#C8323C] text-white text-xs font-bold cursor-pointer"
                >
                  もどす
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white border border-[#B7C8C1] text-sm font-bold text-[#55625D] hover:text-[#1E2A26] hover:border-[#87938E] transition-colors cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="w-4 h-4" />
                <span>初期データにもどす</span>
              </button>
            )}

            <button
              type="button"
              onClick={openAdd}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#245E4F] hover:bg-[#184237] text-white text-sm font-extrabold transition-colors cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>あたらしく 追加</span>
            </button>
          </div>
        </div>

        {/* View Mode Switcher: Local Dictionary vs Firestore Shared Cache */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-[#EAF1ED]">
          <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#EAF1ED]">
            <button
              type="button"
              onClick={() => setViewMode('local')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-sm font-bold transition-colors cursor-pointer ${
                viewMode === 'local'
                  ? 'bg-white text-[#1E2A26] shadow-xs'
                  : 'text-[#55625D] hover:text-[#1E2A26]'
              }`}
            >
              <BookOpen className="w-4 h-4 text-[#245E4F]" />
              <span>ローカル辞書（{items.length}件）</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setViewMode('shared');
                loadSharedCache();
              }}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-sm font-bold transition-colors cursor-pointer ${
                viewMode === 'shared'
                  ? 'bg-white text-[#1E2A26] shadow-xs'
                  : 'text-[#55625D] hover:text-[#1E2A26]'
              }`}
            >
              <Cloud className="w-4 h-4 text-[#2A5D84]" />
              <span>共有キャッシュ（{sharedItems.length}件）</span>
            </button>
          </div>

          {viewMode === 'shared' && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={loadSharedCache}
                disabled={sharedLoading}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-[#B7C8C1] text-xs font-bold text-[#55625D] hover:text-[#1E2A26] cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${sharedLoading ? 'animate-spin' : ''}`} />
                <span>更新</span>
              </button>

              {adminUnlocked ? (
                <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#FBEDEE] border border-[#EBC2C5] text-xs font-bold text-[#9E2530]">
                  <Unlock className="w-3.5 h-3.5" />
                  <span>管理者モード中（削除OK）</span>
                  <button
                    type="button"
                    onClick={handleLockAdmin}
                    className="ml-1 px-2 py-0.5 rounded bg-white border border-[#EBC2C5] text-[#9E2530] hover:bg-[#FFF5F5] cursor-pointer"
                  >
                    ロック
                  </button>
                </div>
              ) : (
                <form onSubmit={handleUnlockAdmin} className="inline-flex items-center gap-1.5">
                  <div className="relative">
                    <KeyRound className="w-3.5 h-3.5 text-[#55625D] absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="password"
                      value={adminInput}
                      onChange={(e) => setAdminInput(e.target.value)}
                      placeholder={adminConfigured ? '管理者パスワード' : '管理者PW(未設定)'}
                      className="pl-8 pr-2.5 py-1.5 w-40 rounded-lg bg-[#FAFCFB] border border-[#B7C8C1] text-xs font-bold text-[#1E2A26] focus:outline-none focus:border-[#245E4F]"
                    />
                  </div>
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#2A5D84] hover:bg-[#1E4563] text-white text-xs font-bold cursor-pointer"
                  >
                    <Lock className="w-3.5 h-3.5" />
                    <span>解除</span>
                  </button>
                </form>
              )}
            </div>
          )}
        </div>

        {viewMode === 'shared' && adminStatusMsg && (
          <div className="text-xs font-bold px-3 py-2 rounded-lg bg-[#EEF4F8] text-[#2A5D84] border border-[#C6D9E8]">
            {adminStatusMsg}
          </div>
        )}

        {/* Search + Category Segmented Filters */}
        <div className="flex flex-col lg:flex-row gap-3">
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-[#55625D] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="なまえ・よみがな・出典で さがす…"
              className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#FAFCFB] border border-[#B7C8C1] text-sm font-bold text-[#1E2A26] focus:outline-none focus:border-[#245E4F]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[#EAF1ED]">
            <button
              type="button"
              onClick={() => setCategoryFilter('all')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                categoryFilter === 'all'
                  ? 'bg-white text-[#1E2A26] shadow-xs'
                  : 'text-[#55625D] hover:text-[#1E2A26]'
              }`}
            >
              すべて
            </button>
            {Object.entries(CATEGORY_LABELS).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setCategoryFilter(key)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  categoryFilter === key
                    ? 'bg-white text-[#1E2A26] shadow-xs'
                    : 'text-[#55625D] hover:text-[#1E2A26]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Shared Cache Table (Firestore) */}
      {viewMode === 'shared' ? (
        <div className="bg-white border-2 border-[#D5E0DB] rounded-2xl overflow-hidden">
          {sharedError ? (
            <div className="p-8 text-center text-sm font-bold text-[#9E2530]">{sharedError}</div>
          ) : sharedLoading && sharedItems.length === 0 ? (
            <div className="p-8 text-center text-sm font-bold text-[#55625D]">
              共有キャッシュを読み込み中…
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#E3ECE7] bg-[#FAFCFB] text-xs font-bold text-[#55625D]">
                    <th className="py-3.5 px-4">もの（検索語）</th>
                    <th className="py-3.5 px-4">重さ</th>
                    <th className="py-3.5 px-4">カテゴリ</th>
                    <th className="py-3.5 px-4">出典 / 検索回数</th>
                    <th className="py-3.5 px-4 text-right">そうさ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EAF1ED] text-sm">
                  {filteredSharedItems.map((rec) => {
                    const asItem = sharedRecordToWeightItem(rec);
                    return (
                      <tr key={rec.key} className="hover:bg-[#FCFDFC] transition-colors">
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-3">
                            <ItemIcon
                              queryName={asItem.plainName}
                              emoji={asItem.emoji}
                              className="w-12 h-12"
                              emojiClassName="text-3xl"
                            />
                            <div>
                              <div className="font-bold text-[#1E2A26] text-base">
                                <RubyText text={asItem.name} />
                              </div>
                              <div className="text-xs text-[#87938E]">
                                検索語: {rec.query}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-4 font-num font-extrabold text-[#C8323C] whitespace-nowrap">
                          {formatWeightCompactPlain(asItem.weight, counterOf(asItem))}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span className="inline-flex px-2.5 py-1 rounded-full bg-[#EAF1ED] text-[#245E4F] text-xs font-bold">
                            {CATEGORY_LABELS[asItem.category]}
                          </span>
                        </td>
                        <td className="py-3 px-4 max-w-[320px]">
                          <div className="flex flex-wrap items-center gap-2 text-xs text-[#55625D]">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#EEF4F8] text-[#2A5D84] font-bold shrink-0">
                              <Cloud className="w-3 h-3" />
                              {rec.hitCount}回
                            </span>
                            <a
                              href={`https://ja.wikipedia.org/wiki/Special:Search?search=${encodeURIComponent(asItem.plainName)}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white border border-[#D5E0DB] text-[#2A5D84] hover:border-[#2A5D84] font-bold"
                            >
                              <span>Wikipedia</span>
                              <ExternalLink className="w-3 h-3 shrink-0" />
                            </a>
                            <a
                              href={buildGoogleSearchUrl(asItem.plainName)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white border border-[#D5E0DB] text-[#55625D] hover:border-[#2A5D84] hover:text-[#2A5D84] font-bold"
                            >
                              <span>Google検索</span>
                              <ExternalLink className="w-3 h-3 shrink-0" />
                            </a>
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => onSendToStage(asItem)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#E4EFEA] hover:bg-[#D2E5DC] text-[#184237] text-xs font-bold cursor-pointer"
                            >
                              <Play className="w-3.5 h-3.5" />
                              <span>表示</span>
                            </button>
                            {adminUnlocked && (
                              <button
                                type="button"
                                disabled={deletingSharedKey === rec.key}
                                onClick={() => handleDeleteShared(rec.key)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#FBEDEE] hover:bg-[#F5D6D9] text-[#9E2530] text-xs font-bold cursor-pointer disabled:opacity-50"
                                title="共有キャッシュから削除"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>{deletingSharedKey === rec.key ? '削除中' : '削除'}</span>
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {filteredSharedItems.length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-10 text-center text-sm text-[#87938E] font-bold">
                        共有キャッシュはまだありません。辞書にないものを検索するとここに追加されます！
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
      /* Dictionary Table */
      <div className="bg-white border-2 border-[#D5E0DB] rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#E3ECE7] bg-[#FAFCFB] text-xs font-bold text-[#55625D]">
                <th className="py-3.5 px-4">もの</th>
                <th className="py-3.5 px-4">重さ</th>
                <th className="py-3.5 px-4">カテゴリ</th>
                <th className="py-3.5 px-4">出典 / 区分</th>
                <th className="py-3.5 px-4 text-right">そうさ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EAF1ED] text-sm">
              {filteredItems.map((item) => (
                <tr key={item.id} className="hover:bg-[#FCFDFC] transition-colors">
                  <td className="py-3 px-4">
                    <div className="flex items-center gap-3">
                      <ItemIcon
                        itemId={item.isEstimated ? undefined : item.id}
                        imageUrl={item.imageUrl}
                        queryName={item.plainName}
                        emoji={item.emoji}
                        className="w-12 h-12"
                        emojiClassName="text-3xl"
                      />
                      <div>
                        <div className="font-bold text-[#1E2A26] text-base">
                          <RubyText text={item.name} />
                        </div>
                        {item.aliases.length > 0 && (
                          <div className="text-xs text-[#87938E] truncate max-w-[260px]">
                            よびかた: {item.aliases.slice(0, 4).join(' / ')}
                          </div>
                        )}
                      </div>
                    </div>
                  </td>
                  <td className="py-3 px-4 font-num font-extrabold text-[#C8323C] whitespace-nowrap">
                    {formatWeightCompactPlain(item.weight, counterOf(item))}
                  </td>
                  <td className="py-3 px-4 text-xs font-bold text-[#55625D] whitespace-nowrap">
                    {CATEGORY_LABELS[item.category] ?? item.category}
                  </td>
                  <td className="py-3 px-4 text-xs text-[#55625D] max-w-[320px]">
                    <div className="flex items-start gap-1.5">
                      {item.isEstimated ? (
                        <Sparkles className="w-3.5 h-3.5 text-[#2A5D84] shrink-0 mt-0.5" />
                      ) : (
                        <BookOpen className="w-3.5 h-3.5 text-[#2E7A4E] shrink-0 mt-0.5" />
                      )}
                      <div className="space-y-1 min-w-0">
                        <div className="line-clamp-2">{item.source}</div>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                          {item.sourceUrl && /^https?:\/\//i.test(item.sourceUrl) && (
                            <a
                              href={item.sourceUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-[#2A5D84] hover:underline font-bold"
                            >
                              <span>出典URL</span>
                              <ExternalLink className="w-3 h-3 shrink-0" />
                            </a>
                          )}
                          <a
                            href={buildGoogleSearchUrl(item.plainName)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[#2E7A4E] hover:underline font-bold whitespace-nowrap"
                          >
                            <Search className="w-3 h-3 shrink-0" />
                            <span>Google検索</span>
                            <ExternalLink className="w-3 h-3 shrink-0" />
                          </a>
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="py-3 px-4">
                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => onSendToStage(item)}
                        title="ランキングに追加して表示"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#E4EFEA] text-[#184237] hover:bg-[#FDF3D8] text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <Play className="w-3.5 h-3.5" />
                        <span>表示</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openEdit(item)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-[#B7C8C1] text-[#1E2A26] hover:border-[#2A5D84] hover:text-[#2A5D84] text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>編集</span>
                      </button>
                      {deleteTargetId === item.id ? (
                        <button
                          type="button"
                          onClick={() => {
                            onDeleteItem(item.id);
                            setDeleteTargetId(null);
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-[#C8323C] text-white text-xs font-bold cursor-pointer whitespace-nowrap"
                        >
                          本当に削除
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setDeleteTargetId(item.id)}
                          aria-label={`${item.plainName}を削除`}
                          className="p-1.5 rounded-lg text-[#87938E] hover:text-[#C8323C] hover:bg-[#FBEDEE] transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {filteredItems.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-[#55625D] font-bold">
                    条件に あう データが 見つかりませんでした。
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
      )}

      {/* Add / Edit Modal */}
      {editingForm && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setEditingForm(null)}
        >
          <div
            className="bg-white border-2 border-[#D5E0DB] rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-4 mb-5">
              <h3 className="text-xl font-extrabold text-[#1E2A26]">
                {isNew ? 'あたらしい 重さデータを 追加' : 'データを 編集'}
              </h3>
              <button
                type="button"
                onClick={() => setEditingForm(null)}
                aria-label="とじる"
                className="p-2 rounded-xl bg-white border border-[#D5E0DB] hover:bg-[#EAF1ED] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-4">
              {formError && (
                <div className="p-3 rounded-xl bg-[#FBEDEE] border border-[#EBC2C5] text-[#9E2530] text-sm font-bold">
                  {formError}
                </div>
              )}

              {/* Name + Ruby preview */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-[#55625D] mb-1">
                    なまえ（漢字&#123;ふりがな&#125; がつかえます）
                  </label>
                  <input
                    type="text"
                    value={editingForm.name}
                    onChange={(e) => setEditingForm({ ...editingForm, name: e.target.value })}
                    placeholder="例: 消防車{しょうぼうしゃ}"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#B7C8C1] font-bold text-base focus:outline-none focus:border-[#245E4F]"
                  />
                  {editingForm.name && (
                    <div className="mt-1.5 text-sm text-[#55625D]">
                      プレビュー: <span className="font-bold text-[#1E2A26] text-base"><RubyText text={editingForm.name} /></span>
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#55625D] mb-1">
                    カテゴリ
                  </label>
                  <select
                    value={editingForm.category}
                    onChange={(e) =>
                      setEditingForm({ ...editingForm, category: e.target.value as ItemCategory })
                    }
                    className="w-full px-3 py-2.5 rounded-xl bg-white border border-[#B7C8C1] font-bold text-sm focus:outline-none focus:border-[#245E4F]"
                  >
                    {Object.entries(CATEGORY_LABELS).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Emoji Picker */}
              <div>
                <label className="block text-xs font-bold text-[#55625D] mb-1">
                  アイコン（絵文字）
                </label>
                <div className="flex items-center gap-2 mb-2">
                  <input
                    type="text"
                    value={editingForm.emoji}
                    onChange={(e) => setEditingForm({ ...editingForm, emoji: e.target.value })}
                    className="w-16 text-center text-2xl py-1.5 rounded-xl bg-white border border-[#B7C8C1]"
                  />
                  <div className="flex flex-wrap gap-1">
                    {EMOJI_PRESETS.map((em) => (
                      <button
                        key={em}
                        type="button"
                        onClick={() => setEditingForm({ ...editingForm, emoji: em })}
                        className={`w-8 h-8 rounded-lg text-lg flex items-center justify-center transition-colors cursor-pointer ${
                          editingForm.emoji === em
                            ? 'bg-[#FDF3D8] border border-[#245E4F]'
                            : 'bg-white border border-transparent hover:border-[#B7C8C1]'
                        }`}
                      >
                        {em}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Weight Input */}
              <div className="p-4 rounded-xl bg-white border border-[#B7C8C1] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#55625D]">重さ（kg）の 入力方法</span>
                  <div className="flex gap-1 p-1 rounded-lg bg-[#EAF1ED]">
                    <button
                      type="button"
                      onClick={() => setEditingForm({ ...editingForm, weightInputMode: 'simple' })}
                      className={`px-2.5 py-1 rounded-md text-xs font-bold cursor-pointer ${
                        editingForm.weightInputMode === 'simple'
                          ? 'bg-white text-[#1E2A26]'
                          : 'text-[#55625D]'
                      }`}
                    >
                      ふつうの数
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingForm({ ...editingForm, weightInputMode: 'large' })}
                      className={`px-2.5 py-1 rounded-md text-xs font-bold cursor-pointer ${
                        editingForm.weightInputMode === 'large'
                          ? 'bg-white text-[#1E2A26]'
                          : 'text-[#55625D]'
                      }`}
                    >
                      大きな数（けた数指定）
                    </button>
                  </div>
                </div>

                {editingForm.weightInputMode === 'simple' ? (
                  <div>
                    <label className="block text-xs font-bold text-[#55625D] mb-1">
                      重さ（kg）— 小数・指数もOK（例: 0.3, 1.2, 7500, 1e-18）
                    </label>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={editingForm.simpleKg}
                      onChange={(e) => setEditingForm({ ...editingForm, simpleKg: e.target.value })}
                      className="w-full px-3.5 py-2 rounded-xl bg-[#FAFCFB] border border-[#B7C8C1] font-num font-bold text-lg"
                    />
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-[#55625D] mb-1">
                        先頭の数字（例: 5972）
                      </label>
                      <input
                        type="text"
                        value={editingForm.mantissa}
                        onChange={(e) =>
                          setEditingForm({
                            ...editingForm,
                            mantissa: e.target.value.replace(/[^0-9]/g, ''),
                          })
                        }
                        className="w-full px-3.5 py-2 rounded-xl bg-[#FAFCFB] border border-[#B7C8C1] font-num font-bold text-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-[#55625D] mb-1">
                        ぜんぶの けた数（最大72）
                      </label>
                      <input
                        type="number"
                        min="1"
                        max="72"
                        value={editingForm.digits}
                        onChange={(e) => setEditingForm({ ...editingForm, digits: e.target.value })}
                        className="w-full px-3.5 py-2 rounded-xl bg-[#FAFCFB] border border-[#B7C8C1] font-num font-bold text-lg"
                      />
                    </div>
                  </div>
                )}

                {previewWeight && (
                  <div className="pt-2 border-t border-[#EAF1ED] overflow-x-auto">
                    <NumberGrid
                      weight={previewWeight}
                      compact
                      counter={counterOf({ id: editingForm.id, counter: editingForm.counter })}
                    />
                  </div>
                )}
              </div>

              {/* Aliases, Sub, Comparison, Source */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-[#55625D] mb-1">
                    よびかた・別名（カンマ区切り）
                  </label>
                  <input
                    type="text"
                    value={editingForm.aliasesText}
                    onChange={(e) => setEditingForm({ ...editingForm, aliasesText: e.target.value })}
                    placeholder="例: ぞう, 象, ぞうさん"
                    className="w-full px-3.5 py-2 rounded-xl bg-white border border-[#B7C8C1] text-sm font-bold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#55625D] mb-1">
                    出典（しらべた もと）
                  </label>
                  <input
                    type="text"
                    value={editingForm.source}
                    onChange={(e) =>
                      setEditingForm({
                        ...editingForm,
                        source: e.target.value,
                        isEstimated: false,
                      })
                    }
                    placeholder="例: 国立天文台 理科年表 / 学校調べ"
                    className="w-full px-3.5 py-2 rounded-xl bg-white border border-[#B7C8C1] text-sm font-bold"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#55625D] mb-1">
                  出典URL（任意・https://...）
                </label>
                <input
                  type="url"
                  value={editingForm.sourceUrl}
                  onChange={(e) => setEditingForm({ ...editingForm, sourceUrl: e.target.value })}
                  placeholder="例: https://www.mext.go.jp/..."
                  className="w-full px-3.5 py-2 rounded-xl bg-white border border-[#B7C8C1] text-sm font-bold"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#55625D] mb-1">
                  子ども向けひとこと説明（漢字&#123;ふりがな&#125; OK）
                </label>
                <input
                  type="text"
                  value={editingForm.sub}
                  onChange={(e) => setEditingForm({ ...editingForm, sub: e.target.value })}
                  placeholder="例: りくで いちばん 大{おお}きな どうぶつ"
                  className="w-full px-3.5 py-2 rounded-xl bg-white border border-[#B7C8C1] text-sm font-bold"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#55625D] mb-1">
                  くらべことば（任意・漢字&#123;ふりがな&#125; OK）
                </label>
                <input
                  type="text"
                  value={editingForm.comparisonText}
                  onChange={(e) => setEditingForm({ ...editingForm, comparisonText: e.target.value })}
                  placeholder="例: 牛乳{ぎゅうにゅう}パック 20本{ぽん}ぶん"
                  className="w-full px-3.5 py-2 rounded-xl bg-white border border-[#B7C8C1] text-sm font-bold"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#55625D] mb-1">
                  数え方（任意・漢字&#123;ふりがな&#125; OK。1gより 軽いときの「何匹 あつまると 1g」に使う）
                </label>
                <input
                  type="text"
                  value={editingForm.counter}
                  onChange={(e) => setEditingForm({ ...editingForm, counter: e.target.value })}
                  placeholder={`例: 匹{ひき}、枚{まい}、本{ほん}、つぶ（空なら「${stripRuby(counterOf({ id: editingForm.id }))}」）`}
                  className="w-full px-3.5 py-2 rounded-xl bg-white border border-[#B7C8C1] text-sm font-bold"
                />
              </div>

              <label className="inline-flex items-center gap-2 text-sm font-bold text-[#1E2A26] cursor-pointer">
                <input
                  type="checkbox"
                  checked={editingForm.space}
                  onChange={(e) => setEditingForm({ ...editingForm, space: e.target.checked })}
                  className="w-4 h-4 accent-[#2A5D84]"
                />
                <span>宇宙の星空テーマ（暗い背景）で 表示する</span>
              </label>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-[#D5E0DB]">
                <button
                  type="button"
                  onClick={() => setEditingForm(null)}
                  className="px-4 py-2.5 rounded-xl bg-white border border-[#B7C8C1] text-sm font-bold text-[#1E2A26] hover:bg-[#EAF1ED] cursor-pointer"
                >
                  キャンセル
                </button>
                <button
                  type="submit"
                  className="px-6 py-2.5 rounded-xl bg-[#245E4F] hover:bg-[#184237] text-white text-sm font-extrabold cursor-pointer"
                >
                  保存する
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
};
