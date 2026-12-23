import http from 'node:http';
import { Firestore, FieldValue } from '@google-cloud/firestore';
import { GoogleGenAI, HarmBlockThreshold, HarmCategory, ThinkingLevel } from '@google/genai';
import { z } from 'zod';
import { BLOCKED_FRIENDLY_MESSAGE, checkLocalSafety, normalizeForSafety } from './safetyFilter.js';
import { reserveAiCall } from './quota.js';
import { clientIdFrom, createPasscodeGate, type PasscodeVerdict } from './passcodeGate.js';

const PORT = Number(process.env.PORT || 8080);
const GCP_PROJECT = process.env.GCP_PROJECT || process.env.GOOGLE_CLOUD_PROJECT || 'gdp-event-n3fb3z';
const GCP_LOCATION = process.env.GCP_LOCATION || 'global';
const MODEL_NAME = process.env.GEMINI_MODEL || 'gemini-3.8-flash';
const SERVER_AI_ENABLED = (process.env.SERVER_AI_ENABLED ?? 'true').toLowerCase() === 'true';
const DAILY_AI_LIMIT = Number(process.env.DAILY_AI_LIMIT || 60);
const MONTHLY_AI_LIMIT = Number(process.env.MONTHLY_AI_LIMIT || 1000);
/** YYYY-MM-DD (JST)。この日以降は自動で新規AI呼び出しを停止し、キャッシュ参照＆フロントフォールバックへ切替 */
const SERVER_AI_EXPIRES_AT = (process.env.SERVER_AI_EXPIRES_AT || '').trim();
const passcodeGate = createPasscodeGate(process.env.CLASSROOM_PASSCODE || '');
const ADMIN_PASSWORD = (process.env.ADMIN_PASSWORD || '').trim();
const ALLOWED_ORIGINS = (
  process.env.ALLOWED_ORIGINS ||
  'https://omosa.katahimo.com,http://localhost:3000,http://127.0.0.1:3000,http://localhost:5173'
)
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

const firestore = new Firestore({ projectId: GCP_PROJECT });
const ai = new GoogleGenAI({ vertexai: true, project: GCP_PROJECT, location: GCP_LOCATION });

const CATEGORY_VALUES = ['everyday', 'animal', 'fictional', 'vehicle', 'building', 'nature', 'space'] as const;

const ServerEstimateSchema = z.object({
  blocked: z
    .boolean()
    .describe(
      '小学校1・2年生の授業に不適切な語（性的・暴力的・自傷・違法薬物・酒タバコ・差別・悪口・殺傷兵器・下品なスラング等）の場合は true、健全な語なら false。'
    ),
  nameWithRuby: z.string().describe('ものの名前。漢字には 漢字{ふりがな} を付ける。blocked=trueの時は空文字。'),
  plainName: z.string().describe('ふりがな記法なしの標準表記。blocked=trueの時は空文字。'),
  subWithRuby: z.string().describe('小学生低学年向けの1行説明（漢字{ふりがな}付き、25文字程度）。'),
  emoji: z.string().describe('そのものを表す絵文字1つ。'),
  category: z.enum(CATEGORY_VALUES),
  weightKgString: z
    .string()
    .describe('kg単位の重さを正の数値または指数表記の文字列で返す（例: "0.3", "6000", "5.972e24"）。'),
  counterWithRuby: z.string().describe('そのものの数え方（例: 匹{ひき}、枚{まい}、本{ほん}、台{だい}、こ）。'),
  isSpace: z.boolean().describe('宇宙の天体・銀河・宇宙規模ならtrue。それ以外は必ずfalse。'),
  comparisonWithRuby: z.string().describe('身近なものとの比較（漢字{ふりがな}付き）。'),
  estimateReason: z.string().describe('推定の根拠（先生向け、1文）。'),
  sourceName: z.string().optional().describe('参照した公的機関・博物館・公式資料の名前（分かれば）。'),
  sourceUrl: z.string().optional().describe('参照した実在する公式または信頼できる解説ページのURL（分かれば）。'),
});

type ServerEstimatePayload = z.infer<typeof ServerEstimateSchema>;

const SYSTEM_INSTRUCTION = `あなたは小学校低学年（1・2年生）向けの「ものとその重さ」授業をサポートする科学教材アシスタントです。
最初に必ず教育適合性を判定してください：
- 性的・わいせつ・下品なスラング、暴力・殺人・自傷、違法薬物・酒・タバコ・ギャンブル、差別・悪口・いじめ、現代の銃器・爆弾など、小学校1・2年生の授業にふさわしくない言葉は必ず blocked: true にして返してください（他の項目はダミーで構いません）。
- 健全な言葉（生き物、食べ物、乗り物、建物、自然、宇宙、道具、スポーツ、架空のキャラクター等）は blocked: false とし、Google検索結果も活用して正確な重さ（kg）を返してください。

ルール:
1. 漢字には必ず「漢字{ふりがな}」形式でふりがなを付けること（ひらがな・カタカナには{}を付けない）。
2. weightKgString は必ず kg 単位の正の数値を、カンマや単位なしの文字列で返すこと。
3. comparisonWithRuby は 21.5kgの1年生、1kgの牛乳パック、1gの1円玉、アフリカゾウ(6000kg)、富士山、地球など身近なものと比較した短い一言を「漢字{ふりがな}」付きで書くこと。
4. category は以下から正確に選ぶこと：
   - fictional: ピカチュウ・ドラえもん・ゴジラ・トトロ・ウルトラマン・ドラゴン・ユニコーンなど、アニメ・漫画・ゲーム・映画・物語・神話に登場する架空の生き物やキャラクター
   - animal: 実在する人・動物・虫・魚・鳥・恐竜・植物・果物・野菜など全生物
   - vehicle: 乗り物・ロケット
   - building: 建物・名所
   - nature: 山・川・海・雲・岩・空気
   - space: 月・惑星・恒星・銀河・ブラックホールのみ
   - everyday: 道具・家電・食品・お金など身の回りの人工物
5. estimateReason は先生向けの短い根拠（1文）にすること。`;

function todayKeyJST(): string {
  const now = new Date(Date.now() + 9 * 60 * 60 * 1000);
  return now.toISOString().slice(0, 10);
}

function monthKeyJST(): string {
  return todayKeyJST().slice(0, 7);
}

function isServerAiExpired(): boolean {
  if (!SERVER_AI_EXPIRES_AT) return false;
  return todayKeyJST() >= SERVER_AI_EXPIRES_AT;
}

function sendJson(res: http.ServerResponse, status: number, body: unknown, origin?: string) {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  };
  if (origin && (ALLOWED_ORIGINS.includes(origin) || ALLOWED_ORIGINS.includes('*'))) {
    headers['Access-Control-Allow-Origin'] = origin;
    headers['Vary'] = 'Origin';
  }
  res.writeHead(status, headers);
  res.end(JSON.stringify(body));
}

function readBody(req: http.IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (chunk) => {
      data += chunk;
      if (data.length > 16_384) {
        req.destroy();
        reject(new Error('Body too large'));
      }
    });
    req.on('end', () => resolve(data));
    req.on('error', reject);
  });
}

function extractGroundingUrl(resp: any): { url?: string; title?: string } {
  const chunks = resp?.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
  for (const ch of chunks) {
    const uri = ch?.web?.uri;
    if (typeof uri === 'string' && uri.startsWith('http') && !uri.includes('vertexaisearch.cloud.google.com')) {
      return { url: uri, title: ch?.web?.title };
    }
  }
  return {};
}

function parseJsonFromText(text: string): unknown {
  const trimmed = text.trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fenced) return JSON.parse(fenced[1].trim());
    const start = trimmed.indexOf('{');
    const end = trimmed.lastIndexOf('}');
    if (start >= 0 && end > start) return JSON.parse(trimmed.slice(start, end + 1));
    throw new Error('Invalid JSON in model response');
  }
}

async function getDailyCount(): Promise<number> {
  try {
    const snap = await firestore.collection('meta').doc(`daily_${todayKeyJST()}`).get();
    return Number(snap.data()?.count || 0);
  } catch {
    return 0;
  }
}

async function getMonthlyCount(): Promise<number> {
  try {
    const snap = await firestore.collection('meta').doc(`monthly_${monthKeyJST()}`).get();
    return Number(snap.data()?.count || 0);
  } catch {
    return 0;
  }
}

async function readJsonBody(req: http.IncomingMessage): Promise<{ query?: unknown; passcode?: unknown } | null> {
  try {
    const body: unknown = JSON.parse(await readBody(req));
    return typeof body === 'object' && body !== null ? body : null;
  } catch {
    return null;
  }
}

function sendBadRequest(res: http.ServerResponse, origin?: string) {
  sendJson(res, 400, { code: 'bad-request', message: 'リクエストの形式が正しくありません。' }, origin);
}

const PASSCODE_ERRORS: Record<Exclude<PasscodeVerdict, 'ok'>, { status: number; code: string; message: string }> = {
  missing: { status: 401, code: 'passcode-required', message: '授業用の あいことば が 必要です。' },
  wrong: { status: 401, code: 'passcode-wrong', message: 'あいことば が ちがいます。' },
  locked: { status: 429, code: 'passcode-locked', message: 'まちがいが 多いため、しばらく 待ってください。' },
};

/** あいことばが通れば true。通らなければエラー応答を返して false。 */
function admitPasscode(req: http.IncomingMessage, res: http.ServerResponse, passcode: unknown, origin?: string): boolean {
  const clientId = clientIdFrom(req.headers['x-forwarded-for'], req.socket.remoteAddress);
  const verdict = passcodeGate.check(clientId, typeof passcode === 'string' ? passcode : '');
  if (verdict === 'ok') return true;
  const { status, code, message } = PASSCODE_ERRORS[verdict];
  sendJson(res, status, { code, message, fallbackAllowed: true }, origin);
  return false;
}

async function handleVerifyPasscode(req: http.IncomingMessage, res: http.ServerResponse, origin?: string) {
  const body = await readJsonBody(req);
  if (!body) return sendBadRequest(res, origin);
  if (admitPasscode(req, res, body.passcode, origin)) sendJson(res, 200, { ok: true }, origin);
}

async function handleEstimate(req: http.IncomingMessage, res: http.ServerResponse, origin?: string) {
  const parsedBody = await readJsonBody(req);
  if (!parsedBody) return sendBadRequest(res, origin);

  const query = typeof parsedBody.query === 'string' ? parsedBody.query.trim() : '';
  const safety = checkLocalSafety(query);
  if (!safety.allowed) {
    return sendJson(
      res,
      422,
      {
        code: 'inappropriate',
        message: safety.reason === 'too-long' ? 'もう少し みじかい ことばで 入れてみてね。' : BLOCKED_FRIENDLY_MESSAGE,
      },
      origin
    );
  }

  const normKey = normalizeForSafety(query).slice(0, 120);

  // 1. Firestore 共有キャッシュ参照（クレジット切れ後も Always Free 枠で即答可能）
  try {
    const docRef = firestore.collection('estimates').doc(normKey);
    const snap = await docRef.get();
    if (snap.exists) {
      const data = snap.data();
      if (data?.estimate) {
        docRef.update({ hitCount: FieldValue.increment(1) }).catch(() => {});
        return sendJson(
          res,
          200,
          {
            estimate: data.estimate,
            cached: true,
            sourceUrl: data.sourceUrl || undefined,
            sourceName: data.sourceName || undefined,
          },
          origin
        );
      }
    }
  } catch (err) {
    console.warn('[Firestore read skipped]:', (err as Error)?.message);
  }

  // 2. クレジット切れ・従量課金防止：停止スイッチ・自動停止日・あいことば・日次/月次上限チェック
  if (!SERVER_AI_ENABLED || isServerAiExpired()) {
    return sendJson(
      res,
      503,
      { code: 'server-paused', message: '現在サーバーAIはおやすみ中です。', fallbackAllowed: true },
      origin
    );
  }

  if (!admitPasscode(req, res, parsedBody.passcode, origin)) return;

  try {
    const reservation = await reserveAiCall(firestore, {
      dayKey: todayKeyJST(),
      monthKey: monthKeyJST(),
      dailyLimit: DAILY_AI_LIMIT,
      monthlyLimit: MONTHLY_AI_LIMIT,
    });
    if (reservation === 'exhausted') {
      return sendJson(
        res,
        503,
        { code: 'quota-exceeded', message: 'AI利用上限に達しました。', fallbackAllowed: true },
        origin
      );
    }
  } catch (err) {
    console.error('[Quota reservation error]:', (err as Error)?.message);
    return sendJson(
      res,
      503,
      { code: 'server-error', message: 'サーバーAIで一時的に調べられませんでした。', fallbackAllowed: true },
      origin
    );
  }

  // 3. Vertex AI (Gemini + Google 検索グラウンディング + 最大厳格 SafetySettings)
  try {
    const resp = await ai.models.generateContent({
      model: MODEL_NAME,
      contents: `「${query}」の重さ（kg）を調べ、以下のJSON形式のみで返してください（マークダウンや説明文は不要）:
{"blocked":false,"nameWithRuby":"...","plainName":"...","subWithRuby":"...","emoji":"...","category":"everyday|animal|fictional|vehicle|building|nature|space","weightKgString":"...","counterWithRuby":"...","isSpace":false,"comparisonWithRuby":"...","estimateReason":"...","sourceName":"...","sourceUrl":"https://..."}`,
      config: {
        systemInstruction: SYSTEM_INSTRUCTION,
        temperature: 0.1,
        // 出力料金と待ち時間を抑える。gemini-3.8-flash は MINIMAL に対応していない
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        tools: [{ googleSearch: {} }],
        safetySettings: [
          { category: HarmCategory.HARM_CATEGORY_HATE_SPEECH, threshold: HarmBlockThreshold.BLOCK_LOW_AND_ABOVE },
          { category: HarmCategory.HARM_CATEGORY_HARASSMENT, threshold: HarmBlockThreshold.BLOCK_LOW_AND_ABOVE },
          { category: HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT, threshold: HarmBlockThreshold.BLOCK_LOW_AND_ABOVE },
          { category: HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT, threshold: HarmBlockThreshold.BLOCK_LOW_AND_ABOVE },
        ],
      },
    });

    const finishReason = resp.candidates?.[0]?.finishReason;
    if (finishReason === 'SAFETY' || finishReason === 'PROHIBITED_CONTENT' || finishReason === 'BLOCKLIST') {
      return sendJson(res, 422, { code: 'inappropriate', message: BLOCKED_FRIENDLY_MESSAGE }, origin);
    }

    const rawText = resp.text || '';
    const validated: ServerEstimatePayload = ServerEstimateSchema.parse(parseJsonFromText(rawText));

    if (validated.blocked) {
      return sendJson(res, 422, { code: 'inappropriate', message: BLOCKED_FRIENDLY_MESSAGE }, origin);
    }

    const grounding = extractGroundingUrl(resp);
    const plain = validated.plainName || query;
    // AIが推測で生成した404になりやすいURLは使わず、実在グラウンディングURLか安全なWikipedia検索リンクにする
    const sourceUrl =
      grounding.url ||
      `https://ja.wikipedia.org/wiki/Special:Search?search=${encodeURIComponent(plain)}`;
    const sourceName = grounding.title || 'Wikipedia';

    const { blocked: _b, sourceUrl: _su, sourceName: _sn, ...estimate } = validated;

    // 健全な結果のみ Firestore 共有キャッシュへ保存
    try {
      await firestore
        .collection('estimates')
        .doc(normKey)
        .set({
          query,
          normKey,
          estimate,
          sourceUrl: sourceUrl || null,
          sourceName: sourceName || null,
          model: MODEL_NAME,
          hitCount: 1,
          createdAt: FieldValue.serverTimestamp(),
        });
    } catch (err) {
      console.warn('[Firestore write skipped]:', (err as Error)?.message);
    }

    return sendJson(
      res,
      200,
      {
        estimate,
        cached: false,
        sourceUrl,
        sourceName,
      },
      origin
    );
  } catch (err: any) {
    const msg = String(err?.message || err);
    console.error('[Vertex AI error]:', msg.slice(0, 260));
    const isQuota = /429|RESOURCE_EXHAUSTED|quota|billing|403|PERMISSION_DENIED/i.test(msg);
    return sendJson(
      res,
      503,
      {
        code: isQuota ? 'quota-exceeded' : 'server-error',
        message: 'サーバーAIで一時的に調べられませんでした。',
        fallbackAllowed: true,
      },
      origin
    );
  }
}

async function handleListEstimates(res: http.ServerResponse, origin?: string) {
  try {
    const snap = await firestore
      .collection('estimates')
      .orderBy('createdAt', 'desc')
      .limit(200)
      .get();

    const items = snap.docs.map((doc) => {
      const d = doc.data();
      const createdAtMs =
        typeof d.createdAt?.toMillis === 'function' ? d.createdAt.toMillis() : null;
      return {
        key: doc.id,
        query: d.query || doc.id,
        estimate: d.estimate,
        sourceUrl: d.sourceUrl || undefined,
        sourceName: d.sourceName || undefined,
        hitCount: Number(d.hitCount || 1),
        createdAt: createdAtMs,
      };
    });

    return sendJson(
      res,
      200,
      { items, adminConfigured: Boolean(ADMIN_PASSWORD) },
      origin
    );
  } catch (err) {
    console.error('[List estimates error]:', (err as Error)?.message);
    return sendJson(res, 503, { code: 'firestore-error', message: '共有キャッシュの読み込みに失敗しました。' }, origin);
  }
}

async function handleDeleteEstimate(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  rawKey: string,
  origin?: string
) {
  if (!ADMIN_PASSWORD) {
    return sendJson(res, 403, { code: 'admin-disabled', message: '管理者パスワードがサーバーに設定されていません。' }, origin);
  }

  const headerPw = String(req.headers['x-admin-password'] || '').trim();
  if (!headerPw || headerPw !== ADMIN_PASSWORD) {
    return sendJson(res, 401, { code: 'unauthorized', message: '管理者パスワードが違います。' }, origin);
  }

  const key = decodeURIComponent(rawKey).trim();
  if (!key || key.includes('/')) {
    return sendJson(res, 400, { code: 'bad-request', message: '無効なキーです。' }, origin);
  }

  try {
    await firestore.collection('estimates').doc(key).delete();
    return sendJson(res, 200, { ok: true, deletedKey: key }, origin);
  } catch (err) {
    console.error('[Delete estimate error]:', (err as Error)?.message);
    return sendJson(res, 503, { code: 'firestore-error', message: '削除に失敗しました。' }, origin);
  }
}

const server = http.createServer(async (req, res) => {
  const origin = req.headers.origin;

  if (req.method === 'OPTIONS') {
    const headers: Record<string, string> = {
      'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, X-Admin-Password',
      'Access-Control-Max-Age': '86400',
    };
    if (origin && (ALLOWED_ORIGINS.includes(origin) || ALLOWED_ORIGINS.includes('*'))) {
      headers['Access-Control-Allow-Origin'] = origin;
      headers['Vary'] = 'Origin';
    }
    res.writeHead(204, headers);
    return res.end();
  }

  const urlPath = (req.url || '/').split('?')[0];

  if (req.method === 'GET' && (urlPath === '/' || urlPath === '/api/health')) {
    const [dailyCount, monthlyCount] = await Promise.all([getDailyCount(), getMonthlyCount()]);
    return sendJson(
      res,
      200,
      {
        ok: true,
        project: GCP_PROJECT,
        model: MODEL_NAME,
        serverAiEnabled: SERVER_AI_ENABLED && !isServerAiExpired(),
        expiresAt: SERVER_AI_EXPIRES_AT || null,
        dailyCount,
        dailyLimit: DAILY_AI_LIMIT,
        monthlyCount,
        monthlyLimit: MONTHLY_AI_LIMIT,
        adminConfigured: Boolean(ADMIN_PASSWORD),
        passcodeRequired: passcodeGate.required,
      },
      origin
    );
  }

  if (req.method === 'GET' && urlPath === '/api/estimates') {
    return handleListEstimates(res, origin);
  }

  if (req.method === 'DELETE' && urlPath.startsWith('/api/estimates/')) {
    const rawKey = urlPath.slice('/api/estimates/'.length);
    return handleDeleteEstimate(req, res, rawKey, origin);
  }

  if (req.method === 'POST' && urlPath === '/api/estimate') {
    return handleEstimate(req, res, origin);
  }

  if (req.method === 'POST' && urlPath === '/api/passcode/verify') {
    return handleVerifyPasscode(req, res, origin);
  }

  return sendJson(res, 404, { code: 'not-found', message: 'Not Found' }, origin);
});

server.listen(PORT, () => {
  console.log(`omosa-api listening on :${PORT} (project=${GCP_PROJECT}, model=${MODEL_NAME}, ai=${SERVER_AI_ENABLED})`);
  if (!passcodeGate.required) {
    console.warn('CLASSROOM_PASSCODE が未設定です。だれでも新しい AI 検索を使えます。');
  }
});
