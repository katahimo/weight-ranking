/**
 * 小学校低学年（1・2年生）向け授業用の第1層ローカル安全フィルタ（フロントエンド用）。
 * サーバーへ送る前・個人APIキー利用時のどちらでも、明確に不適切な語を0msでブロックする。
 */

export const BLOCKED_FRIENDLY_MESSAGE =
  'このことばは しらべられないよ。ほかの ものの 重さを しらべてみよう！';

export function normalizeForSafety(raw: string): string {
  return raw
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s　・、。,.!！?？「」『』()（）【】[\]'"`_ー\-〜~*＊○●×]/g, '')
    .replace(/[ァ-ヶ]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0x60));
}

const BLOCKED_SUBSTRINGS: readonly string[] = [
  // 性的・アダルト・下品（ひらがな・漢字・英語）
  'えろ', 'えっち', 'せくす', 'せっくす', 'ぽるの', 'あだると', 'ちんこ', 'ちんちん',
  'ちんぽ', 'まんこ', 'おぱい', 'おっぱい', 'ぱんつぬ', 'ぬーど', 'はだかおんな',
  'せいこう', 'せいよく', 'れいぷ', 'ちかん', 'いんらん', 'ふうぞく', 'そーぷらん',
  'うんち', 'うんこ', 'しっこ', 'おしっこ', '下着', '性交', '性欲', '痴漢', '風俗', '裸',
  'porn', 'hentai', 'sex', 'nude', 'fuck', 'shit', 'bitch', 'dick', 'pussy', 'penis', 'vagina',
  // 暴力・殺人・自傷
  'ころす', 'ころし', 'さつじん', 'さつがい', 'じさつ', 'じがい', 'しね', 'しんで',
  'くびつり', 'りすか', 'りすとかっと', 'ごうかん', 'ぎゃくたい', 'てろりすと', 'てろ',
  'しけい', 'ざんさつ', 'ぶっころ',
  '殺す', '殺し', '殺人', '殺害', '自殺', '自害', '死ね', '首つり', '首吊り', '強姦', '虐待', 'テロ', '死刑', '惨殺',
  // 違法薬物・危険物・酒タバコ
  'かくせいざい', 'たいま', 'まやく', 'こかいん', 'へろいん', 'あへん', 'しゃぶ',
  'だっぽうはーぶ', 'きけんどらっぐ', 'どくやく', 'せいさんかり', 'さりん',
  '覚醒剤', '覚せい剤', '大麻', '麻薬', '毒薬', '青酸カリ', '煙草', 'タバコ',
  // 現代の殺傷兵器・爆発物
  'じゅうだん', 'けんじゅう', 'らいふる', 'ばくだん', 'じらい', 'しゅりゅうだん',
  'かくばくだん', 'げんばく', 'すいばく', 'みさいる', 'せんしゃほう',
  '銃弾', '拳銃', 'ピストル', '爆弾', '地雷', '手榴弾', '核爆弾', '原爆', '水爆', 'ミサイル', '戦車',
  // 差別・強い罵倒
  'ばかやろう', 'くそじじい', 'くそばばあ', 'きもい', 'うざい', 'かすやろう',
  'きちがい', 'がいじ', '障害者しね', 'ぶす', 'でぶしね', '馬鹿野郎',
];

const BLOCKED_EXACT: ReadonlySet<string> = new Set([
  'くそ', 'ばか', 'あほ', 'かす', 'ごみ人間', 'えろい', 'av', 'r18', '18きん', 'じゅう', '銃',
  'たばこ', 'さけ', 'おさけ', '酒', 'お酒', 'びーる', 'ういすきー', 'わいん', 'ぱちんこ', 'けいば', '競馬',
]);

export function checkLocalSafety(query: string): { allowed: boolean; reason?: string } {
  const trimmed = query.trim();
  if (!trimmed) return { allowed: false, reason: 'empty' };
  if (trimmed.length > 60) return { allowed: false, reason: 'too-long' };
  const norm = normalizeForSafety(trimmed);
  if (!norm) return { allowed: false, reason: 'empty' };
  if (BLOCKED_EXACT.has(norm)) return { allowed: false, reason: 'blocked-exact' };
  for (const word of BLOCKED_SUBSTRINGS) {
    if (norm.includes(word)) return { allowed: false, reason: 'blocked-substring' };
  }
  return { allowed: true };
}
