import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, ExternalLink, Eye, EyeOff, KeyRound, RefreshCw, RotateCcw, Sparkles, Trash2, X } from 'lucide-react';
import {
  type AiProvider,
  type AiSettings,
  type AvailableAiModel,
  DEFAULT_MODELS,
  PROVIDER_LABELS,
  apiKeyOf,
  listModels,
  modelOf,
} from '../ai';
import { buildPasscodeLink } from '../ai/passcodeLink';
import { type PasscodeCheck, getServerApiBaseUrl, verifyPasscode } from '../ai/serverClient';
import { UsageFeeSection } from './UsageFeeSection';

interface AiModelSettingsModalProps {
  open: boolean;
  onClose: () => void;
  settings: AiSettings;
  onSave: (settings: AiSettings) => void;
}

const PROVIDERS: AiProvider[] = ['gemini', 'claude'];

const PASSCODE_CHECK_LABELS: Record<PasscodeCheck | 'checking', string> = {
  checking: '合言葉を確認しています...',
  ok: '合言葉を確認しました。',
  wrong: '合言葉が正しくありません。',
  locked: '入力の誤りが続いたため、確認を一時停止しています。10分ほど待ってから、もう一度お試しください。',
  unreachable: 'サーバーに接続できず、合言葉を確認できませんでした。',
};

interface KeySource {
  /** API キーを発行するページ */
  url: string;
  label: string;
  placeholder: string;
  /** キーを発行するまでの手順 */
  steps: string[];
  /** 料金についての補足と、その案内ページ */
  note: string;
  noteLink?: { url: string; label: string };
}

const KEY_SOURCES: Record<AiProvider, KeySource> = {
  gemini: {
    url: 'https://aistudio.google.com/apikey',
    label: 'Google AI Studio を開く',
    placeholder: 'AIza...',
    steps: [
      'Google アカウントでログインする',
      '「API キーを作成」(Create API key)を押す',
      '表示されたキー(AIza で始まる文字列)をコピーし、上の欄に貼り付ける',
    ],
    note: '無料枠の範囲で使えます。無料枠では、入力した内容が Google のサービス改善に使われる場合があります。',
    noteLink: { url: 'https://aistudio.google.com/docs/api-key', label: 'API キーの説明(Google)' },
  },
  claude: {
    url: 'https://platform.claude.com/keys/api-keys',
    label: 'Claude Console を開く',
    placeholder: 'sk-ant-...',
    steps: [
      'Claude Console にログインする(初めての場合はアカウントを作成する)',
      '「Create Key」を押し、名前を付けてキーを作成する',
      '表示されたキー(sk-ant- で始まる文字列)をコピーし、上の欄に貼り付ける。キーは作成時に 1 回だけ表示される',
    ],
    note: '使うには、前払いのクレジットの購入が必要です。',
    noteLink: { url: 'https://platform.claude.com/spending/billing', label: 'クレジットの購入(Billing)' },
  },
};

function withKey(s: AiSettings, provider: AiProvider, key: string): AiSettings {
  return provider === 'claude' ? { ...s, claudeApiKey: key } : { ...s, geminiApiKey: key };
}

function withModel(s: AiSettings, provider: AiProvider, model: string): AiSettings {
  return provider === 'claude' ? { ...s, claudeModel: model } : { ...s, geminiModel: model };
}

export const AiModelSettingsModal: React.FC<AiModelSettingsModalProps> = ({
  open,
  onClose,
  settings,
  onSave,
}) => {
  const [draft, setDraft] = useState<AiSettings>(settings);
  const [tab, setTab] = useState<AiProvider>(settings.provider);
  const [showKey, setShowKey] = useState(false);
  const [models, setModels] = useState<Partial<Record<AiProvider, AvailableAiModel[]>>>({});
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showPasscode, setShowPasscode] = useState(false);
  const [passcodeCheck, setPasscodeCheck] = useState<PasscodeCheck | 'checking' | null>(null);
  const [showApiKeys, setShowApiKeys] = useState(false);
  const [copyResult, setCopyResult] = useState<'copied' | 'failed' | null>(null);
  // 入力が変わったあとに届いた古い結果を捨てるための世代番号
  const passcodeVersion = useRef(0);

  const resetPasscodeStatus = useCallback(() => {
    passcodeVersion.current += 1;
    setPasscodeCheck(null);
    setCopyResult(null);
  }, []);

  const checkPasscode = useCallback(async (value: string) => {
    const version = passcodeVersion.current;
    setPasscodeCheck('checking');
    const result = await verifyPasscode(value);
    if (version === passcodeVersion.current) setPasscodeCheck(result);
  }, []);

  useEffect(() => {
    if (!open) return;
    setDraft(settings);
    setTab(settings.provider);
    setShowKey(false);
    setError(null);
    setShowPasscode(false);
    setShowApiKeys(false);
    resetPasscodeStatus();
    if (settings.passcode && getServerApiBaseUrl()) void checkPasscode(settings.passcode);
  }, [open, settings, resetPasscodeStatus, checkPasscode]);

  const fetchModels = useCallback(async (provider: AiProvider, apiKey: string) => {
    setIsLoading(true);
    setError(null);
    try {
      const list = await listModels(provider, apiKey.trim());
      setModels((prev) => ({ ...prev, [provider]: list }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'モデル一覧の取得に失敗しました。');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      // 日本語入力の変換を取り消す Esc では閉じない
      if (e.key === 'Escape' && !e.isComposing) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const key = apiKeyOf(draft, tab);
  const selectedModel = modelOf(draft, tab);
  const tabModels = models[tab] ?? [];
  const source = KEY_SOURCES[tab];
  const hasServer = Boolean(getServerApiBaseUrl());
  const passcode = draft.passcode.trim();
  // 確認中も隠し、開いた直後に API キー欄が一瞬見えるのを防ぐ
  const passcodeCovers = passcodeCheck === 'ok' || passcodeCheck === 'checking';
  const apiKeysVisible = !passcodeCovers || showApiKeys;
  const hasAnyKey = PROVIDERS.some((p) => apiKeyOf(draft, p));
  const isSavedPasscode = passcode === settings.passcode;

  const changePasscode = (value: string) => {
    setDraft((d) => ({ ...d, passcode: value }));
    resetPasscodeStatus();
  };

  const handleCopyLink = async () => {
    const version = passcodeVersion.current;
    let result: 'copied' | 'failed' = 'copied';
    try {
      await navigator.clipboard.writeText(buildPasscodeLink(passcode));
    } catch {
      result = 'failed';
    }
    if (version === passcodeVersion.current) setCopyResult(result);
  };

  const handleSave = () => {
    onSave({
      ...draft,
      provider: tab,
      geminiApiKey: draft.geminiApiKey.trim(),
      claudeApiKey: draft.claudeApiKey.trim(),
      passcode,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#16201D]/55 backdrop-blur-[2px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ai-settings-title"
      onClick={onClose}
    >
      <div
        className="bg-paper border border-line rounded-2xl max-w-2xl w-full max-h-[90vh] flex flex-col shadow-[0_24px_60px_-20px_rgba(31,27,22,0.45)] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 px-6 pt-6 pb-4 border-b border-line">
          <div>
            <h2 id="ai-settings-title" className="text-xl sm:text-2xl font-extrabold text-ink flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-accent shrink-0" />
              <span>AI設定（先生向け）</span>
            </h2>
            <p className="text-sm text-sub mt-1 leading-relaxed">
              アプリに登録されていないものを調べる AI を設定します。設定は、このブラウザにのみ保存されます。
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="閉じる"
            className="p-2 rounded-xl bg-white border border-line text-ink hover:bg-cream transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto flex-1 flex flex-col gap-5">
          {hasServer && (
            <>
              <section className="flex flex-col gap-2">
                <label htmlFor="ai-passcode" className="text-sm font-extrabold text-ink">
                  みんなのAI（合言葉）
                </label>
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <input
                      id="ai-passcode"
                      // password 型は日本語入力が無効になるため、text 型のまま表示だけ伏せる
                      type="text"
                      lang="ja"
                      autoComplete="off"
                      autoCapitalize="none"
                      spellCheck={false}
                      value={draft.passcode}
                      onChange={(e) => changePasscode(e.target.value)}
                      className={`w-full pl-3.5 pr-11 py-2.5 rounded-xl border border-line bg-white font-mono text-sm text-ink focus:outline-none focus:border-accent focus:ring-2 focus:ring-accent/20 ${showPasscode ? '' : '[-webkit-text-security:disc]'}`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPasscode((v) => !v)}
                      aria-label={showPasscode ? '合言葉を隠す' : '合言葉を表示する'}
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-sub hover:text-ink cursor-pointer"
                    >
                      {showPasscode ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  {draft.passcode && (
                    <button
                      type="button"
                      onClick={() => changePasscode('')}
                      aria-label="合言葉を削除"
                      className="px-3 rounded-xl border border-line bg-white text-sub hover:text-danger hover:border-danger/50 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => checkPasscode(passcode)}
                    disabled={!passcode || passcodeCheck === 'checking'}
                    className="px-3.5 py-2 rounded-xl bg-ink hover:bg-ink/85 disabled:opacity-60 text-white text-xs font-bold transition-colors cursor-pointer"
                  >
                    確認する
                  </button>
                  {passcode && (
                    <button
                      type="button"
                      onClick={handleCopyLink}
                      className="px-3 py-2 rounded-xl bg-white border border-line text-xs font-bold text-sub hover:text-ink hover:border-accent transition-colors cursor-pointer"
                    >
                      QR用リンクをコピー
                    </button>
                  )}
                </div>
                <div role="status" className="text-xs font-bold text-ink">
                  {passcodeCheck && (
                    <p>
                      {PASSCODE_CHECK_LABELS[passcodeCheck]}
                      {passcodeCheck === 'ok' && !isSavedPasscode && '下の「保存」を押すと設定が完了します。'}
                    </p>
                  )}
                  {copyResult && (
                    <p>{copyResult === 'copied' ? 'リンクをコピーしました。' : 'コピーできませんでした。'}</p>
                  )}
                </div>
                <p className="text-xs text-sub leading-relaxed">
                  QR用リンクには合言葉が含まれます。リンクを開いた人は誰でも「みんなのAI」を使えるため、共有する相手にご注意ください。
                </p>
              </section>

              {passcodeCheck === 'ok' && <UsageFeeSection />}

              <div className="border-t border-line pt-4">
                {passcodeCheck === 'ok' && (
                  <button
                    type="button"
                    aria-expanded={showApiKeys}
                    onClick={() => setShowApiKeys((v) => !v)}
                    className="text-xs font-bold text-sub underline underline-offset-2 hover:text-ink cursor-pointer"
                  >
                    {showApiKeys ? '自分の APIキーの設定を閉じる' : `予備の APIキーを設定する（${hasAnyKey ? 'キーあり' : 'キーなし'}）`}
                  </button>
                )}
                {apiKeysVisible && (
                  <div className={passcodeCheck === 'ok' ? 'mt-4' : ''}>
                    <h3 className="text-sm font-extrabold text-ink">
                      {passcodeCovers ? '自分の APIキー（予備）' : '自分の APIキー（合言葉をお持ちでない方）'}
                    </h3>
                    <p className="text-xs text-sub mt-1 leading-relaxed">
                      {passcodeCovers
                        ? '「みんなのAI」が利用上限や停止で使えないときに、このキーを使って調べます。'
                        : '合言葉がなくても、ご自身の APIキーを設定すると AI で調べられます。'}
                    </p>
                  </div>
                )}
              </div>
            </>
          )}

          {apiKeysVisible && (
            <>
              {/* プロバイダー選択 */}
              <div role="radiogroup" aria-label="使用する AI" className="grid grid-cols-2 gap-2 p-1 bg-cream rounded-xl border border-line">
                {PROVIDERS.map((p) => {
                  const active = p === tab;
                  const hasKey = Boolean(apiKeyOf(draft, p));
                  return (
                    <button
                      key={p}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => {
                        setTab(p);
                        setShowKey(false);
                        setError(null);
                      }}
                      className={`flex items-center justify-center gap-2 py-2.5 rounded-lg text-sm font-extrabold transition-colors cursor-pointer ${
                        active ? 'bg-white text-ink shadow-sm border border-line' : 'text-sub hover:text-ink'
                      }`}
                    >
                      <span>{PROVIDER_LABELS[p]}</span>
                      <span
                        className={`text-[11px] font-bold px-1.5 py-0.5 rounded ${
                          hasKey ? 'bg-ok-soft text-ok' : 'bg-white/70 text-muted'
                        }`}
                      >
                        {hasKey ? 'キーあり' : 'キーなし'}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* APIキー */}
              <section className="flex flex-col gap-2">
                <label htmlFor="ai-api-key" className="text-xs font-bold text-sub flex items-center gap-1.5">
                  <KeyRound className="w-3.5 h-3.5" />
                  {PROVIDER_LABELS[tab]} APIキー
                </label>
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <input
                      id="ai-api-key"
                      type={showKey ? 'text' : 'password'}
                      autoComplete="off"
                      spellCheck={false}
                      value={key}
                      placeholder={source.placeholder}
                      onChange={(e) => setDraft((d) => withKey(d, tab, e.target.value))}
                      className="w-full pl-3.5 pr-11 py-2.5 rounded-xl border border-line bg-white font-mono text-sm text-ink focus:outline-none focus:border-accent focus:ring-2 focus:ring-accent/20"
                    />
                    <button
                      type="button"
                      onClick={() => setShowKey((v) => !v)}
                      aria-label={showKey ? 'キーを隠す' : 'キーを表示する'}
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-sub hover:text-ink cursor-pointer"
                    >
                      {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  {key && (
                    <button
                      type="button"
                      onClick={() => setDraft((d) => withKey(d, tab, ''))}
                      aria-label="キーを削除"
                      className="px-3 rounded-xl border border-line bg-white text-sub hover:text-danger hover:border-danger/50 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
                <div className="rounded-xl border border-line bg-paper-2 p-3.5 flex flex-col gap-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-ink">
                      {PROVIDER_LABELS[tab]} の APIキーの取得方法
                    </span>
                    <a
                      href={source.url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-accent text-white text-xs font-extrabold hover:bg-accent-ink transition-colors"
                    >
                      {source.label}
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>
                  <ol className="list-decimal pl-5 text-xs text-sub leading-relaxed space-y-0.5">
                    {source.steps.map((step) => (
                      <li key={step}>{step}</li>
                    ))}
                  </ol>
                  <p className="text-xs text-sub leading-relaxed">
                    {source.note}
                    {source.noteLink && (
                      <>
                        {' '}
                        <a
                          href={source.noteLink.url}
                          target="_blank"
                          rel="noreferrer"
                          className="font-bold text-accent-ink underline underline-offset-2"
                        >
                          {source.noteLink.label}
                        </a>
                      </>
                    )}
                  </p>
                </div>
              </section>

              {/* モデル */}
              <section className="flex flex-col gap-2">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-sub">使用するモデル</div>
                    <div className="font-mono text-sm font-bold text-ink truncate">{selectedModel}</div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {selectedModel !== DEFAULT_MODELS[tab] && (
                      <button
                        type="button"
                        onClick={() => setDraft((d) => withModel(d, tab, DEFAULT_MODELS[tab]))}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-line text-xs font-bold text-sub hover:text-ink hover:border-accent transition-colors cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>初期値</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => fetchModels(tab, key)}
                      disabled={isLoading}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-ink hover:bg-ink/85 disabled:opacity-60 text-white text-xs font-bold transition-colors cursor-pointer"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
                      <span>{isLoading ? '取得中...' : 'モデル一覧を取得'}</span>
                    </button>
                  </div>
                </div>

                {error && (
                  <div role="alert" className="px-4 py-3 rounded-xl bg-danger-soft border border-danger/30 text-danger text-sm font-bold">
                    {error}
                  </div>
                )}

                {tabModels.length > 0 && (
                  <div className="flex flex-col gap-1.5 max-h-72 overflow-y-auto pr-1">
                    {tabModels.map((m) => {
                      const isSelected = m.id === selectedModel;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => setDraft((d) => withModel(d, tab, m.id))}
                          className={`w-full text-left px-3.5 py-2.5 rounded-xl border transition-colors cursor-pointer flex items-center justify-between gap-3 ${
                            isSelected ? 'bg-accent-soft border-accent' : 'bg-white border-line hover:border-line-strong'
                          }`}
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-extrabold text-sm text-ink">{m.displayName}</span>
                              {m.recommended && (
                                <span className="px-1.5 py-0.5 rounded bg-accent text-white text-[11px] font-bold">初期値</span>
                              )}
                              {m.requiresPaidKey && (
                                <span className="px-1.5 py-0.5 rounded bg-cream text-sub border border-line text-[11px] font-bold">
                                  有料キー向け
                                </span>
                              )}
                            </div>
                            <div className="font-mono text-xs text-sub mt-0.5">{m.id}</div>
                          </div>
                          <div
                            className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 border ${
                              isSelected ? 'bg-accent border-accent text-white' : 'bg-paper border-line text-transparent'
                            }`}
                          >
                            <Check className="w-3 h-3" />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </section>

              <div className="bg-cream border border-line rounded-xl p-3.5 text-xs text-sub leading-relaxed">
                <span className="font-extrabold text-ink">APIキーの扱い：</span>
                キーはこのブラウザの localStorage に保存し、{PROVIDER_LABELS[tab]} の API へ直接送ります。他のサーバーには送りません。
                共用の端末では、授業の後にキーを削除してください。
              </div>
            </>
          )}
        </div>

        <div className="px-6 py-4 border-t border-line bg-white/60 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 rounded-xl border border-line bg-white text-sm font-bold text-sub hover:text-ink cursor-pointer"
          >
            キャンセル
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="px-5 py-2.5 rounded-xl bg-accent hover:bg-accent-ink text-white text-sm font-extrabold transition-colors cursor-pointer"
          >
            保存
          </button>
        </div>
      </div>
    </div>
  );
};
