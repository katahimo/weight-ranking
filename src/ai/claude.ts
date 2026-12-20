import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { AiError, type AvailableAiModel } from './errors';
import {
  type AiEstimatePayload,
  EstimateResponseSchema,
  SYSTEM_INSTRUCTION,
  acceptEstimate,
  userPrompt,
} from './estimateSchema';
import { DEFAULT_MODELS } from './settings';

const DEFAULT_MODEL = DEFAULT_MODELS.claude;

/** output_config.effort を受け付けるモデル(Opus 4.5 以降の現行世代)。 */
const EFFORT_MODEL_RE = /^claude-(fable|mythos|opus-[5-9]|opus-4-[5-9]|sonnet-[5-9]|sonnet-4-6|haiku-[5-9])/;
/** 拒否時にサーバー側で別モデルへ切り替える fallbacks を使えるモデル。 */
const FALLBACK_MODELS = new Set([
  'claude-fable-5-2',
  'claude-fable-5-1',
  'claude-opus-5-5',
  'claude-opus-5',
  'claude-sonnet-5-5',
]);

function client(apiKey: string): Anthropic {
  // API キーは利用者のブラウザの localStorage にだけ保存し、Anthropic へ直接送る
  return new Anthropic({ apiKey, dangerouslyAllowBrowser: true });
}

function toAiError(err: unknown): AiError {
  if (err instanceof AiError) return err;
  if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError) {
    return new AiError('Claude APIキーが正しくないようです。「AIせってい」でキーを確認してください。', 'auth', false);
  }
  if (err instanceof Anthropic.RateLimitError) {
    return new AiError('Claude の利用上限に達しました。1ぷんほど まってから ためしてね。', 'quota', true);
  }
  if (err instanceof Anthropic.NotFoundError) {
    return new AiError('選択中の Claude モデルが見つかりませんでした。「AIせってい」で別のモデルを選んでください。', 'not-found', false);
  }
  if (err instanceof Anthropic.BadRequestError) {
    return new AiError(`Claude がリクエストを受け付けませんでした(${err.message})。「AIせってい」で別のモデルを選んでください。`, 'other', false);
  }
  if (err instanceof Anthropic.InternalServerError) {
    return new AiError('AIサーバーが こんざつ しています。すこし まってから もういちど ためしてね。', 'busy', true);
  }
  if (err instanceof Anthropic.APIConnectionError) {
    return new AiError('インターネットに つながっていないようです。せつぞくを たしかめてね。', 'other', true);
  }
  return new AiError('重さの推定ちゅうに エラーが おきました。もういちど おためしください。', 'other', true);
}

export async function estimateWithClaude(
  apiKey: string,
  query: string,
  requestedModel: string
): Promise<{ estimate: AiEstimatePayload; usedModel: string }> {
  const model = requestedModel.trim() || DEFAULT_MODEL;
  try {
    const response = await client(apiKey).beta.messages.parse({
      model,
      max_tokens: 16000,
      system: SYSTEM_INSTRUCTION,
      messages: [{ role: 'user', content: userPrompt(query) }],
      output_config: {
        format: betaZodOutputFormat(EstimateResponseSchema),
        // 授業中の待ち時間を短くするため、推論量は最小にする
        ...(EFFORT_MODEL_RE.test(model) ? { effort: 'low' as const } : {}),
      },
      ...(FALLBACK_MODELS.has(model)
        ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const }
        : {}),
    });
    if (response.stop_reason === 'refusal') {
      throw new AiError('このことばは AI が こたえられませんでした。べつの ことばで ためしてね。', 'refusal', false);
    }
    if (!response.parsed_output) {
      throw new AiError('AI の こたえを よみとれませんでした。もういちど ためしてね。', 'other', true);
    }
    return { estimate: acceptEstimate(response.parsed_output), usedModel: response.model };
  } catch (err) {
    throw toAiError(err);
  }
}

export async function listClaudeModels(apiKey: string): Promise<AvailableAiModel[]> {
  try {
    const models: AvailableAiModel[] = [];
    for await (const m of client(apiKey).models.list()) {
      if (!m.id.startsWith('claude-')) continue;
      models.push({
        id: m.id,
        displayName: m.display_name || m.id,
        description: '',
        recommended: m.id === DEFAULT_MODEL,
        requiresPaidKey: false,
      });
    }
    // 既定モデルを先頭に、それ以外は API の並び(新しい順)を保つ
    return [...models.filter((m) => m.recommended), ...models.filter((m) => !m.recommended)];
  } catch (err) {
    throw toAiError(err);
  }
}
