import React, { useCallback, useEffect, useState } from 'react';
import { Check, RefreshCw, RotateCcw, Sparkles, X } from 'lucide-react';

export interface AvailableAiModel {
  id: string;
  displayName: string;
  description: string;
  recommended: boolean;
  requiresPaidKey: boolean;
}

interface AiModelSettingsModalProps {
  open: boolean;
  onClose: () => void;
  selectedModel: string;
  defaultModel: string;
  onSelectModel: (modelId: string) => void;
}

export const AiModelSettingsModal: React.FC<AiModelSettingsModalProps> = ({
  open,
  onClose,
  selectedModel,
  defaultModel,
  onSelectModel,
}) => {
  const [models, setModels] = useState<AvailableAiModel[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fetchedAt, setFetchedAt] = useState<string | null>(null);

  const fetchModels = useCallback(async (forceRefresh = false) => {
    setIsLoading(true);
    setError(null);
    try {
      const url = forceRefresh ? '/api/models?refresh=1' : '/api/models';
      const res = await fetch(url);
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'モデル一覧の取得に失敗しました。');
      }
      if (Array.isArray(data.models)) {
        setModels(data.models);
      }
      setFetchedAt(typeof data.fetchedAt === 'string' ? data.fetchedAt : new Date().toISOString());
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'モデル一覧の取得中に通信エラーが発生しました。'
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    if (models.length === 0 && !isLoading) {
      fetchModels(false);
    }
  }, [open, models.length, isLoading, fetchModels]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const formattedTime = fetchedAt
    ? new Date(fetchedAt).toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' })
    : null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ai-model-settings-title"
      onClick={onClose}
    >
      <div
        className="bg-[#FFF8E8] border-2 border-[#E2D5B9] rounded-2xl max-w-2xl w-full max-h-[88vh] flex flex-col shadow-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 px-6 pt-6 pb-4 border-b border-[#E2D5B9]">
          <div>
            <h2
              id="ai-model-settings-title"
              className="text-xl sm:text-2xl font-extrabold text-[#2A2A2A] flex items-center gap-2"
            >
              <Sparkles className="w-5 h-5 text-[#E8731A] shrink-0" />
              <span>AIモデル設定（先生向け）</span>
            </h2>
            <p className="text-sm text-[#6B6257] mt-1">
              じしょにない「もの」を調べるときに使う Gemini モデルを選べます。設定はこのブラウザに保存されます。
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="とじる"
            className="p-2 rounded-xl bg-white border border-[#E2D5B9] text-[#2A2A2A] hover:bg-[#F3EAD5] transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto flex-1 flex flex-col gap-4">
          {/* Current Selection Summary + Refresh */}
          <div className="bg-white border border-[#E2D5B9] rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-xs font-bold text-[#6B6257]">現在えらんでいるモデル</div>
              <div className="font-mono text-sm sm:text-base font-bold text-[#2A2A2A] truncate mt-0.5">
                {selectedModel}
              </div>
              {formattedTime && (
                <div className="text-xs text-[#8C8170] mt-0.5">
                  一覧取得：{formattedTime}（{models.length}件）
                </div>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {selectedModel !== defaultModel && (
                <button
                  type="button"
                  onClick={() => onSelectModel(defaultModel)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#FFF8E8] border border-[#DECFA8] text-xs font-bold text-[#6B6257] hover:text-[#2A2A2A] hover:border-[#E8731A] transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>初期値にもどす</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => fetchModels(true)}
                disabled={isLoading}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#2A2A2A] hover:bg-[#3F3A33] disabled:opacity-60 text-white text-xs font-bold transition-colors cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
                <span>{isLoading ? '取得中...' : 'モデル一覧を再取得'}</span>
              </button>
            </div>
          </div>

          {/* Error Banner */}
          {error && (
            <div
              role="alert"
              className="px-4 py-3 rounded-xl bg-[#FFF0EE] border border-[#F2B8B0] text-[#A5281B] text-sm font-bold"
            >
              {error}
            </div>
          )}

          {/* Model List */}
          <div>
            <div className="text-xs font-bold text-[#6B6257] mb-2">
              利用可能なテキスト生成モデル
            </div>

            {isLoading && models.length === 0 ? (
              <div className="bg-white border border-[#E2D5B9] rounded-xl p-8 text-center text-sm font-bold text-[#6B6257]">
                Gemini API からモデル一覧を取得しています...
              </div>
            ) : models.length === 0 ? (
              <div className="bg-white border border-[#E2D5B9] rounded-xl p-6 text-center text-sm text-[#6B6257]">
                表示できるモデルが見つかりませんでした。「モデル一覧を再取得」をお試しください。
              </div>
            ) : (
              <div className="flex flex-col gap-2">
                {models.map((m) => {
                  const isSelected = m.id === selectedModel;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => onSelectModel(m.id)}
                      className={`w-full text-left p-3.5 rounded-xl border-2 transition-colors cursor-pointer flex items-start justify-between gap-3 ${
                        isSelected
                          ? 'bg-[#FFF3E2] border-[#E8731A]'
                          : 'bg-white border-[#E2D5B9] hover:border-[#D4BE94]'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-extrabold text-sm sm:text-base text-[#2A2A2A]">
                            {m.displayName}
                          </span>
                          {m.recommended && (
                            <span className="px-2 py-0.5 rounded-md bg-[#E8731A] text-white text-[11px] font-bold">
                              おすすめ・軽量
                            </span>
                          )}
                          {m.requiresPaidKey && (
                            <span className="px-2 py-0.5 rounded-md bg-[#F3EAD5] text-[#7A5B2B] border border-[#DECFA8] text-[11px] font-bold">
                              有料キー向け
                            </span>
                          )}
                        </div>
                        <div className="font-mono text-xs text-[#6B6257] mt-0.5">{m.id}</div>
                        {m.description && (
                          <p className="text-xs text-[#6B6257] mt-1 line-clamp-2 leading-relaxed">
                            {m.description}
                          </p>
                        )}
                      </div>

                      <div
                        className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 mt-0.5 border ${
                          isSelected
                            ? 'bg-[#E8731A] border-[#E8731A] text-white'
                            : 'bg-[#FFF8E8] border-[#DECFA8] text-transparent'
                        }`}
                      >
                        <Check className="w-3.5 h-3.5" />
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* API Key Management Guidance (Server-side only) */}
          <div className="bg-[#F6EEDB] border border-[#E2D5B9] rounded-xl p-3.5 text-xs text-[#5E5447] leading-relaxed">
            <span className="font-extrabold text-[#2A2A2A]">APIキーの管理について：</span>
            安全のため、Gemini APIキーはブラウザ内（localStorage）には保存せず、サーバー側の環境変数
            <code className="mx-1 px-1.5 py-0.5 rounded bg-white border border-[#E2D5B9] font-mono text-[11px]">
              GEMINI_API_KEY
            </code>
            から読み込む構成になっています。AI Studio では <strong>Settings &gt; Secrets</strong>、
            GitHub からご自身の環境で動かす場合は <code className="px-1 py-0.5 rounded bg-white border border-[#E2D5B9] font-mono text-[11px]">.env</code> ファイルで設定してください。
          </div>
        </div>
      </div>
    </div>
  );
};
