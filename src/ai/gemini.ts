import {
  BlockedReason,
  FinishReason,
  type GenerateContentResponse,
  GoogleGenAI,
  HarmBlockThreshold,
  HarmCategory,
  type SafetySetting,
  ThinkingLevel,
} from '@google/genai';
import { BLOCKED_FRIENDLY_MESSAGE } from '../utils/safetyFilter';
import { AiError, type AvailableAiModel } from './errors';
import {
  type AiEstimatePayload,
  EstimateResponseSchema,
  SYSTEM_INSTRUCTION,
  acceptEstimate,
  estimateJsonSchema,
  userPrompt,
} from './estimateSchema';
import { DEFAULT_MODELS } from './settings';

const DEFAULT_MODEL = DEFAULT_MODELS.gemini;
const FALLBACK_MODEL = 'gemini-4-hydrogen';
const PAID_TEXT_MODELS = new Set(['gemini-4-neon', 'gemini-4-argon', 'gemini-4-carbon']);

const DEPRECATED_MODEL_RE = /^gemini-(1\.0|1\.5|2\.0|pro($|-))/i;
const NON_TEXT_MODEL_RE =
  /image|nano-banana|omni|tts|live|transcribe|embedding|lyria|genie|decision|veo|imagen/i;
const VALID_MODEL_ID_RE = /^[a-z0-9][a-z0-9._-]{1,80}$/i;

/** サーバー(Vertex AI)と同じく、全カテゴリを最も厳しいしきい値でブロックする。 */
const STRICT_SAFETY_SETTINGS: SafetySetting[] = [
  HarmCategory.HARM_CATEGORY_HATE_SPEECH,
  HarmCategory.HARM_CATEGORY_HARASSMENT,
  HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT,
  HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT,
].map((category) => ({ category, threshold: HarmBlockThreshold.BLOCK_LOW_AND_ABOVE }));

const SAFETY_FINISH_REASONS: ReadonlySet<FinishReason> = new Set([
  FinishReason.SAFETY,
  FinishReason.BLOCKLIST,
  FinishReason.PROHIBITED_CONTENT,
  FinishReason.SPII,
]);

/** 入力または出力が安全フィルタで止められた場合は true。 */
function isSafetyBlocked(response: GenerateContentResponse): boolean {
  const blockReason = response.promptFeedback?.blockReason;
  if (blockReason && blockReason !== BlockedReason.BLOCKED_REASON_UNSPECIFIED) return true;
  const finishReason = response.candidates?.[0]?.finishReason;
  return finishReason !== undefined && SAFETY_FINISH_REASONS.has(finishReason);
}

function client(apiKey: string): GoogleGenAI {
  return new GoogleGenAI({ apiKey });
}

function sanitizeModelId(raw: string): string {
  return raw.trim().replace(/^models\//, '');
}

function isAllowedTextModelId(id: string): boolean {
  return (
    VALID_MODEL_ID_RE.test(id) &&
    id.toLowerCase().startsWith('gemini-') &&
    !DEPRECATED_MODEL_RE.test(id) &&
    !NON_TEXT_MODEL_RE.test(id)
  );
}

function modelSortScore(id: string): number {
  const fixed: Record<string, number> = {
    [DEFAULT_MODEL]: 1000,
    [FALLBACK_MODEL]: 950,
    'gemini-3.7-flash': 870,
    'gemini-3.6-flash': 860,
    'gemini-3.5-flash': 850,
    'gemini-3.5-flash-lite': 830,
    'gemini-3.1-flash-lite': 820,
    'gemini-2.5-flash-lite': 760,
    'gemini-2.5-flash': 750,
    'gemini-2.5-pro': 740,
    'gemini-4-neon': 650,
    'gemini-4-argon': 640,
    'gemini-4-carbon': 630,
  };
  if (id in fixed) return fixed[id];
  if (id.startsWith('gemini-4-')) return 700;
  if (id.startsWith('gemini-3.')) return 800;
  return 500;
}

function thinkingConfigFor(modelId: string): { thinkingLevel: ThinkingLevel } | undefined {
  const lower = modelId.toLowerCase();
  if (lower.startsWith('gemini-3.') && lower.includes('lite')) {
    return { thinkingLevel: ThinkingLevel.MINIMAL };
  }
  if (lower.startsWith('gemini-4-') || lower.startsWith('gemini-3.')) {
    return { thinkingLevel: ThinkingLevel.LOW };
  }
  // Gemini 2.5 系は thinkingLevel を使わない
  return undefined;
}

function statusOf(err: unknown): number | undefined {
  const e = err as { status?: number; code?: number };
  return typeof e?.status === 'number' ? e.status : typeof e?.code === 'number' ? e.code : undefined;
}

function messageOf(err: unknown): string {
  return err instanceof Error ? err.message : String(err ?? '');
}

function isOverloaded(err: unknown): boolean {
  return statusOf(err) === 503 || /503|UNAVAILABLE|high demand|overloaded|temporarily/i.test(messageOf(err));
}

/** SDK の例外を、授業中に表示する文言へ変換する。 */
function toAiError(err: unknown): AiError {
  if (err instanceof AiError) return err;
  const status = statusOf(err);
  const msg = messageOf(err);
  if (status === 401 || status === 403 || /PERMISSION_DENIED|API_KEY_INVALID|UNAUTHENTICATED|API key not valid/i.test(msg)) {
    return new AiError('Gemini APIキーが正しくないようです。「AIせってい」でキーを確認してください。', 'auth', false);
  }
  if (status === 429 || /429|RESOURCE_EXHAUSTED|quota/i.test(msg)) {
    return new AiError(
      'Gemini の無料枠の上限に達したか、有料キー向けのモデルが選ばれています。少し待つか、「AIせってい」で別のモデルを選んでください。',
      'quota',
      true
    );
  }
  if (status === 404 || /NOT_FOUND|not found for API version/i.test(msg)) {
    return new AiError('選択中の Gemini モデルが見つかりませんでした。「AIせってい」で別のモデルを選んでください。', 'not-found', false);
  }
  if (isOverloaded(err)) {
    return new AiError('AIサーバーが こんざつ しています。すこし まってから もういちど ためしてね。', 'busy', true);
  }
  if (/Failed to fetch|NetworkError/i.test(msg)) {
    return new AiError('インターネットに つながっていないようです。せつぞくを たしかめてね。', 'other', true);
  }
  return new AiError('重さの推定ちゅうに エラーが おきました。もういちど おためしください。', 'other', true);
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export async function estimateWithGemini(
  apiKey: string,
  query: string,
  requestedModel: string
): Promise<{ estimate: AiEstimatePayload; usedModel: string }> {
  const model = sanitizeModelId(requestedModel) || DEFAULT_MODEL;
  if (!isAllowedTextModelId(model)) {
    throw new AiError(`モデル「${model}」は使えません。「AIせってい」で別のモデルを選んでください。`, 'not-found', false);
  }

  // 既定モデルは混雑時に一度だけ予備モデルへ切り替える
  const attempts =
    model === DEFAULT_MODEL
      ? [
          { model, delay: 0 },
          { model, delay: 600 },
          { model: FALLBACK_MODEL, delay: 400 },
        ]
      : [
          { model, delay: 0 },
          { model, delay: 600 },
        ];

  const ai = client(apiKey);
  let lastError: unknown;
  for (const attempt of attempts) {
    if (attempt.delay) await sleep(attempt.delay);
    try {
      const thinkingConfig = thinkingConfigFor(attempt.model);
      const response = await ai.models.generateContent({
        model: attempt.model,
        contents: userPrompt(query),
        config: {
          systemInstruction: SYSTEM_INSTRUCTION,
          safetySettings: STRICT_SAFETY_SETTINGS,
          ...(thinkingConfig ? { thinkingConfig } : {}),
          responseMimeType: 'application/json',
          responseJsonSchema: estimateJsonSchema(),
        },
      });
      if (isSafetyBlocked(response)) {
        throw new AiError(BLOCKED_FRIENDLY_MESSAGE, 'refusal', false);
      }
      const text = (response.text ?? '').trim();
      if (!text) throw new Error('EMPTY_RESPONSE');
      return {
        estimate: acceptEstimate(EstimateResponseSchema.parse(JSON.parse(text))),
        usedModel: attempt.model,
      };
    } catch (err) {
      lastError = err;
      if (!isOverloaded(err)) break;
    }
  }
  throw toAiError(lastError);
}

export async function listGeminiModels(apiKey: string): Promise<AvailableAiModel[]> {
  try {
    const pager = await client(apiKey).models.list();
    const seen = new Set<string>();
    const models: AvailableAiModel[] = [];
    for await (const m of pager) {
      const id = sanitizeModelId(m.name ?? '');
      if (!id || seen.has(id)) continue;
      const actions = m.supportedActions ?? [];
      if (actions.length > 0 && !actions.includes('generateContent')) continue;
      if (!isAllowedTextModelId(id)) continue;
      seen.add(id);
      models.push({
        id,
        displayName: m.displayName?.trim() || id,
        description: m.description?.trim() || '',
        recommended: id === DEFAULT_MODEL,
        requiresPaidKey: PAID_TEXT_MODELS.has(id),
      });
    }
    return models.sort((a, b) => modelSortScore(b.id) - modelSortScore(a.id) || a.id.localeCompare(b.id));
  } catch (err) {
    throw toAiError(err);
  }
}
