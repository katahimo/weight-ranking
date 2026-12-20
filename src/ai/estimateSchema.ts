import { z } from 'zod';
import { BLOCKED_FRIENDLY_MESSAGE } from '../utils/safetyFilter';
import { AiError } from './errors';

export const CATEGORY_VALUES = ['everyday', 'animal', 'fictional', 'vehicle', 'building', 'nature', 'space'] as const;

/** AI が返す推定結果。Gemini・Claude の両方でこの形を受け取る。 */
export const EstimateSchema = z.object({
  nameWithRuby: z.string().describe('ものの名前。漢字には 漢字{ふりがな} を付ける。'),
  plainName: z.string().describe('ふりがな記法なしの標準表記（例: ドラえもん、消防車）。'),
  subWithRuby: z
    .string()
    .describe('小学生低学年向けの1行説明（漢字{ふりがな}付き、25文字程度）。'),
  emoji: z.string().describe('そのものを表す絵文字1つ。'),
  category: z
    .enum(CATEGORY_VALUES)
    .describe(
      '分類: everyday(道具・文房具・家電・家具・お金・加工食品など身の回りの人工物), animal(実在する人間・動物・虫・魚・鳥・恐竜・花・草・木・果物・野菜・種・卵・海藻・キノコなど全ての生き物), fictional(ピカチュウ・ドラえもん・ゴジラ・トトロ・ウルトラマン・ドラゴン・ユニコーンなど、アニメ・漫画・ゲーム・映画・物語・神話に登場する架空の生き物やキャラクター), vehicle(乗り物・ロケット), building(建物・名所・プール), nature(山・川・海・雲・岩・空気など生き物以外の自然), space(月・惑星・星・銀河など宇宙天体のみ)。'
    ),
  weightKgString: z
    .string()
    .describe(
      'kg単位の重さを数値または指数表記の文字列で返す（単位やカンマ不要。例: "0.005", "129.3", "6000", "5.972e24", "1.5e53"）。'
    ),
  counterWithRuby: z
    .string()
    .describe('そのものの数え方（助数詞）。漢字には{ふりがな}を付ける。例: 匹{ひき}、枚{まい}、本{ほん}、つぶ、羽{わ}、台{だい}、こ。'),
  isSpace: z.boolean().describe('宇宙の天体・銀河・宇宙規模ならtrue。それ以外は必ずfalse。'),
  comparisonWithRuby: z
    .string()
    .describe('身近なものとの比較（漢字{ふりがな}付き。例: 牛乳{ぎゅうにゅう}パック やく 15本{ぽん}ぶん）。'),
  estimateReason: z.string().describe('推定の根拠（先生向け、1文）。'),
});

export type AiEstimatePayload = z.infer<typeof EstimateSchema> & {
  /** サーバー側 Google検索グラウンディング等で得られた出典URL */
  sourceUrl?: string;
  /** サーバー側で得られた出典名 */
  sourceName?: string;
  /** Firestore 共有キャッシュから返されたかどうか */
  fromSharedCache?: boolean;
};

/**
 * AI に返させる形。先頭の blocked で教育適合性を先に判定させ、
 * 授業に不適切な語は推定結果を表示せずに止める(サーバー側 ServerEstimateSchema と同じ判定)。
 */
export const EstimateResponseSchema = z.object({
  blocked: z
    .boolean()
    .describe(
      '小学校1・2年生の授業に不適切な語（性的・暴力的・自傷・違法薬物・酒タバコ・ギャンブル・差別・悪口・殺傷兵器・下品なスラング等）の場合は true、健全な語なら false。'
    ),
  ...EstimateSchema.shape,
});

export type EstimateResponse = z.infer<typeof EstimateResponseSchema>;

/** blocked=true なら子ども向けの文面で止め、false なら推定結果だけを返す。 */
export function acceptEstimate(response: EstimateResponse): AiEstimatePayload {
  const { blocked, ...estimate } = response;
  if (blocked) throw new AiError(BLOCKED_FRIENDLY_MESSAGE, 'refusal', false);
  return estimate;
}

/** Gemini の responseJsonSchema 用。$schema 宣言は Gemini が受け付けないため除く。 */
export function estimateJsonSchema(): Record<string, unknown> {
  const { $schema: _ignored, ...schema } = z.toJSONSchema(EstimateResponseSchema) as Record<string, unknown>;
  return schema;
}

export const SYSTEM_INSTRUCTION = `あなたは小学校低学年（1・2年生）向けの「ものとその重さ」授業をサポートする科学教材アシスタントです。
ユーザー（子どもや先生）が入力した任意のもの（生き物、食べ物、乗り物、建物、自然、宇宙、キャラクター、身の回りの道具など）の重さを、キログラム（kg）単位で分かりやすく推定して返してください。

最初に必ず教育適合性を判定してください：
- 性的・わいせつ・下品なスラング、暴力・殺人・自傷、違法薬物・酒・タバコ・ギャンブル、差別・悪口・いじめ、現代の銃器・爆弾など、小学校1・2年生の授業にふさわしくない言葉は必ず blocked: true にして返してください（他の項目は空文字やダミーで構いません）。
- 健全な言葉（生き物、食べ物、乗り物、建物、自然、宇宙、道具、スポーツ、架空のキャラクター等）は blocked: false とし、以下のルールで重さを返してください。

ルール:
1. 漢字には必ず「漢字{ふりがな}」形式でふりがなを付けてください（例: 消防車{しょうぼうしゃ}、大{おお}きな 恐竜{きょうりゅう}、牛乳{ぎゅうにゅう}パック）。小学校1・2年生が読めるやさしい日本語にします。ひらがな・カタカナには{}を付けないでください。
2. weightKgStringは必ず kg 単位の正の数値を、カンマや単位なしの文字列で返してください（例: りんごなら "0.3"、ドラえもんなら "129.3"、アフリカゾウなら "6000"、地球なら "5.972e24"）。
3. comparisonWithRubyは、21.5kgの1年生、1kgの牛乳パック、1gの1円玉、アフリカゾウ(6000kg)、富士山、地球など身近なものと比較した短い一言を「漢字{ふりがな}」付きで書いてください。
4. categoryは理科の分類に従って正確に選んでください：実在する人間・動物・虫・魚・鳥・恐竜・植物・果物・野菜などは "animal"、アニメ・漫画・ゲーム・映画・物語・神話に登場する架空の生き物やキャラクター（ピカチュウ・ドラえもん・ゴジラ・トトロ・ドラゴンなど）は必ず "fictional" にしてください。乗り物は "vehicle"、建物や名所は "building"、山・川・海・雲・岩・空気など生き物以外の自然物は "nature"、月・惑星・恒星・銀河・ブラックホールのみ "space"、道具・文房具・ボール・家電・家具・お金・加工食品・料理など人工物は "everyday" にしてください。
5. isSpaceは月・惑星・恒星・銀河・ブラックホールなど宇宙スケールのときのみ true にし、それ以外は false にしてください。
6. counterWithRubyは、そのものを数えるときの言い方を返してください（虫や魚や小さな動物は 匹{ひき}、紙やお札は 枚{まい}、髪の毛や鉛筆は 本{ほん}、米や砂や花粉は つぶ、鳥は 羽{わ}、乗り物は 台{だい}、ほかは こ）。
7. estimateReasonは先生向けの短い推定根拠（1文、ふりがな不要）にしてください。`;

export function userPrompt(query: string): string {
  return `「${query}」の重さ（kg）を推定してJSONで返してください。`;
}
