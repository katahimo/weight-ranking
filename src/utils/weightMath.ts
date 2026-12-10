import type { WeightValue } from '../types';

export const JAPANESE_UNITS: ReadonlyArray<readonly [string, string]> = [
  ['', ''],
  ['万', 'まん'],
  ['億', 'おく'],
  ['兆', 'ちょう'],
  ['京', 'きょう'],
  ['垓', 'かい'],
  ['𥝱', 'じょ'],
  ['穣', 'じょう'],
  ['溝', 'こう'],
  ['澗', 'かん'],
  ['正', 'せい'],
  ['載', 'さい'],
  ['極', 'ごく'],
  ['恒河沙', 'ごうがしゃ'],
  ['阿僧祇', 'あそうぎ'],
  ['那由他', 'なゆた'],
  ['不可思議', 'ふかしぎ'],
  ['無量大数', 'むりょうたいすう'],
];

export const BIG_NUMBER_TABLE: ReadonlyArray<readonly [string, string, number]> = [
  ['千', 'せん', 3],
  ['万', 'まん', 4],
  ['億', 'おく', 8],
  ['兆', 'ちょう', 12],
  ['京', 'きょう', 16],
  ['垓', 'かい', 20],
  ['𥝱', 'じょ', 24],
  ['穣', 'じょう', 28],
  ['溝', 'こう', 32],
  ['澗', 'かん', 36],
  ['正', 'せい', 40],
  ['載', 'さい', 44],
  ['極', 'ごく', 48],
  ['恒河沙', 'ごうがしゃ', 52],
  ['阿僧祇', 'あそうぎ', 56],
  ['那由他', 'なゆた', 60],
  ['不可思議', 'ふかしぎ', 64],
  ['無量大数', 'むりょうたいすう', 68],
];

export function stripRuby(text: string): string {
  return text.replace(/\{[^}]+\}/g, '');
}

/**
 * Converts a positive JS number to a clean plain decimal string without scientific notation.
 */
export function toPlainDecimalString(num: number): string {
  if (!Number.isFinite(num) || num <= 0) return '0';
  if (num >= 1) {
    // Round to at most 4 decimal places for clean classroom display
    const fixed = Number(num.toFixed(4));
    return String(fixed);
  }
  // Sub-1kg numbers: preserve significant digits cleanly without 1e-6 notation
  const str = num.toPrecision(3);
  const parsed = Number(str);
  const plain = parsed.toFixed(12).replace(/\.?0+$/, '');
  return plain || '0';
}

/**
 * Returns the full integer digit string for an integer WeightValue.
 */
export function getIntegerDigitsString(weight: WeightValue): string {
  if (weight.mode === 'integer') {
    const cleanMantissa = (weight.mantissa ?? '1').replace(/[^0-9]/g, '').replace(/^0+/, '') || '1';
    const totalDigits = Math.max(cleanMantissa.length, Math.min(72, Math.round(weight.digits ?? cleanMantissa.length)));
    return cleanMantissa + '0'.repeat(totalDigits - cleanMantissa.length);
  }
  const plain = toPlainDecimalString(weight.decimalKg ?? 0);
  const [intPart] = plain.split('.');
  return intPart || '0';
}

/**
 * Returns fractional digits string (after decimal point), or empty string if integer.
 */
export function getFractionDigitsString(weight: WeightValue): string {
  if (weight.mode === 'integer') return '';
  const plain = toPlainDecimalString(weight.decimalKg ?? 0);
  const parts = plain.split('.');
  return parts[1] ?? '';
}

/**
 * Splits an integer digit string into 4-digit groups from right to left (matching attached HTML).
 */
export function splitIntoFourDigitGroups(digitStr: string): string[] {
  const groups: string[] = [];
  for (let end = digitStr.length; end > 0; end -= 4) {
    groups.unshift(digitStr.slice(Math.max(0, end - 4), end));
  }
  return groups.length > 0 ? groups : ['0'];
}

export function unitLabelRuby(unitIndex: number): string {
  if (unitIndex <= 0 || unitIndex >= JAPANESE_UNITS.length) return '';
  const [kanji, kana] = JAPANESE_UNITS[unitIndex];
  return `${kanji}{${kana}}`;
}

/**
 * Produces the kid-friendly Japanese reading (with ruby syntax) of the weight in kg.
 * Examples:
 *  - 160 -> "160"
 *  - 190000 -> "19万{まん}"
 *  - 5972 * 10^21 -> "5972𥝱{じょ}"
 *  - 0.3 -> "0.3"
 */
export function formatWeightReadingRuby(weight: WeightValue): string {
  if (weight.mode === 'decimal') {
    return toPlainDecimalString(weight.decimalKg ?? 0);
  }
  const ds = getIntegerDigitsString(weight);
  const groups = splitIntoFourDigitGroups(ds);
  const n = groups.length;
  let result = '';
  groups.forEach((grp, idx) => {
    const val = parseInt(grp, 10);
    if (val > 0) {
      result += `${val}${unitLabelRuby(n - 1 - idx)}`;
    }
  });
  return result || '0';
}

/**
 * Returns a plain-text compact reading (without ruby braces) for tables/ranking rows.
 */
export function formatWeightCompactPlain(weight: WeightValue): string {
  return stripRuby(formatWeightReadingRuby(weight)) + ' kg';
}

/**
 * For light items (< 1kg), returns a friendly gram/milligram helper string like "300 g" or "3 mg".
 */
export function getGramHelper(weight: WeightValue): string | null {
  if (weight.mode !== 'decimal') return null;
  const kg = weight.decimalKg ?? 0;
  if (kg <= 0 || kg >= 1) return null;
  const grams = kg * 1000;
  if (grams >= 1) {
    const rounded = Number(grams.toFixed(2));
    return `${rounded} g`;
  }
  const mg = grams * 1000;
  const roundedMg = Number(mg.toFixed(2));
  return `${roundedMg} mg（${toPlainDecimalString(grams)} g）`;
}

/**
 * Counts zeros and total integer digits (like the attached HTML badges).
 */
export function getWeightDigitStats(weight: WeightValue): {
  integerDigits: number;
  zeroCount: number;
  isSubOneKg: boolean;
} {
  if (weight.mode === 'decimal') {
    const kg = weight.decimalKg ?? 0;
    const intPart = getIntegerDigitsString(weight);
    const fracPart = getFractionDigitsString(weight);
    const allChars = (intPart + fracPart).split('');
    return {
      integerDigits: intPart.length,
      zeroCount: allChars.filter((c) => c === '0').length,
      isSubOneKg: kg < 1,
    };
  }
  const ds = getIntegerDigitsString(weight);
  return {
    integerDigits: ds.length,
    zeroCount: [...ds].filter((c) => c === '0').length,
    isSubOneKg: false,
  };
}

/**
 * Exact comparison between two WeightValues.
 * Returns > 0 if a > b, < 0 if a < b, 0 if equal.
 */
export function compareWeights(a: WeightValue, b: WeightValue): number {
  const aIsInt = a.mode === 'integer';
  const bIsInt = b.mode === 'integer';

  if (aIsInt && bIsInt) {
    const aBig = BigInt(getIntegerDigitsString(a));
    const bBig = BigInt(getIntegerDigitsString(b));
    if (aBig > bBig) return 1;
    if (aBig < bBig) return -1;
    return 0;
  }

  if (!aIsInt && !bIsInt) {
    const diff = (a.decimalKg ?? 0) - (b.decimalKg ?? 0);
    if (Math.abs(diff) < 1e-12) return 0;
    return diff > 0 ? 1 : -1;
  }

  // One is integer, one is decimal
  const intSide = aIsInt ? a : b;
  const decSide = aIsInt ? b : a;
  const decVal = decSide.decimalKg ?? 0;
  const intStr = getIntegerDigitsString(intSide);

  let intGreater: number;
  if (intStr.length > 15) {
    intGreater = 1;
  } else {
    const intNum = Number(intStr);
    if (Math.abs(intNum - decVal) < 1e-12) {
      intGreater = 0;
    } else {
      intGreater = intNum > decVal ? 1 : -1;
    }
  }
  return aIsInt ? intGreater : -intGreater;
}

/**
 * Returns base-10 logarithm of the weight in kg for logarithmic staircase charts.
 */
export function getLog10Weight(weight: WeightValue): number {
  if (weight.mode === 'decimal') {
    const kg = Math.max(1e-9, weight.decimalKg ?? 1e-9);
    return Math.log10(kg);
  }
  const ds = getIntegerDigitsString(weight);
  const head = Number(ds.slice(0, 6));
  const restLen = Math.max(0, ds.length - 6);
  return Math.log10(Math.max(1, head)) + restLen;
}

/**
 * Normalizes Japanese strings for forgiving matching:
 * - full-width alphanumeric -> half-width
 * - katakana -> hiragana
 * - strips spaces, punctuation, and spoken question suffixes like "の重さ", "ってなに"
 */
export function normalizeJapaneseQuery(input: string): string {
  let s = input.trim();
  // Full-width to half-width ASCII
  s = s.replace(/[Ａ-Ｚａ-ｚ０-９]/g, (ch) =>
    String.fromCharCode(ch.charCodeAt(0) - 0xfee0)
  );
  s = s.toLowerCase();
  // Remove whitespace and common punctuation
  s = s.replace(/[\s　・、。,.!！?？「」『』()（）【】\-ー〜~]/g, '');
  // Strip common spoken filler suffixes from voice recognition
  s = s.replace(
    /(をしらべて|を調べて|しらべて|調べて|おしえて|教えて|のおもさ|の重さ|はおもい|は重い|って何キロ|ってなんキロ|なんキロ|何キロ|の体重|のたいじゅう|ってなに|って何|ですか|だよ|かな)$/u,
    ''
  );
  // Convert Katakana to Hiragana
  s = s.replace(/[\u30a1-\u30f6]/g, (ch) =>
    String.fromCharCode(ch.charCodeAt(0) - 0x60)
  );
  return s;
}

const LEADING_NEUTRAL_PREFIX_RE =
  /^(おおきな|大きな|おおきい|大きい|ふつうの|普通の|いっぱんてきな|一般的な|にほんの|日本の|せかいの|世界の|1つの|ひとつの|1この|いっこの|1台の|1匹の|1頭の|1本の|1枚の|1粒の|1ぱいの|いっぱいの)/u;

const TRAILING_SINGULAR_COUNTER_RE =
  /(1こ|1つ|1まい|1ぽん|1ぼん|1ほん|1だい|1ひき|1ぴき|1びき|1とう|1つぶ|1わ|1りょう|1き|1せき|1ぱい|1はい|1ふくろ|1たま|1ふさ|1さつ|1個|1枚|1本|1台|1匹|1頭|1粒|1羽|1両|1機|1隻|1杯|1袋|1玉|1房|1冊|ひとつ|いっこ|いちまい|いっぽん|いちだい|いっぴき|いっとう|ひとつぶ)$/u;

const TRAILING_POLITE_SUFFIX_RE = /(さん|くん|ちゃん)$/u;

// Words that indicate a different scale, miniature, or derivative item (should NOT fuzzy-match base item)
const VARIANT_GUARD_RE =
  /(ちいさ|小さ|みに|あかちゃん|赤ち|こども|子ども|子供|子犬|子猫|こいぬ|こねこ|べびー|おもちゃ|ぬいぐる|もけい|模型|ふぃぎゅあ|ぷらも|れぷりか|じゅーす|ぱん|けーき|あいす|べんとう|かばー|けーす|のえ|しゃしん|写真)/u;

const BLOCKED_PREFIX_QUERIES = new Set([
  'とうきょう',
  '東京',
  'あふりか',
  'にほん',
  'にっぽん',
  '日本',
  'がっこう',
  '学校',
  'せかい',
  '世界',
  'うちゅう',
  '宇宙',
  'ちきゅう',
  '地球',
  'えじぷと',
  'にゅよく',
  'かまくら',
  '鎌倉',
  'なら',
  '奈良',
  'ぱり',
  'おおさか',
  '大阪',
]);

function stripCloseMatchModifiers(norm: string): string {
  let s = norm;
  const withoutCounter = s.replace(TRAILING_SINGULAR_COUNTER_RE, '');
  if (withoutCounter.length >= 2) s = withoutCounter;
  const withoutPolite = s.replace(TRAILING_POLITE_SUFFIX_RE, '');
  if (withoutPolite.length >= 2) s = withoutPolite;
  const withoutPrefix = s.replace(LEADING_NEUTRAL_PREFIX_RE, '');
  if (withoutPrefix.length >= 2) s = withoutPrefix;
  return s;
}

const DAKUTEN_MAP: Record<string, string> = {
  が: 'か', ぎ: 'き', ぐ: 'く', げ: 'け', ご: 'こ',
  ざ: 'さ', じ: 'し', ず: 'す', ぜ: 'せ', ぞ: 'そ',
  だ: 'た', ぢ: 'ち', づ: 'つ', で: 'て', ど: 'と',
  ば: 'は', び: 'ひ', ぶ: 'ふ', べ: 'へ', ぼ: 'ほ',
  ぱ: 'は', ぴ: 'ひ', ぷ: 'ふ', ぺ: 'へ', ぽ: 'ほ',
  ゔ: 'う',
};

function stripDakuten(s: string): string {
  return [...s].map((ch) => DAKUTEN_MAP[ch] ?? ch).join('');
}

function levenshteinDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  let prev = new Array<number>(n + 1);
  let curr = new Array<number>(n + 1);
  for (let j = 0; j <= n; j++) prev[j] = j;
  for (let i = 1; i <= m; i++) {
    curr[0] = i;
    const ca = a[i - 1];
    for (let j = 1; j <= n; j++) {
      const cost = ca === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    [prev, curr] = [curr, prev];
  }
  return prev[n];
}

/**
 * Finds an exact or close match in the local dictionary without revealing candidates beforehand.
 * Returns null when no sufficiently close item exists so the caller falls back to AI estimation.
 */
export function findClosestInDictionary<T extends { plainName: string; aliases: string[] }>(
  dictionary: T[],
  rawQuery: string
): { item: T; matchType: 'exact' | 'close' } | null {
  const norm = normalizeJapaneseQuery(rawQuery);
  if (!norm) return null;

  // Precompute normalized terms per item
  const indexed = dictionary.map((item) => {
    const plainNorm = normalizeJapaneseQuery(item.plainName);
    const aliasNorms = item.aliases.map((a) => normalizeJapaneseQuery(a)).filter(Boolean);
    return { item, plainNorm, aliasNorms, allTerms: [plainNorm, ...aliasNorms] };
  });

  // 1. Exact match on plainName
  for (const entry of indexed) {
    if (entry.plainNorm === norm) {
      return { item: entry.item, matchType: 'exact' };
    }
  }

  // 2. Exact match on aliases
  for (const entry of indexed) {
    if (entry.aliasNorms.includes(norm)) {
      return { item: entry.item, matchType: 'exact' };
    }
  }

  // 3. Exact match after stripping singular counters / polite suffixes / neutral prefixes / "の"
  const cleaned = stripCloseMatchModifiers(norm);
  const cleanedNoNo = cleaned.replace(/の/g, '');
  if (cleaned) {
    for (const entry of indexed) {
      for (const term of entry.allTerms) {
        const termNoNo = term.replace(/の/g, '');
        if (term === cleaned || (cleanedNoNo.length >= 2 && termNoNo === cleanedNoNo)) {
          return {
            item: entry.item,
            matchType: cleaned === norm ? 'exact' : 'close',
          };
        }
      }
    }
  }

  // 4. Voiced/unvoiced (dakuten) exact match on 4+ char queries (e.g. てぃらのざうるす -> てぃらのさうるす)
  if (cleaned.length >= 4) {
    const queryNoDakuten = stripDakuten(cleaned);
    for (const entry of indexed) {
      for (const term of entry.allTerms) {
        if (term.length >= 4 && stripDakuten(term) === queryNoDakuten) {
          return { item: entry.item, matchType: 'close' };
        }
      }
    }
  }

  // Skip aggressive fuzzy matching if query explicitly specifies a miniature/baby/derivative item
  const rawHiragana = rawQuery
    .trim()
    .toLowerCase()
    .replace(/[\u30a1-\u30f6]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0x60));
  const hasVariantGuard = VARIANT_GUARD_RE.test(rawHiragana);

  // 5. Small typo tolerance (Levenshtein distance <= 1 for 5+ chars, <= 2 for 8+ chars)
  if (cleaned.length >= 5) {
    let bestTypo: { item: T; score: number } | null = null;
    for (const entry of indexed) {
      for (const term of entry.allTerms) {
        const minLen = Math.min(cleaned.length, term.length);
        const maxLen = Math.max(cleaned.length, term.length);
        if (minLen < 5) continue;
        const maxDist = minLen >= 8 ? 2 : 1;
        if (maxLen - minLen > maxDist) continue;
        const dist = levenshteinDistance(cleaned, term);
        if (dist <= maxDist) {
          const score = 1 - dist / maxLen;
          if (!bestTypo || score > bestTypo.score) {
            bestTypo = { item: entry.item, score };
          }
        }
      }
    }
    if (bestTypo) {
      return { item: bestTypo.item, matchType: 'close' };
    }
  }

  if (hasVariantGuard) return null;

  // 6. Unambiguous prefix abbreviation (e.g. ティラノ -> ティラノサウルス, シロナガス -> シロナガスクジラ)
  if (cleaned.length >= 4 && !BLOCKED_PREFIX_QUERIES.has(cleaned)) {
    const prefixMatches = new Map<T, number>();
    for (const entry of indexed) {
      for (const term of entry.allTerms) {
        if (term.startsWith(cleaned)) {
          const ratio = cleaned.length / term.length;
          if (ratio >= 0.48) {
            const prev = prefixMatches.get(entry.item) ?? 0;
            if (ratio > prev) prefixMatches.set(entry.item, ratio);
          }
        }
      }
    }
    // Only accept if unambiguous (matches exactly one dictionary item)
    if (prefixMatches.size === 1) {
      const [matchedItem] = prefixMatches.keys();
      return { item: matchedItem, matchType: 'close' };
    }
  }

  // 7. Japanese head-final compound close match (e.g. 赤いランドセル -> ランドセル, N700系新幹線 -> 新幹線)
  if (cleaned.length >= 5) {
    let bestSuffix: { item: T; score: number } | null = null;
    for (const entry of indexed) {
      for (const term of entry.allTerms) {
        if (term.length >= 4 && cleaned.endsWith(term)) {
          const ratio = term.length / cleaned.length;
          if (ratio >= 0.52) {
            const score = ratio * 100 + term.length;
            if (!bestSuffix || score > bestSuffix.score) {
              bestSuffix = { item: entry.item, score };
            }
          }
        }
      }
    }
    if (bestSuffix) {
      return { item: bestSuffix.item, matchType: 'close' };
    }
  }

  return null;
}

/**
 * Builds a WeightValue safely from numeric input.
 */
export function normalizeWeightFromNumber(kg: number): WeightValue {
  if (!Number.isFinite(kg) || kg <= 0) {
    return { mode: 'decimal', decimalKg: 0.001 };
  }
  if (kg < 1) {
    return { mode: 'decimal', decimalKg: Number(kg.toPrecision(3)) };
  }
  if (kg < 1000 && !Number.isInteger(kg)) {
    return { mode: 'decimal', decimalKg: Number(kg.toFixed(3)) };
  }
  if (kg < 1e15) {
    const rounded = Math.round(kg);
    const str = String(rounded);
    const trimmed = str.replace(/0+$/, '') || '1';
    return { mode: 'integer', mantissa: trimmed, digits: str.length };
  }
  const expStr = kg.toExponential(4);
  const [coeff, expPart] = expStr.split('e');
  const exp = parseInt(expPart, 10);
  const mantissa = coeff.replace('.', '').replace(/0+$/, '') || '1';
  return { mode: 'integer', mantissa, digits: Math.min(72, Math.max(mantissa.length, exp + 1)) };
}

/**
 * Deterministically parses a numeric or scientific notation string (e.g. "0.005", "129.3", "5.972e24")
 * into an exact WeightValue without float precision loss for massive cosmic numbers.
 */
export function parseWeightFromString(raw: string): WeightValue {
  const cleaned = raw.replace(/[,\s_kgKG]/g, '').trim();
  const sciMatch = cleaned.match(/^([0-9]+(?:\.[0-9]+)?)[eE]([+-]?[0-9]+)$/);
  if (sciMatch) {
    const coeffStr = sciMatch[1];
    const exp = parseInt(sciMatch[2], 10);
    if (exp >= 3) {
      const [intPart, fracPart = ''] = coeffStr.split('.');
      const leadingDigits = (intPart + fracPart).replace(/^0+/, '');
      if (!leadingDigits) return { mode: 'decimal', decimalKg: 0.001 };
      const intShift = intPart.replace(/^0+/, '').length;
      const totalDigits = intShift > 0 ? intShift + exp : exp;
      const clampedDigits = Math.min(72, Math.max(1, totalDigits));
      const mantissa = leadingDigits.slice(0, Math.min(5, clampedDigits)).replace(/0+$/, '') || '1';
      return {
        mode: 'integer',
        mantissa,
        digits: Math.max(mantissa.length, clampedDigits),
      };
    }
  }
  const num = Number(cleaned);
  return normalizeWeightFromNumber(num);
}

/**
 * Builds a Google AI Mode search URL (udm=50) so teachers & students can inspect photos and explanations.
 */
export function buildGoogleAiSearchUrl(plainName: string): string {
  const q = `${plainName.trim()} 重さ`;
  return `https://www.google.com/search?udm=50&q=${encodeURIComponent(q)}`;
}
