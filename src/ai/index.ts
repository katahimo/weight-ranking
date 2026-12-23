import type { AiEstimatePayload } from './estimateSchema';
import { AiError, type AvailableAiModel } from './errors';
import { type AiProvider, type AiSettings, PROVIDER_LABELS, apiKeyOf, modelOf } from './settings';
import { BLOCKED_FRIENDLY_MESSAGE, checkLocalSafety } from '../utils/safetyFilter';
import { estimateViaServer, getServerApiBaseUrl, type PasscodeReason } from './serverClient';

export { AiError, type AvailableAiModel } from './errors';
export type { AiEstimatePayload } from './estimateSchema';
export * from './settings';

const MAX_CACHE_ENTRIES = 500;
const estimateCache = new Map<string, AiEstimatePayload>();

function normalizeCacheKey(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[\s　・、。,.!！?？「」『』()（）]/g, '')
    .replace(/[ァ-ヶ]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0x60));
}

function storeMemoryCache(key: string, estimate: AiEstimatePayload) {
  if (estimateCache.size >= MAX_CACHE_ENTRIES) {
    const oldest = estimateCache.keys().next().value;
    if (oldest) estimateCache.delete(oldest);
  }
  estimateCache.set(key, estimate);
}

/** あいことばで断られ、個人APIキーもないときに子どもへ見せる文。 */
const PASSCODE_MESSAGES: Record<PasscodeReason, string> = {
  'passcode-required':
    'あたらしい ことばを しらべるには あいことばが いるよ。先生に「AIせってい」で あいことばか 先生の APIキーを 入れてもらってね。',
  'passcode-wrong':
    'あいことばが ちがうみたい。先生に「AIせってい」で あいことばを たしかめるか、先生の APIキーを 入れてもらってね。',
  'passcode-locked':
    'あいことばの まちがいが おおいので、すこし おやすみするよ。10ぷんくらい まってね。いそぐときは 先生に「AIせってい」で 先生の APIキーを 入れてもらってね。',
};

/**
 * 辞書にない語の重さを推定する。
 * 1. 第1層ローカル教育フィルタで不適切語を即ブロック
 * 2. Cloud Run サーバー（共有キャッシュ + Vertex AI 検索グラウンディング）が設定されていれば優先利用（新規検索はあいことばが必要）
 * 3. あいことば不一致・クレジット切れ・日次上限・サーバー停止時は、ブラウザ保存の個人APIキーへ自動フォールバック
 */
export async function estimateWeight(settings: AiSettings, query: string): Promise<AiEstimatePayload> {
  const safety = checkLocalSafety(query);
  if (!safety.allowed) {
    throw new AiError(
      safety.reason === 'too-long'
        ? 'もう少し みじかい ことばで 入れてみてね。'
        : BLOCKED_FRIENDLY_MESSAGE,
      'refusal',
      false
    );
  }

  const norm = normalizeCacheKey(query);
  const serverBase = getServerApiBaseUrl();
  let passcodeReason: PasscodeReason | null = null;

  // 1. サーバーAPI（Cloud Run）優先
  if (serverBase) {
    const serverCacheKey = `server::${norm}`;
    const cached = estimateCache.get(serverCacheKey);
    if (cached) return cached;

    const serverRes = await estimateViaServer(query, settings.passcode);
    if (serverRes.ok) {
      storeMemoryCache(serverCacheKey, serverRes.estimate);
      return serverRes.estimate;
    }
    if (serverRes.blocked) {
      throw new AiError(serverRes.message, 'refusal', false);
    }
    if (
      serverRes.reason === 'passcode-required' ||
      serverRes.reason === 'passcode-wrong' ||
      serverRes.reason === 'passcode-locked'
    ) {
      passcodeReason = serverRes.reason;
    }
    // サーバーがあいことば不一致・クレジット切れ・上限・停止・通信不可の場合は、個人APIキーへ自動フォールバック
  }

  // 2. フォールバック：ブラウザ保存の個人APIキー（Gemini / Claude）
  const { provider } = settings;
  const model = modelOf(settings);
  const cacheKey = `${provider}::${model}::${norm}`;
  const cached = estimateCache.get(cacheKey);
  if (cached) return cached;

  const key = apiKeyOf(settings, provider);
  if (!key) {
    if (passcodeReason) {
      throw new AiError(PASSCODE_MESSAGES[passcodeReason], 'passcode', false);
    }
    const msg = serverBase
      ? `いまは みんなのAIが おやすみ中です。じしょに ある ものを しらべるか、先生は「AIせってい」で ${PROVIDER_LABELS[provider]} の APIキーを 入れてください。`
      : `じしょに ないので AI で しらべます。先生は「AIせってい」で ${PROVIDER_LABELS[provider]} の APIキーを 入れてください。`;
    throw new AiError(msg, 'no-key', false);
  }

  // SDK は初回利用時に読み込む(初期表示を軽くするため)
  const { estimate } =
    provider === 'claude'
      ? await (await import('./claude')).estimateWithClaude(key, query, model)
      : await (await import('./gemini')).estimateWithGemini(key, query, model);

  storeMemoryCache(cacheKey, estimate);
  return estimate;
}

export async function listModels(provider: AiProvider, apiKey: string): Promise<AvailableAiModel[]> {
  if (!apiKey) {
    throw new AiError(`${PROVIDER_LABELS[provider]} の APIキーを入れると、モデル一覧を取得できます。`, 'no-key', false);
  }
  return provider === 'claude'
    ? (await import('./claude')).listClaudeModels(apiKey)
    : (await import('./gemini')).listGeminiModels(apiKey);
}
