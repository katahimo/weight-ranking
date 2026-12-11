import type { AiEstimatePayload } from './estimateSchema';
import { AiError, type AvailableAiModel } from './errors';
import { type AiProvider, type AiSettings, PROVIDER_LABELS, apiKeyOf, modelOf } from './settings';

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

function requireKey(settings: AiSettings, provider: AiProvider): string {
  const key = apiKeyOf(settings, provider);
  if (!key) {
    throw new AiError(
      `じしょに ないので AI で しらべます。先生は「AIせってい」で ${PROVIDER_LABELS[provider]} の APIキーを 入れてください。`,
      'no-key',
      false
    );
  }
  return key;
}

/** 辞書にない語の重さを、選択中のプロバイダーで推定する。同じ語はメモリ上のキャッシュから返す。 */
export async function estimateWeight(settings: AiSettings, query: string): Promise<AiEstimatePayload> {
  const { provider } = settings;
  const model = modelOf(settings);
  const cacheKey = `${provider}::${model}::${normalizeCacheKey(query)}`;
  const cached = estimateCache.get(cacheKey);
  if (cached) return cached;

  const key = requireKey(settings, provider);
  // SDK は初回利用時に読み込む(初期表示を軽くするため)
  const { estimate } =
    provider === 'claude'
      ? await (await import('./claude')).estimateWithClaude(key, query, model)
      : await (await import('./gemini')).estimateWithGemini(key, query, model);

  if (estimateCache.size >= MAX_CACHE_ENTRIES) {
    const oldest = estimateCache.keys().next().value;
    if (oldest) estimateCache.delete(oldest);
  }
  estimateCache.set(cacheKey, estimate);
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
