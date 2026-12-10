import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;

// In-memory cache for AI estimations so identical non-dictionary queries cost zero repeat API calls
const MAX_CACHE_ENTRIES = 500;
const estimateCache = new Map<string, unknown>();

// Simple per-IP sliding window rate limiter (15 AI calls / minute) to protect published quotas
const RATE_WINDOW_MS = 60_000;
const MAX_REQUESTS_PER_WINDOW = 15;
const rateBuckets = new Map<string, number[]>();

function normalizeCacheKey(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[\s　・、。,.!！?？「」『』()（）]/g, '')
    .replace(/[\u30a1-\u30f6]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0x60));
}

function checkRateLimit(ip: string): boolean {
  const now = Date.now();
  const prev = rateBuckets.get(ip) ?? [];
  const recent = prev.filter((t) => now - t < RATE_WINDOW_MS);
  if (recent.length >= MAX_REQUESTS_PER_WINDOW) {
    rateBuckets.set(ip, recent);
    return false;
  }
  recent.push(now);
  rateBuckets.set(ip, recent);
  return true;
}

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY が設定されていません。');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

const DEFAULT_MODEL = 'gemini-3.5-flash-lite';
const FALLBACK_MODEL = 'gemini-4-hydrogen';
const PAID_TEXT_MODELS = new Set(['gemini-4-neon', 'gemini-4-argon', 'gemini-4-carbon']);

const DEPRECATED_MODEL_RE = /^gemini-(1\.0|1\.5|2\.0|pro($|-))/i;
const NON_TEXT_MODEL_RE =
  /image|nano-banana|omni|tts|live|transcribe|embedding|lyria|genie|decision|veo|imagen/i;
const VALID_MODEL_ID_RE = /^[a-z0-9][a-z0-9._-]{1,80}$/i;

interface ListedModelInfo {
  id: string;
  displayName: string;
  description: string;
  recommended: boolean;
  requiresPaidKey: boolean;
}

const MODELS_CACHE_TTL_MS = 5 * 60_000;
let cachedModelsList: { fetchedAt: number; models: ListedModelInfo[] } | null = null;

function sanitizeModelId(raw: string): string {
  return raw.trim().replace(/^models\//, '');
}

function isAllowedTextModelId(id: string): boolean {
  if (!VALID_MODEL_ID_RE.test(id)) return false;
  if (!id.toLowerCase().startsWith('gemini-')) return false;
  if (DEPRECATED_MODEL_RE.test(id)) return false;
  if (NON_TEXT_MODEL_RE.test(id)) return false;
  return true;
}

function modelSortScore(id: string): number {
  if (id === DEFAULT_MODEL) return 1000;
  if (id === FALLBACK_MODEL) return 950;
  if (id === 'gemini-3.8-flash') return 880;
  if (id === 'gemini-3.7-flash') return 870;
  if (id === 'gemini-3.6-flash') return 860;
  if (id === 'gemini-3.5-flash') return 850;
  if (id === 'gemini-3.1-flash-lite') return 820;
  if (id === 'gemini-2.5-flash-lite') return 760;
  if (id === 'gemini-2.5-flash') return 750;
  if (id === 'gemini-2.5-pro') return 740;
  if (id === 'gemini-4-neon') return 650;
  if (id === 'gemini-4-argon') return 640;
  if (id === 'gemini-4-carbon') return 630;
  if (id.startsWith('gemini-4-')) return 700;
  if (id.startsWith('gemini-3.')) return 800;
  return 500;
}

function getThinkingConfigForModel(
  modelId: string
): { thinkingLevel: ThinkingLevel } | undefined {
  const lower = modelId.toLowerCase();
  if (lower === 'gemini-3.5-flash-lite' || (lower.startsWith('gemini-3.') && lower.includes('lite'))) {
    return { thinkingLevel: ThinkingLevel.MINIMAL };
  }
  if (lower.startsWith('gemini-4-') || lower.startsWith('gemini-3.')) {
    return { thinkingLevel: ThinkingLevel.LOW };
  }
  // Gemini 2.5 and other non-3/4 series models do not use thinkingLevel
  return undefined;
}

function getErrorStatus(err: unknown): number | undefined {
  const e = err as { status?: number; code?: number };
  return typeof e?.status === 'number' ? e.status : typeof e?.code === 'number' ? e.code : undefined;
}

function isTransientOverloadError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  const status = getErrorStatus(err);
  return status === 503 || /503|UNAVAILABLE|high demand|overloaded|temporarily/i.test(msg);
}

function isQuotaOrRateError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  const status = getErrorStatus(err);
  return status === 429 || /429|RESOURCE_EXHAUSTED|quota/i.test(msg);
}

function isAuthError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  const status = getErrorStatus(err);
  return (
    status === 401 ||
    status === 403 ||
    /PERMISSION_DENIED|API_KEY_INVALID|UNAUTHENTICATED/i.test(msg)
  );
}

function isNotFoundError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  const status = getErrorStatus(err);
  return status === 404 || /NOT_FOUND|not found for API version/i.test(msg);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

const RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    nameWithRuby: {
      type: Type.STRING,
      description: 'ものの名前。漢字には 漢字{ふりがな} を付ける。',
    },
    plainName: {
      type: Type.STRING,
      description: 'ふりがな記法なしの標準表記（例: ドラえもん、消防車）。',
    },
    subWithRuby: {
      type: Type.STRING,
      description: '小学生低学年向けの1行説明（漢字{ふりがな}付き、25文字程度）。',
    },
    emoji: {
      type: Type.STRING,
      description: 'そのものを表す絵文字1つ。',
    },
    category: {
      type: Type.STRING,
      enum: ['everyday', 'animal', 'vehicle', 'building', 'nature', 'space'],
      description:
        '分類: everyday(道具・文房具・家電・家具・お金・加工食品・キャラクターなど身の回りの人工物), animal(人間・動物・虫・魚・鳥・恐竜・花・草・木・果物・野菜・種・卵・海藻・キノコなど全ての生き物), vehicle(乗り物・ロケット), building(建物・名所・プール), nature(山・川・海・雲・岩・空気など生き物以外の自然), space(月・惑星・星・銀河など宇宙天体のみ)。',
    },
    weightKgString: {
      type: Type.STRING,
      description:
        'kg単位の重さを数値または指数表記の文字列で返す（単位やカンマ不要。例: "0.005", "129.3", "6000", "5.972e24", "1.5e53"）。',
    },
    isSpace: {
      type: Type.BOOLEAN,
      description: '宇宙の天体・銀河・宇宙規模ならtrue。それ以外は必ずfalse。',
    },
    comparisonWithRuby: {
      type: Type.STRING,
      description: '身近なものとの比較（漢字{ふりがな}付き。例: 牛乳{ぎゅうにゅう}パック やく 15本{ぽん}ぶん）。',
    },
    estimateReason: {
      type: Type.STRING,
      description: '推定の根拠（先生向け、1文）。',
    },
  },
  required: [
    'nameWithRuby',
    'plainName',
    'subWithRuby',
    'emoji',
    'category',
    'weightKgString',
    'isSpace',
    'comparisonWithRuby',
    'estimateReason',
  ],
};

const SYSTEM_INSTRUCTION = `あなたは小学校低学年（1・2年生）向けの「ものとその重さ」授業をサポートする科学教材アシスタントです。
ユーザー（子どもや先生）が入力した任意のもの（生き物、食べ物、乗り物、建物、自然、宇宙、キャラクター、身の回りの道具など）の重さを、キログラム（kg）単位で分かりやすく推定して返してください。

ルール:
1. 漢字には必ず「漢字{ふりがな}」形式でふりがなを付けてください（例: 消防車{しょうぼうしゃ}、大{おお}きな 恐竜{きょうりゅう}、牛乳{ぎゅうにゅう}パック）。小学校1・2年生が読めるやさしい日本語にします。ひらがな・カタカナには{}を付けないでください。
2. weightKgStringは必ず kg 単位の正の数値を、カンマや単位なしの文字列で返してください（例: りんごなら "0.3"、ドラえもんなら "129.3"、アフリカゾウなら "6000"、地球なら "5.972e24"）。
3. comparisonWithRubyは、21.5kgの1年生、1kgの牛乳パック、1gの1円玉、アフリカゾウ(6000kg)、富士山、地球など身近なものと比較した短い一言を「漢字{ふりがな}」付きで書いてください。
4. categoryは理科の分類に従って正確に選んでください：人間（赤ちゃん・子ども・大人・スポーツ選手など）、動物・虫・魚・鳥・恐竜、さらに花・草・木・果物・野菜・種・卵・海藻・キノコなどの植物や生物もすべて生き物として "animal" にしてください。乗り物は "vehicle"、建物や名所は "building"、山・川・海・雲・岩・空気など生き物以外の自然物は "nature"、月・惑星・恒星・銀河・ブラックホールのみ "space"、道具・文房具・ボール・家電・家具・お金・加工食品・料理・キャラクターなど人工物は "everyday" にしてください。
5. isSpaceは月・惑星・恒星・銀河・ブラックホールなど宇宙スケールのときのみ true にし、それ以外は false にしてください。
6. estimateReasonは先生向けの短い推定根拠（1文、ふりがな不要）にしてください。`;

async function requestEstimateWithRetry(
  ai: GoogleGenAI,
  rawQuery: string,
  requestedModel: string
): Promise<{ estimate: unknown; usedModel: string }> {
  const isDefault = requestedModel === DEFAULT_MODEL;
  const attempts: Array<{ model: string; delayBeforeMs: number }> = isDefault
    ? [
        { model: DEFAULT_MODEL, delayBeforeMs: 0 },
        { model: DEFAULT_MODEL, delayBeforeMs: 600 },
        { model: FALLBACK_MODEL, delayBeforeMs: 400 },
      ]
    : [
        { model: requestedModel, delayBeforeMs: 0 },
        { model: requestedModel, delayBeforeMs: 600 },
      ];

  let lastError: unknown;

  for (const attempt of attempts) {
    if (attempt.delayBeforeMs > 0) {
      await sleep(attempt.delayBeforeMs);
    }
    try {
      const thinkingConfig = getThinkingConfigForModel(attempt.model);
      const response = await ai.models.generateContent({
        model: attempt.model,
        contents: `「${rawQuery}」の重さ（kg）を推定してJSONで返してください。`,
        config: {
          systemInstruction: SYSTEM_INSTRUCTION,
          ...(thinkingConfig ? { thinkingConfig } : {}),
          responseMimeType: 'application/json',
          responseSchema: RESPONSE_SCHEMA,
        },
      });
      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        throw new Error('EMPTY_RESPONSE');
      }
      return { estimate: JSON.parse(rawText), usedModel: attempt.model };
    } catch (err: unknown) {
      lastError = err;
      if (!isTransientOverloadError(err)) {
        throw err;
      }
      console.warn(`[/api/estimate-weight] Transient error on ${attempt.model}, retrying...`);
    }
  }

  throw lastError;
}

async function listAvailableModels(ai: GoogleGenAI, forceRefresh: boolean): Promise<ListedModelInfo[]> {
  if (!forceRefresh && cachedModelsList && Date.now() - cachedModelsList.fetchedAt < MODELS_CACHE_TTL_MS) {
    return cachedModelsList.models;
  }

  const pager = await ai.models.list();
  const seen = new Set<string>();
  const models: ListedModelInfo[] = [];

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

  models.sort((a, b) => {
    const scoreDiff = modelSortScore(b.id) - modelSortScore(a.id);
    if (scoreDiff !== 0) return scoreDiff;
    return a.id.localeCompare(b.id);
  });

  cachedModelsList = { fetchedAt: Date.now(), models };
  return models;
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/models', async (req, res) => {
    try {
      const forceRefresh = req.query.refresh === '1' || req.query.refresh === 'true';
      const ai = getAiClient();
      const models = await listAvailableModels(ai, forceRefresh);
      return res.json({
        models,
        defaultModel: DEFAULT_MODEL,
        fetchedAt: new Date().toISOString(),
      });
    } catch (err: unknown) {
      console.error('[/api/models] Error:', err);
      if (isAuthError(err)) {
        return res.status(403).json({
          error:
            'Gemini APIキーの認証に失敗しました。Settings > Secrets（または .env の GEMINI_API_KEY）を確認してください。',
          defaultModel: DEFAULT_MODEL,
        });
      }
      return res.status(500).json({
        error: 'モデル一覧の取得に失敗しました。時間をおいて再試行してください。',
        defaultModel: DEFAULT_MODEL,
      });
    }
  });

  app.post('/api/estimate-weight', async (req, res) => {
    try {
      const rawQuery = typeof req.body?.query === 'string' ? req.body.query.trim() : '';
      if (!rawQuery) {
        return res.status(400).json({ error: 'ことばを にゅうりょく してください。' });
      }
      if (rawQuery.length > 80) {
        return res.status(400).json({ error: 'ことばが ながすぎます（80もじ いないで いれてください）。' });
      }

      const rawModel = typeof req.body?.model === 'string' ? sanitizeModelId(req.body.model) : '';
      const selectedModel = rawModel || DEFAULT_MODEL;
      if (!isAllowedTextModelId(selectedModel)) {
        return res.status(400).json({
          error: `指定されたモデル（${selectedModel}）は使用できません。AIモデル設定から別のモデルを選んでください。`,
        });
      }

      const cacheKey = `${selectedModel}::${normalizeCacheKey(rawQuery)}`;
      const cached = estimateCache.get(cacheKey);
      if (cached) {
        return res.json({ estimate: cached, model: selectedModel, cached: true });
      }

      const clientIp = req.ip || 'unknown';
      if (!checkRateLimit(clientIp)) {
        return res.status(429).json({
          error: 'すこし はやい ペースで じゅしん しました。1ぷんほど まってから ためしてね。',
          retryable: true,
        });
      }

      const ai = getAiClient();
      const { estimate, usedModel } = await requestEstimateWithRetry(ai, rawQuery, selectedModel);

      if (estimateCache.size >= MAX_CACHE_ENTRIES) {
        const oldestKey = estimateCache.keys().next().value;
        if (oldestKey) estimateCache.delete(oldestKey);
      }
      estimateCache.set(cacheKey, estimate);

      return res.json({ estimate, model: usedModel });
    } catch (err: unknown) {
      console.error('[/api/estimate-weight] Error:', err);
      if (isAuthError(err)) {
        return res.status(403).json({
          error:
            'APIキーの権限エラーです。Settings > Secrets（またはサーバーの GEMINI_API_KEY）を確認してください。',
          retryable: false,
        });
      }
      if (isQuotaOrRateError(err)) {
        return res.status(429).json({
          error:
            '無料枠の上限に達したか、有料キー向けのモデルが選ばれています。AIモデル設定で「gemini-3.5-flash-lite」を選ぶか、Settings > Secrets で課金有効なAPIキーを設定してください。',
          retryable: true,
        });
      }
      if (isNotFoundError(err)) {
        return res.status(404).json({
          error:
            '選択中のAIモデルが見つかりませんでした。AIモデル設定からモデル一覧を再取得して別のモデルを選んでください。',
          retryable: false,
        });
      }
      if (isTransientOverloadError(err)) {
        return res.status(503).json({
          error:
            'AIサーバーが ただいま こんざつ しています。すこし まってから「もういちど ためす」を おしてください。',
          retryable: true,
        });
      }
      return res.status(500).json({
        error: '重さの推定ちゅうに エラーが おきました。もういちど おためしください。',
        retryable: true,
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
